export interface ReportColumn<T = Record<string, any>> {
  key: string;
  label: string;
  formatter?: (value: any, row: T) => string;
}

export interface ReportSummaryItem {
  label: string;
  value: string | number;
}

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildCsvContent<T extends Record<string, any>>(
  columns: ReportColumn<T>[],
  rows: T[]
): string {
  const headerLine = columns.map((col) => escapeCsvCell(col.label)).join(',');
  const dataLines = rows.map((row) =>
    columns
      .map((col) => {
        const raw = row[col.key];
        const formatted = col.formatter ? col.formatter(raw, row) : raw;
        return escapeCsvCell(formatted);
      })
      .join(',')
  );
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

export function exportRowsToCsv<T extends Record<string, any>>(
  filename: string,
  columns: ReportColumn<T>[],
  rows: T[]
): void {
  const csvContent = buildCsvContent(columns, rows);
  const safeFilename = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', safeFilename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildRankingSummaryItems<T extends Record<string, any>>(
  rows: T[],
  options: {
    labelKey: string;
    valueKey: string;
    totalLabel: string;
    maxLabel: string;
    minLabel: string;
    unit?: string;
  }
): ReportSummaryItem[] {
  const { labelKey, valueKey, totalLabel, maxLabel, minLabel, unit = '' } = options;
  if (!rows || rows.length === 0) return [];
  const valid = rows
    .map((r) => ({ label: String(r[labelKey] || '-'), value: Number(r[valueKey] || 0) }))
    .filter((x) => Number.isFinite(x.value));
  if (valid.length === 0) return [];
  const total = valid.reduce((acc, x) => acc + x.value, 0);
  const sorted = [...valid].sort((a, b) => b.value - a.value);
  const top = sorted[0];
  const low = sorted[sorted.length - 1];
  const fmt = (n: number) => `${Number(n.toFixed(2)).toLocaleString('vi-VN')}${unit ? ` ${unit}` : ''}`;
  return [
    { label: totalLabel, value: fmt(total) },
    { label: maxLabel, value: `${top.label} (${fmt(top.value)})` },
    { label: minLabel, value: `${low.label} (${fmt(low.value)})` }
  ];
}

export function openPrintableReport<T extends Record<string, any>>(options: {
  title: string;
  subtitle?: string;
  summaryItems?: ReportSummaryItem[];
  columns: ReportColumn<T>[];
  rows: T[];
}): void {
  const { title, subtitle, summaryItems = [], columns, rows } = options;
  const generatedAt = new Date().toLocaleString('vi-VN');

  const summaryHtml =
    summaryItems.length > 0
      ? `<div class="summary-grid">
          ${summaryItems
            .map(
              (item) => `
              <div class="summary-card">
                <div class="summary-label">${escapeHtml(item.label)}</div>
                <div class="summary-value">${escapeHtml(item.value)}</div>
              </div>`
            )
            .join('')}
        </div>`
      : '';

  const headHtml = columns.map((col) => `<th>${escapeHtml(col.label)}</th>`).join('');
  const bodyHtml =
    rows.length === 0
      ? `<tr><td colspan="${columns.length}" style="text-align:center;color:#64748b;padding:24px;">Không có dữ liệu</td></tr>`
      : rows
          .map(
            (row) =>
              `<tr>${columns
                .map((col) => {
                  const val = col.formatter ? col.formatter(row[col.key], row) : row[col.key];
                  return `<td>${escapeHtml(val ?? '')}</td>`;
                })
                .join('')}</tr>`
          )
          .join('');

  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      background: #ffffff;
      padding: 24px;
      font-size: 11.5px;
      line-height: 1.45;
    }
    .top-hospital-bar {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0d9488;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .hospital-identity {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .hospital-dept {
      font-size: 11px;
      font-weight: 700;
      color: #0f766e;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .hospital-name {
      font-size: 15px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.2px;
    }
    .hospital-sub {
      font-size: 10px;
      color: #64748b;
    }
    .report-meta {
      text-align: right;
      font-size: 10.5px;
      color: #475569;
      line-height: 1.5;
    }
    .report-meta strong {
      color: #0f172a;
      font-variant-numeric: tabular-nums;
    }
    .report-title-section {
      text-align: center;
      margin-bottom: 18px;
    }
    .report-title {
      font-size: 17px;
      font-weight: 800;
      color: #042f2e;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 4px;
    }
    .report-subtitle {
      font-size: 12px;
      color: #0d9488;
      font-weight: 600;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 12px;
      margin-bottom: 18px;
    }
    .summary-card {
      border: 1px solid #ccfbf1;
      border-left: 4px solid #0d9488;
      border-radius: 6px;
      padding: 10px 12px;
      background: #f0fdfa;
    }
    .summary-label {
      font-size: 10.5px;
      font-weight: 600;
      color: #115e59;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    .summary-value {
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
      font-family: "JetBrains Mono", Consolas, monospace;
      font-variant-numeric: tabular-nums;
      margin-top: 3px;
    }
    .table-container {
      width: 100%;
      overflow-x: auto;
      margin-bottom: 24px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 7px 9px;
      text-align: left;
      vertical-align: middle;
      word-break: break-word;
    }
    th {
      background: #f1f5f9;
      font-weight: 700;
      font-size: 10.5px;
      color: #1e293b;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      white-space: nowrap;
    }
    td {
      color: #334155;
    }
    tr:nth-child(even) td {
      background: #f8fafc;
    }
    tr:hover td {
      background: #f1f5f9;
    }
    .signatures {
      display: flex;
      justify-content: space-between;
      margin-top: 36px;
      padding-top: 12px;
      page-break-inside: avoid;
    }
    .signature-block {
      text-align: center;
      width: 28%;
    }
    .sig-title {
      font-weight: 700;
      font-size: 11px;
      color: #0f172a;
      text-transform: uppercase;
    }
    .sig-note {
      font-size: 10px;
      font-style: italic;
      color: #64748b;
      margin-top: 2px;
      margin-bottom: 50px;
    }
    .sig-name {
      font-weight: 600;
      font-size: 11px;
      color: #334155;
    }
    .screen-actions {
      margin-bottom: 16px;
      display: flex;
      gap: 10px;
      justify-content: flex-end;
    }
    .btn-action {
      padding: 6px 14px;
      font-size: 12px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
      border: none;
      background: #0d9488;
      color: #ffffff;
    }
    .btn-secondary {
      background: #e2e8f0;
      color: #334155;
    }
    @media print {
      body {
        padding: 0;
        margin: 8mm;
      }
      .screen-actions {
        display: none !important;
      }
      @page {
        size: A4 landscape;
        margin: 8mm;
      }
      tr {
        page-break-inside: avoid;
      }
      th {
        background: #e2e8f0 !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .summary-card {
        background: #f0fdfa !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <div class="screen-actions">
    <button class="btn-action" onclick="window.print()">In Báo Cáo / Lưu PDF</button>
    <button class="btn-action btn-secondary" onclick="window.close()">Đóng Cửa Sổ</button>
  </div>
  <div class="top-hospital-bar">
    <div class="hospital-identity">
      <div class="hospital-dept">BỘ Y TẾ - BỆNH VIỆN ĐA KHOA</div>
      <div class="hospital-name">HỆ THỐNG QUẢN TRỊ NHÂN LỰC VÀ GIÁM SÁT LÂM SÀNG (HRMS)</div>
      <div class="hospital-sub">Tiêu chuẩn Quy chế Bệnh viện - Quyết định 1895/1997/QĐ-BYT</div>
    </div>
    <div class="report-meta">
      <div>Thời gian xuất: <strong>${escapeHtml(generatedAt)}</strong></div>
      <div>Tổng số bản ghi: <strong>${rows.length}</strong></div>
      <div>Trạng thái: <strong>Dữ liệu chính thức</strong></div>
    </div>
  </div>

  <div class="report-title-section">
    <h1 class="report-title">${escapeHtml(title)}</h1>
    ${subtitle ? `<div class="report-subtitle">${escapeHtml(subtitle)}</div>` : ''}
  </div>

  ${summaryHtml}

  <div class="table-container">
    <table>
      <thead><tr>${headHtml}</tr></thead>
      <tbody>${bodyHtml}</tbody>
    </table>
  </div>

  <div class="signatures">
    <div class="signature-block">
      <div class="sig-title">Người Lập Biểu</div>
      <div class="sig-note">(Ký và ghi rõ họ tên)</div>
      <div class="sig-name">................................................</div>
    </div>
    <div class="signature-block">
      <div class="sig-title">Trưởng Khoa / Phòng</div>
      <div class="sig-note">(Ký và ghi rõ họ tên)</div>
      <div class="sig-name">................................................</div>
    </div>
    <div class="signature-block">
      <div class="sig-title">Ban Giám Đốc Phê Duyệt</div>
      <div class="sig-note">(Ký tên và đóng dấu)</div>
      <div class="sig-name">................................................</div>
    </div>
  </div>

  <script>
    window.onload = function() {
      // Delay slightly for font render then trigger print
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`;

  try {
    const printWin = window.open('', '_blank', 'width=1100,height=750');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(html);
      printWin.document.close();
      return;
    }
  } catch {
    // Fallback to hidden iframe when popup is blocked
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentWindow?.document;
  if (iframeDoc) {
    iframeDoc.open();
    iframeDoc.write(html.replace('<script>window.onload = function() { window.print(); };</script>', ''));
    iframeDoc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1500);
      }
    }, 250);
  } else if (iframe.parentNode) {
    iframe.parentNode.removeChild(iframe);
  }
}
