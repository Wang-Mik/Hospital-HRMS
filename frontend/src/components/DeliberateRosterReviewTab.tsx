import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Upload,
  ShieldCheck,
  FileSpreadsheet,
  RefreshCw,
  Check
} from 'lucide-react';
import {
  exportRosterToCsv,
  exportEligibleStaffLookupCsv,
  parseRosterCsvText
} from '../utils/rosterCsv';
import { useTranslation } from '../i18n/useTranslation';

interface DeliberateRosterReviewTabProps {
  rotateForm: {
    rotation_model: '3CA_4KIP' | '2CA_3KIP' | 'HYBRID_OFFICE_NIGHT';
    department_code: string;
    start_date: string;
    end_date: string;
    min_doctors: number;
    min_nurses: number;
    min_technicians: number;
  };
  rotatePreviewData: any;
  previewShiftsToRender: any[];
  previewFilterSearch: string;
  onSearchChange: (val: string) => void;
  reviewStatuses: Record<string, 'PENDING_REVIEW' | 'APPROVED' | 'MODIFIED'>;
  onMarkRowStatus: (shiftId: string, status: 'PENDING_REVIEW' | 'APPROVED' | 'MODIFIED') => void;
  onApproveAllValidRows: () => void;
  onInlineSwap: (shiftId: string, newStaffCode: string) => void;
  onReimportValidated: (validatedData: any) => void;
  isValidating: boolean;
  onValidateWithServer: (customShifts: any[]) => Promise<any>;
  tableMaxHeight?: string;
}

export const DeliberateRosterReviewTab: React.FC<DeliberateRosterReviewTabProps> = ({
  rotateForm,
  rotatePreviewData,
  previewShiftsToRender,
  previewFilterSearch,
  onSearchChange,
  reviewStatuses,
  onMarkRowStatus,
  onApproveAllValidRows,
  onInlineSwap,
  onReimportValidated,
  isValidating,
  onValidateWithServer,
  tableMaxHeight = '440px'
}) => {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [csvFeedback, setCsvFeedback] = useState<{ type: 'success' | 'danger' | 'warning'; text: string } | null>(null);

  const shifts: any[] = rotatePreviewData?.shifts || [];
  const audit = rotatePreviewData?.audit || {
    cchn_violations: 0,
    overlap_violations: 0,
    rest_24h_violations: 0,
    leave_violations: 0,
    policy_violations: 0,
    total_violations: 0,
    is_valid: true,
    item_violations: []
  };

  const violationMap = new Map<string, string[]>();
  for (const item of audit.item_violations || []) {
    const key = item.shift_id || `${item.staff_id}|${item.start_time}`;
    violationMap.set(key, item.violations || []);
  }

  let pendingCount = 0;
  let approvedCount = 0;
  let modifiedCount = 0;
  for (const s of shifts) {
    const st = reviewStatuses[s.id] || 'PENDING_REVIEW';
    if (st === 'APPROVED') approvedCount += 1;
    else if (st === 'MODIFIED') modifiedCount += 1;
    else pendingCount += 1;
  }

  const processCsvTextAndValidate = async (rawText: string) => {
    const parsed = parseRosterCsvText(rawText);
    if (parsed.rows.length === 0) {
      setCsvFeedback({
        type: 'danger',
        text: parsed.warnings[0] || t('review.csv_no_valid_rows')
      });
      return;
    }

    const mappedShifts = parsed.rows.map((r) => ({
      id: r.shift_row_id,
      shift_row_id: r.shift_row_id,
      staff_id: r.staff_id,
      staff_name: r.staff_name || r.staff_id,
      staff_role: r.required_role,
      start_time: r.start_time,
      end_time: r.end_time,
      shift_type: r.shift_type,
      team_code: r.team_code,
      assignment_source: 'CSV_REIMPORT',
      rebalance_reason: r.rebalance_reason || t('review.csv_reimport_default_reason')
    }));

    try {
      const serverValidation = await onValidateWithServer(mappedShifts);
      onReimportValidated(serverValidation);
      const vTotal = serverValidation?.audit?.total_violations || 0;
      setCsvFeedback({
        type: vTotal > 0 ? 'warning' : 'success',
        text:
          vTotal > 0
            ? `${t('review.csv_imported_prefix')} ${mappedShifts.length} ${t('review.csv_imported_warn_mid')} ${vTotal} ${t('review.csv_imported_warn_suffix')}`
            : `${t('review.csv_imported_prefix')} ${mappedShifts.length} ${t('review.csv_imported_ok_suffix')}`
      });
      setShowPasteBox(false);
      setPasteText('');
    } catch (err: any) {
      setCsvFeedback({
        type: 'danger',
        text: err?.response?.data?.message || err.message || t('review.csv_server_err')
      });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        processCsvTextAndValidate(reader.result);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const explanations: any[] = rotatePreviewData?.decision_explanations || [];

  return (
    <div className="d-flex flex-column gap-2.5">
      {/* Deliberate Action Progress + CSV Round-Trip Bar */}
      <div className="p-2.5 rounded-2 border bg-light d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div className="d-flex flex-wrap align-items-center gap-2" style={{ fontSize: '12px' }}>
          <span className="fw-semibold text-dark d-inline-flex align-items-center gap-1">
            <ShieldCheck size={14} className="text-primary" />
            <span>{t('review.title')}</span>
          </span>
          <span className="badge bg-success-subtle text-success border border-success-subtle font-mono">
            {t('review.badge_approved')} {approvedCount}
          </span>
          <span className="badge bg-info-subtle text-info border border-info-subtle font-mono">
            {t('review.badge_modified')} {modifiedCount}
          </span>
          <span
            className={`badge font-mono ${
              pendingCount > 0
                ? 'bg-warning-subtle text-warning-emphasis border border-warning-subtle'
                : 'bg-light text-muted border'
            }`}
          >
            {t('review.badge_pending')} {pendingCount}
          </span>
          {audit.total_violations > 0 && (
            <span className="badge bg-danger text-white font-mono">
              {audit.total_violations} {t('review.badge_violations_suffix')}
            </span>
          )}
        </div>

        <div className="d-flex flex-wrap align-items-center gap-1.5">
          <button
            type="button"
            className="btn btn-xs btn-outline-success py-1 px-2 d-inline-flex align-items-center gap-1"
            style={{ fontSize: '11.5px' }}
            onClick={() =>
              exportRosterToCsv({
                department_code: rotateForm.department_code,
                start_date: rotateForm.start_date,
                end_date: rotateForm.end_date,
                shifts
              })
            }
          >
            <Download size={12} />
            <span>{t('review.btn_export_csv')}</span>
          </button>

          <button
            type="button"
            className="btn btn-xs btn-outline-secondary py-1 px-2 d-inline-flex align-items-center gap-1"
            style={{ fontSize: '11.5px' }}
            onClick={() =>
              exportEligibleStaffLookupCsv({
                department_code: rotateForm.department_code,
                eligible_staff: rotatePreviewData?.eligible_staff || []
              })
            }
          >
            <FileSpreadsheet size={12} />
            <span>{t('review.btn_export_staff')}</span>
          </button>

          <button
            type="button"
            className="btn btn-xs btn-outline-primary py-1 px-2 d-inline-flex align-items-center gap-1"
            style={{ fontSize: '11.5px' }}
            disabled={isValidating}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={12} />
            <span>{t('review.btn_reimport_csv')}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt"
            style={{ display: 'none' }}
            onChange={handleFileUpload}
          />

          <button
            type="button"
            className="btn btn-xs btn-outline-secondary py-1 px-2"
            style={{ fontSize: '11.5px' }}
            onClick={() => setShowPasteBox((v) => !v)}
          >
            {t('review.btn_paste_excel')}
          </button>

          <button
            type="button"
            className="btn btn-xs btn-primary text-white py-1 px-2 d-inline-flex align-items-center gap-1"
            style={{ fontSize: '11.5px' }}
            disabled={pendingCount === 0}
            onClick={onApproveAllValidRows}
          >
            <Check size={12} />
            <span>{t('review.btn_approve_all')}</span>
          </button>
        </div>
      </div>

      {rotatePreviewData?.is_stale_against_db && (
        <div className="alert alert-danger py-2 px-3 mb-0 small d-flex align-items-center gap-2">
          <AlertTriangle size={15} />
          <span>
            {t('review.stale_warning')}
          </span>
        </div>
      )}

      {csvFeedback && (
        <div className={`alert alert-${csvFeedback.type} py-2 px-3 mb-0 small`}>
          {csvFeedback.text}
        </div>
      )}

      {showPasteBox && (
        <div className="p-2.5 rounded-2 border bg-white d-flex flex-column gap-2">
          <div className="d-flex justify-content-between align-items-center">
            <span className="small fw-semibold text-dark">
              {t('review.paste_hint')}
            </span>
            <button
              type="button"
              className="btn btn-xs btn-primary text-white"
              style={{ fontSize: '11px' }}
              disabled={isValidating || !pasteText.trim()}
              onClick={() => processCsvTextAndValidate(pasteText)}
            >
              {isValidating ? t('review.auditing') : t('review.btn_audit_update')}
            </button>
          </div>
          <textarea
            rows={4}
            className="form-control form-control-sm font-mono"
            style={{ fontSize: '11px' }}
            placeholder="shift_row_id&#9;date&#9;shift_type&#9;start_time&#9;end_time&#9;team_code&#9;required_role&#9;staff_id..."
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
        </div>
      )}

      {/* Search & Re-Audit Button */}
      <div className="d-flex align-items-center justify-content-between gap-2">
        <input
          type="text"
          className="form-control form-control-sm"
          placeholder={t('review.search_placeholder')}
          value={previewFilterSearch}
          onChange={(e) => onSearchChange(e.target.value)}
          style={{ fontSize: '12px', maxWidth: '380px' }}
        />
        <button
          type="button"
          className="btn btn-xs btn-outline-dark py-1 px-2.5 d-inline-flex align-items-center gap-1"
          style={{ fontSize: '11.5px' }}
          disabled={isValidating || shifts.length === 0}
          onClick={async () => {
            try {
              const res = await onValidateWithServer(shifts);
              onReimportValidated(res);
              setCsvFeedback({
                type: res?.audit?.total_violations > 0 ? 'warning' : 'success',
                text: `${t('review.reaudit_done_prefix')} ${shifts.length} ${t('review.reaudit_done_mid')}${res?.audit?.total_violations || 0} ${t('review.reaudit_done_suffix')}`
              });
            } catch (err: any) {
              setCsvFeedback({
                type: 'danger',
                text: err?.response?.data?.message || err.message || t('review.csv_server_err')
              });
            }
          }}
        >
          <RefreshCw size={12} />
          <span>{isValidating ? t('review.auditing') : t('review.btn_server_audit')}</span>
        </button>
      </div>

      {/* Itemized Review Table with Role-Filtered Swap */}
      <div
        data-testid="deliberate-review-scroll-container"
        className="table-responsive border rounded-2"
        style={{ maxHeight: tableMaxHeight, overflowY: 'auto', overflowX: 'auto' }}
      >
        <table className="table table-sm table-hover mb-0" style={{ fontSize: '12px' }}>
          <thead className="table-light sticky-top" style={{ zIndex: 2 }}>
            <tr>
              <th>{t('review.col_date')}</th>
              <th>{t('review.col_shift')}</th>
              <th>{t('review.col_team')}</th>
              <th>{t('review.col_staff')}</th>
              <th>{t('review.col_source')}</th>
              <th>{t('review.col_status')}</th>
            </tr>
          </thead>
          <tbody>
            {previewShiftsToRender.map((s: any) => {
              const rowViolations =
                violationMap.get(s.id) || violationMap.get(`${s.staff_id}|${s.start_time}`) || [];
              const rStatus = reviewStatuses[s.id] || 'PENDING_REVIEW';
              const targetBucket = s.role_bucket || s.required_role || null;
              const eligibleChoices = (rotatePreviewData?.eligible_staff || []).filter(
                (emp: any) => !targetBucket || !emp.role_bucket || emp.role_bucket === targetBucket
              );

              return (
                <tr key={s.id} className={rowViolations.length > 0 ? 'table-danger' : undefined}>
                  <td className="font-mono text-nowrap">{String(s.start_time).slice(0, 10)}</td>
                  <td className="text-nowrap">
                    <span
                      className={`badge ${
                        s.shift_type === 'NIGHT'
                          ? 'bg-dark text-white'
                          : s.shift_type === 'AFTERNOON'
                          ? 'bg-warning-subtle text-warning-emphasis border border-warning-subtle'
                          : 'bg-primary-subtle text-primary border border-primary-subtle'
                      }`}
                      style={{ fontSize: '10.5px' }}
                    >
                      {s.shift_type} ({String(s.start_time).slice(11, 16)}-{String(s.end_time).slice(11, 16)})
                    </span>
                  </td>
                  <td className="font-mono text-muted">{s.team_code}</td>
                  <td>
                    <select
                      className="form-select form-select-sm py-0.5 font-sans"
                      style={{ fontSize: '11.5px', minWidth: '205px' }}
                      value={s.staff_id}
                      onChange={(e) => onInlineSwap(s.id, e.target.value)}
                    >
                      {!eligibleChoices.some((emp: any) => emp.employee_code === s.staff_id) && (
                        <option value={s.staff_id}>
                          {s.staff_name || s.staff_id} ({s.staff_id})
                        </option>
                      )}
                      {eligibleChoices.map((emp: any) => (
                        <option key={emp.employee_code} value={emp.employee_code}>
                          {emp.staff_name} ({emp.employee_code} | {emp.role})
                        </option>
                      ))}
                    </select>
                    {rowViolations.length > 0 && (
                      <div className="text-danger mt-0.5 fw-semibold" style={{ fontSize: '10.5px' }}>
                        {rowViolations.join(' | ')}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className="badge bg-light text-secondary border" style={{ fontSize: '10px' }}>
                      {s.assignment_source || 'TEAM_PRIMARY'}
                    </span>
                    {s.rebalance_reason && (
                      <div className="text-muted mt-0.5" style={{ fontSize: '10.5px', maxWidth: '220px' }}>
                        {s.rebalance_reason}
                      </div>
                    )}
                  </td>
                  <td className="text-nowrap">
                    <button
                      type="button"
                      className={`btn btn-xs py-0.5 px-2 ${
                        rStatus === 'APPROVED'
                          ? 'btn-success text-white'
                          : rStatus === 'MODIFIED'
                          ? 'btn-info text-white'
                          : 'btn-outline-warning text-dark'
                      }`}
                      style={{ fontSize: '10.5px' }}
                      onClick={() =>
                        onMarkRowStatus(s.id, rStatus === 'APPROVED' ? 'PENDING_REVIEW' : 'APPROVED')
                      }
                    >
                      {rStatus === 'APPROVED' ? (
                        <span className="d-inline-flex align-items-center gap-1">
                          <CheckCircle2 size={11} /> {t('review.row_approved')}
                        </span>
                      ) : rStatus === 'MODIFIED' ? (
                        t('review.row_confirm_edit')
                      ) : (
                        t('review.row_approve')
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Deterministic Counterfactual Explanations */}
      {explanations.length > 0 && (
        <div className="p-2.5 rounded-2 border bg-white">
          <div className="fw-semibold text-dark small mb-1" style={{ fontSize: '11.5px' }}>
            {t('review.counterfactual_prefix')} {explanations.length} {t('review.counterfactual_suffix')}
          </div>
          <div style={{ maxHeight: '150px', overflowY: 'auto', fontSize: '11px' }} className="text-muted d-flex flex-column gap-1">
            {explanations.map((ex, idx) => (
              <div key={idx}>
                <strong className="font-mono text-dark">[{ex.type}]</strong> {ex.summary}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
