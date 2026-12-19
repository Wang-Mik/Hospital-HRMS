import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ClipboardCheck, RefreshCw } from 'lucide-react';
import { payrollApi } from '../../api/payrollApi';

interface Props {
  isOperator: boolean;
  canAccount: boolean;
  canCreateRun: boolean;
}

const statusLabel: Record<string, string> = {
  ACCOUNTING_REVIEW: 'Kế toán cần xử lý chênh lệch',
  EMPLOYEE_CONFIRMATION: 'Chờ nhân viên xác nhận',
  READY_FOR_HR: 'Đã xác nhận, chờ HR tạo đợt',
  RUN_CREATED: 'Đã tạo đợt lương',
  CONFIRMED: 'Nhân viên đã xác nhận',
  DISPUTED: 'Nhân viên đề nghị rà soát'
};

const accountingAmountFields = [
  'base_pay', 'night_differential', 'overtime_pay', 'on_call_allowance', 'surgery_allowance',
  'education_allowance', 'specialty_allowance', 'tenure_allowance', 'job_category_allowance',
  'kpi_bonus', 'social_insurance', 'tax_deductions', 'other_deductions'
];
const amountLabel: Record<string, string> = {
  base_pay: 'Lương cơ bản', night_differential: 'Phụ cấp ca đêm', overtime_pay: 'Tiền làm thêm',
  on_call_allowance: 'Phụ cấp trực', surgery_allowance: 'Phụ cấp phẫu thuật',
  education_allowance: 'Phụ cấp học vị', specialty_allowance: 'Phụ cấp chuyên khoa',
  tenure_allowance: 'Phụ cấp thâm niên', job_category_allowance: 'Phụ cấp nhóm nghề',
  kpi_bonus: 'Thưởng KPI', social_insurance: 'BHXH', tax_deductions: 'Thuế',
  other_deductions: 'Khấu trừ khác'
};

export const PayrollReconciliationPanel: React.FC<Props> = ({ isOperator, canAccount, canCreateRun }) => {
  const queryClient = useQueryClient();
  const [activeBatchId, setActiveBatchId] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [accountingEdits, setAccountingEdits] = useState<Record<string, Record<string, number>>>({});
  const [employeeNotes, setEmployeeNotes] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState('');

  const batchesQuery = useQuery({ queryKey: ['payrollReconciliationBatches'], queryFn: payrollApi.getReconciliationBatches, enabled: isOperator });
  const mineQuery = useQuery({ queryKey: ['myPayrollReconciliationRows'], queryFn: payrollApi.getMyReconciliationRows });
  const batchId = activeBatchId || batchesQuery.data?.[0]?.id || '';
  const batchQuery = useQuery({ queryKey: ['payrollReconciliationBatch', batchId], queryFn: () => payrollApi.getReconciliationBatch(batchId), enabled: Boolean(isOperator && batchId) });
  const batch = batchQuery.data;
  const myPendingRows = useMemo(() => (mineQuery.data || []).filter((row: any) => row.row_status === 'EMPLOYEE_CONFIRMATION'), [mineQuery.data]);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['payrollReconciliationBatches'] }),
      queryClient.invalidateQueries({ queryKey: ['myPayrollReconciliationRows'] }),
      queryClient.invalidateQueries({ queryKey: ['payrollReconciliationBatch'] }),
      queryClient.invalidateQueries({ queryKey: ['payrollRuns'] }),
      queryClient.invalidateQueries({ queryKey: ['runSlips'] })
    ]);
  };

  const resolveMutation = useMutation({
    mutationFn: ({ rowId, values, resolution_note }: any) => payrollApi.resolveReconciliationRow(rowId, { values, resolution_note }),
    onSuccess: refresh,
    onError: (error: any) => setErrorMessage(error?.response?.data?.message || error.message)
  });
  const decisionMutation = useMutation({
    mutationFn: ({ rowId, decision, note }: any) => payrollApi.decideReconciliationRow(rowId, { decision, note }),
    onSuccess: refresh,
    onError: (error: any) => setErrorMessage(error?.response?.data?.message || error.message)
  });
  const createRunMutation = useMutation({
    mutationFn: payrollApi.createOfficialPayrollRun,
    onSuccess: async () => { setErrorMessage(''); await refresh(); },
    onError: (error: any) => setErrorMessage(error?.response?.data?.message || error.message)
  });

  const money = (value: unknown) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(value || 0));
  const showPanel = (isOperator && (batchesQuery.data?.length || 0) > 0) || myPendingRows.length > 0;
  if (!showPanel) return null;

  return (
    <section className="card border-0 shadow-sm rounded-3 mb-4">
      <div className="card-body p-3 p-md-4">
        <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
          <div>
            <div className="d-flex align-items-center gap-2 fw-bold text-dark"><ClipboardCheck size={18} />Đối soát bảng lương</div>
            <div className="small text-muted mt-1">Kế toán nhập liệu → xử lý chênh lệch → nhân viên xác nhận → HR tạo đợt lương chính thức.</div>
          </div>
          <button type="button" className="wd-pill-btn-outline" onClick={() => void refresh()} aria-label="Tải lại đối soát"><RefreshCw size={14} /></button>
        </div>
        {errorMessage && <div className="alert alert-danger py-2 small">{errorMessage}</div>}

        {myPendingRows.length > 0 && (
          <div className="border rounded-3 p-3 mb-3">
            <div className="fw-semibold mb-2">Phiếu lương đang chờ bạn xác nhận</div>
            {myPendingRows.map((row: any) => (
              <div key={row.row_id} className="d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-2 border-top py-2">
                <div>
                  <div className="fw-semibold">{row.period_start} đến {row.period_end}</div>
                  <div className="small text-muted">Thực nhận theo kế toán: <strong>{money(row.accounting_values?.net_pay)}</strong> · Dự tính hệ thống: {money(row.forecast_values?.net_pay)}</div>
                  {row.accountant_resolution && <div className="small text-muted">Giải trình kế toán: {row.accountant_resolution}</div>}
                </div>
                <div className="d-flex flex-wrap gap-2 align-items-center">
                  <input className="wd-input" style={{ minWidth: 220 }} value={employeeNotes[row.row_id] || ''} onChange={(event) => setEmployeeNotes((old) => ({ ...old, [row.row_id]: event.target.value }))} placeholder="Lý do nếu đề nghị rà soát" />
                  <button type="button" className="wd-pill-btn-outline" disabled={decisionMutation.isPending} onClick={() => { setErrorMessage(''); decisionMutation.mutate({ rowId: row.row_id, decision: 'DISPUTED', note: employeeNotes[row.row_id] }); }}>Đề nghị rà soát</button>
                  <button type="button" className="wd-pill-btn-primary" disabled={decisionMutation.isPending} onClick={() => { setErrorMessage(''); decisionMutation.mutate({ rowId: row.row_id, decision: 'CONFIRMED' }); }}><CheckCircle2 size={14} /> Xác nhận</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {isOperator && (batchesQuery.data?.length || 0) > 0 && (
          <>
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
              <label className="wd-label mb-0">Lô đối soát</label>
              <select className="wd-select" value={batchId} onChange={(event) => setActiveBatchId(event.target.value)}>
                {(batchesQuery.data || []).map((item: any) => <option key={item.id} value={item.id}>{item.period_start} – {item.period_end} · {statusLabel[item.status] || item.status}</option>)}
              </select>
            </div>
            {batch && (
              <>
                <div className="small text-muted mb-2">Trạng thái: <strong>{statusLabel[batch.status] || batch.status}</strong> · {batch.confirmed_count || 0} / {batch.staff_count || batch.rows?.length || 0} xác nhận</div>
                <div className="table-responsive border rounded-2">
                  <table className="table table-sm align-middle mb-0">
                    <thead><tr><th>Nhân viên</th><th>Trạng thái</th><th>Thực nhận kế toán</th><th>Thực nhận dự tính</th><th>Chênh lệch</th>{canAccount && <th>Thao tác kế toán</th>}</tr></thead>
                    <tbody>
                      {(batch.rows || []).map((row: any) => (
                        <tr key={row.id}>
                          <td>
                            <div className="fw-semibold">{row.staff_id}</div>
                            <div className="small text-muted">{[row.last_name, row.first_name].filter(Boolean).join(' ')}</div>
                            {row.accountant_resolution && <div className="small text-warning mt-1">{row.accountant_resolution}</div>}
                          </td>
                          <td>{statusLabel[row.status] || row.status}</td>
                          <td>{money(row.accounting_values?.net_pay)}</td>
                          <td>{money(row.forecast_values?.net_pay)}</td>
                          <td>{Object.keys(row.differences || {}).length ? <span className="text-danger"><AlertTriangle size={13} /> {Object.entries(row.differences).map(([key, value]) => `${key}: ${money(value)}`).join('; ')}</span> : 'Khớp'}</td>
                          {canAccount && <td>{['ACCOUNTING_REVIEW', 'DISPUTED'].includes(row.status) ? (
                            <div className="d-flex flex-column gap-1">
                              <details>
                                <summary className="small text-primary cursor-pointer">Kiểm tra / sửa khoản kế toán</summary>
                                <div className="row g-2 mt-1">
                                  {accountingAmountFields.map((field) => (
                                    <div className="col-6" key={field}>
                                      <label className="small text-muted">{amountLabel[field]}</label>
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        className="wd-input w-100"
                                        value={accountingEdits[row.id]?.[field] ?? Number(row.accounting_values?.[field] || 0)}
                                        onChange={(event) => {
                                          const nextValue = Number(event.target.value || 0);
                                          setAccountingEdits((old) => {
                                            const values = { ...old[row.id], ...(row.accounting_values || {}), [field]: nextValue };
                                            values.net_pay = accountingAmountFields.slice(0, 10).reduce((sum, key) => sum + Number(values[key] || 0), 0)
                                              - ['social_insurance', 'tax_deductions', 'other_deductions'].reduce((sum, key) => sum + Number(values[key] || 0), 0);
                                            return { ...old, [row.id]: values };
                                          });
                                        }}
                                      />
                                    </div>
                                  ))}
                                  <div className="col-12 small text-muted">Thực nhận sau điều chỉnh: {money(accountingEdits[row.id]?.net_pay ?? row.accounting_values?.net_pay)}</div>
                                </div>
                              </details>
                              <input className="wd-input" value={resolutionNotes[row.id] || ''} onChange={(event) => setResolutionNotes((old) => ({ ...old, [row.id]: event.target.value }))} placeholder="Ghi căn cứ giải quyết" />
                              {row.employee_note && <small className="text-muted">Nhân viên: {row.employee_note}</small>}
                              <button type="button" className="wd-pill-btn-outline" disabled={resolveMutation.isPending} onClick={() => { setErrorMessage(''); resolveMutation.mutate({ rowId: row.id, values: accountingEdits[row.id] || row.accounting_values, resolution_note: resolutionNotes[row.id] }); }}>Chuyển nhân viên xác nhận</button>
                            </div>
                          ) : '—'}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {canCreateRun && batch.status === 'READY_FOR_HR' && <div className="d-flex justify-content-end mt-3"><button type="button" className="wd-pill-btn-primary" disabled={createRunMutation.isPending} onClick={() => { setErrorMessage(''); createRunMutation.mutate(batch.id); }}>HR tạo đợt lương chính thức</button></div>}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
};

export default PayrollReconciliationPanel;
