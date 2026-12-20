import React, { useMemo, useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Sliders,
  Calculator,
  Layers,
  Award,
  Users,
  Save,
  Plus,
  Trash2,
  Edit3
} from 'lucide-react';
import {
  configApi,
  type HospitalPolicyConfig,
  type PayrollScopeOverride,
  type SeniorityTier
} from '../../api/configApi';
import { payrollApi } from '../../api/payrollApi';
import { departmentApi } from '../../api/departmentApi';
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

interface PayrollConfigWorkspaceProps {
  onSuccess?: (message: string) => void;
}

export const PayrollConfigWorkspace: React.FC<PayrollConfigWorkspaceProps> = ({ onSuccess }) => {
  const { lang } = useTranslation();
  const isVi = lang === 'vi';
  const queryClient = useQueryClient();

  const [subTab, setSubTab] = useState<'policy' | 'scopes' | 'seniority' | 'individual'>('policy');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const { data: allConfigs, isLoading: loadingConfigs } = useQuery({
    queryKey: ['systemConfigs'],
    queryFn: () => configApi.getAll()
  });

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll()
  });

  const { data: payRates = [], isLoading: loadingRates } = useQuery({
    queryKey: ['allPayRates'],
    queryFn: () => payrollApi.getAllRates()
  });

  const policy = allConfigs?.policy;
  const scopes = allConfigs?.scope_overrides || [];
  const tiers = allConfigs?.seniority_tiers || [];

  // 1. Global Policy State + Live Formula Preview
  const [policyForm, setPolicyForm] = useState<Partial<HospitalPolicyConfig>>({});
  useEffect(() => {
    if (policy) setPolicyForm(policy);
  }, [policy]);

  const [previewSample, setPreviewSample] = useState({
    hours: 160,
    nightHours: 24,
    otHours: 12,
    onCallShifts: 2,
    surgeShifts: 1,
    surgeryCases: 0,
    kpiGrade: 'A' as 'A' | 'B' | 'C' | 'D',
    seniorityAllowance: 1000000,
    hazardAllowance: 500000
  });

  const dryRun = useMemo(() => {
    const rate = Number(policyForm.default_base_hourly_rate ?? 100000);
    const nightMult = Number(policyForm.night_shift_multiplier ?? 0.3);
    const otMult = Number(policyForm.overtime_multiplier ?? 1.5);
    const siRate = Number(policyForm.social_insurance_rate ?? 0.105);
    const taxDed = Number(policyForm.personal_tax_deduction ?? 11000000);
    const taxRate = Number(policyForm.tax_rate ?? 0.1);
    const onCallUnit = Number(policyForm.default_on_call_allowance ?? 200000);
    const surgeUnit = Number(policyForm.default_surge_allowance ?? 200000);
    const surgeryUnit = Number(policyForm.default_surgery_allowance ?? 500000);
    const kpiMap = {
      A: Number(policyForm.kpi_bonus_grade_a ?? 2000000),
      B: Number(policyForm.kpi_bonus_grade_b ?? 1000000),
      C: Number(policyForm.kpi_bonus_grade_c ?? 0),
      D: Number(policyForm.kpi_bonus_grade_d ?? 0)
    };

    const basePay = Math.round(rate * previewSample.hours);
    const nightPay = Math.round(rate * previewSample.nightHours * nightMult);
    const otPay = Math.round(rate * previewSample.otHours * otMult);
    const onCall = Math.round(previewSample.onCallShifts * onCallUnit + previewSample.surgeShifts * surgeUnit);
    const surgery = Math.round(previewSample.surgeryCases * surgeryUnit);
    const kpiBonus = kpiMap[previewSample.kpiGrade] || 0;
    const gross =
      basePay +
      nightPay +
      otPay +
      onCall +
      surgery +
      kpiBonus +
      Number(previewSample.seniorityAllowance || 0) +
      Number(previewSample.hazardAllowance || 0);
    const si = Math.round(basePay * siRate);
    const taxable = Math.max(0, gross - si - taxDed);
    const tax = Math.round(taxable * taxRate);
    const net = Math.max(0, gross - si - tax);
    return { basePay, nightPay, otPay, onCall, surgery, kpiBonus, gross, si, tax, net };
  }, [policyForm, previewSample]);

  const savePolicyMutation = useMutation({
    mutationFn: (payload: Partial<HospitalPolicyConfig>) => configApi.updatePolicy(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['systemConfigs'] });
      queryClient.invalidateQueries({ queryKey: ['hospitalPolicy'] });
      const msg = isVi
        ? 'Đã lưu cấu hình công thức lương & ngưỡng toàn viện (đã ghi Audit Log).'
        : 'Saved hospital payroll policy config.';
      setFeedback({ type: 'success', msg });
      onSuccess?.(msg);
    },
    onError: (err: any) => {
      setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message });
    }
  });

  // 2. Scope Overrides Form
  const [scopeForm, setScopeForm] = useState<Partial<PayrollScopeOverride>>({
    department_code: 'ALL',
    role_code: 'ALL',
    base_hourly_rate: null,
    night_shift_multiplier: null,
    overtime_multiplier: null,
    on_call_allowance: null,
    surgery_allowance: null,
    hazard_allowance: 0,
    kpi_bonus_multiplier: 1,
    is_active: true,
    notes: ''
  });

  const saveScopeMutation = useMutation({
    mutationFn: (payload: Partial<PayrollScopeOverride>) => configApi.upsertPayrollScope(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['systemConfigs'] });
      const msg = isVi ? 'Đã lưu định mức lương theo Khoa / Chức vụ.' : 'Saved department/role payroll override.';
      setFeedback({ type: 'success', msg });
      onSuccess?.(msg);
    },
    onError: (err: any) => setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message })
  });

  const deleteScopeMutation = useMutation({
    mutationFn: (id: string) => configApi.deletePayrollScope(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['systemConfigs'] });
    }
  });

  // 3. Seniority Tiers Form
  const [tierForm, setTierForm] = useState<Partial<SeniorityTier>>({
    tier_name: '',
    min_years: 0,
    max_years: null,
    hourly_rate_multiplier: 1,
    monthly_seniority_allowance: 0,
    extra_leave_days: 0,
    is_active: true
  });

  const saveTierMutation = useMutation({
    mutationFn: (payload: Partial<SeniorityTier>) => configApi.upsertSeniorityTier(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['systemConfigs'] });
      setTierForm({
        tier_name: '',
        min_years: 0,
        max_years: null,
        hourly_rate_multiplier: 1,
        monthly_seniority_allowance: 0,
        extra_leave_days: 0,
        is_active: true
      });
      const msg = isVi ? 'Đã lưu bậc thâm niên & phụ cấp.' : 'Saved seniority tier.';
      setFeedback({ type: 'success', msg });
      onSuccess?.(msg);
    },
    onError: (err: any) => setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message })
  });

  const deleteTierMutation = useMutation({
    mutationFn: (id: string) => configApi.deleteSeniorityTier(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['systemConfigs'] })
  });

  // 4. Individual Staff Pay Rate Modal/Inline Editor
  const [rateSearch, setRateSearch] = useState('');
  const [editingRate, setEditingRate] = useState<any | null>(null);

  const saveIndividualRateMutation = useMutation({
    mutationFn: ({ staffId, payload }: { staffId: string; payload: any }) =>
      payrollApi.updateRate(staffId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['allPayRates'] });
      setEditingRate(null);
      const msg = isVi ? 'Đã lưu cấu hình lương/thưởng riêng cho nhân sự.' : 'Saved individual compensation override.';
      setFeedback({ type: 'success', msg });
      onSuccess?.(msg);
    },
    onError: (err: any) => setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message })
  });

  const filteredRates = useMemo(() => {
    const q = rateSearch.trim().toLowerCase();
    if (!q) return payRates;
    return payRates.filter((r: any) =>
      `${r.employee_code} ${r.staff_name || ''} ${r.department_code || ''} ${r.role || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [payRates, rateSearch]);

  const rateExportCols = useMemo<ReportColumn<any>[]>(
    () => [
      { key: 'employee_code', label: isVi ? 'Mã NV' : 'Staff ID' },
      { key: 'staff_name', label: isVi ? 'Họ tên' : 'Name' },
      { key: 'department_code', label: isVi ? 'Khoa' : 'Dept' },
      { key: 'role', label: isVi ? 'Chức danh' : 'Role' },
      { key: 'base_hourly_rate', label: isVi ? 'Đơn giá giờ (VND)' : 'Hourly Rate' },
      { key: 'fixed_monthly_salary', label: isVi ? 'Lương cứng tháng (VND)' : 'Fixed Monthly' },
      { key: 'personal_allowance', label: isVi ? 'Phụ cấp riêng (VND)' : 'Personal Allowance' },
      { key: 'personal_kpi_bonus_override', label: isVi ? 'Thưởng KPI riêng (VND)' : 'KPI Override' },
      { key: 'seniority_exempt', label: isVi ? 'Miễn thâm niên' : 'Seniority Exempt' },
      { key: 'custom_notes', label: isVi ? 'Ghi chú' : 'Notes' }
    ],
    [isVi]
  );

  const fmtVnd = (n: number) => `${Number(n || 0).toLocaleString('vi-VN')} VND`;

  return (
    <div className="d-flex flex-column gap-3">
      {feedback && (
        <div className={`alert alert-${feedback.type} py-2 mb-0 d-flex justify-content-between align-items-center`}>
          <span className="small">{feedback.msg}</span>
          <button type="button" className="btn-close btn-sm" onClick={() => setFeedback(null)} />
        </div>
      )}

      <div className="d-flex flex-wrap gap-2">
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'policy' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
          onClick={() => setSubTab('policy')}
        >
          <Sliders size={14} />
          <span>{isVi ? 'Công thức lương toàn viện' : 'Global Formula Policy'}</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'scopes' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
          onClick={() => setSubTab('scopes')}
        >
          <Layers size={14} />
          <span>{isVi ? 'Định mức theo Khoa / Chức vụ' : 'Dept & Role Overrides'}</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'seniority' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
          onClick={() => setSubTab('seniority')}
        >
          <Award size={14} />
          <span>{isVi ? 'Bậc thâm niên' : 'Seniority Tiers'}</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'individual' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
          onClick={() => setSubTab('individual')}
        >
          <Users size={14} />
          <span>{isVi ? 'Lương thưởng riêng từng cá nhân' : 'Individual Overrides'}</span>
        </button>
      </div>

      {subTab === 'policy' && (
        <div className="row g-3">
          <div className="col-lg-8">
            <div className="card border shadow-sm">
              <div className="card-header bg-white py-3 d-flex justify-content-between align-items-center">
                <h6 className="mb-0 fw-bold">
                  {isVi ? 'Tham số công thức tính lương & khấu trừ động' : 'Dynamic Payroll Formula Parameters'}
                </h6>
                <button
                  type="button"
                  className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1"
                  disabled={loadingConfigs || savePolicyMutation.isPending}
                  onClick={() => savePolicyMutation.mutate(policyForm)}
                >
                  <Save size={14} />
                  <span>{savePolicyMutation.isPending ? (isVi ? 'Đang lưu...' : 'Saving...') : (isVi ? 'Lưu công thức' : 'Save Policy')}</span>
                </button>
              </div>
              <div className="card-body">
                <div className="row g-3">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">{isVi ? 'Đơn giá giờ mặc định (VND)' : 'Default Hourly Rate'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={policyForm.default_base_hourly_rate ?? 100000}
                      onChange={(e) => setPolicyForm({ ...policyForm, default_base_hourly_rate: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">{isVi ? 'Giờ chuẩn tháng' : 'Standard Monthly Hours'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={policyForm.standard_monthly_hours ?? 176}
                      onChange={(e) => setPolicyForm({ ...policyForm, standard_monthly_hours: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">{isVi ? 'Hệ số phụ cấp ca đêm' : 'Night Multiplier'}</label>
                    <input
                      type="number"
                      step="0.05"
                      className="form-control form-control-sm"
                      value={policyForm.night_shift_multiplier ?? 0.3}
                      onChange={(e) => setPolicyForm({ ...policyForm, night_shift_multiplier: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">{isVi ? 'Hệ số tăng ca (OT)' : 'Overtime Multiplier'}</label>
                    <input
                      type="number"
                      step="0.05"
                      className="form-control form-control-sm"
                      value={policyForm.overtime_multiplier ?? 1.5}
                      onChange={(e) => setPolicyForm({ ...policyForm, overtime_multiplier: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">{isVi ? 'Tỷ lệ BHXH nhân viên (0.105 = 10.5%)' : 'Social Insurance Rate'}</label>
                    <input
                      type="number"
                      step="0.005"
                      className="form-control form-control-sm"
                      value={policyForm.social_insurance_rate ?? 0.105}
                      onChange={(e) => setPolicyForm({ ...policyForm, social_insurance_rate: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">{isVi ? 'Giảm trừ gia cảnh (VND)' : 'Tax Personal Deduction'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={policyForm.personal_tax_deduction ?? 11000000}
                      onChange={(e) => setPolicyForm({ ...policyForm, personal_tax_deduction: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">{isVi ? 'Thuế suất TNCN tạm tính (0.10 = 10%)' : 'Tax Rate'}</label>
                    <input
                      type="number"
                      step="0.01"
                      className="form-control form-control-sm"
                      value={policyForm.tax_rate ?? 0.1}
                      onChange={(e) => setPolicyForm({ ...policyForm, tax_rate: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">{isVi ? 'Phụ cấp thường trực / ca' : 'On-Call Allowance'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={policyForm.default_on_call_allowance ?? 200000}
                      onChange={(e) => setPolicyForm({ ...policyForm, default_on_call_allowance: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">{isVi ? 'Phụ cấp tăng cường (Surge)' : 'Surge Allowance'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={policyForm.default_surge_allowance ?? 200000}
                      onChange={(e) => setPolicyForm({ ...policyForm, default_surge_allowance: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold">{isVi ? 'Thưởng KPI hạng A' : 'KPI Grade A'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={policyForm.kpi_bonus_grade_a ?? 2000000}
                      onChange={(e) => setPolicyForm({ ...policyForm, kpi_bonus_grade_a: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold">{isVi ? 'Thưởng KPI hạng B' : 'KPI Grade B'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={policyForm.kpi_bonus_grade_b ?? 1000000}
                      onChange={(e) => setPolicyForm({ ...policyForm, kpi_bonus_grade_b: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold">{isVi ? 'Thưởng KPI hạng C' : 'KPI Grade C'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={policyForm.kpi_bonus_grade_c ?? 0}
                      onChange={(e) => setPolicyForm({ ...policyForm, kpi_bonus_grade_c: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold">{isVi ? 'Thưởng KPI hạng D' : 'KPI Grade D'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={policyForm.kpi_bonus_grade_d ?? 0}
                      onChange={(e) => setPolicyForm({ ...policyForm, kpi_bonus_grade_d: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-lg-4">
            <div className="card border shadow-sm h-100">
              <div className="card-header bg-white py-3">
                <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
                  <Calculator size={16} className="text-success" />
                  <span>{isVi ? 'Chạy thử công thức trực tiếp (Dry-Run)' : 'Live Formula Dry-Run'}</span>
                </h6>
              </div>
              <div className="card-body small">
                <div className="row g-2 mb-3">
                  <div className="col-6">
                    <label className="form-label mb-1">{isVi ? 'Giờ công' : 'Work hrs'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={previewSample.hours}
                      onChange={(e) => setPreviewSample({ ...previewSample, hours: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-6">
                    <label className="form-label mb-1">{isVi ? 'Giờ đêm / OT' : 'Night / OT'}</label>
                    <div className="d-flex gap-1">
                      <input
                        type="number"
                        className="form-control form-control-sm"
                        value={previewSample.nightHours}
                        onChange={(e) => setPreviewSample({ ...previewSample, nightHours: Number(e.target.value) })}
                      />
                      <input
                        type="number"
                        className="form-control form-control-sm"
                        value={previewSample.otHours}
                        onChange={(e) => setPreviewSample({ ...previewSample, otHours: Number(e.target.value) })}
                      />
                    </div>
                  </div>
                </div>
                <div className="border-top pt-2 d-flex flex-column gap-1 font-monospace" style={{ fontSize: '0.8rem' }}>
                  <div className="d-flex justify-content-between">
                    <span>{isVi ? 'Lương cơ bản:' : 'Base pay:'}</span>
                    <strong>{fmtVnd(dryRun.basePay)}</strong>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span>{isVi ? 'Phụ cấp đêm + OT:' : 'Night + OT:'}</span>
                    <span>{fmtVnd(dryRun.nightPay + dryRun.otPay)}</span>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span>{isVi ? 'Thưởng KPI (Hạng A):' : 'KPI Bonus:'}</span>
                    <span>{fmtVnd(dryRun.kpiBonus)}</span>
                  </div>
                  <div className="d-flex justify-content-between text-danger">
                    <span>{isVi ? 'Khấu trừ BHXH + Thuế:' : 'SI + Tax:'}</span>
                    <span>-{fmtVnd(dryRun.si + dryRun.tax)}</span>
                  </div>
                  <div className="d-flex justify-content-between border-top pt-2 text-primary fs-6">
                    <span>{isVi ? 'Thực lĩnh dự kiến:' : 'Est. Net Pay:'}</span>
                    <strong>{fmtVnd(dryRun.net)}</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'scopes' && (
        <div className="card border shadow-sm">
          <div className="card-header bg-white py-3">
            <h6 className="mb-0 fw-bold">
              {isVi ? 'Ghi đè hệ số & phụ cấp theo Khoa / Chức vụ' : 'Department & Role Payroll Scope Overrides'}
            </h6>
          </div>
          <div className="card-body">
            <div className="row g-2 align-items-end mb-3 pb-3 border-bottom">
              <div className="col-md-2">
                <label className="form-label small">{isVi ? 'Khoa phòng' : 'Department'}</label>
                <select
                  className="form-select form-select-sm"
                  value={scopeForm.department_code || 'ALL'}
                  onChange={(e) => setScopeForm({ ...scopeForm, department_code: e.target.value })}
                >
                  <option value="ALL">ALL ({isVi ? 'Toàn viện' : 'All'})</option>
                  {departments.map((d) => (
                    <option key={d.department_code} value={d.department_code}>
                      {d.department_code} - {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-md-2">
                <label className="form-label small">{isVi ? 'Chức danh' : 'Role'}</label>
                <select
                  className="form-select form-select-sm"
                  value={scopeForm.role_code || 'ALL'}
                  onChange={(e) => setScopeForm({ ...scopeForm, role_code: e.target.value })}
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-md-2">
                <label className="form-label small">{isVi ? 'Đơn giá giờ' : 'Hourly Rate'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  placeholder={isVi ? 'Mặc định' : 'Default'}
                  value={scopeForm.base_hourly_rate ?? ''}
                  onChange={(e) =>
                    setScopeForm({
                      ...scopeForm,
                      base_hourly_rate: e.target.value ? Number(e.target.value) : null
                    })
                  }
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small">{isVi ? 'Phụ cấp độc hại' : 'Hazard (VND)'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={scopeForm.hazard_allowance ?? 0}
                  onChange={(e) => setScopeForm({ ...scopeForm, hazard_allowance: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small">{isVi ? 'Hệ số thưởng KPI' : 'KPI Mult.'}</label>
                <input
                  type="number"
                  step="0.05"
                  className="form-control form-control-sm"
                  value={scopeForm.kpi_bonus_multiplier ?? 1}
                  onChange={(e) => setScopeForm({ ...scopeForm, kpi_bonus_multiplier: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-2">
                <button
                  type="button"
                  className="btn btn-primary btn-sm w-100 d-inline-flex align-items-center justify-content-center gap-1"
                  onClick={() => saveScopeMutation.mutate(scopeForm)}
                >
                  <Plus size={14} />
                  <span>{isVi ? 'Lưu quy tắc' : 'Save Rule'}</span>
                </button>
              </div>
            </div>

            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.84rem' }}>
                <thead className="table-light">
                  <tr>
                    <th>{isVi ? 'Khoa' : 'Dept'}</th>
                    <th>{isVi ? 'Chức danh' : 'Role'}</th>
                    <th>{isVi ? 'Đơn giá giờ' : 'Hourly Rate'}</th>
                    <th>{isVi ? 'Phụ cấp độc hại' : 'Hazard'}</th>
                    <th>{isVi ? 'Hệ số KPI' : 'KPI Mult'}</th>
                    <th className="text-end">{isVi ? 'Thao tác' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  {scopes.map((s) => (
                    <tr key={s.id}>
                      <td><strong>{s.department_code}</strong></td>
                      <td>{s.role_code}</td>
                      <td className="font-monospace">
                        {s.base_hourly_rate !== null ? fmtVnd(s.base_hourly_rate) : (isVi ? 'Theo chuẩn viện' : 'Default')}
                      </td>
                      <td className="font-monospace">{fmtVnd(s.hazard_allowance)}</td>
                      <td className="font-monospace">x{s.kpi_bonus_multiplier}</td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-link btn-sm text-primary p-0 me-2"
                          onClick={() => setScopeForm(s)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-link btn-sm text-danger p-0"
                          onClick={() => deleteScopeMutation.mutate(s.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {scopes.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-3">
                        {isVi ? 'Chưa có cấu hình ghi đè theo Khoa / Chức vụ.' : 'No scope overrides yet.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'seniority' && (
        <div className="card border shadow-sm">
          <div className="card-header bg-white py-3">
            <h6 className="mb-0 fw-bold">
              {isVi ? 'Cấu hình bậc thâm niên theo ngày vào làm (Employees.hire_date)' : 'Seniority Tiers Configuration'}
            </h6>
          </div>
          <div className="card-body">
            <div className="row g-2 align-items-end mb-3 pb-3 border-bottom">
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Tên bậc thâm niên' : 'Tier Name'}</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder={isVi ? 'VD: Thâm niên 5-10 năm' : 'Tier name'}
                  value={tierForm.tier_name || ''}
                  onChange={(e) => setTierForm({ ...tierForm, tier_name: e.target.value })}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small">{isVi ? 'Từ năm' : 'Min Years'}</label>
                <input
                  type="number"
                  step="0.5"
                  className="form-control form-control-sm"
                  value={tierForm.min_years ?? 0}
                  onChange={(e) => setTierForm({ ...tierForm, min_years: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small">{isVi ? 'Đến năm (trống = max)' : 'Max Years'}</label>
                <input
                  type="number"
                  step="0.5"
                  className="form-control form-control-sm"
                  value={tierForm.max_years ?? ''}
                  onChange={(e) =>
                    setTierForm({ ...tierForm, max_years: e.target.value ? Number(e.target.value) : null })
                  }
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small">{isVi ? 'Hệ số đơn giá' : 'Hourly Mult.'}</label>
                <input
                  type="number"
                  step="0.05"
                  className="form-control form-control-sm"
                  value={tierForm.hourly_rate_multiplier ?? 1}
                  onChange={(e) => setTierForm({ ...tierForm, hourly_rate_multiplier: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small">{isVi ? 'Phụ cấp/tháng (VND)' : 'Monthly Allowance'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={tierForm.monthly_seniority_allowance ?? 0}
                  onChange={(e) => setTierForm({ ...tierForm, monthly_seniority_allowance: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-1">
                <button
                  type="button"
                  className="btn btn-primary btn-sm w-100"
                  disabled={!tierForm.tier_name}
                  onClick={() => saveTierMutation.mutate(tierForm)}
                >
                  <Save size={14} />
                </button>
              </div>
            </div>

            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.84rem' }}>
                <thead className="table-light">
                  <tr>
                    <th>{isVi ? 'Bậc thâm niên' : 'Tier Name'}</th>
                    <th>{isVi ? 'Khoảng năm' : 'Years Range'}</th>
                    <th>{isVi ? 'Hệ số lương giờ' : 'Hourly Mult'}</th>
                    <th>{isVi ? 'Phụ cấp thâm niên/tháng' : 'Monthly Allowance'}</th>
                    <th>{isVi ? 'Ngày phép cộng thêm' : 'Extra Leave'}</th>
                    <th className="text-end">{isVi ? 'Thao tác' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  {tiers.map((tier) => (
                    <tr key={tier.id}>
                      <td><strong>{tier.tier_name}</strong></td>
                      <td className="font-monospace">
                        {tier.min_years} - {tier.max_years ?? '∞'} {isVi ? 'năm' : 'yrs'}
                      </td>
                      <td className="font-monospace">x{tier.hourly_rate_multiplier}</td>
                      <td className="font-monospace">{fmtVnd(tier.monthly_seniority_allowance)}</td>
                      <td className="font-monospace">+{tier.extra_leave_days} {isVi ? 'ngày' : 'days'}</td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-link btn-sm text-primary p-0 me-2"
                          onClick={() => setTierForm(tier)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-link btn-sm text-danger p-0"
                          onClick={() => deleteTierMutation.mutate(tier.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'individual' && (
        <div className="card border shadow-sm">
          <div className="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div>
              <h6 className="mb-0 fw-bold">
                {isVi ? 'Cấu hình lương cứng, phụ cấp & thưởng KPI riêng theo từng nhân sự' : 'Individual Staff Compensation Config'}
              </h6>
            </div>
            <ReportExportToolbar
              compact
              csvOnly
              filename="dinh_muc_luong_ca_nhan"
              title={isVi ? 'Bảng định mức lương & phụ cấp từng nhân sự' : 'Individual Staff Compensation Report'}
              columns={rateExportCols}
              rows={filteredRates}
            />
          </div>
          <div className="card-body">
            <input
              type="text"
              className="form-control form-control-sm mb-3"
              placeholder={isVi ? 'Tìm theo mã nhân viên, họ tên, khoa phòng...' : 'Search staff ID, name, dept...'}
              value={rateSearch}
              onChange={(e) => setRateSearch(e.target.value)}
            />

            {editingRate && (
              <div className="p-3 mb-3 rounded border bg-light">
                <div className="fw-bold mb-2">
                  {isVi ? 'Chỉnh sửa định mức riêng:' : 'Editing Override:'} {editingRate.employee_code} - {editingRate.staff_name}
                </div>
                <div className="row g-2">
                  <div className="col-md-3">
                    <label className="form-label small">{isVi ? 'Đơn giá giờ (VND)' : 'Base Hourly Rate'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={editingRate.base_hourly_rate ?? 0}
                      onChange={(e) => setEditingRate({ ...editingRate, base_hourly_rate: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small">{isVi ? 'Lương cứng tháng (tùy chọn)' : 'Fixed Monthly Salary'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      placeholder={isVi ? 'Trống = tính theo giờ' : 'Empty = hourly'}
                      value={editingRate.fixed_monthly_salary ?? ''}
                      onChange={(e) =>
                        setEditingRate({
                          ...editingRate,
                          fixed_monthly_salary: e.target.value ? Number(e.target.value) : null
                        })
                      }
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small">{isVi ? 'Phụ cấp riêng/tháng (VND)' : 'Personal Allowance'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={editingRate.personal_allowance ?? 0}
                      onChange={(e) => setEditingRate({ ...editingRate, personal_allowance: Number(e.target.value) })}
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small">{isVi ? 'Thưởng KPI riêng (VND)' : 'Personal KPI Bonus'}</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      placeholder={isVi ? 'Trống = theo hạng KPI' : 'Empty = by grade'}
                      value={editingRate.personal_kpi_bonus_override ?? ''}
                      onChange={(e) =>
                        setEditingRate({
                          ...editingRate,
                          personal_kpi_bonus_override: e.target.value ? Number(e.target.value) : null
                        })
                      }
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small">{isVi ? 'Ghi chú thỏa thuận' : 'Custom Notes'}</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={editingRate.custom_notes ?? ''}
                      onChange={(e) => setEditingRate({ ...editingRate, custom_notes: e.target.value })}
                    />
                  </div>
                  <div className="col-md-3 d-flex align-items-end">
                    <div className="form-check">
                      <input
                        id="seniorityExemptCheck"
                        type="checkbox"
                        className="form-check-input"
                        checked={Boolean(editingRate.seniority_exempt)}
                        onChange={(e) => setEditingRate({ ...editingRate, seniority_exempt: e.target.checked })}
                      />
                      <label htmlFor="seniorityExemptCheck" className="form-check-label small">
                        {isVi ? 'Miễn cộng thâm niên' : 'Seniority exempt'}
                      </label>
                    </div>
                  </div>
                  <div className="col-md-3 d-flex align-items-end gap-2">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={saveIndividualRateMutation.isPending}
                      onClick={() =>
                        saveIndividualRateMutation.mutate({
                          staffId: editingRate.employee_code,
                          payload: {
                            base_hourly_rate: Number(editingRate.base_hourly_rate || 0),
                            tax_tier: editingRate.tax_tier || 'TIER_1',
                            fixed_monthly_salary: editingRate.fixed_monthly_salary ?? null,
                            personal_allowance: Number(editingRate.personal_allowance || 0),
                            personal_kpi_bonus_override: editingRate.personal_kpi_bonus_override ?? null,
                            seniority_exempt: Boolean(editingRate.seniority_exempt),
                            custom_notes: editingRate.custom_notes || null
                          }
                        })
                      }
                    >
                      {isVi ? 'Lưu mức riêng' : 'Save'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => setEditingRate(null)}
                    >
                      {isVi ? 'Hủy' : 'Cancel'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.84rem' }}>
                <thead className="table-light">
                  <tr>
                    <th>{isVi ? 'Nhân sự' : 'Staff'}</th>
                    <th>{isVi ? 'Khoa / Chức vụ' : 'Dept / Role'}</th>
                    <th>{isVi ? 'Đơn giá giờ' : 'Hourly Rate'}</th>
                    <th>{isVi ? 'Lương cứng riêng' : 'Fixed Salary'}</th>
                    <th>{isVi ? 'Phụ cấp riêng' : 'Allowance'}</th>
                    <th>{isVi ? 'Thưởng KPI riêng' : 'KPI Override'}</th>
                    <th className="text-end">{isVi ? 'Chỉnh sửa' : 'Edit'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingRates ? (
                    <tr>
                      <td colSpan={7} className="text-center py-4 text-muted">
                        {isVi ? 'Đang tải danh sách mức lương...' : 'Loading pay rates...'}
                      </td>
                    </tr>
                  ) : (
                    filteredRates.slice(0, 50).map((r: any) => (
                      <tr key={r.employee_code}>
                        <td>
                          <div className="fw-semibold">{r.staff_name || r.employee_code}</div>
                          <div className="text-muted font-monospace" style={{ fontSize: '0.75rem' }}>
                            {r.employee_code}
                          </div>
                        </td>
                        <td>
                          <span>{r.department_code}</span>
                          <span className="text-muted small"> | {r.role}</span>
                        </td>
                        <td className="font-monospace">{fmtVnd(r.base_hourly_rate)}</td>
                        <td className="font-monospace">
                          {r.fixed_monthly_salary ? fmtVnd(r.fixed_monthly_salary) : '-'}
                        </td>
                        <td className="font-monospace">{fmtVnd(r.personal_allowance || 0)}</td>
                        <td className="font-monospace">
                          {r.personal_kpi_bonus_override !== null && r.personal_kpi_bonus_override !== undefined
                            ? fmtVnd(r.personal_kpi_bonus_override)
                            : '-'}
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm py-0 px-2"
                            onClick={() => setEditingRate({ ...r })}
                          >
                            {isVi ? 'Cấu hình' : 'Edit'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PayrollConfigWorkspace;
