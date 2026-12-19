import React, { useMemo, useState, useEffect } from 'react';
import { Modal, Row, Col, Alert } from 'react-bootstrap';
import { Upload, Download, FileSpreadsheet, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { payrollApi } from '../../api/payrollApi';
import { employeeApi } from '../../api/employeeApi';
import {
  downloadAccountingTemplateCsv,
  parseAccountingSpreadsheetText
} from '../../utils/payrollCsv';
import { useTranslation } from '../../i18n/useTranslation';

interface AccountingImportModalProps {
  show: boolean;
  onHide: () => void;
  runs: Array<{
    id: string;
    period_label: string;
    start_date: string;
    end_date: string;
    status: string;
  }>;
  initialRunId?: string;
  onSuccess: (message: string) => void;
}

export const AccountingImportModal: React.FC<AccountingImportModalProps> = ({
  show,
  onHide,
  runs,
  initialRunId,
  onSuccess
}) => {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const editableRuns = useMemo(
    () => runs.filter((r: any) => Number(r.employee_count || 0) > 0 && !['APPROVED', 'COMPLETED', 'CANCELLED'].includes(r.status)),
    [runs]
  );

  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [rawText, setRawText] = useState<string>('');
  const [sourceFilename, setSourceFilename] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (show) {
      setSubmitError(null);
      if (initialRunId && editableRuns.some((r) => r.id === initialRunId)) {
        setSelectedRunId(initialRunId);
      } else if (editableRuns.length > 0 && !editableRuns.some((r) => r.id === selectedRunId)) {
        setSelectedRunId(editableRuns[0].id);
      }
    }
  }, [show, initialRunId, editableRuns, selectedRunId]);

  const { data: employees } = useQuery({
    queryKey: ['employeesForPayrollImport'],
    queryFn: () => employeeApi.getAll(),
    enabled: show,
    staleTime: 60000
  });

  const employeeMap = useMemo(() => {
    const map = new Map<string, { full_name: string; department_code: string }>();
    if (Array.isArray(employees)) {
      employees.forEach((emp: any) => {
        if (emp.employee_code) {
          map.set(emp.employee_code, {
            full_name: `${emp.last_name || ''} ${emp.first_name || ''}`.trim() || emp.employee_code,
            department_code: emp.department_code || ''
          });
        }
      });
    }
    return map;
  }, [employees]);

  const parsed = useMemo(() => parseAccountingSpreadsheetText(rawText, 'CALCULATED'), [rawText]);

  const previewAnalysis = useMemo(() => {
    const seen = new Set<string>();
    const duplicateIds = new Set<string>();
    const unknownIds = new Set<string>();
    let totalNet = 0;

    parsed.rows.forEach((row) => {
      totalNet += Number(row.net_pay || 0);
      if (seen.has(row.staff_id)) {
        duplicateIds.add(row.staff_id);
      }
      seen.add(row.staff_id);
      if (employeeMap.size > 0 && !employeeMap.has(row.staff_id)) {
        unknownIds.add(row.staff_id);
      }
    });

    return {
      duplicateIds: [...duplicateIds],
      unknownIds: [...unknownIds],
      totalNet
    };
  }, [parsed.rows, employeeMap]);

  const importMutation = useMutation({
    mutationFn: () => {
      const selectedRun = editableRuns.find((run) => run.id === selectedRunId);
      if (!selectedRun) throw new Error('Không tìm thấy đợt dự tính hệ thống đã chọn.');
      return payrollApi.createReconciliationBatch({
        period_start: String(selectedRun.start_date).slice(0, 10),
        period_end: String(selectedRun.end_date).slice(0, 10),
        forecast_run_id: selectedRun.id,
        rows: parsed.rows
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['payrollRuns'] });
      queryClient.invalidateQueries({ queryKey: ['runSlips', selectedRunId] });
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      setRawText('');
      setSourceFilename(null);
      onSuccess(`Đã tạo lô đối soát ${data?.id || ''}. Trạng thái: ${data?.status || 'ACCOUNTING_REVIEW'}; chưa tạo đợt trả lương.`);
      onHide();
    },
    onError: (err: any) => {
      setSubmitError(err?.response?.data?.message || err.message || t('payroll.import.err'));
    }
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceFilename(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const buf = ev.target?.result;
      if (buf instanceof ArrayBuffer) {
        const bytes = new Uint8Array(buf);
        let decoded = '';
        if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
          decoded = new TextDecoder('utf-16le').decode(bytes.subarray(2));
        } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
          decoded = new TextDecoder('utf-16be').decode(bytes.subarray(2));
        } else {
          decoded = new TextDecoder('utf-8').decode(bytes);
        }
        setRawText(decoded);
      } else {
        setRawText(String(buf || ''));
      }
    };
    if (typeof reader.readAsArrayBuffer === 'function') {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file, 'utf-8');
    }
    e.target.value = '';
  };

  const formatVnd = (val: number) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(val || 0);

  const hasBlockingErrors =
    !selectedRunId ||
    parsed.rows.length === 0 ||
    parsed.errors.length > 0 ||
    previewAnalysis.duplicateIds.length > 0 ||
    previewAnalysis.unknownIds.length > 0;

  return (
    <Modal show={show} onHide={onHide} size="xl" centered>
      <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
        <div className="d-flex align-items-center gap-2">
          <FileSpreadsheet size={20} style={{ color: 'var(--wd-blue)' }} />
          <div>
            <Modal.Title className="fw-bold fs-6 text-dark mb-0">
              {t('payroll.import.title')}
            </Modal.Title>
            <div className="text-muted" style={{ fontSize: '11px' }}>
              {t('payroll.import.subtitle')}
            </div>
          </div>
        </div>
      </Modal.Header>

      <Modal.Body className="p-4">
        {submitError && (
          <Alert variant="danger" className="small py-2 mb-3">
            {submitError}
          </Alert>
        )}

        {editableRuns.length === 0 && (
          <Alert variant="warning" className="small py-2 mb-3 d-flex align-items-center gap-2">
            <AlertTriangle size={16} />
            <span>
              {t('payroll.import.no_runs')}
            </span>
          </Alert>
        )}

        <Row className="g-3 mb-3">
          <Col md={5}>
            <label className="wd-label">{t('payroll.import.lbl_run')}</label>
            <select
              value={selectedRunId}
              onChange={(e) => setSelectedRunId(e.target.value)}
              className="wd-select w-100"
              disabled={editableRuns.length === 0}
            >
              {editableRuns.map((run) => (
                <option key={run.id} value={run.id}>
                  {run.period_label} ({run.status})
                </option>
              ))}
            </select>
          </Col>
        </Row>

        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <label className="wd-label mb-0">{t('payroll.import.lbl_upload')}</label>
          <div className="d-flex gap-2">
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={downloadAccountingTemplateCsv}
            >
              <Download size={14} />
              <span>{t('payroll.import.btn_template')}</span>
            </button>
            <label className="wd-pill-btn mb-0" style={{ cursor: 'pointer' }}>
              <Upload size={14} />
              <span>{sourceFilename ? sourceFilename : t('payroll.import.btn_choose')}</span>
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                className="d-none"
                onChange={handleFileUpload}
              />
            </label>
          </div>
        </div>

        <textarea
          rows={5}
          className="wd-input w-100 font-mono mb-1.5"
          style={{ fontSize: '12px' }}
          placeholder="staff_id,base_pay,night_differential,overtime_pay,on_call_allowance,surgery_allowance,kpi_bonus,social_insurance,tax_deductions,other_deductions,net_pay,notes&#10;EMP-DOC-001,18000000,2400000,1600000,1200000,3500000,2000000,1890000,610000,0,26200000,Bang luong TCKT"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />
        <div className="text-muted mb-3" style={{ fontSize: '11.5px' }}>
          {t('payroll.import.hint_rows')} Dấu phân cách dấu phẩy, chấm phẩy và tab được tự nhận diện theo thiết lập vùng; file chỉ được đưa vào đối soát, chưa ghi đè phiếu lương.
        </div>

        {(parsed.errors.length > 0 ||
          previewAnalysis.duplicateIds.length > 0 ||
          previewAnalysis.unknownIds.length > 0) && (
          <Alert variant="danger" className="small py-2 mb-3">
            {parsed.errors.map((err, i) => (
              <div key={i}>{err}</div>
            ))}
            {previewAnalysis.duplicateIds.length > 0 && (
              <div>{t('payroll.import.dup_ids')} {previewAnalysis.duplicateIds.join(', ')}</div>
            )}
            {previewAnalysis.unknownIds.length > 0 && (
              <div>{t('payroll.import.unknown_ids')} {previewAnalysis.unknownIds.join(', ')}</div>
            )}
          </Alert>
        )}

        {parsed.rows.length > 0 && parsed.sourceKind === 'TIMESHEET' && (
          <Alert variant="info" className="small py-2 mb-3">
            {t('payroll.import.timesheet_auto_note')}
          </Alert>
        )}

        {parsed.rows.length > 0 && (
          <div>
            <div className="d-flex align-items-center justify-content-between mb-2">
              <div className="fw-semibold text-dark small d-flex align-items-center gap-1.5">
                <CheckCircle2 size={15} style={{ color: 'var(--wd-green)' }} />
                <span>
                  {t('payroll.import.preview_prefix')} {parsed.rows.length} {t('payroll.import.preview_mid')} {formatVnd(previewAnalysis.totalNet)}
                </span>
              </div>
            </div>
            <div className="table-responsive border rounded-2" style={{ maxHeight: '240px', overflowY: 'auto' }}>
              <table className="wd-table mb-0" style={{ fontSize: '12px' }}>
                <thead>
                  <tr>
                    <th>{t('payroll.import.col_code')}</th>
                    <th>{t('payroll.import.col_name')}</th>
                    <th className="text-end">{t('payroll.import.col_base')}</th>
                    <th className="text-end">{t('payroll.inspect.col_night_oncall')}</th>
                    <th className="text-end">{t('payroll.inspect.col_surgery')}</th>
                    <th className="text-end">{t('payroll.inspect.col_ot_kpi')}</th>
                    <th className="text-end">{t('payroll.inspect.col_tax_ins')}</th>
                    <th className="text-end">{t('payroll.inspect.col_net')}</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.rows.map((r, idx) => {
                    const emp = employeeMap.get(r.staff_id);
                    const isInvalid = !emp && employeeMap.size > 0;
                    const isDup = previewAnalysis.duplicateIds.includes(r.staff_id);
                    return (
                      <tr key={`${r.staff_id}-${idx}`} style={isInvalid || isDup ? { backgroundColor: '#fef2f2' } : undefined}>
                        <td className="font-mono fw-semibold">{r.staff_id}</td>
                        <td>{emp ? `${emp.full_name} (${emp.department_code})` : t('payroll.import.not_found')}</td>
                        <td className="text-end font-mono">{formatVnd(r.base_pay)}</td>
                        <td className="text-end font-mono">{formatVnd(r.night_differential + r.on_call_allowance)}</td>
                        <td className="text-end font-mono">{formatVnd(r.surgery_allowance)}</td>
                        <td className="text-end font-mono">{formatVnd(r.overtime_pay + r.kpi_bonus)}</td>
                        <td className="text-end font-mono text-danger">
                          -{formatVnd(r.social_insurance + r.tax_deductions + r.other_deductions)}
                        </td>
                        <td className="text-end font-mono fw-bold">{formatVnd(r.net_pay || 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal.Body>

      <Modal.Footer className="border-top py-2.5 d-flex justify-content-between" style={{ borderColor: 'var(--wd-border)' }}>
        <div className="text-muted small">
          {t('payroll.import.audit_note')}
        </div>
        <div className="d-flex gap-2">
          <button type="button" className="wd-pill-btn-outline" onClick={onHide}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="wd-pill-btn-primary"
            disabled={hasBlockingErrors || importMutation.isPending}
            onClick={() => importMutation.mutate()}
          >
            {importMutation.isPending
              ? 'Đang đối soát...'
              : `Đưa ${parsed.rows.length} dòng vào đối soát`}
          </button>
        </div>
      </Modal.Footer>
    </Modal>
  );
};

export default AccountingImportModal;
