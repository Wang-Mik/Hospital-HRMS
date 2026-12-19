import { createHash, randomBytes, randomUUID } from 'crypto';
import pool from '../db.js';
import attendanceService from './attendanceService.js';
import auditService from './auditService.js';

const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');

function normalizeDeviceDate(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?$/);
  if (!match) return null;
  const date = new Date(`${match[1]}T${match[2]}Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 19).replace('T', ' ') !== `${match[1]} ${match[2]}`) return null;
  return `${match[1]} ${match[2]}`;
}

function parseMappings(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return {}; }
}

async function validateMappings(mappings) {
  if (!mappings || typeof mappings !== 'object' || Array.isArray(mappings) || !Object.keys(mappings).length) {
    const error = new Error('Cần ít nhất một ánh xạ mã nhân viên từ thiết bị.'); error.statusCode = 400; throw error;
  }
  const staffCodes = Object.values(mappings).map((value) => typeof value === 'string' ? value : value?.employee_code).filter(Boolean);
  if (staffCodes.length !== Object.keys(mappings).length) {
    const error = new Error('Mỗi mã từ máy cần ánh xạ đến một employee_code.'); error.statusCode = 400; throw error;
  }
  const [rows] = await pool.query("SELECT employee_code FROM Employees WHERE status = 'ACTIVE' AND employee_code IN (?)", [staffCodes]);
  const found = new Set(rows.map((row) => row.employee_code));
  const missing = [...new Set(staffCodes.filter((code) => !found.has(code)))];
  if (missing.length) {
    const error = new Error(`Không tìm thấy nhân viên đang làm việc cho các mã: ${missing.join(', ')}.`); error.statusCode = 400; throw error;
  }
}

export const attendanceDeviceService = {
  async listDevices() {
    const [rows] = await pool.query(
      `SELECT id, device_code, display_name, protocol, department_code, is_active,
              last_seen_at, device_mappings_json, created_at, updated_at
       FROM Attendance_Device_Registry ORDER BY display_name`
    );
    return rows.map((row) => ({ ...row, device_mappings_json: parseMappings(row.device_mappings_json) }));
  },

  async registerDevice({ device_code, display_name, protocol = 'DEVICE_API', department_code = null, device_mappings = {} } = {}, actor = {}) {
    if (!device_code || !display_name || !device_mappings || typeof device_mappings !== 'object' || Array.isArray(device_mappings)) {
      const error = new Error('Cần mã thiết bị, tên hiển thị và bảng ánh xạ mã nhân sự của thiết bị.');
      error.statusCode = 400;
      throw error;
    }
    await validateMappings(device_mappings);
    const token = randomBytes(32).toString('hex');
    const id = randomUUID();
    await pool.execute(
      `INSERT INTO Attendance_Device_Registry
         (id, device_code, display_name, protocol, department_code, device_mappings_json, api_token_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, device_code.trim(), display_name.trim(), protocol, department_code || null, JSON.stringify(device_mappings), hashToken(token)]
    );
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'REGISTER_ATTENDANCE_DEVICE', resource_type: 'Attendance_Device_Registry', resource_id: id, new_values: { device_code, display_name, protocol, department_code, mapped_person_count: Object.keys(device_mappings).length }, ip_address: actor.ip });
    return { id, device_code, display_name, api_token: token, message: 'Lưu token an toàn; token chỉ được hiển thị một lần.' };
  },

  async updateDevice(id, changes = {}, actor = {}) {
    const [beforeRows] = await pool.query(
      `SELECT id, device_code, display_name, protocol, department_code, is_active, device_mappings_json
       FROM Attendance_Device_Registry WHERE id = ? LIMIT 1`, [id]
    );
    const current = beforeRows[0];
    if (!current) { const error = new Error('Không tìm thấy máy chấm công.'); error.statusCode = 404; throw error; }
    if (changes.device_mappings !== undefined && (!changes.device_mappings || typeof changes.device_mappings !== 'object' || Array.isArray(changes.device_mappings))) {
      const error = new Error('device_mappings phải là một đối tượng ánh xạ.'); error.statusCode = 400; throw error;
    }
    if (changes.is_active !== undefined && typeof changes.is_active !== 'boolean') { const error = new Error('is_active phải là true hoặc false.'); error.statusCode = 400; throw error; }
    if (changes.rotate_token !== undefined && typeof changes.rotate_token !== 'boolean') { const error = new Error('rotate_token phải là true hoặc false.'); error.statusCode = 400; throw error; }
    const next = {
      display_name: String(changes.display_name ?? current.display_name).trim(),
      protocol: String(changes.protocol ?? current.protocol).trim(),
      department_code: changes.department_code === undefined ? current.department_code : (changes.department_code || null),
      is_active: changes.is_active === undefined ? Boolean(current.is_active) : Boolean(changes.is_active),
      device_mappings: changes.device_mappings === undefined ? parseMappings(current.device_mappings_json) : changes.device_mappings
    };
    if (!next.display_name || !next.protocol) { const error = new Error('Tên thiết bị và giao thức không được để trống.'); error.statusCode = 400; throw error; }
    if (changes.device_mappings !== undefined || changes.is_active === true) await validateMappings(next.device_mappings);
    const rotateToken = changes.rotate_token === true;
    const token = rotateToken ? randomBytes(32).toString('hex') : null;
    await pool.execute(
      `UPDATE Attendance_Device_Registry SET display_name = ?, protocol = ?, department_code = ?,
       is_active = ?, device_mappings_json = ?, api_token_hash = COALESCE(?, api_token_hash), updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [next.display_name, next.protocol, next.department_code, next.is_active, JSON.stringify(next.device_mappings), token ? hashToken(token) : null, id]
    );
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: rotateToken ? 'ROTATE_ATTENDANCE_DEVICE_TOKEN' : 'UPDATE_ATTENDANCE_DEVICE', resource_type: 'Attendance_Device_Registry', resource_id: id, old_values: { ...current, device_mappings_json: parseMappings(current.device_mappings_json) }, new_values: { ...next, token_rotated: rotateToken }, ip_address: actor.ip });
    return { id, ...next, ...(token ? { api_token: token } : {}), message: token ? 'Token mới chỉ được hiển thị một lần.' : undefined };
  },

  async ingest(token, payload = {}) {
    if (!token) { const error = new Error('Thiếu x-device-token.'); error.statusCode = 401; throw error; }
    const [devices] = await pool.query(
      `SELECT id, device_code, device_mappings_json FROM Attendance_Device_Registry
       WHERE api_token_hash = ? AND is_active = TRUE LIMIT 1`, [hashToken(token)]
    );
    const device = devices[0];
    if (!device) { const error = new Error('Mã thiết bị không hợp lệ hoặc đã bị vô hiệu hóa.'); error.statusCode = 401; throw error; }
    const events = Array.isArray(payload.events) ? payload.events : [payload];
    if (!events.length || events.length > 500) { const error = new Error('Lô nhận cần từ 1 đến 500 sự kiện.'); error.statusCode = 400; throw error; }
    const mappings = parseMappings(device.device_mappings_json);
    const results = [];
    for (const event of events) {
      const externalId = String(event.external_event_id || '').trim();
      const personCode = String(event.person_code || '').trim();
      const eventTime = normalizeDeviceDate(event.event_time);
      const eventType = ['CLOCK_IN', 'CLOCK_OUT'].includes(event.event_type) ? event.event_type : 'UNKNOWN';
      if (!externalId || !personCode || !eventTime) {
        results.push({ external_event_id: externalId || null, status: 'REVIEW_REQUIRED', message: 'Thiếu mã sự kiện, mã nhân viên thiết bị hoặc thời điểm hợp lệ.' });
        continue;
      }
      const mappedValue = mappings[personCode];
      const staffId = typeof mappedValue === 'string' ? mappedValue : mappedValue?.employee_code;
      const eventRowId = randomUUID();
      const [insert] = await pool.execute(
        `INSERT IGNORE INTO Attendance_Device_Events
           (id, device_id, external_event_id, staff_id, event_time, event_type, raw_payload, processing_status, processing_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'RECEIVED', NULL)`,
        [eventRowId, device.id, externalId, staffId || `UNMAPPED:${personCode}`, eventTime, eventType, JSON.stringify(event)]
      );
      let processingId = eventRowId;
      if (!insert.affectedRows) {
        const [prior] = await pool.query(`SELECT id, processing_status, attendance_id,
          DATE_FORMAT(event_time, '%Y-%m-%d %H:%i:%s') AS event_time, event_type, raw_payload
          FROM Attendance_Device_Events WHERE device_id = ? AND external_event_id = ? LIMIT 1`, [device.id, externalId]);
        if (prior[0]?.processing_status === 'PROCESSING') {
          await pool.execute(
            `UPDATE Attendance_Device_Events SET processing_status = 'RECEIVED', processing_started_at = NULL
             WHERE id = ? AND processing_status = 'PROCESSING' AND processing_started_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 2 MINUTE)`,
            [prior[0].id]
          );
          const [afterRecovery] = await pool.query('SELECT id, processing_status, attendance_id FROM Attendance_Device_Events WHERE id = ? LIMIT 1', [prior[0].id]);
          prior[0] = afterRecovery[0];
        }
        const originalPayload = typeof prior[0]?.raw_payload === 'string' ? JSON.parse(prior[0].raw_payload) : prior[0]?.raw_payload;
        const isSameEvent = prior[0] && String(prior[0].event_time).slice(0, 19) === eventTime && prior[0].event_type === eventType && originalPayload?.person_code === personCode;
        if (prior[0]?.processing_status === 'MATCHED' || prior[0]?.processing_status === 'REJECTED' || !isSameEvent) {
          results.push({ external_event_id: externalId, status: prior[0]?.processing_status || 'RECEIVED', attendance_id: prior[0]?.attendance_id || null, duplicate: true });
          continue;
        }
        processingId = prior[0].id;
      }
      const [claim] = await pool.execute(
        `UPDATE Attendance_Device_Events SET processing_status = 'PROCESSING', processing_started_at = CURRENT_TIMESTAMP,
         staff_id = ?, processing_note = NULL
         WHERE id = ? AND processing_status IN ('RECEIVED', 'REVIEW_REQUIRED')`, [staffId || `UNMAPPED:${personCode}`, processingId]
      );
      if (!claim.affectedRows) {
        const [stateRows] = await pool.query('SELECT processing_status, attendance_id FROM Attendance_Device_Events WHERE id = ? LIMIT 1', [processingId]);
        results.push({ external_event_id: externalId, status: stateRows[0]?.processing_status || 'RECEIVED', attendance_id: stateRows[0]?.attendance_id || null, duplicate: true });
        continue;
      }
      if (!staffId || eventType === 'UNKNOWN') {
        const note = !staffId ? `Chưa ánh xạ mã thiết bị ${personCode} sang mã nhân viên.` : 'Loại sự kiện không xác định; HR cần kiểm tra.';
        await pool.execute("UPDATE Attendance_Device_Events SET processing_status = 'REVIEW_REQUIRED', processing_started_at = NULL, processing_note = ? WHERE id = ?", [note, processingId]);
        results.push({ external_event_id: externalId, status: 'REVIEW_REQUIRED', message: note });
        continue;
      }
      try {
        let attendance;
        if (eventType === 'CLOCK_IN') {
          attendance = await attendanceService.clockIn({
            staff_id: staffId,
            clock_in_method: 'DEVICE_API',
            clock_in_time: eventTime,
            source_device_id: device.id,
            source_event_id: externalId
          });
        } else {
          const [openRows] = await pool.query(
            `SELECT id FROM Attendances WHERE staff_id = ? AND clock_out_time IS NULL AND clock_in_time <= ?
             ORDER BY clock_in_time DESC LIMIT 1`, [staffId, eventTime]
          );
          let attendanceId = openRows[0]?.id;
          if (!attendanceId) {
            const [closedRows] = await pool.query(
              `SELECT id FROM Attendances WHERE staff_id = ? AND clock_out_time = ? ORDER BY clock_in_time DESC LIMIT 1`, [staffId, eventTime]
            );
            attendanceId = closedRows[0]?.id;
          }
          if (!attendanceId) throw new Error('Không tìm thấy lượt vào ca đang mở để ghép sự kiện ra ca.');
          attendance = await attendanceService.clockOut(attendanceId, { clock_out_time: eventTime });
        }
        await pool.execute(
          `UPDATE Attendance_Device_Events SET attendance_id = ?, processing_status = 'MATCHED', processing_started_at = NULL, processing_note = NULL WHERE id = ?`,
          [attendance.id, processingId]
        );
        results.push({ external_event_id: externalId, status: 'MATCHED', attendance_id: attendance.id, idempotent_replay: Boolean(attendance.idempotent_replay) });
      } catch (error) {
        await pool.execute(
          `UPDATE Attendance_Device_Events SET processing_status = 'REVIEW_REQUIRED', processing_started_at = NULL, processing_note = ? WHERE id = ?`,
          [String(error.message || 'Không xử lý được sự kiện.').slice(0, 500), processingId]
        );
        results.push({ external_event_id: externalId, status: 'REVIEW_REQUIRED', message: error.message });
      }
    }
    await pool.execute('UPDATE Attendance_Device_Registry SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?', [device.id]);
    return { device_code: device.device_code, received_count: events.length, results };
  }
};

export default attendanceDeviceService;
