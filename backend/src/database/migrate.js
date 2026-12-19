import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function columnExists(connection, dbName, tableName, columnName) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.COLUMNS
     WHERE LOWER(TABLE_SCHEMA) = LOWER(?) AND LOWER(TABLE_NAME) = LOWER(?) AND LOWER(COLUMN_NAME) = LOWER(?)`,
    [dbName, tableName, columnName]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

async function indexExists(connection, dbName, tableName, indexName) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.STATISTICS
     WHERE LOWER(TABLE_SCHEMA) = LOWER(?) AND LOWER(TABLE_NAME) = LOWER(?) AND LOWER(INDEX_NAME) = LOWER(?)`,
    [dbName, tableName, indexName]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

async function ensureColumn(connection, dbName, tableName, columnName, definition) {
  const exists = await columnExists(connection, dbName, tableName, columnName);
  if (exists) return false;
  console.log(`[Migration] Adding column ${tableName}.${columnName}...`);
  await connection.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${definition}`);
  return true;
}

async function ensureIndex(connection, dbName, tableName, indexName, clause) {
  const exists = await indexExists(connection, dbName, tableName, indexName);
  if (exists) return false;
  console.log(`[Migration] Adding index ${indexName} on ${tableName}...`);
  await connection.query(`ALTER TABLE \`${tableName}\` ADD ${clause}`);
  return true;
}

async function applyIncrementalMigrations(connection, dbName) {
  // Create additive workflow tables before ensuring columns on those tables.
  const planV2Path = path.join(__dirname, '../migrations/20261218_hrms_plan_v2.sql');
  if (fs.existsSync(planV2Path)) {
    console.log('[Migration] Applying additive 20261218_hrms_plan_v2.sql tables...');
    await connection.query(fs.readFileSync(planV2Path, 'utf8'));
  }

  // Shifts runtime columns
  await ensureColumn(connection, dbName, 'Shifts', 'approval_status', "ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED') NOT NULL DEFAULT 'APPROVED'");
  await ensureColumn(connection, dbName, 'Shifts', 'submitted_by', 'VARCHAR(50) NULL');
  await ensureColumn(connection, dbName, 'Shifts', 'approved_by', 'VARCHAR(50) NULL');
  await ensureColumn(connection, dbName, 'Shifts', 'approved_at', 'DATETIME NULL');
  await ensureColumn(connection, dbName, 'Shifts', 'scheduled_end_time', 'DATETIME NULL');
  await ensureColumn(connection, dbName, 'Shifts', 'is_overrun', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn(connection, dbName, 'Shifts', 'overrun_minutes', 'INT NOT NULL DEFAULT 0');
  await ensureColumn(connection, dbName, 'Shifts', 'overrun_reason', 'VARCHAR(100) NULL');
  await ensureColumn(connection, dbName, 'Shifts', 'clinical_case_ref', 'VARCHAR(100) NULL');
  await ensureColumn(connection, dbName, 'Shifts', 'overrun_notes', 'TEXT NULL');
  await ensureColumn(connection, dbName, 'Shifts', 'overrun_approval_status', "ENUM('NOT_APPLICABLE', 'AUTO_APPROVED', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'NOT_APPLICABLE'");
  await ensureColumn(connection, dbName, 'Shifts', 'overrun_approved_by', 'VARCHAR(50) NULL');
  await ensureColumn(connection, dbName, 'Shifts', 'overrun_approved_at', 'DATETIME NULL');
  await ensureIndex(connection, dbName, 'Shifts', 'idx_shifts_approval_status', 'KEY `idx_shifts_approval_status` (`approval_status`)');
  await ensureIndex(connection, dbName, 'Shifts', 'idx_shifts_overrun_status', 'KEY `idx_shifts_overrun_status` (`overrun_approval_status`)');

  // Attendances overrun + payroll cutoff/settlement tracking
  await ensureColumn(connection, dbName, 'Attendances', 'overrun_reason', 'VARCHAR(100) NULL');
  await ensureColumn(connection, dbName, 'Attendances', 'clinical_case_ref', 'VARCHAR(100) NULL');
  await ensureColumn(connection, dbName, 'Attendances', 'overrun_approval_status', "ENUM('NOT_APPLICABLE', 'AUTO_APPROVED', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'NOT_APPLICABLE'");
  await ensureColumn(connection, dbName, 'Attendances', 'overrun_approved_by', 'VARCHAR(50) NULL');
  await ensureColumn(connection, dbName, 'Attendances', 'overrun_approved_at', 'DATETIME NULL');
  await ensureColumn(connection, dbName, 'Attendances', 'settled_run_id', 'VARCHAR(36) NULL');
  await ensureColumn(connection, dbName, 'Attendances', 'overtime_settled_run_id', 'VARCHAR(36) NULL');
  await ensureColumn(connection, dbName, 'Attendances', 'source_device_id', 'VARCHAR(36) NULL');
  await ensureColumn(connection, dbName, 'Attendances', 'source_event_id', 'VARCHAR(150) NULL');
  await ensureIndex(connection, dbName, 'Attendances', 'idx_att_settled_run', 'KEY `idx_att_settled_run` (`settled_run_id`)');
  await ensureIndex(connection, dbName, 'Attendances', 'idx_att_ot_settled_run', 'KEY `idx_att_ot_settled_run` (`overtime_settled_run_id`)');
  await ensureIndex(connection, dbName, 'Attendances', 'uk_attendance_source_event', 'UNIQUE KEY `uk_attendance_source_event` (`source_device_id`,`source_event_id`)');
  const [clockMethodRows] = await connection.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE LOWER(TABLE_SCHEMA) = LOWER(?) AND LOWER(TABLE_NAME) = 'attendances'
       AND LOWER(COLUMN_NAME) = 'clock_in_method' LIMIT 1`, [dbName]
  );
  const clockMethodType = clockMethodRows[0]?.COLUMN_TYPE;
  if (clockMethodType?.startsWith('enum(') && !clockMethodType.includes("'DEVICE_API'")) {
    const enumValues = [...clockMethodType.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]);
    enumValues.push('DEVICE_API');
    const enumSql = enumValues.map((value) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`).join(', ');
    await connection.query(`ALTER TABLE \`Attendances\` MODIFY COLUMN \`clock_in_method\` ENUM(${enumSql}) NOT NULL DEFAULT 'KIOSK_TERMINAL'`);
  }

  // Pay_Rates increment columns
  await ensureColumn(connection, dbName, 'Pay_Rates', 'last_salary_increment_date', 'DATE NULL');
  await ensureColumn(connection, dbName, 'Pay_Rates', 'is_salary_increment_hidden', 'BOOLEAN NOT NULL DEFAULT FALSE');

  // Payroll_Runs cutoff column
  await ensureColumn(connection, dbName, 'Payroll_Runs', 'attendance_cutoff_at', 'DATETIME NULL');

  // Pay_Slips KPI bonus, deductions, import source & notes (sync older deployed schemas)
  await ensureColumn(connection, dbName, 'Pay_Slips', 'kpi_bonus', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'education_allowance', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'specialty_allowance', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'tenure_allowance', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'job_category_allowance', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'social_insurance', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'tax_deductions', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'other_deductions', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'import_source', "ENUM('SYSTEM_AUTO', 'ACCOUNTING_IMPORT', 'MANUAL') NOT NULL DEFAULT 'SYSTEM_AUTO'");
  await ensureColumn(connection, dbName, 'Pay_Slips', 'notes', 'VARCHAR(500) NULL');

  // Shift_Handovers & Monthly_KPIs stale markers
  await ensureColumn(connection, dbName, 'Shift_Handovers', 'is_stale', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn(connection, dbName, 'Shift_Handovers', 'stale_reason', 'VARCHAR(255) NULL');
  await ensureColumn(connection, dbName, 'Monthly_KPIs', 'is_stale', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn(connection, dbName, 'Monthly_KPIs', 'stale_reason', 'VARCHAR(255) NULL');

  // Surge_Dispatches generated unique lock columns (cross-dept exclusivity)
  await ensureColumn(
    connection,
    dbName,
    'Surge_Dispatches',
    'active_dept_lock',
    "VARCHAR(50) GENERATED ALWAYS AS (IF(`status` = 'IN_PROGRESS', `department_code`, NULL)) VIRTUAL"
  );
  await ensureColumn(
    connection,
    dbName,
    'Surge_Dispatches',
    'active_staff_lock',
    "VARCHAR(50) GENERATED ALWAYS AS (IF(`status` = 'IN_PROGRESS' AND `response_status` NOT IN ('REJECTED', 'UNREACHABLE'), `selected_staff_id`, NULL)) VIRTUAL"
  );
  await ensureIndex(connection, dbName, 'Surge_Dispatches', 'uk_surge_active_dept', 'UNIQUE KEY `uk_surge_active_dept` (`active_dept_lock`)');
  await ensureIndex(connection, dbName, 'Surge_Dispatches', 'uk_surge_active_staff', 'UNIQUE KEY `uk_surge_active_staff` (`active_staff_lock`)');

  // Hospital HRMS plan v2: additive fields and workflows, preserving existing rows/tables.
  await ensureColumn(connection, dbName, 'Employees', 'academic_title', 'VARCHAR(80) NULL');
  await ensureColumn(connection, dbName, 'Employees', 'job_category_code', 'VARCHAR(40) NULL');
  await ensureColumn(connection, dbName, 'Employees', 'professional_scope', 'TEXT NULL');
  await ensureColumn(connection, dbName, 'Employment_Contracts', 'annual_leave_days', 'DECIMAL(6,2) NULL');
  await ensureColumn(connection, dbName, 'Medical_Licenses', 'specialty_code', 'VARCHAR(100) NULL');
  await ensureColumn(connection, dbName, 'Medical_Licenses', 'department_scope_json', 'JSON NULL');
  await ensureColumn(connection, dbName, 'Medical_Licenses', 'scope_verified', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn(connection, dbName, 'License_Renewal_Requests', 'document_url', 'VARCHAR(500) NULL');
  await ensureColumn(connection, dbName, 'Attendance_Device_Registry', 'api_token_hash', 'CHAR(64) NULL');
  await ensureColumn(connection, dbName, 'Attendance_Device_Registry', 'device_mappings_json', 'JSON NULL');
  await ensureColumn(connection, dbName, 'Attendance_Device_Events', 'processing_note', 'VARCHAR(500) NULL');
  await ensureColumn(connection, dbName, 'Attendance_Device_Events', 'processing_started_at', 'DATETIME NULL');
  const [deviceEventStatusRows] = await connection.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE LOWER(TABLE_SCHEMA) = LOWER(?) AND LOWER(TABLE_NAME) = 'attendance_device_events'
       AND LOWER(COLUMN_NAME) = 'processing_status' LIMIT 1`, [dbName]
  );
  const deviceEventStatusType = deviceEventStatusRows[0]?.COLUMN_TYPE;
  if (deviceEventStatusType?.startsWith('enum(') && !deviceEventStatusType.includes("'PROCESSING'")) {
    const enumValues = [...deviceEventStatusType.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]);
    enumValues.push('PROCESSING');
    const enumSql = enumValues.map((value) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`).join(', ');
    await connection.query(`ALTER TABLE \`Attendance_Device_Events\` MODIFY COLUMN \`processing_status\` ENUM(${enumSql}) NOT NULL DEFAULT 'RECEIVED'`);
  }
  await ensureColumn(connection, dbName, 'Leave_Requests', 'supporting_data', 'JSON NULL');
  await ensureColumn(connection, dbName, 'Monthly_KPIs', 'approved_by', 'VARCHAR(50) NULL');
  await ensureColumn(connection, dbName, 'Monthly_KPIs', 'approved_at', 'DATETIME NULL');
  await ensureColumn(connection, dbName, 'Shifts', 'replacement_for_shift_id', 'VARCHAR(36) NULL');
  await ensureIndex(connection, dbName, 'Shifts', 'uk_shifts_replacement_for_shift', 'UNIQUE KEY `uk_shifts_replacement_for_shift` (`replacement_for_shift_id`)');
  await ensureColumn(connection, dbName, 'Payroll_Runs', 'rule_snapshot', 'JSON NULL');
  await ensureColumn(connection, dbName, 'Payroll_Runs', 'created_by', 'VARCHAR(50) NULL');
  await ensureColumn(connection, dbName, 'Payroll_Runs', 'reconciliation_batch_id', 'VARCHAR(36) NULL');
  await ensureColumn(connection, dbName, 'Payroll_Runs', 'run_kind', "VARCHAR(20) NOT NULL DEFAULT 'LEGACY'");
  await ensureColumn(connection, dbName, 'Payroll_Runs', 'idempotency_key', 'CHAR(64) NULL');
  await ensureIndex(connection, dbName, 'Payroll_Runs', 'uk_payroll_runs_idempotency_key', 'UNIQUE KEY `uk_payroll_runs_idempotency_key` (`idempotency_key`)');
  await ensureIndex(connection, dbName, 'Payroll_Runs', 'uk_payroll_runs_reconciliation_batch', 'UNIQUE KEY `uk_payroll_runs_reconciliation_batch` (`reconciliation_batch_id`)');
  await ensureColumn(connection, dbName, 'Monthly_KPIs', 'rule_version_id', 'VARCHAR(36) NULL');
  await ensureColumn(connection, dbName, 'Leave_Requests', 'policy_snapshot', 'JSON NULL');
  await ensureColumn(connection, dbName, 'Leave_Requests', 'coverage_status', 'VARCHAR(32) NULL');

  const [leaveTypeRows] = await connection.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE LOWER(TABLE_SCHEMA) = LOWER(?) AND LOWER(TABLE_NAME) = 'leave_requests'
       AND LOWER(COLUMN_NAME) = 'leave_type' LIMIT 1`,
    [dbName]
  );
  const leaveColumnType = leaveTypeRows[0]?.COLUMN_TYPE;
  if (leaveColumnType?.startsWith('enum(') && !leaveColumnType.includes("'PATERNITY'")) {
    const enumValues = [...leaveColumnType.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]);
    enumValues.push('PATERNITY');
    const enumSql = enumValues.map((value) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`).join(', ');
    await connection.query(`ALTER TABLE \`Leave_Requests\` MODIFY COLUMN \`leave_type\` ENUM(${enumSql}) NOT NULL DEFAULT 'ANNUAL'`);
  }

  await ensureColumn(connection, dbName, 'Leave_Balances', 'reserved_days', 'DECIMAL(6,2) NOT NULL DEFAULT 0.00');
  const [leaveStatusRows] = await connection.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE LOWER(TABLE_SCHEMA) = LOWER(?) AND LOWER(TABLE_NAME) = 'leave_requests'
       AND LOWER(COLUMN_NAME) = 'status' LIMIT 1`,
    [dbName]
  );
  const leaveStatusType = leaveStatusRows[0]?.COLUMN_TYPE;
  if (leaveStatusType?.startsWith('enum(') && !leaveStatusType.includes("'CANCELLED'")) {
    const enumValues = [...leaveStatusType.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]);
    enumValues.push('CANCELLED');
    const enumSql = enumValues.map((value) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`).join(', ');
    await connection.query(`ALTER TABLE \`Leave_Requests\` MODIFY COLUMN \`status\` ENUM(${enumSql}) NOT NULL DEFAULT 'PENDING'`);
  }

  // Execute ENUM sync + backfill SQL file
  const upgradeSqlPath = path.join(__dirname, '../../migrations/20261204_advisor_feedback_upgrades.sql');
  if (fs.existsSync(upgradeSqlPath)) {
    const upgradeSql = fs.readFileSync(upgradeSqlPath, 'utf8');
    console.log('[Migration] Applying 20261204_advisor_feedback_upgrades.sql statements...');
    await connection.query(upgradeSql);
  }
}

async function runMigration() {
  console.log('====================================================');
  console.log(' Running Database Migration...');
  console.log('====================================================');

  const dbHost = process.env.DB_HOST || 'localhost';
  const dbName = process.env.DB_NAME || 'hrm_db';
  const isCloudSsl =
    process.env.DB_SSL === 'true' ||
    /tidbcloud\.com|aivencloud\.com|clever-cloud\.com|psdb\.cloud/i.test(dbHost);

  const connection = await mysql.createConnection({
    host: dbHost,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
    ...(isCloudSsl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: false } } : {})
  });

  const incrementalOnly = process.argv.includes('--incremental-only');

  try {
    if (!incrementalOnly) {
      const schemaPath = path.join(__dirname, '../../schema.sql');
      let sql = fs.readFileSync(schemaPath, 'utf8');
      if (dbName !== 'hrm_db') {
        sql = sql.replace(/`hrm_db`/g, `\`${dbName}\``);
      }

      console.log(`[Migration] Executing schema statements on database "${dbName}" (${dbHost})...`);
      await connection.query(sql);
    } else {
      console.log(`[Migration] Running incremental-only upgrade on existing "${dbName}" (${dbHost})...`);
    }

    await connection.query(`USE \`${dbName}\``);
    await applyIncrementalMigrations(connection, dbName);

    console.log('[Migration] Backend database migrated successfully!');
  } catch (error) {
    console.error('[Migration Failed]:', error);
    process.exit(1);
  } finally {
    await connection.end();
  }
}

runMigration();
