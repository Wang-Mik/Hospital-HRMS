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
    * { box-sizing: border-box; }
    body {
      font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #0f172a;
      margin: 24px;
      font-size: 12px;
      line-height: 1.45;
    }
    .header {
      border-bottom: 2px solid #0f766e;
      padding-bottom: 12px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
    }
    .title { font-size: 18px; font-weight: 700; color: #0f172a; margin: 0; }
    .subtitle { font-size: 12px; color: #475569; margin-top: 4px; }
    .meta { font-size: 11px; color: #64748b; text-align: right; white-space: nowrap; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-bottom: 16px;
    }
    .summary-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .summary-label { font-size: 11px; color: #475569; }
    .summary-value { font-size: 14px; font-weight: 700; color: #0f172a; font-variant-numeric: tabular-nums; margin-top: 2px; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-variant-numeric: tabular-nums;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
      word-break: break-word;
    }
    th {
      background: #f1f5f9;
      font-weight: 700;
      font-size: 11px;
      color: #1e293b;
    }
    tr:nth-child(even) td { background: #fafafa; }
    @media print {
      body { margin: 12mm; }
      @page { size: A4 landscape; margin: 10mm; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">${escapeHtml(title)}</h1>
      ${subtitle ? `<div class="subtitle">${escapeHtml(subtitle)}</div>` : ''}
    </div>
    <div class="meta">Xuất lúc: ${escapeHtml(generatedAt)}<br/>Tổng số dòng: ${rows.length}</div>
  </div>
  ${summaryHtml}
  <table>
    <thead><tr>${headHtml}</tr></thead>
    <tbody>${bodyHtml}</tbody>
  </table>
  <script>window.onload = function() { window.print(); };</script>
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
