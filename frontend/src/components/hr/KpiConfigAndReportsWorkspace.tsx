import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Sliders, BarChart3, Save, Trash2, Edit3, Users, Building2, AlertTriangle, Award, Cpu } from 'lucide-react';
import { configApi, type KpiConfigRule } from '../../api/configApi';
import { reportApi } from '../../api/reportApi';
import { departmentApi } from '../../api/departmentApi';
import { employeeApi } from '../../api/employeeApi';
import { useTranslation } from '../../i18n/useTranslation';
import { ReportExportToolbar } from '../common/ReportExportToolbar';
import type { ReportColumn } from '../../utils/reportCsv';

const ROLE_OPTIONS = [
  'ALL',
  'DOCTOR',
  'NURSE',
  'TECHNICIAN',
  'DEPARTMENT_HEAD',
  'HR_MANAGER',
  'HR_STAFF',
  'ACCOUNTANT',
  'STAFF'
];

export const KpiDynamicConfigPanel: React.FC = () => {
  const { lang } = useTranslation();
  const isVi = lang === 'vi';
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const { data: kpiConfigs = [], isLoading } = useQuery({
    queryKey: ['kpiConfigs'],
    queryFn: () => configApi.getKpiConfigs()
  });

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll()
  });

  const [form, setForm] = useState<Partial<KpiConfigRule>>({
    department_code: 'ALL',
    role_code: 'ALL',
    weight_discipline: 20,
    weight_task_completion: 25,
    weight_work_quality: 25,
    weight_communication: 10,
    weight_competence: 10,
    weight_innovation: 10,
    target_shifts: 20,
    target_hours: 160,
    grade_a_min: 90,
    grade_b_min: 80,
    grade_c_min: 70,
    bonus_a_vnd: 2000000,
    bonus_b_vnd: 1000000,
    bonus_c_vnd: 0,
    bonus_d_vnd: 0,
    is_active: true
  });

  const totalWeight = useMemo(
    () =>
      Number(form.weight_discipline || 0) +
      Number(form.weight_task_completion || 0) +
      Number(form.weight_work_quality || 0) +
      Number(form.weight_communication || 0) +
      Number(form.weight_competence || 0) +
      Number(form.weight_innovation || 0),
    [form]
  );

  const isSumValid = Math.abs(totalWeight - 100) <= 0.05;

  const saveMutation = useMutation({
    mutationFn: (payload: Partial<KpiConfigRule>) => configApi.upsertKpiConfig(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['kpiConfigs'] });
      queryClient.invalidateQueries({ queryKey: ['systemConfigs'] });
      setFeedback({
        type: 'success',
        msg: isVi ? 'Đã lưu cấu hình trọng số % KPI theo Khoa / Chức vụ.' : 'Saved KPI % configuration.'
      });
    },
    onError: (err: any) => {
      setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => configApi.deleteKpiConfig(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['kpiConfigs'] });
    }
  });

  const exportCols = useMemo<ReportColumn<KpiConfigRule>[]>(
    () => [
      { key: 'department_code', label: isVi ? 'Khoa' : 'Dept' },
      { key: 'role_code', label: isVi ? 'Chức danh' : 'Role' },
      { key: 'weight_discipline', label: '% Kỷ luật' },
      { key: 'weight_task_completion', label: '% Tiến độ công việc' },
      { key: 'weight_work_quality', label: '% Chất lượng chuyên môn' },
      { key: 'weight_communication', label: '% Giao tiếp y đức' },
      { key: 'weight_competence', label: '% Năng lực' },
      { key: 'weight_innovation', label: '% Cải tiến' },
      { key: 'target_shifts', label: isVi ? 'Ca chuẩn' : 'Target Shifts' },
      { key: 'target_hours', label: isVi ? 'Giờ chuẩn' : 'Target Hours' },
      { key: 'grade_a_min', label: 'A >=' },
      { key: 'bonus_a_vnd', label: 'Thưởng A (VND)' }
    ],
    [isVi]
  );

  return (
    <div className="card border shadow-sm">
      <div className="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
            <Sliders size={16} className="text-primary" />
            <span>{isVi ? 'Cấu hình trọng số % KPI, Định mức ca & Mức thưởng theo Khoa / Chức vụ' : 'Dynamic KPI Weights & Targets Config'}</span>
          </h6>
        </div>
        <ReportExportToolbar
          compact
          csvOnly
          filename="cau_hinh_kpi_khoa_chuc_vu"
          title={isVi ? 'Cấu hình trọng số KPI theo Khoa / Chức vụ' : 'KPI Config Report'}
          columns={exportCols}
          rows={kpiConfigs}
        />
      </div>

      <div className="card-body">
        {feedback && (
          <div className={`alert alert-${feedback.type} py-2 small d-flex justify-content-between align-items-center`}>
            <span>{feedback.msg}</span>
            <button type="button" className="btn-close btn-sm" onClick={() => setFeedback(null)} />
          </div>
        )}

        <div className="p-3 rounded border bg-light mb-3">
          <div className="row g-2 mb-2">
            <div className="col-md-3">
              <label className="form-label small fw-semibold">{isVi ? 'Khoa áp dụng' : 'Department'}</label>
              <select
                className="form-select form-select-sm"
                value={form.department_code || 'ALL'}
                onChange={(e) => setForm({ ...form, department_code: e.target.value })}
              >
                <option value="ALL">ALL ({isVi ? 'Mặc định toàn viện' : 'Hospital Default'})</option>
                {departments.map((d) => (
                  <option key={d.department_code} value={d.department_code}>
                    {d.department_code} - {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold">{isVi ? 'Chức danh áp dụng' : 'Role'}</label>
              <select
                className="form-select form-select-sm"
                value={form.role_code || 'ALL'}
                onChange={(e) => setForm({ ...form, role_code: e.target.value })}
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-2">
              <label className="form-label small fw-semibold">{isVi ? 'Ca chuẩn/tháng' : 'Target Shifts'}</label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={form.target_shifts ?? 20}
                onChange={(e) => setForm({ ...form, target_shifts: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small fw-semibold">{isVi ? 'Giờ chuẩn/tháng' : 'Target Hours'}</label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={form.target_hours ?? 160}
                onChange={(e) => setForm({ ...form, target_hours: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2 d-flex align-items-end">
              <span className={`badge w-100 py-2 ${isSumValid ? 'bg-success' : 'bg-danger'}`}>
                {isVi ? 'Tổng trọng số:' : 'Total:'} {totalWeight.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="row g-2 mb-2">
            <div className="col-md-2">
              <label className="form-label small">% {isVi ? 'Kỷ luật' : 'Discipline'}</label>
              <input
                type="number"
                step="0.5"
                className="form-control form-control-sm"
                value={form.weight_discipline ?? 20}
                onChange={(e) => setForm({ ...form, weight_discipline: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small">% {isVi ? 'Công việc' : 'Tasks'}</label>
              <input
                type="number"
                step="0.5"
                className="form-control form-control-sm"
                value={form.weight_task_completion ?? 25}
                onChange={(e) => setForm({ ...form, weight_task_completion: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small">% {isVi ? 'Chất lượng' : 'Quality'}</label>
              <input
                type="number"
                step="0.5"
                className="form-control form-control-sm"
                value={form.weight_work_quality ?? 25}
                onChange={(e) => setForm({ ...form, weight_work_quality: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small">% {isVi ? 'Giao tiếp' : 'Comm.'}</label>
              <input
                type="number"
                step="0.5"
                className="form-control form-control-sm"
                value={form.weight_communication ?? 10}
                onChange={(e) => setForm({ ...form, weight_communication: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small">% {isVi ? 'Năng lực' : 'Competence'}</label>
              <input
                type="number"
                step="0.5"
                className="form-control form-control-sm"
                value={form.weight_competence ?? 10}
                onChange={(e) => setForm({ ...form, weight_competence: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small">% {isVi ? 'Cải tiến' : 'Innovation'}</label>
              <input
                type="number"
                step="0.5"
                className="form-control form-control-sm"
                value={form.weight_innovation ?? 10}
                onChange={(e) => setForm({ ...form, weight_innovation: Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="row g-2 align-items-end">
            <div className="col-md-2">
              <label className="form-label small">{isVi ? 'Ngưỡng Hạng A' : 'Grade A Min'}</label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={form.grade_a_min ?? 90}
                onChange={(e) => setForm({ ...form, grade_a_min: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small">{isVi ? 'Ngưỡng Hạng B' : 'Grade B Min'}</label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={form.grade_b_min ?? 80}
                onChange={(e) => setForm({ ...form, grade_b_min: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small">{isVi ? 'Ngưỡng Hạng C' : 'Grade C Min'}</label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={form.grade_c_min ?? 70}
                onChange={(e) => setForm({ ...form, grade_c_min: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small">{isVi ? 'Thưởng A (VND)' : 'Bonus A'}</label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={form.bonus_a_vnd ?? 2000000}
                onChange={(e) => setForm({ ...form, bonus_a_vnd: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small">{isVi ? 'Thưởng B (VND)' : 'Bonus B'}</label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={form.bonus_b_vnd ?? 1000000}
                onChange={(e) => setForm({ ...form, bonus_b_vnd: Number(e.target.value) })}
              />
            </div>
            <div className="col-md-2">
              <button
                type="button"
                className="btn btn-primary btn-sm w-100 d-inline-flex align-items-center justify-content-center gap-1"
                disabled={!isSumValid || saveMutation.isPending}
                onClick={() => saveMutation.mutate(form)}
              >
                <Save size={14} />
                <span>{isVi ? 'Lưu cấu hình' : 'Save Rule'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.84rem' }}>
            <thead className="table-light">
              <tr>
                <th>{isVi ? 'Khoa' : 'Dept'}</th>
                <th>{isVi ? 'Chức vụ' : 'Role'}</th>
                <th>{isVi ? 'Trọng số 6 tiêu chí (%)' : '6 Criteria Weights (%)'}</th>
                <th>{isVi ? 'Ca / Giờ chuẩn' : 'Shifts / Hrs'}</th>
                <th>{isVi ? 'Thưởng A / B' : 'Bonus A / B'}</th>
                <th className="text-end">{isVi ? 'Thao tác' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="text-center py-4 text-muted">
                    {isVi ? 'Đang tải cấu hình KPI...' : 'Loading KPI configs...'}
                  </td>
                </tr>
              ) : (
                kpiConfigs.map((cfg) => (
                  <tr key={cfg.id}>
                    <td><strong>{cfg.department_code}</strong></td>
                    <td>{cfg.role_code}</td>
                    <td className="font-monospace" style={{ fontSize: '0.78rem' }}>
                      {cfg.weight_discipline}/{cfg.weight_task_completion}/{cfg.weight_work_quality}/
                      {cfg.weight_communication}/{cfg.weight_competence}/{cfg.weight_innovation}%
                    </td>
                    <td className="font-monospace">
                      {cfg.target_shifts} ca / {cfg.target_hours}h
                    </td>
                    <td className="font-monospace">
                      {Number(cfg.bonus_a_vnd).toLocaleString('vi-VN')} / {Number(cfg.bonus_b_vnd).toLocaleString('vi-VN')} VND
                    </td>
                    <td className="text-end">
                      <button
                        type="button"
                        className="btn btn-link btn-sm text-primary p-0 me-2"
                        onClick={() => setForm(cfg)}
                      >
                        <Edit3 size={14} />
                      </button>
                      {!(cfg.department_code === 'ALL' && cfg.role_code === 'ALL') && (
                        <button
                          type="button"
                          className="btn btn-link btn-sm text-danger p-0"
                          onClick={() => deleteMutation.mutate(cfg.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const UniversalReportsHubPanel: React.FC = () => {
  const { lang } = useTranslation();
  const isVi = lang === 'vi';
  const [reportTab, setReportTab] = useState<'individual' | 'department' | 'discrepancies' | 'rewards' | 'devices'>('department');
  const [selectedStaffId, setSelectedStaffId] = useState('EMP-DOC-001');
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('');

  const { data: employees = [] } = useQuery({
    queryKey: ['employeesForReports'],
    queryFn: () => employeeApi.getAll()
  });

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll()
  });

  const { data: individualData, isFetching: loadingIndiv } = useQuery({
    queryKey: ['reportIndividual', selectedStaffId, monthFilter],
    enabled: reportTab === 'individual' && Boolean(selectedStaffId),
    queryFn: () => reportApi.getIndividualReport(selectedStaffId, monthFilter ? { month: monthFilter } : undefined)
  });

  const { data: deptData, isFetching: loadingDept } = useQuery({
    queryKey: ['reportDepartment', selectedDept, monthFilter],
    enabled: reportTab === 'department',
    queryFn: () => reportApi.getDepartmentReport(selectedDept || 'ALL', monthFilter ? { month: monthFilter } : undefined)
  });

  const { data: discrepanciesData, isFetching: loadingDisc } = useQuery({
    queryKey: ['reportDiscrepancies', selectedDept],
    enabled: reportTab === 'discrepancies',
    queryFn: () =>
      reportApi.getDiscrepanciesReport(selectedDept !== 'ALL' ? { department_code: selectedDept } : undefined)
  });

  const { data: rewardsData, isFetching: loadingRewards } = useQuery({
    queryKey: ['reportRewards', selectedDept],
    enabled: reportTab === 'rewards',
    queryFn: () =>
      reportApi.getCommendationsDisciplinesReport(selectedDept !== 'ALL' ? { department_code: selectedDept } : undefined)
  });

  const { data: devicesData, isFetching: loadingDevices } = useQuery({
    queryKey: ['reportDevices'],
    enabled: reportTab === 'devices',
    queryFn: () => reportApi.getAttendanceDevicesReport()
  });

  const deptStaffRows = deptData?.rows || [];
  const deptCols: ReportColumn<any>[] = [
    { key: 'employee_code', label: isVi ? 'Mã NV' : 'Staff ID' },
    { key: 'staff_name', label: isVi ? 'Họ tên' : 'Name' },
    { key: 'department_code', label: isVi ? 'Khoa' : 'Dept' },
    { key: 'role', label: isVi ? 'Chức danh' : 'Role' },
    { key: 'total_shifts', label: isVi ? 'Tổng ca' : 'Shifts' },
    { key: 'late_count', label: isVi ? 'Số lần trễ' : 'Late' },
    { key: 'latest_kpi_score', label: isVi ? 'Điểm KPI' : 'KPI Score' },
    { key: 'total_net_pay', label: isVi ? 'Tổng lương thực lĩnh' : 'Total Net Pay' }
  ];

  const indivPayslipRows = individualData?.payslips || [];
  const indivCols: ReportColumn<any>[] = [
    { key: 'run_start_date', label: isVi ? 'Từ ngày' : 'Start Date' },
    { key: 'run_end_date', label: isVi ? 'Đến ngày' : 'End Date' },
    { key: 'base_pay', label: isVi ? 'Lương cơ bản' : 'Base Pay' },
    { key: 'night_differential', label: isVi ? 'Phụ cấp đêm' : 'Night Pay' },
    { key: 'overtime_pay', label: isVi ? 'Tăng ca (OT)' : 'Overtime' },
    { key: 'kpi_bonus', label: isVi ? 'Thưởng KPI' : 'KPI Bonus' },
    { key: 'seniority_allowance', label: isVi ? 'Phụ cấp thâm niên' : 'Seniority' },
    { key: 'net_pay', label: isVi ? 'Thực lĩnh (VND)' : 'Net Pay' },
    { key: 'status', label: isVi ? 'Trạng thái' : 'Status' }
  ];

  const combinedDiscrepancies = useMemo(() => {
    const late = (discrepanciesData?.attendance_anomalies || []).map((x: any) => ({
      category: 'ATTENDANCE_ANOMALY',
      staff_id: x.staff_id,
      staff_name: x.staff_name,
      department_code: x.department_code,
      event_time: x.clock_in_time,
      status: x.attendance_status,
      detail: `${x.overrun_approval_status || ''} | ${x.device_location || x.device_code || ''}`
    }));
    const adj = (discrepanciesData?.attendance_adjustments || []).map((x: any) => ({
      category: 'ATTENDANCE_ADJUSTMENT',
      staff_id: x.staff_id,
      staff_name: x.staff_name,
      department_code: x.department_code,
      event_time: x.created_at,
      status: x.status,
      detail: `${x.adjustment_type}: ${x.reason} -> ${x.reviewer_feedback || ''}`
    }));
    const disputes = (discrepanciesData?.payslip_disputes || []).map((x: any) => ({
      category: 'PAYSLIP_DISPUTE',
      staff_id: x.staff_id,
      staff_name: x.staff_name,
      department_code: x.department_code,
      event_time: x.created_at,
      status: x.status,
      detail: `${x.message} -> ${x.resolution_note || ''}`
    }));
    const incidents = (discrepanciesData?.kpi_incidents || []).map((x: any) => ({
      category: 'KPI_INCIDENT_OR_STALE',
      staff_id: x.staff_id,
      staff_name: x.staff_name,
      department_code: x.department_code,
      event_time: x.kpi_month,
      status: x.is_stale ? 'REVIEW_STALE' : x.incident_cause,
      detail: x.incident_notes || x.stale_reason || ''
    }));
    return [...late, ...adj, ...disputes, ...incidents];
  }, [discrepanciesData]);

  const discCols: ReportColumn<any>[] = [
    { key: 'category', label: isVi ? 'Phân loại sai lệch' : 'Category' },
    { key: 'staff_id', label: isVi ? 'Mã NV' : 'Staff ID' },
    { key: 'staff_name', label: isVi ? 'Họ tên' : 'Staff Name' },
    { key: 'department_code', label: isVi ? 'Khoa' : 'Dept' },
    { key: 'event_time', label: isVi ? 'Thời điểm' : 'Timestamp' },
    { key: 'status', label: isVi ? 'Trạng thái' : 'Status' },
    { key: 'detail', label: isVi ? 'Chi tiết & Phản hồi' : 'Details' }
  ];

  const rewardRows = rewardsData?.rows || [];
  const rewardCols: ReportColumn<any>[] = [
    { key: 'decision_date', label: isVi ? 'Ngày quyết định' : 'Date' },
    { key: 'staff_id', label: isVi ? 'Mã NV' : 'Staff ID' },
    { key: 'staff_name', label: isVi ? 'Họ tên' : 'Name' },
    { key: 'department_code', label: isVi ? 'Khoa' : 'Dept' },
    { key: 'record_type', label: isVi ? 'Loại (Khen/Kỷ luật)' : 'Type' },
    { key: 'title', label: isVi ? 'Tiêu đề quyết định' : 'Title' },
    { key: 'reward_or_fine_amount', label: isVi ? 'Số tiền (VND)' : 'Amount' },
    { key: 'decision_number', label: isVi ? 'Số QĐ' : 'Decision No.' }
  ];

  const deviceRows = devicesData?.rows || [];
  const deviceCols: ReportColumn<any>[] = [
    { key: 'device_code', label: isVi ? 'Mã máy' : 'Device Code' },
    { key: 'device_name', label: isVi ? 'Tên thiết bị' : 'Device Name' },
    { key: 'location_name', label: isVi ? 'Vị trí đặt máy' : 'Location' },
    { key: 'department_code', label: isVi ? 'Khoa' : 'Dept' },
    { key: 'clock_method', label: isVi ? 'Phương thức' : 'Method' },
    { key: 'checkin_count', label: isVi ? 'Tổng lượt chấm' : 'Total Checkins' },
    { key: 'late_count', label: isVi ? 'Lượt đi trễ' : 'Late Checkins' },
    { key: 'last_checkin_at', label: isVi ? 'Lượt gần nhất' : 'Last Checkin' }
  ];

  return (
    <div className="card border shadow-sm">
      <div className="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
            <BarChart3 size={17} className="text-primary" />
            <span>{isVi ? 'Trung tâm Báo cáo Tổng hợp Đa phân hệ (CSV & In PDF)' : 'Universal Hospital Reports Hub'}</span>
          </h6>
        </div>

        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className={`btn btn-sm ${reportTab === 'department' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
            onClick={() => setReportTab('department')}
          >
            <Building2 size={14} />
            <span>{isVi ? 'Báo cáo Khoa' : 'Department'}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${reportTab === 'individual' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
            onClick={() => setReportTab('individual')}
          >
            <Users size={14} />
            <span>{isVi ? 'Báo cáo Cá nhân' : 'Individual'}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${reportTab === 'discrepancies' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
            onClick={() => setReportTab('discrepancies')}
          >
            <AlertTriangle size={14} />
            <span>{isVi ? 'Báo cáo Sai lệch & Lỗi' : 'Discrepancies'}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${reportTab === 'rewards' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
            onClick={() => setReportTab('rewards')}
          >
            <Award size={14} />
            <span>{isVi ? 'Khen thưởng & Kỷ luật' : 'Rewards & Discipline'}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${reportTab === 'devices' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
            onClick={() => setReportTab('devices')}
          >
            <Cpu size={14} />
            <span>{isVi ? 'Máy chấm công' : 'Devices'}</span>
          </button>
        </div>
      </div>

      <div className="card-body">
        <div className="row g-2 align-items-end mb-3 pb-3 border-bottom">
          {reportTab === 'individual' && (
            <div className="col-md-5">
              <label className="form-label small fw-semibold">{isVi ? 'Chọn nhân sự' : 'Select Staff'}</label>
              <select
                className="form-select form-select-sm"
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
              >
                {employees.map((e: any) => (
                  <option key={e.employee_code} value={e.employee_code}>
                    {e.employee_code} - {e.last_name} {e.first_name} ({e.department_code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {reportTab !== 'individual' && reportTab !== 'devices' && (
            <div className="col-md-4">
              <label className="form-label small fw-semibold">{isVi ? 'Lọc theo Khoa' : 'Department'}</label>
              <select
                className="form-select form-select-sm"
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
              >
                <option value="ALL">{isVi ? 'Tất cả khoa phòng' : 'All Departments'}</option>
                {departments.map((d) => (
                  <option key={d.department_code} value={d.department_code}>
                    {d.department_code} - {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(reportTab === 'individual' || reportTab === 'department') && (
            <div className="col-md-3">
              <label className="form-label small fw-semibold">{isVi ? 'Tháng (YYYY-MM)' : 'Month'}</label>
              <input
                type="month"
                className="form-control form-control-sm"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
              />
            </div>
          )}

          <div className="col d-flex justify-content-end">
            {reportTab === 'department' && (
              <ReportExportToolbar
                filename={`bao_cao_khoa_${selectedDept.toLowerCase()}`}
                title={isVi ? `Báo cáo tổng hợp Khoa (${selectedDept})` : `Department Report (${selectedDept})`}
                columns={deptCols}
                rows={deptStaffRows}
              />
            )}
            {reportTab === 'individual' && (
              <ReportExportToolbar
                filename={`bao_cao_ca_nhan_${selectedStaffId.toLowerCase()}`}
                title={isVi ? `Hồ sơ & Lịch sử lương nhân sự (${selectedStaffId})` : `Individual Report (${selectedStaffId})`}
                columns={indivCols}
                rows={indivPayslipRows}
              />
            )}
            {reportTab === 'discrepancies' && (
              <ReportExportToolbar
                filename="bao_cao_sai_lech_loi_cong_luong"
                title={isVi ? 'Báo cáo sai lệch, đi trễ, sửa công & đối soát lương' : 'Discrepancies Report'}
                columns={discCols}
                rows={combinedDiscrepancies}
              />
            )}
            {reportTab === 'rewards' && (
              <ReportExportToolbar
                filename="bao_cao_khen_thuong_ky_luat"
                title={isVi ? 'Báo cáo Khen thưởng & Kỷ luật toàn viện' : 'Commendations & Disciplines Report'}
                columns={rewardCols}
                rows={rewardRows}
              />
            )}
            {reportTab === 'devices' && (
              <ReportExportToolbar
                filename="bao_cao_thiet_bi_cham_cong"
                title={isVi ? 'Báo cáo hoạt động Máy chấm công & Vị trí' : 'Attendance Devices Report'}
                columns={deviceCols}
                rows={deviceRows}
              />
            )}
          </div>
        </div>

        {reportTab === 'department' && (
          <div>
            {loadingDept ? (
              <div className="text-center py-4 text-muted small">{isVi ? 'Đang tổng hợp dữ liệu khoa...' : 'Loading...'}</div>
            ) : (
              <div className="table-responsive">
                <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.84rem' }}>
                  <thead className="table-light">
                    <tr>
                      {deptCols.map((c) => (
                        <th key={c.key}>{c.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {deptStaffRows.map((row: any) => (
                      <tr key={row.employee_code}>
                        <td className="font-monospace">{row.employee_code}</td>
                        <td className="fw-semibold">{row.staff_name}</td>
                        <td>{row.department_code}</td>
                        <td>{row.role}</td>
                        <td className="font-monospace">{row.total_shifts ?? 0}</td>
                        <td className="font-monospace">{row.late_count ?? 0}</td>
                        <td className="font-monospace">{row.latest_kpi_score ?? '-'}</td>
                        <td className="font-monospace">
                          {row.total_net_pay ? `${Number(row.total_net_pay).toLocaleString('vi-VN')} VND` : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {reportTab === 'individual' && (
          <div>
            {loadingIndiv ? (
              <div className="text-center py-4 text-muted small">{isVi ? 'Đang tải hồ sơ tổng hợp cá nhân...' : 'Loading...'}</div>
            ) : individualData ? (
              <>
                <div className="row g-2 mb-3">
                  <div className="col-md-3">
                    <div className="p-2 border rounded bg-light small">
                      <div className="text-muted">{isVi ? 'Chính sách áp dụng' : 'Resolved Policy'}</div>
                      <div className="fw-bold font-monospace">
                        {Number(individualData.effective_compensation_policy?.effective_hourly_rate || 0).toLocaleString('vi-VN')} đ/h
                      </div>
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="p-2 border rounded bg-light small">
                      <div className="text-muted">{isVi ? 'Phụ cấp thâm niên' : 'Seniority'}</div>
                      <div className="fw-bold font-monospace">
                        {Number(individualData.effective_compensation_policy?.seniority_allowance || 0).toLocaleString('vi-VN')} VND
                      </div>
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="p-2 border rounded bg-light small">
                      <div className="text-muted">{isVi ? 'KPI gần nhất' : 'Latest KPI'}</div>
                      <div className="fw-bold font-monospace">{individualData.summary?.latest_kpi_score ?? '-'}</div>
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="p-2 border rounded bg-light small">
                      <div className="text-muted">{isVi ? 'Đi trễ / Sửa công' : 'Late / Adjustments'}</div>
                      <div className="fw-bold font-monospace">
                        {individualData.summary?.late_count ?? 0} / {individualData.summary?.total_adjustments ?? 0}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="table-responsive">
                  <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.84rem' }}>
                    <thead className="table-light">
                      <tr>
                        {indivCols.map((c) => (
                          <th key={c.key}>{c.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {indivPayslipRows.map((p: any) => (
                        <tr key={p.id}>
                          <td>{String(p.run_start_date || '').slice(0, 10)}</td>
                          <td>{String(p.run_end_date || '').slice(0, 10)}</td>
                          <td className="font-monospace">{Number(p.base_pay || 0).toLocaleString('vi-VN')}</td>
                          <td className="font-monospace">{Number(p.night_differential || 0).toLocaleString('vi-VN')}</td>
                          <td className="font-monospace">{Number(p.overtime_pay || 0).toLocaleString('vi-VN')}</td>
                          <td className="font-monospace">{Number(p.kpi_bonus || 0).toLocaleString('vi-VN')}</td>
                          <td className="font-monospace">{Number(p.seniority_allowance || 0).toLocaleString('vi-VN')}</td>
                          <td className="font-monospace fw-bold">{Number(p.net_pay || 0).toLocaleString('vi-VN')}</td>
                          <td>{p.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </div>
        )}

        {reportTab === 'discrepancies' && (
          <div className="table-responsive">
            {loadingDisc ? (
              <div className="text-center py-4 text-muted small">{isVi ? 'Đang tải...' : 'Loading...'}</div>
            ) : (
              <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.84rem' }}>
                <thead className="table-light">
                  <tr>
                    {discCols.map((c) => (
                      <th key={c.key}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {combinedDiscrepancies.map((row, idx) => (
                    <tr key={idx}>
                      <td><span className="badge bg-light text-dark border">{row.category}</span></td>
                      <td className="font-monospace">{row.staff_id}</td>
                      <td>{row.staff_name}</td>
                      <td>{row.department_code}</td>
                      <td className="font-monospace" style={{ fontSize: '0.78rem' }}>
                        {String(row.event_time || '').slice(0, 19)}
                      </td>
                      <td>{row.status}</td>
                      <td style={{ maxWidth: 320 }}>{row.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {reportTab === 'rewards' && (
          <div className="table-responsive">
            {loadingRewards ? (
              <div className="text-center py-4 text-muted small">{isVi ? 'Đang tải...' : 'Loading...'}</div>
            ) : (
              <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.84rem' }}>
                <thead className="table-light">
                  <tr>
                    {rewardCols.map((c) => (
                      <th key={c.key}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rewardRows.map((row: any) => (
                    <tr key={row.id}>
                      <td>{String(row.decision_date || '').slice(0, 10)}</td>
                      <td className="font-monospace">{row.staff_id}</td>
                      <td>{row.staff_name}</td>
                      <td>{row.department_code}</td>
                      <td>
                        <span className={`badge ${row.record_type === 'COMMENDATION' ? 'bg-success' : 'bg-danger'}`}>
                          {row.record_type}
                        </span>
                      </td>
                      <td>{row.title}</td>
                      <td className="font-monospace">{Number(row.reward_or_fine_amount || 0).toLocaleString('vi-VN')}</td>
                      <td>{row.decision_number || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {reportTab === 'devices' && (
          <div className="table-responsive">
            {loadingDevices ? (
              <div className="text-center py-4 text-muted small">{isVi ? 'Đang tải...' : 'Loading...'}</div>
            ) : (
              <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.84rem' }}>
                <thead className="table-light">
                  <tr>
                    {deviceCols.map((c) => (
                      <th key={c.key}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {deviceRows.map((d: any) => (
                    <tr key={d.id}>
                      <td className="font-monospace fw-bold">{d.device_code}</td>
                      <td>{d.device_name}</td>
                      <td>{d.location_name}</td>
                      <td>{d.department_code || 'ALL'}</td>
                      <td>{d.clock_method}</td>
                      <td className="font-monospace">{d.checkin_count ?? 0}</td>
                      <td className="font-monospace">{d.late_count ?? 0}</td>
                      <td className="font-monospace" style={{ fontSize: '0.78rem' }}>
                        {d.last_checkin_at ? String(d.last_checkin_at).slice(0, 19) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
