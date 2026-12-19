import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, BookOpenCheck, History, Send, ShieldCheck } from 'lucide-react';
import axiosClient from '../api/axiosClient';
import { useAuthStore } from '../store/authStore';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles';

const DOMAINS = [
  { code: 'PAYROLL', label: 'Lương', help: 'Nguồn lương cơ bản là hợp đồng có hiệu lực. Chỉ cấu hình tham số và thành phần được duyệt; hệ thống không chạy công thức code tùy ý.' },
  { code: 'KPI', label: 'KPI', help: 'KPI được chấm theo tháng. Ngày/tuần là cách xem tiến độ; trọng số mỗi nhóm tiêu chí phải cộng bằng 1.' },
  { code: 'LEAVE', label: 'Nghỉ phép và chế độ', help: 'Mỗi loại nghỉ khai báo nguồn chi trả, có trừ phép năm không và có chặn xếp ca không.' },
  { code: 'LICENSE', label: 'Giấy phép hành nghề', help: 'Cấu hình số ngày chặn trước hạn. Không thể cho phép xếp ca sau ngày hết hạn.' },
];

const templateForDomain = (domain: string) => {
  const scoreKeys = ['discipline', 'task_completion', 'work_quality', 'communication', 'competence', 'innovation'];
  const emptyWeights = Object.fromEntries(scoreKeys.map((key) => [key, null]));
  const templates: Record<string, unknown> = {
    PAYROLL: {
      salary_source: 'ACTIVE_CONTRACT', monthly_hours: null,
      hours_per_workday: null,
      components: {
        night_multiplier: null, overtime_multiplier: null, social_insurance_rate: null,
        income_tax_rate: null, tax_free_allowance: null, education_allowance: {},
        specialty_allowance: {}, tenure_allowance: {}, job_category_allowance: {},
        on_call_allowance: null, surgery_allowance: null, kpi_bonus_cap: null,
        kpi_bonus_by_grade: { GRADE_A: null, GRADE_B: null, GRADE_C: null, GRADE_D: null },
        discipline_deduction_cap: null
      }
    },
    KPI: {
      period: 'MONTH',
      weights: { DOCTOR: { ...emptyWeights }, NURSE: { ...emptyWeights }, TECHNICIAN: { ...emptyWeights }, STAFF: { ...emptyWeights }, ORDERLY: { ...emptyWeights } },
      metrics: {
        monthly_target_shifts: null, hours_per_shift: null, task_completion_ratio: null,
        score_if_scheduled_target_met: null, score_if_scheduled_target_missed: null,
        attendance_bonus: null, minimum_task_score: null, incident_penalty_cap: null,
        grade_thresholds: { A: null, B: null, C: null }
      }
    },
    LEAVE: {
      types: {
        ANNUAL: { pay_source: null, deduct_annual_balance: null, blocks_roster: null, counting_method: 'WORKING_DAYS', calendar: { working_weekdays: [1, 2, 3, 4, 5], holidays: [] } },
        SICK: { pay_source: null, deduct_annual_balance: null, blocks_roster: null, counting_method: 'CALENDAR_DAYS', calendar: { working_weekdays: [1, 2, 3, 4, 5], holidays: [] } },
        UNPAID: { pay_source: null, deduct_annual_balance: null, blocks_roster: null, counting_method: 'WORKING_DAYS', calendar: { working_weekdays: [1, 2, 3, 4, 5], holidays: [] } },
        MATERNITY: { pay_source: null, deduct_annual_balance: null, blocks_roster: null, counting_method: 'CALENDAR_DAYS', calendar: { working_weekdays: [1, 2, 3, 4, 5], holidays: [] } },
        PATERNITY: {
          pay_source: 'SOCIAL_INSURANCE', deduct_annual_balance: false, blocks_roster: true, counting_method: 'WORKING_DAYS', calendar: { working_weekdays: [1, 2, 3, 4, 5], holidays: [] },
          paternity: { max_days_after_birth: 60, premature_before_weeks: 32, second_child_effective_from: '', days_by_condition: { STANDARD: 5, COMPLICATED: 7, MULTIPLE: 10, MULTIPLE_CESAREAN: 14, SECOND_CHILD_CONDITION: 10 } }
        }
      }
    },
    LICENSE: { block_days_before_expiry: 30, allow_after_expiration: false },
  };
  return JSON.stringify(templates[domain] || {}, null, 2);
};

const todayLocal = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const HRRuleConfigurationPanel: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const [domain, setDomain] = useState('PAYROLL');
  const [effectiveFrom, setEffectiveFrom] = useState(todayLocal);
  const [effectiveTo, setEffectiveTo] = useState('');
  const [rulesText, setRulesText] = useState(() => templateForDomain('PAYROLL'));
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const isApprover = hasAnyRole(user, ROLE_GROUPS.HOSPITAL_APPROVERS);
  const isHr = hasAnyRole(user, ROLE_GROUPS.HR_OPERATIONS);
  const activeDomain = DOMAINS.find((item) => item.code === domain)!;
  const versionsQuery = useQuery({
    queryKey: ['hrRuleVersions', domain],
    queryFn: async () => (await axiosClient.get(`/hr/config/${domain}`)).data?.data || []
  });
  const versions = versionsQuery.data || [];
  const effectiveQuery = useQuery({
    queryKey: ['hrEffectiveRule', domain],
    queryFn: async () => (await axiosClient.get(`/hr/config/${domain}/effective`)).data?.data || null
  });
  const payrollEffectiveQuery = useQuery({
    queryKey: ['hrEffectiveRule', 'PAYROLL', 'hr-appendix'],
    queryFn: async () => (await axiosClient.get('/hr/config/PAYROLL/effective')).data?.data || null
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['hrRuleVersions', domain] }),
      queryClient.invalidateQueries({ queryKey: ['hrEffectiveRule', domain] })
    ]);
  };
  const createDraft = useMutation({
    mutationFn: async () => {
      let rules: unknown;
      try { rules = JSON.parse(rulesText); }
      catch { throw new Error('Cấu hình JSON không hợp lệ. Kiểm tra dấu ngoặc và dấu phẩy.'); }
      const response = await axiosClient.post(`/hr/config/${domain}`, { effective_from: effectiveFrom, effective_to: effectiveTo || null, rules });
      return response.data?.data;
    },
    onSuccess: async (saved) => {
      setErrorMessage('');
      setMessage(`Đã lưu bản nháp v${saved?.version_no || ''}. Hãy gửi duyệt để áp dụng.`);
      await refresh();
    },
    onError: (error: any) => setErrorMessage(error?.response?.data?.message || error.message)
  });
  const transition = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'submit' | 'approve' }) => {
      const response = await axiosClient.post(`/hr/config/${id}/${action}`);
      return response.data;
    },
    onSuccess: async () => { setErrorMessage(''); setMessage('Đã cập nhật trạng thái phê duyệt.'); await refresh(); },
    onError: (error: any) => setErrorMessage(error?.response?.data?.message || error.message)
  });
  const activeRules = useMemo(() => effectiveQuery.data?.rules_json || {}, [effectiveQuery.data]);
  const currentPayrollRules = payrollEffectiveQuery.data?.rules_json || null;
  const currentPayrollComponents = currentPayrollRules?.components || {};
  const formatVnd = (value: unknown) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(value) || 0);

  return (
    <div className="d-flex flex-column gap-3">
      <div className="alert alert-info py-2 small mb-0"><BookOpenCheck size={16} className="me-2" />{activeDomain.help}</div>
      {message && <div className="alert alert-success py-2 small mb-0">{message}</div>}
      {errorMessage && <div className="alert alert-danger py-2 small mb-0"><AlertCircle size={15} className="me-2" />{errorMessage}</div>}

      <div className="card border-0 shadow-sm rounded-3">
        <div className="card-body p-3 p-md-4">
          <div className="d-flex flex-wrap justify-content-between gap-3 mb-3">
            <div>
              <h2 className="h6 fw-bold mb-1">Bộ quy tắc đang có hiệu lực</h2>
              {effectiveQuery.data ? <div className="small text-muted">Phiên bản {effectiveQuery.data.version_no} · từ {String(effectiveQuery.data.effective_from).slice(0, 10)} · duyệt bởi {effectiveQuery.data.approved_by}</div> : <div className="small text-warning">Chưa có phiên bản được duyệt; chức năng phụ thuộc vào cấu hình sẽ không chạy.</div>}
            </div>
            <span className="badge text-bg-light align-self-start">{activeDomain.label}</span>
          </div>
          {effectiveQuery.data && <pre className="small border rounded-2 p-3 bg-light mb-0" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(activeRules, null, 2)}</pre>}
        </div>
      </div>

      {isHr && <div className="card border-0 shadow-sm rounded-3">
        <div className="card-body p-3 p-md-4">
          <h2 className="h6 fw-bold mb-1">Tạo phiên bản cấu hình</h2>
          <p className="small text-muted">Lưu thành bản nháp. Người tạo không được tự phê duyệt. Khi duyệt, phiên bản và tham số cũ được giữ để truy lại theo kỳ.</p>
          <div className="row g-3 mb-3">
            <div className="col-md-5">
              <label className="form-label small fw-semibold">Nhóm cấu hình</label>
              <select className="form-select form-select-sm" value={domain} onChange={(event) => { setDomain(event.target.value); setRulesText(templateForDomain(event.target.value)); }}>{DOMAINS.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}</select>
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold">Có hiệu lực từ</label>
              <input type="date" className="form-control form-control-sm" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} />
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold">Đến hết ngày (tùy chọn)</label>
              <input type="date" className="form-control form-control-sm" value={effectiveTo} min={effectiveFrom} onChange={(event) => setEffectiveTo(event.target.value)} />
            </div>
          </div>
          <div className="alert alert-warning py-2 small">Mẫu có trường <code>null</code> là chỗ bắt buộc nhập. Mẫu chưa phải chính sách của bệnh viện và không có hiệu lực cho đến khi được kiểm tra, phê duyệt.</div>
          <label className="form-label small fw-semibold">Tham số cấu hình (JSON dữ liệu; không hỗ trợ script/code)</label>
          <textarea className="form-control font-monospace small mb-3" rows={13} value={rulesText} onChange={(event) => setRulesText(event.target.value)} spellCheck={false} />
          <div className="d-flex gap-2"><button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setRulesText(templateForDomain(domain))}>Nạp lại mẫu</button><button type="button" className="btn btn-primary btn-sm" disabled={createDraft.isPending} onClick={() => createDraft.mutate()}>{createDraft.isPending ? 'Đang lưu…' : 'Lưu bản nháp'}</button></div>
        </div>
      </div>}

      <div className="card border-0 shadow-sm rounded-3">
        <div className="card-body p-3 p-md-4">
          <h2 className="h6 fw-bold mb-3"><History size={16} className="me-2" />Lịch sử phiên bản và phê duyệt</h2>
          {versionsQuery.isLoading ? <div className="small text-muted">Đang tải…</div> : versions.length === 0 ? <div className="small text-muted">Chưa có phiên bản.</div> : <div className="d-flex flex-column gap-2">
            {versions.map((version: any) => <div key={version.id} className="border rounded-2 p-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div><div className="fw-semibold">v{version.version_no} · {version.status}</div><div className="small text-muted">Hiệu lực từ {String(version.effective_from).slice(0, 10)} · tạo bởi {version.created_by}{version.approved_by ? ` · duyệt bởi ${version.approved_by}` : ''}</div></div>
              <div className="d-flex gap-2">
                {version.status === 'DRAFT' && version.created_by === user?.employee_code && <button type="button" className="btn btn-outline-primary btn-sm" disabled={transition.isPending} onClick={() => transition.mutate({ id: version.id, action: 'submit' })}><Send size={14} className="me-1" />Gửi duyệt</button>}
                {version.status === 'PENDING_APPROVAL' && isApprover && version.created_by !== user?.employee_code && <button type="button" className="btn btn-success btn-sm" disabled={transition.isPending} onClick={() => transition.mutate({ id: version.id, action: 'approve' })}><ShieldCheck size={14} className="me-1" />Phê duyệt</button>}
              </div>
            </div>)}
          </div>}
        </div>
      </div>

      <div className="card border-0 shadow-sm rounded-3">
        <div className="card-body p-3 p-md-4">
          <div className="d-flex flex-wrap align-items-start justify-content-between gap-2 mb-3">
            <div>
              <h2 className="h6 fw-bold mb-1">Phụ lục hướng dẫn HR</h2>
              <p className="small text-muted mb-0">Hướng dẫn thao tác và công thức của bản dự tính. Kế toán vẫn là nguồn của bảng lương chính thức.</p>
            </div>
            {payrollEffectiveQuery.data && <span className="badge text-bg-light">Lương v{payrollEffectiveQuery.data.version_no} · hiệu lực {String(payrollEffectiveQuery.data.effective_from).slice(0, 10)}</span>}
          </div>

          {!currentPayrollRules ? <div className="alert alert-warning small mb-3">Chưa có bộ quy tắc lương được duyệt. Không thể tạo bản dự tính đến khi cấu hình và phê duyệt bộ quy tắc.</div> : <>
            <div className="border rounded-2 p-3 mb-3 bg-light">
              <div className="fw-semibold small mb-2">Công thức dự tính đang áp dụng</div>
              <ol className="small mb-0 ps-3">
                <li>Lương giờ = lương cơ bản trong hợp đồng đang hiệu lực ÷ {Number(currentPayrollRules.monthly_hours || 0)} giờ chuẩn/tháng.</li>
                <li>Lương cơ bản dự tính = lương giờ × (giờ công hợp lệ + ngày nghỉ hưởng lương theo chính sách × {Number(currentPayrollRules.hours_per_workday || 0)} giờ/ngày).</li>
                <li>Phụ cấp đêm = lương giờ × giờ đêm × {Number(currentPayrollComponents.night_multiplier || 0)}; OT được duyệt = lương giờ × giờ OT được duyệt × {Number(currentPayrollComponents.overtime_multiplier || 0)}.</li>
                <li>Thâm niên lấy từ mốc hợp đồng bắt đầu sớm nhất đã lưu đến cuối kỳ; chọn mức cấu hình cao nhất không vượt số năm. Gross = lương cơ bản + phụ cấp đêm/OT/trực/phẫu thuật + phụ cấp theo học vị, chuyên khoa, thâm niên, nhóm nghề + thưởng KPI đã duyệt.</li>
                <li>Khấu trừ dự tính gồm BHXH theo tỷ lệ cấu hình, thuế theo tỷ lệ cấu hình sau giảm trừ, và khoản kỷ luật đã duyệt trong giới hạn cấu hình; net = gross − tổng khấu trừ.</li>
              </ol>
              <div className="small text-warning-emphasis mt-2">Tỷ lệ thuế trong bộ quy tắc là hệ số dự tính, không thay thế phép tính thuế TNCN của kế toán. Số chính thức phải đối chiếu với bảng kế toán.</div>
            </div>
            <div className="table-responsive mb-3">
              <table className="table table-sm align-middle mb-0">
                <tbody>
                  <tr><th>Giờ chuẩn / tháng</th><td>{currentPayrollRules.monthly_hours}</td><th>Giờ / ngày công</th><td>{currentPayrollRules.hours_per_workday}</td></tr>
                  <tr><th>Hệ số ca đêm</th><td>{currentPayrollComponents.night_multiplier}</td><th>Hệ số OT</th><td>{currentPayrollComponents.overtime_multiplier}</td></tr>
                  <tr><th>Tỷ lệ BHXH dự tính</th><td>{(Number(currentPayrollComponents.social_insurance_rate || 0) * 100).toFixed(2)}%</td><th>Tỷ lệ thuế dự tính</th><td>{(Number(currentPayrollComponents.income_tax_rate || 0) * 100).toFixed(2)}%</td></tr>
                  <tr><th>Giảm trừ cấu hình</th><td>{formatVnd(currentPayrollComponents.tax_free_allowance)}</td><th>Trần khấu trừ kỷ luật</th><td>{formatVnd(currentPayrollComponents.discipline_deduction_cap)}</td></tr>
                </tbody>
              </table>
            </div>
            <details className="small mb-3">
              <summary className="fw-semibold">Bảng phụ cấp theo học vị, chuyên khoa, thâm niên, nhóm nghề và KPI</summary>
              <pre className="border rounded-2 p-3 bg-light mt-2 mb-0" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify({ education_allowance: currentPayrollComponents.education_allowance, specialty_allowance: currentPayrollComponents.specialty_allowance, tenure_allowance: currentPayrollComponents.tenure_allowance, job_category_allowance: currentPayrollComponents.job_category_allowance, kpi_bonus_by_grade: currentPayrollComponents.kpi_bonus_by_grade, kpi_bonus_cap: currentPayrollComponents.kpi_bonus_cap, on_call_allowance: currentPayrollComponents.on_call_allowance, surgery_allowance: currentPayrollComponents.surgery_allowance }, null, 2)}</pre>
            </details>
          </>}

          <h3 className="small fw-bold mt-3">Quy trình xử lý bảng lương</h3>
          <ol className="small ps-3 mb-3">
            <li>Tạo bản dự tính hệ thống cho kỳ; xử lý cảnh báo thiếu hợp đồng, công hoặc quy tắc trước khi gửi đối chiếu.</li>
            <li>Kế toán nhập file CSV/XLSX. Nếu Excel theo vùng Việt Nam dùng dấu chấm phẩy, bộ đọc nhận dấu phẩy, chấm phẩy hoặc tab; kiểm tra mã nhân viên, kỳ, dòng trùng và tổng tiền trước khi nạp.</li>
            <li>Kế toán xử lý từng chênh lệch rồi gửi dòng lương cho nhân viên xác nhận. Nhân viên có thể báo sai lệch; kế toán phải giải quyết trước khi gửi lại xác nhận.</li>
            <li>Chỉ khi toàn bộ nhân viên xác nhận, HR mới tạo đợt chính thức từ lô đối soát. Người có quyền duyệt kiểm tra rồi hoàn tất chi trả; kỳ đã duyệt không tự tính lại.</li>
          </ol>
          <div className="alert alert-info small mb-3">Khi import nhầm: không nhập đè kỳ chính thức. Dừng tại lô đối soát, kiểm tra kỳ và mã nhân viên, yêu cầu kế toán xử lý lại dòng sai; mọi lần nạp lại cùng file được nhận diện để tránh tạo lô trùng.</div>

          <h3 className="small fw-bold">Glossary</h3>
          <dl className="row small mb-0">
            <dt className="col-md-3">Dự tính</dt><dd className="col-md-9">Kết quả tham khảo từ hợp đồng, công, nghỉ và phiên bản quy tắc được duyệt; chưa phải khoản chi trả.</dd>
            <dt className="col-md-3">Cutoff</dt><dd className="col-md-9">Thời điểm cuối được lấy dữ liệu chấm công và OT vào bản dự tính.</dd>
            <dt className="col-md-3">OT</dt><dd className="col-md-9">Giờ vượt ca đã được người có thẩm quyền duyệt; giờ đang chờ duyệt không được tính như OT đã chốt.</dd>
            <dt className="col-md-3">Nghỉ hưởng lương / BHXH</dt><dd className="col-md-9">Nghỉ hưởng lương do bệnh viện chi theo chính sách đã lưu; nghỉ BHXH là chế độ có nguồn chi trả BHXH và không tự trừ phép năm.</dd>
            <dt className="col-md-3">Phiên bản quy tắc</dt><dd className="col-md-9">Thông số có ngày hiệu lực, người tạo và người duyệt. Mỗi kỳ lưu phiên bản đã dùng để tra cứu lại.</dd>
            <dt className="col-md-3">Đối soát</dt><dd className="col-md-9">So sánh từng khoản dự tính với số do kế toán cung cấp, giải quyết chênh lệch, rồi lấy xác nhận của nhân viên.</dd>
          </dl>
          <div className="small text-muted border-top mt-3 pt-3">Đầu mối theo bước: kế toán xử lý số liệu/chênh lệch; HR quản lý hợp đồng, quy tắc và tạo đợt chính thức; người có quyền phê duyệt duyệt cấu hình và đợt chi trả. Việc sửa cấu hình cần người tạo và người duyệt khác nhau.</div>
        </div>
      </div>
    </div>
  );
};

export default HRRuleConfigurationPanel;
