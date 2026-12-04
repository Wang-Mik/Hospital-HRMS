-- ============================================================================
-- Migration: 2026-12-04 Advisor Feedback Upgrades
-- Target: MySQL 8.0 & TiDB Cloud-compatible hrm_db
-- Note: Executed safely & idempotently by backend/src/database/migrate.js via
--       information_schema column/index checks (no Roster_Drafts DB tables).
-- ============================================================================

-- 1. Extend Employees.role, Shift_Handovers, Monthly_KPIs & Shifts ENUMs (preserve utf8mb4_unicode_ci collation for TiDB)
ALTER TABLE `Employees`
  MODIFY COLUMN `role` ENUM(
    'SUPER_ADMIN',
    'HOSPITAL_DIRECTOR',
    'VICE_DIRECTOR',
    'HEAD_OF_GENERAL_PLANNING',
    'HEAD_OF_NURSING',
    'HEAD_OF_HR',
    'HR_MANAGER',
    'HR_STAFF',
    'ACCOUNTANT',
    'DEPARTMENT_HEAD',
    'DOCTOR',
    'CHIEF_NURSE',
    'NURSE',
    'ADMIN_STAFF',
    'IT_ADMIN',
    'TECHNICIAN',
    'STAFF'
  ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'STAFF';

ALTER TABLE `Shift_Handovers`
  MODIFY COLUMN `status` ENUM('DRAFT', 'PENDING_SIGNATURE', 'COMPLETED', 'CANCELLED') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'COMPLETED';

ALTER TABLE `Monthly_KPIs`
  MODIFY COLUMN `status` ENUM('DRAFT', 'SUBMITTED', 'APPROVED', 'REVIEW_STALE') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'APPROVED';

ALTER TABLE `Shifts`
  MODIFY COLUMN `status` ENUM(
    'SCHEDULED',
    'PENDING_APPROVAL',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
    'SWAPPED',
    'ON_CALL',
    'EMERGENCY_ACTIVE',
    'RESTING_POST_NIGHT'
  ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'SCHEDULED';

-- 2. Backfill attendance_cutoff_at on existing Payroll_Runs when NULL
UPDATE `Payroll_Runs`
SET `attendance_cutoff_at` = TIMESTAMP(`end_date`, '23:59:59')
WHERE `attendance_cutoff_at` IS NULL;

-- 3. Backfill settled_run_id & overtime_settled_run_id for already-settled / PAID runs
UPDATE `Attendances` a
INNER JOIN `Pay_Slips` ps ON ps.staff_id = a.staff_id AND ps.status IN ('CALCULATED', 'PAID')
INNER JOIN `Payroll_Runs` pr ON pr.id = ps.run_id AND pr.status IN ('PROCESSING', 'APPROVED', 'COMPLETED')
SET
  a.settled_run_id = COALESCE(a.settled_run_id, pr.id),
  a.overtime_settled_run_id = CASE
    WHEN a.overtime_settled_run_id IS NOT NULL THEN a.overtime_settled_run_id
    WHEN a.overtime_minutes > 0
      AND a.overrun_approval_status IN ('AUTO_APPROVED', 'APPROVED')
      AND COALESCE(a.overrun_approved_at, a.clock_out_time) <= COALESCE(pr.attendance_cutoff_at, TIMESTAMP(pr.end_date, '23:59:59'))
    THEN pr.id
    ELSE NULL
  END
WHERE a.clock_out_time IS NOT NULL
  AND a.clock_out_time >= TIMESTAMP(pr.start_date, '00:00:00')
  AND a.clock_out_time <= COALESCE(pr.attendance_cutoff_at, TIMESTAMP(pr.end_date, '23:59:59'));
