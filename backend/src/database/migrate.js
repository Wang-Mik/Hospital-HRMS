import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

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
  await ensureIndex(connection, dbName, 'Attendances', 'idx_att_settled_run', 'KEY `idx_att_settled_run` (`settled_run_id`)');
  await ensureIndex(connection, dbName, 'Attendances', 'idx_att_ot_settled_run', 'KEY `idx_att_ot_settled_run` (`overtime_settled_run_id`)');

  // Pay_Rates increment columns
  await ensureColumn(connection, dbName, 'Pay_Rates', 'last_salary_increment_date', 'DATE NULL');
  await ensureColumn(connection, dbName, 'Pay_Rates', 'is_salary_increment_hidden', 'BOOLEAN NOT NULL DEFAULT FALSE');

  // Payroll_Runs cutoff column
  await ensureColumn(connection, dbName, 'Payroll_Runs', 'attendance_cutoff_at', 'DATETIME NULL');

  // Pay_Slips KPI bonus, deductions, import source & notes (sync older deployed schemas)
  await ensureColumn(connection, dbName, 'Pay_Slips', 'kpi_bonus', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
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

  // Dynamic Config, Workflow Sync, Simulated Devices & Audit Extensions (2026-12-18)
  await ensureColumn(connection, dbName, 'Departments', 'min_doctors_per_shift', 'INT NOT NULL DEFAULT 1');
  await ensureColumn(connection, dbName, 'Departments', 'min_nurses_per_shift', 'INT NOT NULL DEFAULT 1');
  await ensureColumn(connection, dbName, 'Departments', 'min_techs_per_shift', 'INT NOT NULL DEFAULT 0');
  await ensureColumn(connection, dbName, 'Departments', 'default_rotation_model', "ENUM('3CA_4KIP', '2CA_3KIP', 'HYBRID_OFFICE_NIGHT') NOT NULL DEFAULT '3CA_4KIP'");
  await ensureColumn(connection, dbName, 'Departments', 'hybrid_night_slot_mode', "ENUM('NIGHT_1630_0730', 'NIGHT_21_07') NOT NULL DEFAULT 'NIGHT_21_07'");
  await ensureColumn(connection, dbName, 'Departments', 'weekend_24h_enabled', 'BOOLEAN NOT NULL DEFAULT TRUE');
  await ensureColumn(connection, dbName, 'Departments', 'min_day_office_staff', 'INT NOT NULL DEFAULT 1');

  await ensureColumn(connection, dbName, 'Pay_Rates', 'fixed_monthly_salary', 'DECIMAL(15, 2) NULL DEFAULT NULL');
  await ensureColumn(connection, dbName, 'Pay_Rates', 'personal_allowance', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Rates', 'personal_kpi_bonus_override', 'DECIMAL(15, 2) NULL DEFAULT NULL');
  await ensureColumn(connection, dbName, 'Pay_Rates', 'night_multiplier_override', 'DECIMAL(5, 3) NULL DEFAULT NULL');
  await ensureColumn(connection, dbName, 'Pay_Rates', 'overtime_multiplier_override', 'DECIMAL(5, 3) NULL DEFAULT NULL');
  await ensureColumn(connection, dbName, 'Pay_Rates', 'seniority_exempt', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn(connection, dbName, 'Pay_Rates', 'custom_notes', 'VARCHAR(500) NULL');

  await ensureColumn(connection, dbName, 'Attendances', 'device_id', 'VARCHAR(36) NULL');
  await ensureColumn(connection, dbName, 'Attendances', 'device_code', 'VARCHAR(50) NULL');
  await ensureColumn(connection, dbName, 'Attendances', 'device_location', 'VARCHAR(200) NULL');

  await ensureColumn(connection, dbName, 'Payroll_Runs', 'config_snapshot_json', 'LONGTEXT NULL');
  await ensureColumn(connection, dbName, 'Payroll_Runs', 'recalculated_at', 'DATETIME NULL');

  await ensureColumn(connection, dbName, 'Pay_Slips', 'seniority_allowance', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'hazard_allowance', 'DECIMAL(15, 2) NOT NULL DEFAULT 0.00');
  await ensureColumn(connection, dbName, 'Pay_Slips', 'confirmation_status', "ENUM('PENDING_CONFIRM', 'CONFIRMED', 'DISPUTED', 'RESOLVED') NOT NULL DEFAULT 'PENDING_CONFIRM'");
  await ensureColumn(connection, dbName, 'Pay_Slips', 'confirmed_at', 'DATETIME NULL');

  await ensureColumn(connection, dbName, 'Audit_Logs', 'module_code', 'VARCHAR(50) NULL');
  await ensureIndex(connection, dbName, 'Audit_Logs', 'idx_audit_module_time', 'KEY `idx_audit_module_time` (`module_code`, `created_at`)');

  // Execute ENUM sync + backfill SQL file
  const upgradeSqlPath = path.join(__dirname, '../../migrations/20261204_advisor_feedback_upgrades.sql');
  if (fs.existsSync(upgradeSqlPath)) {
    const upgradeSql = fs.readFileSync(upgradeSqlPath, 'utf8');
    console.log('[Migration] Applying 20261204_advisor_feedback_upgrades.sql statements...');
    await connection.query(upgradeSql);
  }

  const dynamicSqlPath = path.join(__dirname, '../../migrations/20261218_dynamic_config_workflows_audit.sql');
  if (fs.existsSync(dynamicSqlPath)) {
    const dynamicSql = fs.readFileSync(dynamicSqlPath, 'utf8');
    console.log('[Migration] Applying 20261218_dynamic_config_workflows_audit.sql statements...');
    await connection.query(dynamicSql);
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
