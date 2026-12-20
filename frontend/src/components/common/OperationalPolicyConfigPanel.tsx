import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Save, Building2, ShieldCheck, Sliders } from 'lucide-react';
import { configApi, type HospitalPolicyConfig, type SurgePlaybookConfig } from '../../api/configApi';
import { departmentApi, type Department } from '../../api/departmentApi';
import { useTranslation } from '../../i18n/useTranslation';
import { ReportExportToolbar } from './ReportExportToolbar';
import type { ReportColumn } from '../../utils/reportCsv';

export const OperationalPolicyConfigPanel: React.FC<{ focusSection?: 'all' | 'rostering' }> = ({
  focusSection = 'all'
}) => {
  const { lang } = useTranslation();
  const isVi = lang === 'vi';
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const { data: policy } = useQuery({
    queryKey: ['hospitalPolicy'],
    queryFn: () => configApi.getPolicy()
  });

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll()
  });

  const { data: playbooks = [] } = useQuery({
    queryKey: ['surgePlaybooks'],
    queryFn: () => configApi.getSurgePlaybooks()
  });

  const [policyForm, setPolicyForm] = useState<Partial<HospitalPolicyConfig>>({});
  useEffect(() => {
    if (policy) setPolicyForm(policy);
  }, [policy]);

  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [editingPlaybook, setEditingPlaybook] = useState<SurgePlaybookConfig | null>(null);

  const savePolicyMutation = useMutation({
    mutationFn: (payload: Partial<HospitalPolicyConfig>) => configApi.updatePolicy(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospitalPolicy'] });
      queryClient.invalidateQueries({ queryKey: ['systemConfigs'] });
      setFeedback({ type: 'success', msg: isVi ? 'Đã cập nhật tham số vận hành toàn viện.' : 'Saved operational policy.' });
    },
    onError: (err: any) => setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message })
  });

  const saveDeptMutation = useMutation({
    mutationFn: ({ code, payload }: { code: string; payload: Partial<Department> }) =>
      departmentApi.update(code, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      setEditingDept(null);
      setFeedback({ type: 'success', msg: isVi ? 'Đã lưu định mức phân ca & mô hình khoa.' : 'Saved department rostering defaults.' });
    },
    onError: (err: any) => setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message })
  });

  const savePlaybookMutation = useMutation({
    mutationFn: ({ code, payload }: { code: string; payload: Partial<SurgePlaybookConfig> }) =>
      configApi.updateSurgePlaybook(code, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['surgePlaybooks'] });
      setEditingPlaybook(null);
      setFeedback({ type: 'success', msg: isVi ? 'Đã cập nhật kịch bản ứng phó tăng cường.' : 'Saved surge playbook config.' });
    },
    onError: (err: any) => setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message })
  });

  const deptCols: ReportColumn<Department>[] = [
    { key: 'department_code', label: isVi ? 'Mã khoa' : 'Code' },
    { key: 'name', label: isVi ? 'Tên khoa' : 'Department' },
    { key: 'default_rotation_model', label: isVi ? 'Mô hình lịch mặc định' : 'Rotation Model' },
    { key: 'min_doctors_per_shift', label: isVi ? 'BS tối thiểu/ca' : 'Min Docs' },
    { key: 'min_nurses_per_shift', label: isVi ? 'ĐD tối thiểu/ca' : 'Min Nurses' },
    { key: 'min_techs_per_shift', label: isVi ? 'KTV tối thiểu/ca' : 'Min Techs' },
    { key: 'min_day_office_staff', label: isVi ? 'NV hành chính ngày' : 'Min Day Staff' }
  ];

  return (
    <div className="d-flex flex-column gap-3">
      {feedback && (
        <div className={`alert alert-${feedback.type} py-2 mb-0 d-flex justify-content-between align-items-center`}>
          <span className="small">{feedback.msg}</span>
          <button type="button" className="btn-close btn-sm" onClick={() => setFeedback(null)} />
        </div>
      )}

      {focusSection === 'all' && (
        <div className="card border shadow-sm">
          <div className="card-header bg-white py-3 d-flex justify-content-between align-items-center">
            <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
              <Sliders size={16} className="text-primary" />
              <span>{isVi ? 'Ngưỡng chấm công, Nghỉ phép, OT & Cảnh báo hồ sơ động' : 'Dynamic Attendance, Leave, OT & Compliance Thresholds'}</span>
            </h6>
            <button
              type="button"
              className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1"
              disabled={savePolicyMutation.isPending}
              onClick={() => savePolicyMutation.mutate(policyForm)}
            >
              <Save size={14} />
              <span>{isVi ? 'Lưu tham số' : 'Save Thresholds'}</span>
            </button>
          </div>
          <div className="card-body">
            <div className="row g-2">
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Ngưỡng đi trễ (phút)' : 'Late Threshold (min)'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={policyForm.late_threshold_minutes ?? 15}
                  onChange={(e) => setPolicyForm({ ...policyForm, late_threshold_minutes: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Ngưỡng về sớm (phút)' : 'Early Leave (min)'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={policyForm.early_leave_threshold_minutes ?? 15}
                  onChange={(e) => setPolicyForm({ ...policyForm, early_leave_threshold_minutes: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Tự duyệt quá ca <= (phút)' : 'Auto-Approve Overrun (min)'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={policyForm.auto_approve_overrun_minutes ?? 30}
                  onChange={(e) => setPolicyForm({ ...policyForm, auto_approve_overrun_minutes: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Quá ca bất thường >= (phút)' : 'Irregular Overrun (min)'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={policyForm.irregular_overrun_minutes ?? 120}
                  onChange={(e) => setPolicyForm({ ...policyForm, irregular_overrun_minutes: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Trần giờ OT năm (giờ)' : 'Annual OT Ceiling (hrs)'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={policyForm.annual_ot_ceiling_hours ?? 200}
                  onChange={(e) => setPolicyForm({ ...policyForm, annual_ot_ceiling_hours: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Phép năm tiêu chuẩn (ngày)' : 'Default Annual Leave'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={policyForm.default_annual_leave_days ?? 12}
                  onChange={(e) => setPolicyForm({ ...policyForm, default_annual_leave_days: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Cảnh báo hết CCHN (ngày)' : 'License Expiry Warn'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={policyForm.license_expiry_warning_days ?? 30}
                  onChange={(e) => setPolicyForm({ ...policyForm, license_expiry_warning_days: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Cảnh báo hết HĐLĐ (ngày)' : 'Contract Expiry Warn'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  value={policyForm.contract_expiry_warning_days ?? 30}
                  onChange={(e) => setPolicyForm({ ...policyForm, contract_expiry_warning_days: Number(e.target.value) })}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="card border shadow-sm">
        <div className="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
            <Building2 size={16} className="text-primary" />
            <span>{isVi ? 'Định mức nhân lực tối thiểu & Mô hình trực theo Khoa' : 'Department Staffing & Rotation Model Config'}</span>
          </h6>
          <ReportExportToolbar
            compact
            csvOnly
            filename="dinh_muc_truc_theo_khoa"
            title={isVi ? 'Định mức nhân lực & Mô hình trực theo Khoa' : 'Department Rostering Config'}
            columns={deptCols}
            rows={departments}
          />
        </div>
        <div className="card-body">
          {editingDept && (
            <div className="p-3 mb-3 rounded border bg-light">
              <div className="fw-bold small mb-2">
                {editingDept.department_code} - {editingDept.name}
              </div>
              <div className="row g-2 align-items-end">
                <div className="col-md-3">
                  <label className="form-label small">{isVi ? 'Mô hình lịch' : 'Rotation Model'}</label>
                  <select
                    className="form-select form-select-sm"
                    value={editingDept.default_rotation_model || 'FIXED_3_SHIFTS'}
                    onChange={(e) => setEditingDept({ ...editingDept, default_rotation_model: e.target.value as any })}
                  >
                    <option value="FIXED_3_SHIFTS">FIXED_3_SHIFTS (3 ca)</option>
                    <option value="HYBRID_24H">HYBRID_24H (Hành chính + Trực)</option>
                    <option value="DAY_OFFICE">DAY_OFFICE (Hành chính)</option>
                  </select>
                </div>
                <div className="col-md-2">
                  <label className="form-label small">{isVi ? 'BS tối thiểu' : 'Min Doctors'}</label>
                  <input
                    type="number"
                    className="form-control form-control-sm"
                    value={editingDept.min_doctors_per_shift ?? 1}
                    onChange={(e) => setEditingDept({ ...editingDept, min_doctors_per_shift: Number(e.target.value) })}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label small">{isVi ? 'ĐD tối thiểu' : 'Min Nurses'}</label>
                  <input
                    type="number"
                    className="form-control form-control-sm"
                    value={editingDept.min_nurses_per_shift ?? 2}
                    onChange={(e) => setEditingDept({ ...editingDept, min_nurses_per_shift: Number(e.target.value) })}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label small">{isVi ? 'KTV tối thiểu' : 'Min Techs'}</label>
                  <input
                    type="number"
                    className="form-control form-control-sm"
                    value={editingDept.min_techs_per_shift ?? 0}
                    onChange={(e) => setEditingDept({ ...editingDept, min_techs_per_shift: Number(e.target.value) })}
                  />
                </div>
                <div className="col-md-3 d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      saveDeptMutation.mutate({
                        code: editingDept.department_code,
                        payload: {
                          default_rotation_model: editingDept.default_rotation_model,
                          min_doctors_per_shift: editingDept.min_doctors_per_shift,
                          min_nurses_per_shift: editingDept.min_nurses_per_shift,
                          min_techs_per_shift: editingDept.min_techs_per_shift
                        }
                      })
                    }
                  >
                    {isVi ? 'Lưu khoa' : 'Save'}
                  </button>
                  <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditingDept(null)}>
                    {isVi ? 'Hủy' : 'Cancel'}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="table-responsive">
            <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.84rem' }}>
              <thead className="table-light">
                <tr>
                  <th>{isVi ? 'Khoa phòng' : 'Department'}</th>
                  <th>{isVi ? 'Mô hình lịch' : 'Rotation Model'}</th>
                  <th>{isVi ? 'BS / ca' : 'Min Docs'}</th>
                  <th>{isVi ? 'ĐD / ca' : 'Min Nurses'}</th>
                  <th>{isVi ? 'KTV / ca' : 'Min Techs'}</th>
                  <th className="text-end">{isVi ? 'Sửa' : 'Edit'}</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((d) => (
                  <tr key={d.department_code}>
                    <td>
                      <strong>{d.department_code}</strong> - {d.name}
                    </td>
                    <td><span className="badge bg-light text-dark border">{d.default_rotation_model || 'FIXED_3_SHIFTS'}</span></td>
                    <td className="font-monospace">{d.min_doctors_per_shift ?? 1}</td>
                    <td className="font-monospace">{d.min_nurses_per_shift ?? 2}</td>
                    <td className="font-monospace">{d.min_techs_per_shift ?? 0}</td>
                    <td className="text-end">
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm py-0 px-2"
                        onClick={() => setEditingDept({ ...d })}
                      >
                        {isVi ? 'Cấu hình' : 'Edit'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card border shadow-sm">
        <div className="card-header bg-white py-3">
          <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
            <ShieldCheck size={16} className="text-danger" />
            <span>{isVi ? 'Kịch bản ứng phó tăng cường (Surge Playbooks)' : 'Surge Playbooks Configuration'}</span>
          </h6>
        </div>
        <div className="card-body">
          {editingPlaybook && (
            <div className="p-3 mb-3 rounded border bg-light">
              <div className="fw-bold small mb-2">
                {editingPlaybook.playbook_code} - {editingPlaybook.title_vi}
              </div>
              <div className="row g-2 align-items-end">
                <div className="col-md-3">
                  <label className="form-label small">{isVi ? 'Nhân sự tăng cường tối thiểu' : 'Min Extra Staff'}</label>
                  <input
                    type="number"
                    className="form-control form-control-sm"
                    value={editingPlaybook.min_staff_extra}
                    onChange={(e) => setEditingPlaybook({ ...editingPlaybook, min_staff_extra: Number(e.target.value) })}
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small">{isVi ? 'Giờ OT tối đa/ngày' : 'Max Daily OT Hours'}</label>
                  <input
                    type="number"
                    step="0.5"
                    className="form-control form-control-sm"
                    value={editingPlaybook.max_daily_ot_hours}
                    onChange={(e) => setEditingPlaybook({ ...editingPlaybook, max_daily_ot_hours: Number(e.target.value) })}
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small">{isVi ? 'Hệ số phụ cấp tăng cường' : 'Allowance Mult'}</label>
                  <input
                    type="number"
                    step="0.1"
                    className="form-control form-control-sm"
                    value={editingPlaybook.recommended_allowance_multiplier}
                    onChange={(e) =>
                      setEditingPlaybook({ ...editingPlaybook, recommended_allowance_multiplier: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="col-md-3 d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      savePlaybookMutation.mutate({
                        code: editingPlaybook.playbook_code,
                        payload: {
                          min_staff_extra: editingPlaybook.min_staff_extra,
                          max_daily_ot_hours: editingPlaybook.max_daily_ot_hours,
                          recommended_allowance_multiplier: editingPlaybook.recommended_allowance_multiplier
                        }
                      })
                    }
                  >
                    {isVi ? 'Lưu kịch bản' : 'Save'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => setEditingPlaybook(null)}
                  >
                    {isVi ? 'Hủy' : 'Cancel'}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="table-responsive">
            <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.84rem' }}>
              <thead className="table-light">
                <tr>
                  <th>{isVi ? 'Mã kịch bản' : 'Code'}</th>
                  <th>{isVi ? 'Tên kịch bản' : 'Title'}</th>
                  <th>{isVi ? 'Thêm tối thiểu' : 'Min Extra'}</th>
                  <th>{isVi ? 'OT tối đa/ngày' : 'Max OT'}</th>
                  <th>{isVi ? 'Hệ số phụ cấp' : 'Mult'}</th>
                  <th className="text-end">{isVi ? 'Sửa' : 'Edit'}</th>
                </tr>
              </thead>
              <tbody>
                {playbooks.map((pb) => (
                  <tr key={pb.playbook_code}>
                    <td className="font-monospace fw-bold">{pb.playbook_code}</td>
                    <td>{pb.title_vi}</td>
                    <td className="font-monospace">+{pb.min_staff_extra}</td>
                    <td className="font-monospace">{pb.max_daily_ot_hours}h</td>
                    <td className="font-monospace">x{pb.recommended_allowance_multiplier}</td>
                    <td className="text-end">
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm py-0 px-2"
                        onClick={() => setEditingPlaybook({ ...pb })}
                      >
                        {isVi ? 'Sửa' : 'Edit'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OperationalPolicyConfigPanel;
