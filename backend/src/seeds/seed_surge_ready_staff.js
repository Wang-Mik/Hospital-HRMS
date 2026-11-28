/**
 * Idempotent Local Seed Script: Surge-Ready Clinical Staff for DEP-HSTC & DEP-KHB
 * Strictly targets local MySQL (localhost:3306 / hrm_db) per DENY-02.
 * Ensures both Khoa Hồi Sức (DEP-HSTC) and Khoa Khám Bệnh (DEP-KHB) have:
 * - 5 Doctors + 5 Nurses + 1 Technician (100% VERIFIED Medical_Licenses)
 * - Today's ON_CALL shifts (T1 - Thường trú)
 * - Realistic current-month Attendances (including one >200h demo staff per dept for T4 / Vượt trần 200h)
 */
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DB_HOST = process.env.DB_HOST || 'localhost';
if (DB_HOST !== 'localhost' && DB_HOST !== '127.0.0.1') {
  throw new Error(`[DENY-02] Refusing to run local seed script against non-local host: ${DB_HOST}`);
}

const pool = mysql.createPool({
  host: DB_HOST,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'hrm_db',
  port: Number(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: 5
});

const EXISTING_HSTC_LICENSES = [
  {
    employee_code: 'EMP-DOC-005',
    license_type: 'Chứng chỉ hành nghề Hồi sức Cấp cứu',
    license_number: '007105/BYT-CCHN',
    issuing_authority: 'Bộ Y Tế',
    issue_date: '2020-06-15',
    expiration_date: '2032-06-15'
  },
  {
    employee_code: 'EMP-NUR-003',
    license_type: 'Chứng chỉ hành nghề Điều dưỡng Hồi sức',
    license_number: '017203/BYT-CCHN',
    issuing_authority: 'Bộ Y Tế',
    issue_date: '2018-09-01',
    expiration_date: '2032-09-01'
  },
  {
    employee_code: 'EMP-NUR-004',
    license_type: 'Chứng chỉ hành nghề Điều dưỡng Cấp cứu',
    license_number: '017204/BYT-CCHN',
    issuing_authority: 'Sở Y Tế Hà Nội',
    issue_date: '2021-03-10',
    expiration_date: '2033-03-10'
  }
];

const NEW_CLINICAL_STAFF = [
  // ==================== KHOA HỒI SỨC TÍCH CỰC (DEP-HSTC) ====================
  {
    employee_code: 'EMP-DOC-011',
    first_name: 'Quốc Bảo',
    last_name: 'Trần',
    email: 'dr.bao.hstc@hospital.org',
    phone: '0912110011',
    gender: 'MALE',
    dob: '1984-04-12',
    department_code: 'DEP-HSTC',
    role: 'DOCTOR',
    specialty: 'Hồi Sức Cấp Cứu',
    hire_date: '2018-04-01',
    username: 'dr.bao',
    hourly_rate: 135000,
    tax_tier: 'Bậc 3 - Bác sĩ',
    license: {
      license_type: 'Chứng chỉ hành nghề Hồi sức Cấp cứu',
      license_number: '008011/BYT-CCHN',
      issuing_authority: 'Bộ Y Tế',
      issue_date: '2016-05-10',
      expiration_date: '2033-05-10'
    }
  },
  {
    employee_code: 'EMP-DOC-012',
    first_name: 'Minh Đức',
    last_name: 'Hoàng',
    email: 'dr.duc.hstc@hospital.org',
    phone: '0912110012',
    gender: 'MALE',
    dob: '1988-08-22',
    department_code: 'DEP-HSTC',
    role: 'DOCTOR',
    specialty: 'Hồi Sức Tích Cực & Chống Độc',
    hire_date: '2020-09-01',
    username: 'dr.duc',
    hourly_rate: 125000,
    tax_tier: 'Bậc 3 - Bác sĩ',
    license: {
      license_type: 'Chứng chỉ hành nghề Hồi sức Tích cực',
      license_number: '008012/BYT-CCHN',
      issuing_authority: 'Bộ Y Tế',
      issue_date: '2018-11-15',
      expiration_date: '2033-11-15'
    }
  },
  {
    employee_code: 'EMP-DOC-013',
    first_name: 'Thị Thu Hà',
    last_name: 'Đỗ',
    email: 'dr.ha.hstc@hospital.org',
    phone: '0912110013',
    gender: 'FEMALE',
    dob: '1991-02-18',
    department_code: 'DEP-HSTC',
    role: 'DOCTOR',
    specialty: 'Gây Mê Hồi Sức',
    hire_date: '2022-03-15',
    username: 'dr.ha.hstc',
    hourly_rate: 118000,
    tax_tier: 'Bậc 3 - Bác sĩ',
    license: {
      license_type: 'Chứng chỉ hành nghề Gây mê Hồi sức',
      license_number: '008013/BYT-CCHN',
      issuing_authority: 'Bộ Y Tế',
      issue_date: '2020-07-01',
      expiration_date: '2034-07-01'
    }
  },
  {
    employee_code: 'EMP-NUR-008',
    first_name: 'Thị Lan Anh',
    last_name: 'Nguyễn',
    email: 'nurse.lananh.hstc@hospital.org',
    phone: '0912220008',
    gender: 'FEMALE',
    dob: '1990-06-14',
    department_code: 'DEP-HSTC',
    role: 'NURSE',
    specialty: 'Điều Dưỡng Hồi Sức Tích Cực',
    hire_date: '2020-05-01',
    username: 'nurse.lananh',
    hourly_rate: 88000,
    tax_tier: 'Bậc 4 - Điều dưỡng',
    license: {
      license_type: 'Chứng chỉ hành nghề Điều dưỡng Hồi sức',
      license_number: '018008/BYT-CCHN',
      issuing_authority: 'Bộ Y Tế',
      issue_date: '2018-08-20',
      expiration_date: '2033-08-20'
    }
  },
  {
    employee_code: 'EMP-NUR-009',
    first_name: 'Quang Huy',
    last_name: 'Bùi',
    email: 'nurse.huy.hstc@hospital.org',
    phone: '0912220009',
    gender: 'MALE',
    dob: '1993-10-05',
    department_code: 'DEP-HSTC',
    role: 'NURSE',
    specialty: 'Điều Dưỡng Hồi Sức & Thở Máy',
    hire_date: '2021-11-01',
    username: 'nurse.huy',
    hourly_rate: 85000,
    tax_tier: 'Bậc 4 - Điều dưỡng',
    license: {
      license_type: 'Chứng chỉ hành nghề Điều dưỡng Hồi sức',
      license_number: '018009/BYT-CCHN',
      issuing_authority: 'Sở Y Tế Hà Nội',
      issue_date: '2019-12-01',
      expiration_date: '2034-12-01'
    }
  },
  {
    employee_code: 'EMP-TECH-003',
    first_name: 'Văn Dũng',
    last_name: 'Phan',
    email: 'tech.dung.hstc@hospital.org',
    phone: '0912330003',
    gender: 'MALE',
    dob: '1992-07-19',
    department_code: 'DEP-HSTC',
    role: 'TECHNICIAN',
    specialty: 'Kỹ Thuật Y Sinh & Thở Máy ICU',
    hire_date: '2021-06-01',
    username: 'tech.dung',
    hourly_rate: 82000,
    tax_tier: 'Bậc 5 - Kỹ thuật viên',
    license: {
      license_type: 'Chứng chỉ hành nghề Kỹ thuật Y học',
      license_number: '028003/BYT-CCHN',
      issuing_authority: 'Bộ Y Tế',
      issue_date: '2019-06-01',
      expiration_date: '2033-06-01'
    }
  },

  // ==================== KHOA KHÁM BỆNH & CẤP CỨU BAN ĐẦU (DEP-KHB) ====================
  {
    employee_code: 'EMP-DOC-014',
    first_name: 'Thành Nam',
    last_name: 'Võ',
    email: 'dr.nam.khb@hospital.org',
    phone: '0913110014',
    gender: 'MALE',
    dob: '1985-09-25',
    department_code: 'DEP-KHB',
    role: 'DOCTOR',
    specialty: 'Cấp Cứu Ban Đầu & Nội Đa Khoa',
    hire_date: '2019-05-10',
    username: 'dr.nam',
    hourly_rate: 128000,
    tax_tier: 'Bậc 3 - Bác sĩ',
    license: {
      license_type: 'Chứng chỉ hành nghề Khám bệnh, Chữa bệnh',
      license_number: '008014/BYT-CCHN',
      issuing_authority: 'Bộ Y Tế',
      issue_date: '2017-04-15',
      expiration_date: '2033-04-15'
    }
  },
  {
    employee_code: 'EMP-DOC-015',
    first_name: 'Ngọc Trâm',
    last_name: 'Lý',
    email: 'dr.tram.khb@hospital.org',
    phone: '0913110015',
    gender: 'FEMALE',
    dob: '1992-01-11',
    department_code: 'DEP-KHB',
    role: 'DOCTOR',
    specialty: 'Khám Bệnh & Sàng Lọc Cấp Cứu',
    hire_date: '2022-07-01',
    username: 'dr.tram',
    hourly_rate: 115000,
    tax_tier: 'Bậc 3 - Bác sĩ',
    license: {
      license_type: 'Chứng chỉ hành nghề Khám bệnh, Chữa bệnh',
      license_number: '008015/BYT-CCHN',
      issuing_authority: 'Sở Y Tế Hà Nội',
      issue_date: '2020-09-20',
      expiration_date: '2034-09-20'
    }
  },
  {
    employee_code: 'EMP-NUR-010',
    first_name: 'Thị Kim Oanh',
    last_name: 'Trịnh',
    email: 'nurse.oanh.khb@hospital.org',
    phone: '0913220010',
    gender: 'FEMALE',
    dob: '1989-12-03',
    department_code: 'DEP-KHB',
    role: 'NURSE',
    specialty: 'Điều Dưỡng Phân Luồng Cấp Cứu',
    hire_date: '2019-10-01',
    username: 'nurse.oanh',
    hourly_rate: 88000,
    tax_tier: 'Bậc 4 - Điều dưỡng',
    license: {
      license_type: 'Chứng chỉ hành nghề Điều dưỡng Đa khoa',
      license_number: '018010/BYT-CCHN',
      issuing_authority: 'Bộ Y Tế',
      issue_date: '2017-10-12',
      expiration_date: '2033-10-12'
    }
  },
  {
    employee_code: 'EMP-NUR-011',
    first_name: 'Minh Tuấn',
    last_name: 'Hồ',
    email: 'nurse.tuan.khb@hospital.org',
    phone: '0913220011',
    gender: 'MALE',
    dob: '1993-05-16',
    department_code: 'DEP-KHB',
    role: 'NURSE',
    specialty: 'Điều Dưỡng Khám Bệnh Ngoại Trú',
    hire_date: '2021-03-15',
    username: 'nurse.tuan',
    hourly_rate: 84000,
    tax_tier: 'Bậc 4 - Điều dưỡng',
    license: {
      license_type: 'Chứng chỉ hành nghề Điều dưỡng Đa khoa',
      license_number: '018011/BYT-CCHN',
      issuing_authority: 'Sở Y Tế Hà Nội',
      issue_date: '2019-05-01',
      expiration_date: '2033-05-01'
    }
  },
  {
    employee_code: 'EMP-NUR-012',
    first_name: 'Thị Thanh Ngân',
    last_name: 'Ngô',
    email: 'nurse.ngan.khb@hospital.org',
    phone: '0913220012',
    gender: 'FEMALE',
    dob: '1995-08-29',
    department_code: 'DEP-KHB',
    role: 'NURSE',
    specialty: 'Điều Dưỡng Thủ Thuật Cấp Cứu',
    hire_date: '2023-02-01',
    username: 'nurse.ngan',
    hourly_rate: 80000,
    tax_tier: 'Bậc 4 - Điều dưỡng',
    license: {
      license_type: 'Chứng chỉ hành nghề Điều dưỡng Đa khoa',
      license_number: '018012/BYT-CCHN',
      issuing_authority: 'Sở Y Tế Hà Nội',
      issue_date: '2021-08-15',
      expiration_date: '2034-08-15'
    }
  }
];

const TODAY_ON_CALL_ROSTER = [
  { staff_id: 'EMP-DOC-011', department_code: 'DEP-HSTC', tier: 'CLINICAL' },
  { staff_id: 'EMP-NUR-008', department_code: 'DEP-HSTC', tier: 'CLINICAL' },
  { staff_id: 'EMP-DOC-014', department_code: 'DEP-KHB', tier: 'CLINICAL' },
  { staff_id: 'EMP-NUR-010', department_code: 'DEP-KHB', tier: 'CLINICAL' }
];

// Target monthly hours for current month (deterministic 8h blocks -> realistic T1/T2/T4 demo)
const MONTHLY_HOURS_TARGETS = [
  // DEP-HSTC
  { staff_id: 'EMP-DOC-011', hours: 88 },
  { staff_id: 'EMP-DOC-012', hours: 112 },
  { staff_id: 'EMP-DOC-005', hours: 144 },
  { staff_id: 'EMP-DOC-013', hours: 208 }, // >200h OT cap -> T4 + Vượt trần 200h
  { staff_id: 'EMP-NUR-008', hours: 96 },
  { staff_id: 'EMP-NUR-009', hours: 128 },
  { staff_id: 'EMP-NUR-003', hours: 152 },
  // DEP-KHB
  { staff_id: 'EMP-DOC-014', hours: 96 },
  { staff_id: 'EMP-DOC-015', hours: 208 }, // >200h OT cap -> T4 + Vượt trần 200h
  { staff_id: 'EMP-NUR-010', hours: 88 },
  { staff_id: 'EMP-NUR-011', hours: 120 },
  { staff_id: 'EMP-NUR-012', hours: 152 }
];

const CLINICAL_DEGREES_SEED = [
  // DEP-HSTC
  { staff_id: 'EMP-DOC-011', level: 'SPECIALIST_2', name: 'Bác sĩ Chuyên khoa II - Hồi sức Cấp cứu', school: 'Đại học Y Hà Nội', year: 2017 },
  { staff_id: 'EMP-DOC-012', level: 'SPECIALIST_1', name: 'Bác sĩ Chuyên khoa I - Hồi sức Tích cực', school: 'Đại học Y Dược TP.HCM', year: 2019 },
  { staff_id: 'EMP-DOC-005', level: 'MASTER', name: 'Thạc sĩ Y học - Hồi sức Cấp cứu', school: 'Đại học Y Hà Nội', year: 2022 },
  { staff_id: 'EMP-DOC-013', level: 'BACHELOR', name: 'Bác sĩ Đa khoa - Định hướng Gây mê Hồi sức', school: 'Đại học Y Dược Huế', year: 2020 },
  { staff_id: 'EMP-NUR-003', level: 'SPECIALIST_1', name: 'Chuyên khoa I - Điều dưỡng Hồi sức', school: 'Đại học Điều dưỡng Nam Định', year: 2021 },
  { staff_id: 'EMP-NUR-004', level: 'BACHELOR', name: 'Cử nhân Điều dưỡng Cấp cứu', school: 'Đại học Y Hà Nội', year: 2020 },
  { staff_id: 'EMP-NUR-008', level: 'BACHELOR', name: 'Cử nhân Điều dưỡng Hồi sức Tích cực', school: 'Đại học Điều dưỡng Nam Định', year: 2018 },
  { staff_id: 'EMP-NUR-009', level: 'BACHELOR', name: 'Cử nhân Điều dưỡng Đa khoa', school: 'Đại học Y Dược Hải Phòng', year: 2019 },
  { staff_id: 'EMP-TECH-003', level: 'BACHELOR', name: 'Cử nhân Kỹ thuật Y sinh', school: 'Đại học Bách Khoa Hà Nội', year: 2019 },
  // DEP-KHB
  { staff_id: 'EMP-DOC-014', level: 'SPECIALIST_1', name: 'Bác sĩ Chuyên khoa I - Cấp cứu & Nội khoa', school: 'Đại học Y Hà Nội', year: 2018 },
  { staff_id: 'EMP-DOC-015', level: 'BACHELOR', name: 'Bác sĩ Đa khoa', school: 'Đại học Y Dược TP.HCM', year: 2020 },
  { staff_id: 'EMP-NUR-010', level: 'SPECIALIST_1', name: 'Chuyên khoa I - Điều dưỡng Cấp cứu', school: 'Đại học Điều dưỡng Nam Định', year: 2020 },
  { staff_id: 'EMP-NUR-011', level: 'BACHELOR', name: 'Cử nhân Điều dưỡng Đa khoa', school: 'Đại học Y Hà Nội', year: 2019 },
  { staff_id: 'EMP-NUR-012', level: 'BACHELOR', name: 'Cử nhân Điều dưỡng Đa khoa', school: 'Đại học Y Dược Huế', year: 2021 }
];

async function run() {
  const conn = await pool.getConnection();
  const todayStr = new Date().toISOString().slice(0, 10);
  const ymPrefix = todayStr.slice(0, 7);
  const defaultPwd = process.env.SEED_DEFAULT_PASSWORD || 'password123';
  const passwordHash = await bcrypt.hash(defaultPwd, 10);

  try {
    await conn.beginTransaction();

    // 1. Backfill VERIFIED licenses for existing DEP-HSTC staff missing CCHN
    for (const lic of EXISTING_HSTC_LICENSES) {
      const [empRows] = await conn.query(
        'SELECT id FROM Employees WHERE employee_code = ?',
        [lic.employee_code]
      );
      if (empRows.length === 0) continue;
      const empId = empRows[0].id;
      const [existingLic] = await conn.query(
        'SELECT id FROM Medical_Licenses WHERE employee_id = ?',
        [empId]
      );
      if (existingLic.length === 0) {
        await conn.query(
          `INSERT INTO Medical_Licenses (employee_id, license_type, license_number, issuing_authority, issue_date, expiration_date, verification_status)
           VALUES (?, ?, ?, ?, ?, ?, 'VERIFIED')`,
          [empId, lic.license_type, lic.license_number, lic.issuing_authority, lic.issue_date, lic.expiration_date]
        );
      } else {
        await conn.query(
          `UPDATE Medical_Licenses SET verification_status = 'VERIFIED', expiration_date = ? WHERE id = ?`,
          [lic.expiration_date, existingLic[0].id]
        );
      }
    }

    // 2. Upsert 11 new clinical staff across DEP-HSTC & DEP-KHB
    for (const s of NEW_CLINICAL_STAFF) {
      await conn.query(
        `INSERT INTO Employees (
           employee_code, first_name, last_name, email, phone, gender, dob,
           department_code, role, specialty, hire_date, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
         ON DUPLICATE KEY UPDATE
           first_name = VALUES(first_name),
           last_name = VALUES(last_name),
           phone = VALUES(phone),
           department_code = VALUES(department_code),
           role = VALUES(role),
           specialty = VALUES(specialty),
           hire_date = VALUES(hire_date),
           status = 'ACTIVE'`,
        [
          s.employee_code, s.first_name, s.last_name, s.email, s.phone,
          s.gender, s.dob, s.department_code, s.role, s.specialty, s.hire_date
        ]
      );

      const [empRow] = await conn.query(
        'SELECT id FROM Employees WHERE employee_code = ?',
        [s.employee_code]
      );
      const empId = empRow[0].id;

      // Account
      const [accRow] = await conn.query(
        'SELECT id FROM Accounts WHERE username = ? OR employee_id = ?',
        [s.username, empId]
      );
      if (accRow.length === 0) {
        await conn.query(
          `INSERT INTO Accounts (id, employee_id, username, role_code, password_hash, is_locked)
           VALUES (?, ?, ?, ?, ?, FALSE)`,
          [randomUUID(), empId, s.username, s.role, passwordHash]
        );
      }

      // Pay_Rates
      await conn.query(
        `INSERT INTO Pay_Rates (staff_id, base_hourly_rate, tax_tier, last_salary_increment_date)
         VALUES (?, ?, ?, '2026-01-01')
         ON DUPLICATE KEY UPDATE base_hourly_rate = VALUES(base_hourly_rate), tax_tier = VALUES(tax_tier)`,
        [s.employee_code, s.hourly_rate, s.tax_tier]
      );

      // Medical_Licenses (VERIFIED)
      const [licRow] = await conn.query(
        'SELECT id FROM Medical_Licenses WHERE employee_id = ?',
        [empId]
      );
      if (licRow.length === 0) {
        await conn.query(
          `INSERT INTO Medical_Licenses (employee_id, license_type, license_number, issuing_authority, issue_date, expiration_date, verification_status)
           VALUES (?, ?, ?, ?, ?, ?, 'VERIFIED')`,
          [
            empId,
            s.license.license_type,
            s.license.license_number,
            s.license.issuing_authority,
            s.license.issue_date,
            s.license.expiration_date
          ]
        );
      }

      // Leave_Balances (2026)
      for (const lt of [
        { type: 'ANNUAL', total: 12.0, used: 2.0 },
        { type: 'SICK', total: 30.0, used: 0.0 },
        { type: 'UNPAID', total: 10.0, used: 0.0 }
      ]) {
        const [lbRows] = await conn.query(
          'SELECT id FROM Leave_Balances WHERE staff_id = ? AND accrual_year = 2026 AND leave_type = ?',
          [s.employee_code, lt.type]
        );
        if (lbRows.length === 0) {
          await conn.query(
            `INSERT INTO Leave_Balances (id, staff_id, accrual_year, leave_type, total_days, used_days)
             VALUES (?, ?, 2026, ?, ?, ?)`,
            [randomUUID(), s.employee_code, lt.type, lt.total, lt.used]
          );
        }
      }
    }

    // 3. Seed Today's ON_CALL Shifts (T1 - Thường trú)
    for (const oc of TODAY_ON_CALL_ROSTER) {
      const shiftId = `oc-surge-${todayStr}-${oc.staff_id.toLowerCase()}`;
      await conn.query(
        `INSERT INTO Shifts (id, staff_id, department_code, start_time, end_time, shift_type, on_call_tier, status, requires_handover)
         VALUES (?, ?, ?, ?, ?, 'ON_CALL', ?, 'ON_CALL', 0)
         ON DUPLICATE KEY UPDATE status = 'ON_CALL', shift_type = 'ON_CALL', on_call_tier = VALUES(on_call_tier)`,
        [
          shiftId,
          oc.staff_id,
          oc.department_code,
          `${todayStr} 07:00:00`,
          `${todayStr} 19:00:00`,
          oc.tier
        ]
      );
    }

    // 4. Seed Current-Month Attendances (Idempotent deterministic IDs for varied workloads & >200h demo)
    for (const target of MONTHLY_HOURS_TARGETS) {
      const blocks = Math.floor(target.hours / 8); // 8h per block
      for (let i = 1; i <= blocks; i += 1) {
        const dayNum = Math.min(26, i);
        const dayStr = String(dayNum).padStart(2, '0');
        const attId = `att-sd-${ymPrefix}-${target.staff_id.toLowerCase()}-${String(i).padStart(2, '0')}`;
        const inTime = `${ymPrefix}-${dayStr} 07:00:00`;
        const outTime = `${ymPrefix}-${dayStr} 15:00:00`;
        await conn.query(
          `INSERT INTO Attendances (id, shift_id, staff_id, clock_in_time, clock_out_time, clock_in_method, attendance_status)
           VALUES (?, NULL, ?, ?, ?, 'KIOSK_TERMINAL', 'PRESENT')
           ON DUPLICATE KEY UPDATE clock_in_time = VALUES(clock_in_time), clock_out_time = VALUES(clock_out_time)`,
          [attId, target.staff_id, inTime, outTime]
        );
      }
    }

    // 5. Seed Clinical Academic_Degrees (BS.CKII., BS.CKI., ThS.BS., ĐD.CKI., CN.ĐD., CN.KTV.)
    for (const deg of CLINICAL_DEGREES_SEED) {
      const degId = `deg-surge-${deg.staff_id.toLowerCase()}`;
      await conn.query(
        `INSERT INTO Academic_Degrees (id, staff_id, degree_level, degree_name, institution_name, graduation_year, classification, degree_number)
         VALUES (?, ?, ?, ?, ?, ?, 'Giỏi', ?)
         ON DUPLICATE KEY UPDATE degree_level = VALUES(degree_level), degree_name = VALUES(degree_name)`,
        [degId, deg.staff_id, deg.level, deg.name, deg.school, deg.year, `BYT-${deg.year}-${deg.staff_id.slice(-3)}`]
      );
    }

    await conn.commit();
    console.log(`[Seed Surge] Successfully seeded DEP-HSTC & DEP-KHB on ${DB_HOST}/hrm_db (date=${todayStr}).`);
  } catch (err) {
    await conn.rollback();
    console.error('[Seed Surge] Failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

run();
