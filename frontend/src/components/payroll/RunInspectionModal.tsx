import React, { useState } from 'react';
import { Modal, Row, Col, Alert } from 'react-bootstrap';
import {
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Lock,
  Landmark,
  RefreshCw
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { payrollApi } from '../../api/payrollApi';
import { exportTimesheetsToCsv, exportBankDisbursementToCsv } from '../../utils/payrollCsv';
import { ReportExportToolbar } from '../common/ReportExportToolbar';
import type { ReportColumn } from '../../utils/reportCsv';
import { TheoryOfNextLoader } from '../common/TheoryOfNextLoader';
import { useTranslation } from '../../i18n/useTranslation';
import { useTableControls } from '../../hooks/useTableControls';
import { SortableTh, TablePaginationBar } from '../common/DataTableControls';

interface RunInspectionModalProps {
  runId: string | null;
  onHide: () => void;
  canApprove: boolean;
  onOpenImport: (runId: string) => void;
  onStatusUpdated: (message: string) => void;
}

export const RunInspectionModal: React.FC<RunInspectionModalProps> = ({
  runId,
  onHide,
  canApprove,
  onOpenImport,
  onStatusUpdated
}) => {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bankWarning, setBankWarning] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportingBank, setExportingBank] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['runSlips', runId],
    queryFn: () => payrollApi.getRunSlips(runId!),
    enabled: Boolean(runId),
    staleTime: 10000
  });

  const statusMutation = useMutation({
    mutationFn: (status: string) => payrollApi.updateRunStatus(runId!, status),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['payrollRuns'] });
      queryClient.invalidateQueries({ queryKey: ['runSlips', runId] });
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      setErrorMsg(null);
      onStatusUpdated(`${t('payroll.inspect.status_updated_prefix')} ${runId} ${t('payroll.inspect.status_updated_mid')} ${updated?.status}.`);
    },
    onError: (err: any) => {
      setErrorMsg(err?.response?.data?.message || err.message || t('payroll.inspect.status_err'));
    }
  });

  const recalculateMutation = useMutation({
    mutationFn: () => payrollApi.recalculateRun(runId!, true),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['payrollRuns'] });
      queryClient.invalidateQueries({ queryKey: ['runSlips', runId] });
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      setErrorMsg(null);
      onStatusUpdated(
        locale.startsWith('vi')
          ? `Đã tính lại ${res?.recalculated_count || 0} phiếu lương theo cấu hình & bảng công đồng bộ mới nhất.`
          : `Recalculated ${res?.recalculated_count || 0} pay slips from latest policy & attendance.`
      );
    },
    onError: (err: any) => {
      setErrorMsg(err?.response?.data?.message || err.message || 'Recalculate failed');
    }
  });

  const runSlipExportCols: ReportColumn<any>[] = [
    { key: 'staff_id', label: locale.startsWith('vi') ? 'Mã NV' : 'Staff ID' },
    { key: 'staff_name', label: locale.startsWith('vi') ? 'Họ tên' : 'Staff Name' },
    { key: 'department_code', label: locale.startsWith('vi') ? 'Khoa' : 'Dept' },
    { key: 'base_pay', label: locale.startsWith('vi') ? 'Lương cơ bản' : 'Base Pay' },
    { key: 'night_differential', label: locale.startsWith('vi') ? 'Phụ cấp đêm' : 'Night Pay' },
    { key: 'on_call_allowance', label: locale.startsWith('vi') ? 'Phụ cấp trực' : 'On-Call' },
    { key: 'surgery_allowance', label: locale.startsWith('vi') ? 'Phụ cấp PT' : 'Surgery' },
    { key: 'overtime_pay', label: locale.startsWith('vi') ? 'Tăng ca' : 'Overtime' },
    { key: 'kpi_bonus', label: locale.startsWith('vi') ? 'Thưởng KPI' : 'KPI Bonus' },
    { key: 'seniority_allowance', label: locale.startsWith('vi') ? 'Thâm niên' : 'Seniority' },
    { key: 'hazard_allowance', label: locale.startsWith('vi') ? 'Độc hại' : 'Hazard' },
    { key: 'social_insurance', label: 'BHXH' },
    { key: 'tax_deductions', label: locale.startsWith('vi') ? 'Thuế TNCN' : 'Tax' },
    { key: 'net_pay', label: locale.startsWith('vi') ? 'Thực lĩnh (VND)' : 'Net Pay' }
  ];

  const handleExportTimesheets = async () => {
    if (!runId) return;
    try {
      setExporting(true);
      setErrorMsg(null);
      const exportData = await payrollApi.exportTimesheets(runId);
      exportTimesheetsToCsv(exportData);
      onStatusUpdated(`${t('payroll.inspect.export_ts_ok')} (${exportData?.count || 0} ${t('payroll.inspect.staff_unit')}).`);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err.message || t('payroll.inspect.export_ts_err'));
    } finally {
      setExporting(false);
    }
  };

  const handleExportBankDisbursement = async () => {
    if (!runId) return;
    try {
      setExportingBank(true);
      setErrorMsg(null);
      setBankWarning(null);
      const disbursement = await payrollApi.getBankDisbursement(runId);
      exportBankDisbursementToCsv(disbursement);
      const missingCount = disbursement?.summary?.missing_bank_count || 0;
      if (missingCount > 0) {
        setBankWarning(
          `${t('payroll.inspect.bank_missing_prefix')} ${missingCount} ${t('payroll.inspect.bank_missing_suffix')}`
        );
      }
      onStatusUpdated(
        `${t('payroll.inspect.bank_ok_prefix')} (${disbursement?.summary?.ready_count || 0}/${disbursement?.summary?.total_slips || 0} ${t('payroll.inspect.bank_ok_suffix')}`
      );
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err.message || t('payroll.inspect.bank_err'));
    } finally {
      setExportingBank(false);
    }
  };

  const formatVnd = (val: number) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(val || 0);

  const run = data?.run;
  const summary = data?.summary;
  const slips: any[] = data?.slips || [];
  const isLocked = run && ['APPROVED', 'COMPLETED', 'CANCELLED'].includes(run.status);

  const inspectSlipsTable = useTableControls(slips, {
    initialSortKey: 'staff_name',
    initialSortDir: 'asc',
    initialPageSize: 100,
    accessors: {
      staff_name: (s: any) => s.staff_name || s.staff_id || '',
      base_pay: (s: any) => Number(s.base_pay || 0),
      night_oncall: (s: any) => Number(s.night_differential || 0) + Number(s.on_call_allowance || 0),
      surgery: (s: any) => Number(s.surgery_allowance || 0),
      ot_kpi: (s: any) => Number(s.overtime_pay || 0) + Number(s.kpi_bonus || 0),
      deductions: (s: any) => Number(s.tax_deductions || 0) + Number(s.social_insurance || 0) + Number(s.other_deductions || 0),
      net_pay: (s: any) => Number(s.net_pay || 0),
      import_source: (s: any) => s.import_source || ''
    }
  });

  return (
    <Modal show={Boolean(runId)} onHide={onHide} size="xl" centered>
      <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
        <div className="d-flex align-items-center gap-2">
          <FileSpreadsheet size={20} style={{ color: 'var(--wd-blue)' }} />
          <div>
            <Modal.Title className="fw-bold fs-6 text-dark mb-0">
              {t('payroll.inspect.title')}
            </Modal.Title>
            <div className="text-muted font-mono" style={{ fontSize: '11px' }}>
              {run
                ? `${run.id} (${run.start_date} - ${run.end_date})${run.attendance_cutoff_at ? ` | ${t('payroll.inspect.cutoff_lbl')} ${String(run.attendance_cutoff_at).slice(0, 16)}` : ''} | ${t('payroll.inspect.status_lbl')} ${run.status}`
                : runId}
            </div>
          </div>
        </div>
      </Modal.Header>

      <Modal.Body className="p-4">
        {errorMsg && (
          <Alert variant="danger" className="small py-2 mb-3">
            {errorMsg}
          </Alert>
        )}
        {bankWarning && (
          <Alert variant="warning" className="small py-2 mb-3 d-flex align-items-center gap-2">
            <AlertTriangle size={16} />
            <span>{bankWarning}</span>
          </Alert>
        )}

        {isLoading ? (
          <div className="py-4">
            <TheoryOfNextLoader columns={6} rows={4} />
          </div>
        ) : (
          <>
            {summary && (
              <Row className="g-3 mb-4">
                <Col xs={6} md={3}>
                  <div className="wd-card mb-0 p-3">
                    <div className="text-muted fw-semibold" style={{ fontSize: '11px' }}>{t('payroll.inspect.kpi_slips')}</div>
                    <div className="fw-bold fs-5 font-mono text-dark mt-1">{summary.total_slips}</div>
                  </div>
                </Col>
                <Col xs={6} md={3}>
                  <div className="wd-card mb-0 p-3">
                    <div className="text-muted fw-semibold" style={{ fontSize: '11px' }}>{t('payroll.inspect.kpi_gross')}</div>
                    <div className="fw-bold fs-6 font-mono text-dark mt-1">{formatVnd(summary.total_gross)}</div>
                  </div>
                </Col>
                <Col xs={6} md={3}>
                  <div className="wd-card mb-0 p-3">
                    <div className="text-muted fw-semibold" style={{ fontSize: '11px' }}>{t('payroll.inspect.kpi_deductions')}</div>
                    <div className="fw-bold fs-6 font-mono text-danger mt-1">-{formatVnd(summary.total_deductions)}</div>
                  </div>
                </Col>
                <Col xs={6} md={3}>
                  <div className="wd-card mb-0 p-3">
                    <div className="text-muted fw-semibold" style={{ fontSize: '11px' }}>{t('payroll.inspect.kpi_net')}</div>
                    <div className="fw-bold fs-6 font-mono mt-1" style={{ color: 'var(--wd-green)' }}>
                      {formatVnd(summary.total_net_pay)}
                    </div>
                  </div>
                </Col>
              </Row>
            )}

            {summary?.mismatch_count > 0 && (
              <Alert variant="warning" className="small py-2 mb-3 d-flex align-items-center gap-2">
                <AlertTriangle size={16} />
                <span>
                  {t('payroll.inspect.mismatch_prefix')} {summary.mismatch_count} {t('payroll.inspect.mismatch_suffix')}
                </span>
              </Alert>
            )}

            <div className="border rounded-2 overflow-hidden">
            <div className="table-responsive" style={{ maxHeight: '340px', overflowY: 'auto' }}>
              <table className="wd-table mb-0" style={{ fontSize: '12px' }}>
                <thead>
                  <tr>
                    <SortableTh label={t('payroll.inspect.col_staff')} sortKey="staff_name" activeSortKey={inspectSlipsTable.sortKey} sortDir={inspectSlipsTable.sortDir} onSort={inspectSlipsTable.toggleSort} />
                    <SortableTh label={t('payroll.inspect.col_base')} sortKey="base_pay" activeSortKey={inspectSlipsTable.sortKey} sortDir={inspectSlipsTable.sortDir} onSort={inspectSlipsTable.toggleSort} className="text-end" />
                    <SortableTh label={t('payroll.inspect.col_night_oncall')} sortKey="night_oncall" activeSortKey={inspectSlipsTable.sortKey} sortDir={inspectSlipsTable.sortDir} onSort={inspectSlipsTable.toggleSort} className="text-end" />
                    <SortableTh label={t('payroll.inspect.col_surgery')} sortKey="surgery" activeSortKey={inspectSlipsTable.sortKey} sortDir={inspectSlipsTable.sortDir} onSort={inspectSlipsTable.toggleSort} className="text-end" />
                    <SortableTh label={t('payroll.inspect.col_ot_kpi')} sortKey="ot_kpi" activeSortKey={inspectSlipsTable.sortKey} sortDir={inspectSlipsTable.sortDir} onSort={inspectSlipsTable.toggleSort} className="text-end" />
                    <SortableTh label={t('payroll.inspect.col_tax_ins')} sortKey="deductions" activeSortKey={inspectSlipsTable.sortKey} sortDir={inspectSlipsTable.sortDir} onSort={inspectSlipsTable.toggleSort} className="text-end" />
                    <SortableTh label={t('payroll.inspect.col_net')} sortKey="net_pay" activeSortKey={inspectSlipsTable.sortKey} sortDir={inspectSlipsTable.sortDir} onSort={inspectSlipsTable.toggleSort} className="text-end" />
                    <SortableTh label={t('payroll.inspect.col_source')} sortKey="import_source" activeSortKey={inspectSlipsTable.sortKey} sortDir={inspectSlipsTable.sortDir} onSort={inspectSlipsTable.toggleSort} />
                  </tr>
                </thead>
                <tbody>
                  {inspectSlipsTable.pagedRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-4 text-muted">
                        {t('payroll.inspect.empty_slips')}
                      </td>
                    </tr>
                  ) : (
                    inspectSlipsTable.pagedRows.map((s) => (
                      <tr key={s.id} style={s.discrepancy_warning ? { backgroundColor: '#fffbeb' } : undefined}>
                        <td>
                          <div className="fw-semibold text-dark">{s.staff_name || s.staff_id}</div>
                          <div className="text-muted font-mono" style={{ fontSize: '11px' }}>
                            {s.staff_id} {s.department_code ? `| ${s.department_code}` : ''}
                          </div>
                        </td>
                        <td className="text-end font-mono">{formatVnd(Number(s.base_pay))}</td>
                        <td className="text-end font-mono">
                          {formatVnd(Number(s.night_differential) + Number(s.on_call_allowance || 0))}
                        </td>
                        <td className="text-end font-mono">{formatVnd(Number(s.surgery_allowance || 0))}</td>
                        <td className="text-end font-mono">
                          {formatVnd(Number(s.overtime_pay) + Number(s.kpi_bonus || 0))}
                        </td>
                        <td className="text-end font-mono text-danger">
                          -{formatVnd(Number(s.social_insurance || 0) + Number(s.tax_deductions || 0) + Number(s.other_deductions || 0))}
                        </td>
                        <td className="text-end font-mono fw-bold text-dark">{formatVnd(Number(s.net_pay))}</td>
                        <td>
                          <div className="d-flex flex-column gap-1">
                            <span className={s.import_source === 'ACCOUNTING_IMPORT' ? 'wd-badge-blue' : 'wd-badge-neutral'}>
                              {s.import_source === 'ACCOUNTING_IMPORT' ? t('payroll.inspect.src_accounting') : t('payroll.inspect.src_system')}
                            </span>
                            {Number(s.pending_overtime_hours || 0) > 0 && (
                              <span className="text-warning fw-semibold font-mono" style={{ fontSize: '10.5px' }}>
                                {t('payroll.inspect.pending_ot')} {s.pending_overtime_hours}h
                              </span>
                            )}
                            {Number(s.deferred_post_cutoff_hours || 0) > 0 && (
                              <span className="text-info fw-semibold font-mono" style={{ fontSize: '10.5px' }}>
                                {t('payroll.inspect.deferred_ot')} {s.deferred_post_cutoff_hours}h
                              </span>
                            )}
                            {Number(s.retroactive_overtime_hours || 0) > 0 && (
                              <span className="text-primary fw-semibold font-mono" style={{ fontSize: '10.5px' }}>
                                {t('payroll.inspect.retro_ot')} +{s.retroactive_overtime_hours}h
                              </span>
                            )}
                            {s.discrepancy_warning && (
                              <span className="text-warning fw-semibold" style={{ fontSize: '11px' }}>
                                {s.discrepancy_warning}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <TablePaginationBar
              page={inspectSlipsTable.page}
              totalPages={inspectSlipsTable.totalPages}
              totalItems={inspectSlipsTable.totalItems}
              startIdx={inspectSlipsTable.startIdx}
              endIdx={inspectSlipsTable.endIdx}
              pageSize={inspectSlipsTable.pageSize}
              onPageChange={inspectSlipsTable.setPage}
              onPageSizeChange={inspectSlipsTable.setPageSize}
            />
            </div>
          </>
        )}
      </Modal.Body>

      <Modal.Footer className="border-top py-2.5 d-flex flex-wrap justify-content-between gap-2" style={{ borderColor: 'var(--wd-border)' }}>
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="wd-pill-btn-outline"
            disabled={exporting || !runId}
            onClick={handleExportTimesheets}
          >
            <Download size={14} />
            <span>{exporting ? t('payroll.inspect.exporting') : t('payroll.inspect.btn_export_ts')}</span>
          </button>
          {slips.length > 0 && (
            <button
              type="button"
              className="wd-pill-btn-outline"
              disabled={exportingBank || !runId}
              onClick={handleExportBankDisbursement}
            >
              <Landmark size={14} />
              <span>{exportingBank ? t('payroll.inspect.exporting_bank') : t('payroll.inspect.btn_export_bank')}</span>
            </button>
          )}
          {!isLocked && runId && (
            <>
              <button
                type="button"
                className="wd-pill-btn-outline"
                disabled={recalculateMutation.isPending}
                onClick={() => recalculateMutation.mutate()}
              >
                <RefreshCw size={14} />
                <span>
                  {recalculateMutation.isPending
                    ? (locale.startsWith('vi') ? 'Đang tính lại...' : 'Recalculating...')
                    : (locale.startsWith('vi') ? 'Tính Lại Từ Công & Cấu Hình' : 'Recalculate')}
                </span>
              </button>
              <button
                type="button"
                className="wd-pill-btn"
                onClick={() => {
                  onHide();
                  onOpenImport(runId);
                }}
              >
                <FileSpreadsheet size={14} />
                <span>{t('payroll.inspect.btn_import')}</span>
              </button>
            </>
          )}
          {slips.length > 0 && (() => {
            const sortedSlips = [...slips].sort((a, b) => Number(b.net_pay || 0) - Number(a.net_pay || 0));
            const topSlip = sortedSlips[0];
            const lowSlip = sortedSlips[sortedSlips.length - 1];
            const totalNet = slips.reduce((s, x) => s + Number(x.net_pay || 0), 0);
            const totalDed = slips.reduce((s, x) => s + Number(x.social_insurance || 0) + Number(x.tax_deductions || 0), 0);
            const fmt = (n: number) => `${Math.round(Number(n || 0)).toLocaleString('vi-VN')} VND`;
            return (
              <ReportExportToolbar
                compact
                filename={`bang_luong_dot_${runId || 'run'}`}
                title={`Báo cáo chi tiết đợt lương ${runId || ''}`}
                subtitle="Tổng hợp thực lĩnh, cao nhất / thấp nhất và khấu trừ theo nhân viên"
                summaryItems={[
                  { label: 'Tổng nhân sự', value: slips.length },
                  { label: 'Tổng thực lĩnh', value: fmt(totalNet) },
                  { label: 'Thực lĩnh trung bình', value: fmt(totalNet / slips.length) },
                  { label: 'Cao nhất', value: topSlip ? `${topSlip.staff_name || topSlip.staff_id} (${fmt(topSlip.net_pay)})` : '-' },
                  { label: 'Thấp nhất', value: lowSlip ? `${lowSlip.staff_name || lowSlip.staff_id} (${fmt(lowSlip.net_pay)})` : '-' },
                  { label: 'Tổng BHXH + Thuế', value: fmt(totalDed) }
                ]}
                columns={runSlipExportCols}
                rows={sortedSlips}
              />
            );
          })()}
          {isLocked && (
            <span className="d-inline-flex align-items-center gap-1 text-muted small px-2">
              <Lock size={14} />
              <span>{t('payroll.inspect.locked_prefix')} ({run?.status})</span>
            </span>
          )}
        </div>

        <div className="d-flex flex-wrap gap-2">
          {canApprove && run && ['DRAFT', 'PROCESSING', 'APPROVED'].includes(run.status) && (
            <button
              type="button"
              className="wd-pill-btn-outline text-danger border-danger"
              disabled={statusMutation.isPending}
              onClick={() => statusMutation.mutate('CANCELLED')}
            >
              <span>{t('payroll.inspect.btn_cancel_release')}</span>
            </button>
          )}
          {canApprove && run && run.status === 'PROCESSING' && (
            <button
              type="button"
              className="wd-pill-btn"
              disabled={statusMutation.isPending}
              onClick={() => statusMutation.mutate('APPROVED')}
            >
              <ShieldCheck size={14} />
              <span>{t('payroll.inspect.btn_approve')}</span>
            </button>
          )}
          {canApprove && run && (run.status === 'APPROVED' || run.status === 'PROCESSING') && slips.length > 0 && (
            <button
              type="button"
              className="wd-pill-btn-primary"
              disabled={statusMutation.isPending}
              onClick={() => statusMutation.mutate('COMPLETED')}
            >
              <CheckCircle2 size={14} />
              <span>{t('payroll.inspect.btn_complete')}</span>
            </button>
          )}
          <button type="button" className="wd-pill-btn-outline" onClick={onHide}>
            {t('common.close')}
          </button>
        </div>
      </Modal.Footer>
    </Modal>
  );
};

export default RunInspectionModal;
