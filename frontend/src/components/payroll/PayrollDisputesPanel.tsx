import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MessageSquareWarning, CheckCircle2, XCircle } from 'lucide-react';
import { payrollApi, type PaySlipDispute } from '../../api/payrollApi';
import { useTranslation } from '../../i18n/useTranslation';
import { ReportExportToolbar } from '../common/ReportExportToolbar';
import type { ReportColumn } from '../../utils/reportCsv';

interface PayrollDisputesPanelProps {
  onSuccess?: (msg: string) => void;
}

export const PayrollDisputesPanel: React.FC<PayrollDisputesPanelProps> = ({ onSuccess }) => {
  const { lang } = useTranslation();
  const isVi = lang === 'vi';
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedDispute, setSelectedDispute] = useState<PaySlipDispute | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [updatedNetPay, setUpdatedNetPay] = useState<string>('');
  const [updatedKpiBonus, setUpdatedKpiBonus] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: disputes = [], isLoading } = useQuery({
    queryKey: ['payrollDisputes', statusFilter],
    queryFn: () => payrollApi.getDisputes(statusFilter !== 'ALL' ? { status: statusFilter } : undefined)
  });

  const resolveMutation = useMutation({
    mutationFn: ({
      id,
      status,
      note,
      netPay,
      kpiBonus
    }: {
      id: string;
      status: 'RESOLVED' | 'REJECTED';
      note: string;
      netPay?: number;
      kpiBonus?: number;
    }) => {
      const updatedSlip: any = {};
      if (netPay !== undefined && !Number.isNaN(netPay)) updatedSlip.net_pay = netPay;
      if (kpiBonus !== undefined && !Number.isNaN(kpiBonus)) updatedSlip.kpi_bonus = kpiBonus;
      return payrollApi.resolveDispute(id, {
        status,
        resolution_note: note,
        updated_slip: Object.keys(updatedSlip).length > 0 ? updatedSlip : undefined
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payrollDisputes'] });
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      queryClient.invalidateQueries({ queryKey: ['payrollRuns'] });
      setSelectedDispute(null);
      setResolutionNote('');
      setUpdatedNetPay('');
      setUpdatedKpiBonus('');
      setErrorMsg(null);
      onSuccess?.(isVi ? 'Đã xử lý và phản hồi khiếu nại bảng lương.' : 'Resolved payroll dispute.');
    },
    onError: (err: any) => {
      setErrorMsg(err?.response?.data?.message || err.message);
    }
  });

  const exportColumns = useMemo<ReportColumn<PaySlipDispute>[]>(
    () => [
      { key: 'created_at', label: isVi ? 'Ngày gửi' : 'Created At' },
      { key: 'staff_id', label: isVi ? 'Mã NV' : 'Staff ID' },
      { key: 'staff_name', label: isVi ? 'Họ tên' : 'Staff Name' },
      { key: 'run_id', label: isVi ? 'Kỳ lương' : 'Run ID' },
      { key: 'message', label: isVi ? 'Nội dung phản ánh' : 'Message' },
      { key: 'status', label: isVi ? 'Trạng thái' : 'Status' },
      { key: 'resolution_note', label: isVi ? 'Phản hồi HR/Kế toán' : 'Resolution Note' },
      { key: 'resolved_by', label: isVi ? 'Người xử lý' : 'Resolved By' }
    ],
    [isVi]
  );

  return (
    <div className="card border shadow-sm">
      <div className="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
            <MessageSquareWarning size={17} className="text-warning" />
            <span>{isVi ? 'Phản ánh & Đối soát bảng lương nhân viên' : 'PaySlip Disputes & Reconciliation'}</span>
          </h6>
          <div className="small text-muted mt-1">
            {isVi
              ? 'Nhân viên xác nhận hoặc báo sai lệch -> HR/Kế toán sửa trực tiếp hoặc giải trình đồng bộ.'
              : 'Staff confirm or dispute pay slips; HR/Finance resolve with updated numbers and feedback.'}
          </div>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          <select
            className="form-select form-select-sm"
            style={{ width: 160 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">{isVi ? 'Tất cả trạng thái' : 'All Statuses'}</option>
            <option value="OPEN">OPEN</option>
            <option value="RESOLVED">RESOLVED</option>
            <option value="REJECTED">REJECTED</option>
          </select>

          <ReportExportToolbar
            compact
            csvOnly
            filename="doi_soat_khieu_nai_luong"
            title={isVi ? 'Báo cáo phản ánh sai lệch bảng lương' : 'PaySlip Disputes Report'}
            columns={exportColumns}
            rows={disputes}
          />
        </div>
      </div>

      <div className="card-body">
        {errorMsg && <div className="alert alert-danger py-2 small">{errorMsg}</div>}

        {selectedDispute && (
          <div className="p-3 mb-3 rounded border bg-light">
            <div className="fw-bold mb-2">
              {isVi ? 'Xử lý phản ánh của:' : 'Resolve dispute for:'} {selectedDispute.staff_name || selectedDispute.staff_id} ({selectedDispute.staff_id})
            </div>
            <div className="small text-muted mb-2">
              <strong>{isVi ? 'Nội dung nhân viên báo:' : 'Staff message:'}</strong> {selectedDispute.message}
            </div>
            <div className="row g-2 mb-2">
              <div className="col-md-6">
                <label className="form-label small">{isVi ? 'Phản hồi giải trình / kết quả xử lý *' : 'Resolution Feedback *'}</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder={isVi ? 'VD: Đã kiểm tra và cộng bù 500.000đ trực đêm...' : 'Resolution explanation...'}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Điều chỉnh Thưởng KPI (tùy chọn)' : 'Adjust KPI Bonus'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  placeholder={isVi ? 'Giữ nguyên nếu trống' : 'Optional'}
                  value={updatedKpiBonus}
                  onChange={(e) => setUpdatedKpiBonus(e.target.value)}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small">{isVi ? 'Điều chỉnh Thực lĩnh (VND)' : 'Adjust Net Pay'}</label>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  placeholder={isVi ? 'Giữ nguyên nếu trống' : 'Optional'}
                  value={updatedNetPay}
                  onChange={(e) => setUpdatedNetPay(e.target.value)}
                />
              </div>
            </div>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-success btn-sm d-inline-flex align-items-center gap-1"
                disabled={resolutionNote.trim().length < 3 || resolveMutation.isPending}
                onClick={() =>
                  resolveMutation.mutate({
                    id: selectedDispute.id,
                    status: 'RESOLVED',
                    note: resolutionNote.trim(),
                    netPay: updatedNetPay ? Number(updatedNetPay) : undefined,
                    kpiBonus: updatedKpiBonus ? Number(updatedKpiBonus) : undefined
                  })
                }
              >
                <CheckCircle2 size={14} />
                <span>{isVi ? 'Chấp nhận & Cập nhật phiếu' : 'Resolve & Update Slip'}</span>
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm d-inline-flex align-items-center gap-1"
                disabled={resolutionNote.trim().length < 3 || resolveMutation.isPending}
                onClick={() =>
                  resolveMutation.mutate({
                    id: selectedDispute.id,
                    status: 'REJECTED',
                    note: resolutionNote.trim()
                  })
                }
              >
                <XCircle size={14} />
                <span>{isVi ? 'Từ chối (Giữ nguyên số liệu)' : 'Reject'}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                onClick={() => setSelectedDispute(null)}
              >
                {isVi ? 'Hủy' : 'Cancel'}
              </button>
            </div>
          </div>
        )}

        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.84rem' }}>
            <thead className="table-light">
              <tr>
                <th>{isVi ? 'Nhân sự' : 'Staff'}</th>
                <th>{isVi ? 'Kỳ lương' : 'Run ID'}</th>
                <th>{isVi ? 'Nội dung báo sai lệch' : 'Issue Message'}</th>
                <th>{isVi ? 'Trạng thái' : 'Status'}</th>
                <th>{isVi ? 'Phản hồi xử lý' : 'Resolution Feedback'}</th>
                <th className="text-end">{isVi ? 'Thao tác' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="text-center py-4 text-muted">
                    {isVi ? 'Đang tải danh sách phản ánh...' : 'Loading disputes...'}
                  </td>
                </tr>
              ) : disputes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-4 text-muted">
                    {isVi ? 'Không có phản ánh sai lệch bảng lương.' : 'No payroll disputes found.'}
                  </td>
                </tr>
              ) : (
                disputes.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div className="fw-semibold">{d.staff_name || d.staff_id}</div>
                      <div className="text-muted font-monospace" style={{ fontSize: '0.74rem' }}>
                        {d.staff_id}
                      </div>
                    </td>
                    <td className="font-monospace" style={{ fontSize: '0.78rem' }}>{d.run_id}</td>
                    <td style={{ maxWidth: 320 }}>{d.message}</td>
                    <td>
                      <span
                        className={`badge ${
                          d.status === 'RESOLVED'
                            ? 'bg-success'
                            : d.status === 'REJECTED'
                              ? 'bg-danger'
                              : 'bg-warning text-dark'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td style={{ maxWidth: 280 }}>{d.resolution_note || '-'}</td>
                    <td className="text-end">
                      {d.status === 'OPEN' || d.status === 'IN_REVIEW' ? (
                        <button
                          type="button"
                          className="btn btn-outline-primary btn-sm py-0 px-2"
                          onClick={() => {
                            setSelectedDispute(d);
                            setResolutionNote('');
                            setUpdatedNetPay('');
                            setUpdatedKpiBonus('');
                          }}
                        >
                          {isVi ? 'Xử lý' : 'Review'}
                        </button>
                      ) : (
                        <span className="small text-muted">{d.resolved_by || '-'}</span>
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

export default PayrollDisputesPanel;
