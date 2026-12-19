-- Seed defaults for Hospital Dynamic Policy Configs, KPI Weights, Seniority Tiers,
-- Surge Playbooks, Department Staffing Presets, and Simulated Attendance Devices.

INSERT IGNORE INTO `Hospital_Policy_Configs` (
  `id`, `standard_monthly_hours`, `default_base_hourly_rate`,
  `night_shift_multiplier`, `overtime_multiplier`, `social_insurance_rate`,
  `personal_tax_deduction`, `tax_rate`,
  `default_on_call_allowance`, `default_surge_allowance`, `default_surgery_allowance`,
  `kpi_bonus_grade_a`, `kpi_bonus_grade_b`, `kpi_bonus_grade_c`, `kpi_bonus_grade_d`,
  `late_threshold_minutes`, `early_leave_threshold_minutes`,
  `auto_approve_overrun_minutes`, `irregular_overrun_minutes`, `shift_match_window_hours`,
  `annual_ot_ceiling_hours`, `default_annual_leave_days`, `seniority_leave_step_years`,
  `license_expiry_warning_days`, `contract_expiry_warning_days`,
  `shift_templates_json`, `qd73_allowance_json`, `updated_by`
) VALUES (
  1, 176.00, 100000.00,
  0.300, 1.500, 0.1050,
  11000000.00, 0.1000,
  200000.00, 200000.00, 0.00,
  2000000.00, 1000000.00, 0.00, 0.00,
  15, 15,
  30, 360, 3,
  200, 12.0, 5,
  60, 30,
  '{"3CA_4KIP":[{"key":"CA1","shift_type":"MORNING","start":"07:00:00","end":"14:00:00","overnight":false,"hours":7},{"key":"CA2","shift_type":"AFTERNOON","start":"14:00:00","end":"21:00:00","overnight":false,"hours":7},{"key":"CA3","shift_type":"NIGHT","start":"21:00:00","end":"07:00:00","overnight":true,"hours":10}],"2CA_3KIP":[{"key":"DAY_10H","shift_type":"MORNING","start":"07:00:00","end":"17:00:00","overnight":false,"hours":10},{"key":"NIGHT_14H","shift_type":"NIGHT","start":"17:00:00","end":"07:00:00","overnight":true,"hours":14}],"HYBRID_OFFICE_NIGHT":{"DAY_OFFICE":{"start":"07:30:00","end":"16:30:00","hours":8},"NIGHT_1630_0730":{"start":"16:30:00","end":"07:30:00","hours":15},"NIGHT_21_07":{"start":"21:00:00","end":"07:00:00","hours":10},"ON_CALL_24H":{"start":"07:30:00","end":"07:30:00","hours":24}}}',
  '{"CODE_RED":{"DOCTOR":450000,"NURSE":300000,"TECHNICIAN":250000},"LEVEL_2_DISASTER":{"DOCTOR":350000,"NURSE":240000,"TECHNICIAN":200000},"LEVEL_2_SURGE":{"DOCTOR":350000,"NURSE":240000,"TECHNICIAN":200000},"LEVEL_1_SURGE":{"DOCTOR":250000,"NURSE":180000,"TECHNICIAN":150000}}',
  'SYSTEM_SEED'
);

INSERT IGNORE INTO `KPI_Configs` (
  `id`, `department_code`, `role_code`,
  `weight_discipline`, `weight_task_completion`, `weight_work_quality`,
  `weight_communication`, `weight_competence`, `weight_innovation`,
  `target_shifts`, `target_hours`, `grade_a_min`, `grade_b_min`, `grade_c_min`,
  `bonus_a_vnd`, `bonus_b_vnd`, `bonus_c_vnd`, `bonus_d_vnd`, `is_active`
) VALUES
  ('kpi-cfg-all-doc', 'ALL', 'DOCTOR', 15.00, 20.00, 25.00, 15.00, 15.00, 10.00, 20, 160.0, 90.00, 80.00, 70.00, 2000000.00, 1000000.00, 0.00, 0.00, TRUE),
  ('kpi-cfg-all-nur', 'ALL', 'NURSE', 20.00, 15.00, 20.00, 25.00, 10.00, 10.00, 20, 160.0, 90.00, 80.00, 70.00, 2000000.00, 1000000.00, 0.00, 0.00, TRUE),
  ('kpi-cfg-all-tech', 'ALL', 'TECHNICIAN', 20.00, 25.00, 25.00, 10.00, 15.00, 5.00, 20, 160.0, 90.00, 80.00, 70.00, 2000000.00, 1000000.00, 0.00, 0.00, TRUE),
  ('kpi-cfg-all-staff', 'ALL', 'STAFF', 25.00, 30.00, 15.00, 15.00, 10.00, 5.00, 20, 160.0, 90.00, 80.00, 70.00, 2000000.00, 1000000.00, 0.00, 0.00, TRUE);

INSERT IGNORE INTO `Seniority_Tiers` (
  `id`, `tier_name`, `min_years`, `max_years`, `hourly_rate_multiplier`, `monthly_seniority_allowance`, `extra_leave_days`, `is_active`
) VALUES
  ('sen-tier-1', 'Mới nhận công tác (0 - dưới 3 năm)', 0.0, 3.0, 1.000, 0.00, 0.0, TRUE),
  ('sen-tier-2', 'Thâm niên bậc 1 (3 - dưới 5 năm)', 3.0, 5.0, 1.050, 500000.00, 0.0, TRUE),
  ('sen-tier-3', 'Thâm niên bậc 2 (5 - dưới 10 năm)', 5.0, 10.0, 1.120, 1200000.00, 1.0, TRUE),
  ('sen-tier-4', 'Thâm niên bậc 3 (Từ 10 năm trở lên)', 10.0, NULL, 1.200, 2500000.00, 2.0, TRUE);

INSERT IGNORE INTO `Surge_Playbook_Configs` (
  `playbook_code`, `name`, `alert_level`, `scope`, `sla_minutes`, `min_doctors`, `min_nurses`, `min_technicians`, `default_reason`, `is_active`
) VALUES
  ('SURGE_OVERLOAD', 'Quá tải cấp cứu đột xuất - Mức 1', 'LEVEL_1_SURGE', 'INTERNAL_DEPT', 15, 1, 1, 0, 'Quá tải bệnh nhân cấp cứu đột xuất tại khoa, cần tăng cường kíp trực tức thì.', TRUE),
  ('FILL_GAP_ABSENCE', 'Bù đắp vắng ca đột xuất', 'LEVEL_1_SURGE', 'INTERNAL_DEPT', 20, 1, 0, 0, 'Bù đắp vị trí trực thiếu hụt đột xuất do cán bộ nghỉ ốm / sự cố cá nhân phút chót.', TRUE),
  ('MASS_CASUALTY', 'Tai nạn hàng loạt / Thảm họa - Mức 2', 'LEVEL_2_DISASTER', 'CROSS_DEPT', 15, 2, 3, 1, 'Kích hoạt chi viện liên khoa Mức 2 ứng phó tai nạn hàng loạt / đa chấn thương.', TRUE),
  ('CODE_RED_INTERNAL', 'Báo động Đỏ nội viện (Code Red)', 'CODE_RED', 'HOSPITAL_WIDE', 10, 2, 3, 1, 'BÁO ĐỘNG ĐỎ NỘI VIỆN: Huy động khẩn cấp kíp Hồi sức - Ngoại - Gây mê toàn viện.', TRUE);

INSERT IGNORE INTO `Attendance_Devices` (
  `id`, `device_code`, `device_name`, `location_name`, `department_code`, `clock_method`, `is_active`, `notes`
) VALUES
  ('dev-emerg-01', 'MAY-CC-01', 'Máy Vân Tay Cổng Cấp Cứu', 'Tầng 1 - Sảnh Tiếp Nhận Cấp Cứu', 'DEP-EMERG', 'BIOMETRIC', TRUE, 'Thiết bị mô phỏng đặt tại quầy trực Cấp Cứu'),
  ('dev-hstc-01', 'MAY-HSTC-01', 'Đầu Đọc Thẻ ICU / HSTC', 'Tầng 3 - Khu Hồi Sức Tích Cực', 'DEP-HSTC', 'RFID_CARD', TRUE, 'Thiết bị mô phỏng cửa phòng đệm ICU'),
  ('dev-cdha-01', 'MAY-CDHA-01', 'Kiosk Chấm Công CĐHA', 'Tầng 2 - Khu Chẩn Đoán Hình Ảnh', 'DEP-CDHA', 'KIOSK_TERMINAL', TRUE, 'Thiết bị mô phỏng khu vực X-Quang / CT'),
  ('dev-khb-01', 'MAY-KHB-01', 'Máy Kiosk Sảnh Khám Bệnh', 'Tầng 1 - Khu Khám Bệnh Trung Tâm', 'DEP-KHB', 'KIOSK_TERMINAL', TRUE, 'Thiết bị mô phỏng cổng chính Khu Khám Bệnh'),
  ('dev-hrm-01', 'MAY-TCCB-01', 'Máy Chấm Công Hành Chính', 'Tầng 4 - Khối Văn Phòng & Ban Giám Đốc', 'DEP-TCCB', 'BIOMETRIC', TRUE, 'Thiết bị mô phỏng khối Hành chính');

-- Sync existing department presets safely (preserving any manual edits if already customized beyond default)
UPDATE `Departments` SET `min_doctors_per_shift` = 1, `min_nurses_per_shift` = 2, `min_techs_per_shift` = 0, `default_rotation_model` = '3CA_4KIP'
WHERE `department_code` IN ('DEP-EMERG', 'DEP-ICU', 'DEP-HSTC', 'DEP-CC-HSTC', 'DEP-SURG');

UPDATE `Departments` SET `min_doctors_per_shift` = 1, `min_nurses_per_shift` = 2, `min_techs_per_shift` = 0, `default_rotation_model` = 'HYBRID_OFFICE_NIGHT', `hybrid_night_slot_mode` = 'NIGHT_1630_0730', `weekend_24h_enabled` = TRUE
WHERE `department_code` IN ('DEP-NOI', 'DEP-NGOAI', 'DEP-SANNHI');

UPDATE `Departments` SET `min_doctors_per_shift` = 0, `min_nurses_per_shift` = 0, `min_techs_per_shift` = 1, `default_rotation_model` = 'HYBRID_OFFICE_NIGHT', `hybrid_night_slot_mode` = 'NIGHT_1630_0730', `weekend_24h_enabled` = TRUE
WHERE `department_code` = 'DEP-CDHA';

UPDATE `Departments` SET `min_doctors_per_shift` = 1, `min_nurses_per_shift` = 1, `min_techs_per_shift` = 0, `default_rotation_model` = 'HYBRID_OFFICE_NIGHT', `hybrid_night_slot_mode` = 'NIGHT_21_07', `weekend_24h_enabled` = FALSE
WHERE `department_code` = 'DEP-KHB';

-- Backfill Audit_Logs.module_code for historical records
UPDATE `Audit_Logs`
SET `module_code` = CASE
  WHEN `resource_type` IN ('IAM_ACCOUNT', 'Accounts', 'Roles') THEN 'IAM'
  WHEN `resource_type` IN ('Employees', 'Medical_Licenses', 'Academic_Degrees') THEN 'EMPLOYEES'
  WHEN `resource_type` IN ('Departments') THEN 'DEPARTMENTS'
  WHEN `resource_type` IN ('Shifts', 'Department_Roster_Delegations') THEN 'SHIFTS'
  WHEN `resource_type` IN ('Attendances', 'Attendance_Adjustments') THEN 'ATTENDANCE'
  WHEN `resource_type` IN ('Attendance_Devices') THEN 'ATTENDANCE_DEVICES'
  WHEN `resource_type` IN ('Leave_Requests', 'Leave_Balances') THEN 'LEAVES'
  WHEN `resource_type` IN ('Payroll_Runs', 'Pay_Slips', 'Pay_Rates', 'PaySlip_Disputes') THEN 'PAYROLL'
  WHEN `resource_type` IN ('Monthly_KPIs', 'KPI_Configs') THEN 'KPI'
  WHEN `resource_type` IN ('Employment_Contracts', 'Employee_Insurances', 'Commendations_Disciplines') THEN 'HR_OPERATIONS'
  WHEN `resource_type` IN ('Shift_Handovers', 'Daily_Briefings') THEN 'HANDOVERS'
  WHEN `resource_type` IN ('Daily_Tasks') THEN 'TASKS'
  WHEN `resource_type` IN ('Surge_Dispatches', 'Surge_Playbook_Configs') THEN 'SURGE'
  WHEN `resource_type` IN ('Hospital_Policy_Configs', 'Payroll_Scope_Overrides', 'Seniority_Tiers') THEN 'CONFIG'
  ELSE 'SYSTEM'
END
WHERE `module_code` IS NULL;
