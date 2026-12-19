-- Additive, repeatable schema for the existing HRMS workflows.
-- Existing tables (Employees, Employment_Contracts, Medical_Licenses, Leave_Requests,
-- Shifts, Attendances, Monthly_KPIs, Payroll_Runs, Pay_Slips, Audit_Logs) remain canonical.

CREATE TABLE IF NOT EXISTS `HR_Rule_Sets` (
  `id` VARCHAR(36) NOT NULL,
  `domain` VARCHAR(32) NOT NULL,
  `version_no` INT UNSIGNED NOT NULL,
  `status` ENUM('DRAFT','PENDING_APPROVAL','APPROVED','RETIRED') NOT NULL DEFAULT 'DRAFT',
  `effective_from` DATE NOT NULL,
  `effective_to` DATE NULL,
  `rules_json` JSON NOT NULL,
  `created_by` VARCHAR(50) NOT NULL,
  `approved_by` VARCHAR(50) NULL,
  `approved_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_hr_rules_domain_version` (`domain`,`version_no`),
  KEY `idx_hr_rules_effective` (`domain`,`status`,`effective_from`,`effective_to`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS `Payroll_Reconciliation_Batches` (
  `id` VARCHAR(36) NOT NULL,
  `period_start` DATE NOT NULL,
  `period_end` DATE NOT NULL,
  `forecast_run_id` VARCHAR(36) NOT NULL,
  `source_fingerprint` CHAR(64) NOT NULL,
  `status` ENUM('ACCOUNTING_REVIEW','EMPLOYEE_CONFIRMATION','READY_FOR_HR','RUN_CREATED','CANCELLED') NOT NULL DEFAULT 'ACCOUNTING_REVIEW',
  `accountant_id` VARCHAR(50) NOT NULL,
  `created_payroll_run_id` VARCHAR(36) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_payroll_reconciliation_source` (`period_start`,`period_end`,`source_fingerprint`),
  UNIQUE KEY `uk_payroll_reconciliation_run` (`created_payroll_run_id`),
  KEY `idx_payroll_reconciliation_status` (`status`,`period_start`,`period_end`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Payroll_Reconciliation_Rows` (
  `id` VARCHAR(36) NOT NULL,
  `batch_id` VARCHAR(36) NOT NULL,
  `staff_id` VARCHAR(50) NOT NULL,
  `accounting_values` JSON NOT NULL,
  `forecast_values` JSON NOT NULL,
  `differences` JSON NOT NULL,
  `status` ENUM('ACCOUNTING_REVIEW','EMPLOYEE_CONFIRMATION','CONFIRMED','DISPUTED') NOT NULL DEFAULT 'ACCOUNTING_REVIEW',
  `accountant_resolution` TEXT NULL,
  `employee_note` TEXT NULL,
  `confirmed_by` VARCHAR(50) NULL,
  `confirmed_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_payroll_reconciliation_batch_staff` (`batch_id`,`staff_id`),
  KEY `idx_payroll_reconciliation_row_status` (`batch_id`,`status`),
  CONSTRAINT `fk_payroll_reconciliation_rows_batch` FOREIGN KEY (`batch_id`) REFERENCES `Payroll_Reconciliation_Batches` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Shift_Coverage_Cases` (
  `id` VARCHAR(36) NOT NULL,
  `leave_request_id` VARCHAR(36) NOT NULL,
  `shift_id` VARCHAR(36) NOT NULL,
  `department_code` VARCHAR(50) NOT NULL,
  `status` ENUM('OPEN','CANDIDATES_PROPOSED','COVERED','EXCEPTION_APPROVED') NOT NULL DEFAULT 'OPEN',
  `replacement_shift_id` VARCHAR(36) NULL,
  `assigned_by` VARCHAR(50) NULL,
  `notes` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_shift_coverage_leave_shift` (`leave_request_id`,`shift_id`),
  KEY `idx_shift_coverage_dept_status` (`department_code`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `License_Renewal_Requests` (
  `id` VARCHAR(36) NOT NULL,
  `license_id` INT UNSIGNED NOT NULL,
  `status` ENUM('PREPARING','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED') NOT NULL DEFAULT 'PREPARING',
  `submitted_at` DATETIME NULL,
  `reviewed_by` VARCHAR(50) NULL,
  `reviewed_at` DATETIME NULL,
  `new_license_id` INT UNSIGNED NULL,
  `notes` TEXT NULL,
  `created_by` VARCHAR(50) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_license_renewal_license_status` (`license_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Attendance_Device_Registry` (
  `id` VARCHAR(36) NOT NULL,
  `device_code` VARCHAR(100) NOT NULL,
  `display_name` VARCHAR(150) NOT NULL,
  `protocol` VARCHAR(50) NOT NULL DEFAULT 'FILE_IMPORT',
  `department_code` VARCHAR(50) NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `last_seen_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_attendance_device_code` (`device_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Attendance_Device_Events` (
  `id` VARCHAR(36) NOT NULL,
  `device_id` VARCHAR(36) NOT NULL,
  `external_event_id` VARCHAR(150) NOT NULL,
  `staff_id` VARCHAR(50) NOT NULL,
  `event_time` DATETIME NOT NULL,
  `event_type` ENUM('CLOCK_IN','CLOCK_OUT','UNKNOWN') NOT NULL DEFAULT 'UNKNOWN',
  `raw_payload` JSON NULL,
  `attendance_id` VARCHAR(36) NULL,
  `processing_status` ENUM('RECEIVED','PROCESSING','MATCHED','REVIEW_REQUIRED','REJECTED') NOT NULL DEFAULT 'RECEIVED',
  `processing_started_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_attendance_device_event` (`device_id`,`external_event_id`),
  KEY `idx_att_device_event_staff_time` (`staff_id`,`event_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `KPI_Reviews` (
  `id` VARCHAR(36) NOT NULL,
  `kpi_id` VARCHAR(36) NOT NULL,
  `staff_id` VARCHAR(50) NOT NULL,
  `status` ENUM('OPEN','UNDER_REVIEW','ACCEPTED','REJECTED') NOT NULL DEFAULT 'OPEN',
  `employee_statement` TEXT NOT NULL,
  `evidence_json` JSON NULL,
  `reviewer_id` VARCHAR(50) NULL,
  `reviewer_response` TEXT NULL,
  `reviewed_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_kpi_reviews_staff_status` (`staff_id`,`status`),
  KEY `idx_kpi_reviews_kpi` (`kpi_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Leave_Balance_Ledger` (
  `id` VARCHAR(36) NOT NULL,
  `staff_id` VARCHAR(50) NOT NULL,
  `leave_request_id` VARCHAR(36) NULL,
  `accrual_year` INT NOT NULL,
  `leave_type` VARCHAR(40) NOT NULL,
  `entry_type` ENUM('ACCRUAL','HOLD','RELEASE','USED','ADJUSTMENT') NOT NULL,
  `days_delta` DECIMAL(6,2) NOT NULL,
  `actor_id` VARCHAR(50) NULL,
  `notes` VARCHAR(500) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_leave_ledger_staff_year` (`staff_id`,`accrual_year`,`leave_type`,`created_at`),
  KEY `idx_leave_ledger_request` (`leave_request_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Recognition_Nominations` (
  `id` VARCHAR(36) NOT NULL,
  `staff_id` VARCHAR(50) NOT NULL,
  `record_type` ENUM('COMMENDATION','DISCIPLINE') NOT NULL,
  `award_cycle` ENUM('MONTHLY','YEARLY') NOT NULL,
  `period_start` DATE NOT NULL,
  `period_end` DATE NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `nomination_reason` TEXT NOT NULL,
  `criteria_json` JSON NOT NULL,
  `evidence_url` VARCHAR(500) NULL,
  `status` ENUM('SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED') NOT NULL DEFAULT 'SUBMITTED',
  `nominated_by` VARCHAR(50) NOT NULL,
  `reviewed_by` VARCHAR(50) NULL,
  `reviewer_notes` TEXT NULL,
  `approved_record_id` VARCHAR(36) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_recognition_nomination_period` (`staff_id`,`record_type`,`award_cycle`,`period_start`),
  UNIQUE KEY `uk_recognition_approved_record` (`approved_record_id`),
  KEY `idx_recognition_status_period` (`status`,`award_cycle`,`period_start`),
  KEY `idx_recognition_staff_period` (`staff_id`,`period_start`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
