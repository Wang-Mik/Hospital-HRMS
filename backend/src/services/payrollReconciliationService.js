import { createHash, randomUUID } from 'crypto';
import pool from '../db.js';
import auditService from './auditService.js';
import payrollService from './payrollService.js';

const AMOUNT_FIELDS = [
  'base_pay', 'night_differential', 'overtime_pay', 'on_call_allowance',
  'surgery_allowance', 'education_allowance', 'specialty_allowance', 'tenure_allowance',
  'job_category_allowance',
  'kpi_bonus', 'social_insurance', 'tax_deductions',
  'other_deductions', 'net_pay'
];

function httpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function normalizeAmounts(input = {}) {
  const values = {};
  for (const field of AMOUNT_FIELDS) {
    const value = input[field] === undefined || input[field] === null || input[field] === '' ? 0 : Number(input[field]);
    if (!Number.isFinite(value) || value < 0) throw httpError(`Khoản ${field} phải là số không âm.`);
    values[field] = Math.round(value * 100) / 100;
  }
  const computedNet = Math.round((values.base_pay + values.night_differential + values.overtime_pay + values.on_call_allowance + values.surgery_allowance + values.education_allowance + values.specialty_allowance + values.tenure_allowance + values.job_category_allowance + values.kpi_bonus - values.social_insurance - values.tax_deductions - values.other_deductions) * 100) / 100;
  if (Math.abs(values.net_pay - computedNet) > 0.01) throw httpError(`net_pay không khớp tổng thu nhập trừ khấu trừ. Giá trị đúng theo các dòng là ${computedNet}.`);
  return values;
}

function diffAmounts(accounting, forecast) {
  const differences = {};
  for (const field of AMOUNT_FIELDS) {
    const difference = Math.round((Number(accounting[field] || 0) - Number(forecast[field] || 0)) * 100) / 100;
    if (Math.abs(difference) > 0.01) differences[field] = difference;
  }
  return differences;
}

function parseJson(value) {
  if (!value) return {};
  return typeof value === 'string' ? JSON.parse(value) : value;
}

async function updateBatchStatus(connection, batchId) {
  const [rows] = await connection.query('SELECT status FROM Payroll_Reconciliation_Rows WHERE batch_id = ?', [batchId]);
  const statuses = rows.map((row) => row.status);
  let status = 'EMPLOYEE_CONFIRMATION';
  if (statuses.includes('DISPUTED') || statuses.includes('ACCOUNTING_REVIEW')) status = 'ACCOUNTING_REVIEW';
  else if (statuses.length > 0 && statuses.every((value) => value === 'CONFIRMED')) status = 'READY_FOR_HR';
  else if (statuses.some((value) => value === 'ACCOUNTING_REVIEW')) status = 'ACCOUNTING_REVIEW';
  await connection.execute('UPDATE Payroll_Reconciliation_Batches SET status = ? WHERE id = ?', [status, batchId]);
  return status;
}

export const payrollReconciliationService = {
  async listBatches() {
    const [rows] = await pool.query(
      `SELECT b.*, COUNT(r.id) AS staff_count,
              SUM(r.status = 'CONFIRMED') AS confirmed_count,
              SUM(r.status = 'DISPUTED') AS disputed_count
       FROM Payroll_Reconciliation_Batches b
       LEFT JOIN Payroll_Reconciliation_Rows r ON r.batch_id = b.id
       GROUP BY b.id ORDER BY b.created_at DESC`
    );
    return rows;
  },

  async getBatch(id) {
    const [batches] = await pool.query('SELECT * FROM Payroll_Reconciliation_Batches WHERE id = ? LIMIT 1', [id]);
    if (!batches.length) throw httpError('Không tìm thấy lô đối soát.', 404);
    const [rows] = await pool.query(
      `SELECT r.*, e.first_name, e.last_name, e.department_code
       FROM Payroll_Reconciliation_Rows r
       LEFT JOIN Employees e ON e.employee_code = r.staff_id
       WHERE r.batch_id = ? ORDER BY e.last_name, e.first_name, r.staff_id`,
      [id]
    );
    return { ...batches[0], rows: rows.map((row) => ({
      ...row,
      accounting_values: parseJson(row.accounting_values),
      forecast_values: parseJson(row.forecast_values),
      differences: parseJson(row.differences)
    })) };
  },

  async getMyRows(staffId) {
    const [rows] = await pool.query(
      `SELECT r.id AS row_id, r.batch_id, r.staff_id, r.accounting_values, r.forecast_values,
              r.differences, r.status AS row_status, r.accountant_resolution, r.employee_note,
              r.confirmed_at, b.period_start, b.period_end, b.status AS batch_status
       FROM Payroll_Reconciliation_Rows r
       JOIN Payroll_Reconciliation_Batches b ON b.id = r.batch_id
       WHERE r.staff_id = ? AND b.status != 'CANCELLED'
       ORDER BY b.created_at DESC`,
      [staffId]
    );
    return rows.map((row) => ({ ...row, accounting_values: parseJson(row.accounting_values), forecast_values: parseJson(row.forecast_values), differences: parseJson(row.differences) }));
  },

  async createBatch(input, actor = {}) {
    const { period_start, period_end, rows: inputRows } = input || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(period_start || '') || !/^\d{4}-\d{2}-\d{2}$/.test(period_end || '') || period_start > period_end) throw httpError('Kỳ lương không hợp lệ.');
    if (!Array.isArray(inputRows) || inputRows.length === 0) throw httpError('Cần ít nhất một dòng bảng lương kế toán để đối chiếu.');
    if (!actor.employee_code) throw httpError('Không xác định được kế toán nhập liệu.', 401);
    const canonicalRows = inputRows.map((row) => ({ staff_id: String(row.staff_id || '').trim(), values: normalizeAmounts(row) })).sort((a, b) => a.staff_id.localeCompare(b.staff_id));
    if (canonicalRows.some((row) => !row.staff_id) || new Set(canonicalRows.map((row) => row.staff_id)).size !== canonicalRows.length) throw httpError('Mã nhân viên bị thiếu hoặc trùng trong tệp lương.');
    const fingerprint = createHash('sha256').update(JSON.stringify({ period_start, period_end, rows: canonicalRows })).digest('hex');

    const [existingBatches] = await pool.query(
      'SELECT id FROM Payroll_Reconciliation_Batches WHERE period_start = ? AND period_end = ? AND source_fingerprint = ? LIMIT 1',
      [period_start, period_end, fingerprint]
    );
    if (existingBatches.length) return await this.getBatch(existingBatches[0].id);

    // Generate the comparison baseline only as part of accounting import; it is never an official payroll run.
    const forecast = await payrollService.generatePayrollRunForPeriod(period_start, period_end, null, actor);
    const forecastRunId = forecast.id;

    const connection = await pool.getConnection();
    let batchId;
    try {
      await connection.beginTransaction();
      const [existing] = await connection.query('SELECT id FROM Payroll_Reconciliation_Batches WHERE period_start = ? AND period_end = ? AND source_fingerprint = ? LIMIT 1 FOR UPDATE', [period_start, period_end, fingerprint]);
      if (existing.length) {
        await connection.commit();
        return await this.getBatch(existing[0].id);
      }
      const [runs] = await connection.query('SELECT * FROM Payroll_Runs WHERE id = ? FOR UPDATE', [forecastRunId]);
      const forecastRun = runs[0];
      if (!forecastRun) throw httpError('Không tìm thấy đợt dự tính hệ thống.', 404);
      if (forecastRun.run_kind !== 'SYSTEM_FORECAST') throw httpError('Chỉ dùng bản đối chiếu do hệ thống tạo tự động cho tệp kế toán.', 409);
      if (String(forecastRun.start_date).slice(0, 10) !== period_start || String(forecastRun.end_date).slice(0, 10) !== period_end) throw httpError('Kỳ của bảng kế toán phải trùng kỳ đợt dự tính.');
      const [forecastSlips] = await connection.query('SELECT * FROM Pay_Slips WHERE run_id = ?', [forecastRunId]);
      const forecastByStaff = new Map(forecastSlips.map((slip) => [slip.staff_id, slip]));
      const absent = canonicalRows.filter((row) => !forecastByStaff.has(row.staff_id));
      if (absent.length) throw httpError(`Không có dự tính hệ thống cho nhân viên: ${absent.map((row) => row.staff_id).join(', ')}.`);
      const accountingByStaff = new Map(canonicalRows.map((row) => [row.staff_id, row]));

      batchId = randomUUID();
      await connection.execute(
        `INSERT INTO Payroll_Reconciliation_Batches
         (id, period_start, period_end, forecast_run_id, source_fingerprint, status, accountant_id)
         VALUES (?, ?, ?, ?, ?, 'ACCOUNTING_REVIEW', ?)`,
        [batchId, period_start, period_end, forecastRunId, fingerprint, actor.employee_code]
      );
      for (const forecastSlip of forecastSlips) {
        const accountingRow = accountingByStaff.get(forecastSlip.staff_id);
        const accountingValues = accountingRow?.values || Object.fromEntries(AMOUNT_FIELDS.map((field) => [field, 0]));
        const forecastValues = Object.fromEntries(AMOUNT_FIELDS.map((field) => [field, Number(forecastSlip[field] || 0)]));
        const differences = diffAmounts(accountingValues, forecastValues);
        const missingFromAccountingFile = !accountingRow;
        const rowStatus = Object.keys(differences).length ? 'ACCOUNTING_REVIEW' : 'EMPLOYEE_CONFIRMATION';
        await connection.execute(
          `INSERT INTO Payroll_Reconciliation_Rows
           (id, batch_id, staff_id, accounting_values, forecast_values, differences, status, accountant_resolution)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [randomUUID(), batchId, forecastSlip.staff_id, JSON.stringify(accountingValues), JSON.stringify(forecastValues), JSON.stringify(differences), rowStatus, missingFromAccountingFile ? 'Không có mã nhân viên này trong file kế toán; cần kế toán xác minh trước khi chuyển xác nhận.' : null]
        );
      }
      await updateBatchStatus(connection, batchId);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') {
        const [existing] = await pool.query('SELECT id FROM Payroll_Reconciliation_Batches WHERE period_start = ? AND period_end = ? AND source_fingerprint = ? LIMIT 1', [period_start, period_end, fingerprint]);
        if (existing.length) return await this.getBatch(existing[0].id);
      }
      throw error;
    } finally {
      connection.release();
    }
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'IMPORT_ACCOUNTING_PAYROLL_BATCH', resource_type: 'Payroll_Reconciliation_Batch', resource_id: batchId, new_values: { period_start, period_end, forecast_run_id: forecastRunId, row_count: canonicalRows.length, fingerprint }, ip_address: actor.ip });
    return await this.getBatch(batchId);
  },

  async resolveAccountingRow(rowId, { values, resolution_note }, actor = {}) {
    const normalized = normalizeAmounts(values);
    if (!String(resolution_note || '').trim()) throw httpError('Kế toán cần ghi lý do xử lý chênh lệch.');
    const connection = await pool.getConnection();
    let row;
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query(
        `SELECT r.*, b.status AS batch_status FROM Payroll_Reconciliation_Rows r
         JOIN Payroll_Reconciliation_Batches b ON b.id = r.batch_id WHERE r.id = ? FOR UPDATE`,
        [rowId]
      );
      row = rows[0];
      if (!row) throw httpError('Không tìm thấy dòng đối soát.', 404);
      if (!['ACCOUNTING_REVIEW', 'EMPLOYEE_CONFIRMATION'].includes(row.batch_status)) throw httpError('Lô đối soát đã khóa; không thể sửa.', 409);
      const forecast = parseJson(row.forecast_values);
      const differences = diffAmounts(normalized, forecast);
      await connection.execute(
        `UPDATE Payroll_Reconciliation_Rows
         SET accounting_values = ?, differences = ?, status = 'EMPLOYEE_CONFIRMATION',
             accountant_resolution = ?, employee_note = NULL, confirmed_by = NULL, confirmed_at = NULL
         WHERE id = ?`,
        [JSON.stringify(normalized), JSON.stringify(differences), String(resolution_note).trim(), rowId]
      );
      await updateBatchStatus(connection, row.batch_id);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'RESOLVE_PAYROLL_RECONCILIATION_ROW', resource_type: 'Payroll_Reconciliation_Row', resource_id: rowId, old_values: { accounting_values: parseJson(row.accounting_values), differences: parseJson(row.differences) }, new_values: { accounting_values: normalized, resolution_note }, ip_address: actor.ip });
    return await this.getBatch(row.batch_id);
  },

  async employeeDecision(rowId, { decision, note = null }, actor = {}) {
    if (!['CONFIRMED', 'DISPUTED'].includes(decision)) throw httpError('Lựa chọn xác nhận không hợp lệ.');
    if (decision === 'DISPUTED' && !String(note || '').trim()) throw httpError('Khi đề nghị đối soát, vui lòng ghi rõ lý do.');
    const connection = await pool.getConnection();
    let row;
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query('SELECT * FROM Payroll_Reconciliation_Rows WHERE id = ? FOR UPDATE', [rowId]);
      row = rows[0];
      if (!row) throw httpError('Không tìm thấy dòng lương cần xác nhận.', 404);
      if (row.staff_id !== actor.employee_code) throw httpError('Nhân viên chỉ được xác nhận phiếu lương của chính mình.', 403);
      if (row.status !== 'EMPLOYEE_CONFIRMATION') throw httpError('Phiếu lương chưa chờ xác nhận hoặc đã được xác nhận.', 409);
      await connection.execute(
        `UPDATE Payroll_Reconciliation_Rows SET status = ?, employee_note = ?, confirmed_by = ?,
           confirmed_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [decision, note ? String(note).trim() : null, actor.employee_code, rowId]
      );
      await updateBatchStatus(connection, row.batch_id);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: `EMPLOYEE_${decision}_PAYROLL_ROW`, resource_type: 'Payroll_Reconciliation_Row', resource_id: rowId, old_values: { status: row.status }, new_values: { status: decision, note }, ip_address: actor.ip });
    return await this.getBatch(row.batch_id);
  },

  async createOfficialRun(batchId, actor = {}) {
    const connection = await pool.getConnection();
    let runId;
    let batchMeta;
    try {
      await connection.beginTransaction();
      const [batches] = await connection.query('SELECT * FROM Payroll_Reconciliation_Batches WHERE id = ? FOR UPDATE', [batchId]);
      const batch = batches[0];
      if (!batch) throw httpError('Không tìm thấy lô đối soát.', 404);
      if (batch.status === 'RUN_CREATED' && batch.created_payroll_run_id) {
        await connection.commit();
        return { id: batch.created_payroll_run_id, batch_id: batchId, idempotent_replay: true };
      }
      if (batch.status !== 'READY_FOR_HR') throw httpError('Chỉ được tạo kỳ lương sau khi kế toán xử lý xung đột và toàn bộ nhân viên đã xác nhận.', 409);
      batchMeta = batch;
      const [forecastRows] = await connection.query('SELECT rule_snapshot, attendance_cutoff_at FROM Payroll_Runs WHERE id = ? LIMIT 1', [batch.forecast_run_id]);
      const forecast = forecastRows[0];
      const [rows] = await connection.query('SELECT * FROM Payroll_Reconciliation_Rows WHERE batch_id = ? AND status = \'CONFIRMED\' ORDER BY staff_id FOR UPDATE', [batchId]);
      if (!rows.length) throw httpError('Lô đối soát không có dòng lương đã xác nhận.', 409);
      runId = randomUUID();
      await connection.execute(
        `INSERT INTO Payroll_Runs (id, start_date, end_date, status, attendance_cutoff_at, rule_snapshot, created_by, reconciliation_batch_id, run_kind)
         VALUES (?, ?, ?, 'DRAFT', ?, ?, ?, ?, 'ACCOUNTING_OFFICIAL')`,
        [runId, batch.period_start, batch.period_end, forecast?.attendance_cutoff_at || `${batch.period_end} 23:59:59`, forecast?.rule_snapshot || null, actor.employee_code, batchId]
      );
      for (const row of rows) {
        const values = normalizeAmounts(parseJson(row.accounting_values));
        await connection.execute(
          `INSERT INTO Pay_Slips
           (id, run_id, staff_id, base_pay, night_differential, overtime_pay, on_call_allowance, surgery_allowance, kpi_bonus,
            education_allowance, specialty_allowance, tenure_allowance, job_category_allowance, social_insurance, tax_deductions, other_deductions, net_pay, status, import_source, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CALCULATED', 'ACCOUNTING_IMPORT', ?)`,
          [randomUUID(), runId, row.staff_id, values.base_pay, values.night_differential, values.overtime_pay, values.on_call_allowance, values.surgery_allowance, values.kpi_bonus, values.education_allowance, values.specialty_allowance, values.tenure_allowance, values.job_category_allowance, values.social_insurance, values.tax_deductions, values.other_deductions, values.net_pay, row.accountant_resolution || null]
        );
        await connection.execute(
          `UPDATE Attendances SET settled_run_id = COALESCE(settled_run_id, ?)
           WHERE staff_id = ? AND clock_out_time IS NOT NULL AND clock_in_time >= ?
             AND clock_in_time < DATE_ADD(?, INTERVAL 1 DAY) AND settled_run_id IS NULL`,
          [runId, row.staff_id, batch.period_start, batch.period_end]
        );
        await connection.execute(
          `UPDATE Attendances SET overtime_settled_run_id = COALESCE(overtime_settled_run_id, ?)
           WHERE staff_id = ? AND clock_out_time IS NOT NULL AND clock_in_time >= ?
             AND clock_in_time < DATE_ADD(?, INTERVAL 1 DAY)
             AND overtime_minutes > 0 AND overrun_approval_status IN ('AUTO_APPROVED','APPROVED')
             AND overtime_settled_run_id IS NULL`,
          [runId, row.staff_id, batch.period_start, batch.period_end]
        );
      }
      await connection.execute("UPDATE Payroll_Reconciliation_Batches SET status = 'RUN_CREATED', created_payroll_run_id = ? WHERE id = ?", [runId, batchId]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') {
        const [existing] = await pool.query('SELECT created_payroll_run_id FROM Payroll_Reconciliation_Batches WHERE id = ?', [batchId]);
        if (existing[0]?.created_payroll_run_id) return { id: existing[0].created_payroll_run_id, batch_id: batchId, idempotent_replay: true };
      }
      throw error;
    } finally {
      connection.release();
    }
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'CREATE_OFFICIAL_PAYROLL_RUN', resource_type: 'Payroll_Runs', resource_id: runId, new_values: { reconciliation_batch_id: batchId, period_start: batchMeta?.period_start, period_end: batchMeta?.period_end }, ip_address: actor.ip });
    return { id: runId, batch_id: batchId, status: 'DRAFT', idempotent_replay: false };
  }
};

export default payrollReconciliationService;
