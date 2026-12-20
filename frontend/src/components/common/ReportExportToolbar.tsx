import React, { useMemo, useState } from 'react';
import { Modal } from 'react-bootstrap';
import { Download, Printer, BarChart3 } from 'lucide-react';
import {
  exportRowsToCsv,
  openPrintableReport,
  type ReportColumn,
  type ReportSummaryItem
} from '../../utils/reportCsv';
import { useTranslation } from '../../i18n/useTranslation';

export interface MonthlyReportResult {
  title: string;
  subtitle?: string;
  summaryItems: ReportSummaryItem[];
  columns: ReportColumn<any>[];
  rows: any[];
  filename?: string;
}

export interface MonthlyReportConfig<T extends Record<string, any>> {
  initialMonth?: string;
  dateKeys?: string[];
  label?: string;
  buildReport: (filteredRows: T[], month: string, allRows: T[]) => MonthlyReportResult;
}

interface ReportExportToolbarProps<T extends Record<string, any>> {
  filename: string;
  title: string;
  subtitle?: string;
  columns: ReportColumn<T>[];
  rows: T[];
  summaryItems?: ReportSummaryItem[];
  disabled?: boolean;
  compact?: boolean;
  extraActions?: React.ReactNode;
  csvOnly?: boolean;
  monthlyReport?: MonthlyReportConfig<T>;
}

function getRowMonthPrefix(row: Record<string, any>, dateKeys: string[]): string | null {
  for (const key of dateKeys) {
    const val = row?.[key];
    if (!val) continue;
    const str = String(val).trim();
    const match = str.match(/^(\d{4}-\d{2})/);
    if (match) return match[1];
  }
  return null;
}

export function ReportExportToolbar<T extends Record<string, any>>({
  filename,
  title,
  subtitle,
  columns,
  rows,
  summaryItems,
  disabled = false,
  compact = false,
  extraActions,
  csvOnly = false,
  monthlyReport
}: ReportExportToolbarProps<T>) {
  const { lang } = useTranslation();
  const isVi = lang === 'vi';
  const isEmpty = disabled || rows.length === 0;

  const [showMonthlyModal, setShowMonthlyModal] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(
    monthlyReport?.initialMonth || new Date().toISOString().slice(0, 7)
  );

  const filteredMonthlyRows = useMemo(() => {
    if (!monthlyReport) return [];
    const keys = monthlyReport.dateKeys || [];
    if (keys.length === 0 || !selectedMonth) return rows;
    return rows.filter((r) => {
      const m = getRowMonthPrefix(r, keys);
      return m === selectedMonth;
    });
  }, [monthlyReport, rows, selectedMonth]);

  const builtReport = useMemo<MonthlyReportResult | null>(() => {
    if (!monthlyReport || !showMonthlyModal) return null;
    return monthlyReport.buildReport(filteredMonthlyRows, selectedMonth, rows);
  }, [monthlyReport, showMonthlyModal, filteredMonthlyRows, selectedMonth, rows]);

  return (
    <>
      <div className="d-flex flex-wrap align-items-center gap-2">
        {extraActions}

        <button
          type="button"
          className={`btn btn-outline-primary ${compact ? 'btn-sm' : ''} d-inline-flex align-items-center gap-1`}
          disabled={isEmpty}
          onClick={() => exportRowsToCsv(filename, columns, rows)}
          title={isVi ? 'Xuất bảng dữ liệu thô ra file CSV (UTF-8)' : 'Export raw data to CSV'}
        >
          <Download size={compact ? 14 : 15} />
          <span>{isVi ? 'Xuất CSV' : 'Export CSV'}</span>
        </button>

        {!csvOnly && monthlyReport && (
          <button
            type="button"
            className={`btn btn-outline-secondary ${compact ? 'btn-sm' : ''} d-inline-flex align-items-center gap-1`}
            disabled={disabled}
            onClick={() => setShowMonthlyModal(true)}
            title={isVi ? 'Chọn tháng/năm để xuất báo cáo tổng hợp' : 'Select month/year to export summary report'}
          >
            <BarChart3 size={compact ? 14 : 15} />
            <span>{monthlyReport.label || (isVi ? 'Report Tháng' : 'Monthly Report')}</span>
          </button>
        )}

        {!csvOnly && !monthlyReport && (
          <button
            type="button"
            className={`btn btn-outline-secondary ${compact ? 'btn-sm' : ''} d-inline-flex align-items-center gap-1`}
            disabled={isEmpty}
            onClick={() =>
              openPrintableReport({
                title,
                subtitle,
                summaryItems,
                columns,
                rows
              })
            }
            title={isVi ? 'Mở bản in / lưu PDF' : 'Open printable report / PDF'}
          >
            <Printer size={compact ? 14 : 15} />
            <span>{isVi ? 'In / PDF' : 'Print / PDF'}</span>
          </button>
        )}
      </div>

      {monthlyReport && (
        <Modal show={showMonthlyModal} onHide={() => setShowMonthlyModal(false)} size="lg" centered>
          <Modal.Header closeButton className="py-2.5">
            <Modal.Title className="fs-6 fw-bold d-flex align-items-center gap-2">
              <BarChart3 size={17} className="text-primary" />
              <span>{builtReport?.title || title}</span>
            </Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <div className="d-flex flex-wrap align-items-end justify-content-between gap-2 mb-3">
              <div>
                <label className="form-label small fw-semibold mb-1">
                  {isVi ? 'Chọn tháng / năm báo cáo' : 'Select report month / year'}
                </label>
                <input
                  type="month"
                  className="form-control form-control-sm"
                  style={{ width: 190 }}
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                />
              </div>
              <div className="small text-muted">
                {isVi
                  ? `Tìm thấy ${filteredMonthlyRows.length} bản ghi nguồn trong tháng ${selectedMonth}`
                  : `Found ${filteredMonthlyRows.length} source records in ${selectedMonth}`}
              </div>
            </div>

            {builtReport && builtReport.summaryItems.length > 0 && (
              <div className="row g-2 mb-3">
                {builtReport.summaryItems.map((item, idx) => (
                  <div className="col-6 col-md-4" key={idx}>
                    <div className="p-2 rounded border bg-light h-100">
                      <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                        {item.label}
                      </div>
                      <div className="fw-bold text-dark mt-1" style={{ fontSize: '0.88rem' }}>
                        {item.value}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {builtReport && builtReport.rows.length > 0 ? (
              <div className="table-responsive border rounded" style={{ maxHeight: 300, overflowY: 'auto' }}>
                <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.82rem' }}>
                  <thead className="table-light sticky-top">
                    <tr>
                      {builtReport.columns.map((c) => (
                        <th key={c.key}>{c.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {builtReport.rows.slice(0, 50).map((row, rIdx) => (
                      <tr key={rIdx}>
                        {builtReport.columns.map((c) => (
                          <td key={c.key}>
                            {c.formatter ? c.formatter(row[c.key], row) : String(row[c.key] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="alert alert-light border text-center small text-muted mb-0">
                {isVi
                  ? `Chưa có dữ liệu phát sinh trong tháng ${selectedMonth}. Hãy chọn tháng/năm khác.`
                  : `No data found for ${selectedMonth}. Please choose another month/year.`}
              </div>
            )}
          </Modal.Body>
          <Modal.Footer className="py-2 d-flex justify-content-between">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={() => setShowMonthlyModal(false)}
            >
              {isVi ? 'Đóng' : 'Close'}
            </button>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                disabled={!builtReport || builtReport.rows.length === 0}
                onClick={() => {
                  if (!builtReport) return;
                  exportRowsToCsv(
                    builtReport.filename || `${filename}_${selectedMonth}`,
                    builtReport.columns,
                    builtReport.rows
                  );
                }}
              >
                <Download size={14} />
                <span>{isVi ? 'Xuất CSV Report' : 'Export Report CSV'}</span>
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1"
                disabled={!builtReport || builtReport.rows.length === 0}
                onClick={() => {
                  if (!builtReport) return;
                  openPrintableReport({
                    title: builtReport.title,
                    subtitle: builtReport.subtitle,
                    summaryItems: builtReport.summaryItems,
                    columns: builtReport.columns,
                    rows: builtReport.rows
                  });
                }}
              >
                <Printer size={14} />
                <span>{isVi ? 'Xuất PDF / In Report' : 'Export PDF / Print'}</span>
              </button>
            </div>
          </Modal.Footer>
        </Modal>
      )}
    </>
  );
}

export default ReportExportToolbar;
