import React from 'react';
import { Download, Printer } from 'lucide-react';
import {
  exportRowsToCsv,
  openPrintableReport,
  type ReportColumn,
  type ReportSummaryItem
} from '../../utils/reportCsv';
import { useTranslation } from '../../i18n/useTranslation';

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
  extraActions
}: ReportExportToolbarProps<T>) {
  const { lang } = useTranslation();
  const isVi = lang === 'vi';
  const isEmpty = disabled || rows.length === 0;

  return (
    <div className="d-flex flex-wrap align-items-center gap-2">
      {extraActions}
      <button
        type="button"
        className={`btn btn-outline-primary ${compact ? 'btn-sm' : ''} d-inline-flex align-items-center gap-1`}
        disabled={isEmpty}
        onClick={() => exportRowsToCsv(filename, columns, rows)}
        title={isVi ? 'Xuất dữ liệu ra file CSV (UTF-8 cho Excel)' : 'Export data to CSV'}
      >
        <Download size={compact ? 14 : 15} />
        <span>{isVi ? 'Xuất CSV' : 'Export CSV'}</span>
      </button>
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
    </div>
  );
}

export default ReportExportToolbar;
