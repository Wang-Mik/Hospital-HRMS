/**
 * Zero-dependency UTF-8 BOM CSV Excel Export & Re-Import helpers for Clinical Rostering.
 * Mirrors the exact pattern of `utils/payrollCsv.ts` (formula-injection safe, BOM UTF-8,
 * auto-skips Vietnamese guidance header row #2, supports paste/upload comma/semicolon/tab).
 */

export interface RosterCsvShiftRow {
  shift_row_id: string;
  date: string;
  shift_type: string;
  start_time: string;
  end_time: string;
  team_code: string;
  required_role: string;
  staff_id: string;
  staff_name?: string;
  assignment_source?: string;
  rebalance_reason?: string;
}

export interface RosterCsvParseResult {
  rows: RosterCsvShiftRow[];
  skippedRows: number;
  warnings: string[];
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerCsvDownload(filename: string, lines: string[]) {
  const bom = '\uFEFF';
  const csvContent = bom + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function detectDelimiter(headerLine: string): string {
  const commaCount = (headerLine.match(/,/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  const tabCount = (headerLine.match(/\t/g) || []).length;
  if (tabCount >= semiCount && tabCount > commaCount) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Exports the draft/preview clinical roster to a BOM UTF-8 CSV opened natively by Excel.
 * Keeps `shift_row_id` stable so accounting/coordinators can edit `staff_id`/`team_code` and re-upload.
 */
export function exportRosterToCsv(data: {
  department_code: string;
  start_date: string;
  end_date: string;
  shifts: any[];
}): void {
  const headers = [
    'shift_row_id',
    'date',
    'shift_type',
    'start_time',
    'end_time',
    'team_code',
    'required_role',
    'staff_id',
    'staff_name',
    'assignment_source',
    'rebalance_reason'
  ];

  const guideRow = [
    '#HUONG_DAN (KHONG SUA MA DONG)',
    'YYYY-MM-DD',
    'MORNING/AFTERNOON/NIGHT',
    'YYYY-MM-DD HH:mm:ss',
    'YYYY-MM-DD HH:mm:ss',
    'TEAM_A..TEAM_D',
    'DOCTOR/NURSE/TECHNICIAN',
    'Sua ma nhan su tai cot nay (VD: EMP-DOC-002)',
    'Tu dong cap nhat khi nap lai',
    'Nguon phan cong',
    'Ly do dieu chinh'
  ];

  const lines: string[] = [
    headers.map(escapeCsvCell).join(','),
    guideRow.map(escapeCsvCell).join(',')
  ];

  for (const s of data.shifts || []) {
    const rowId = s.shift_row_id || s.id;
    const dateStr = String(s.start_time || '').slice(0, 10);
    const reqRole = s.role_bucket || s.staff_role || 'DOCTOR';
    lines.push(
      [
        rowId,
        dateStr,
        s.shift_type || 'MORNING',
        s.start_time || '',
        s.end_time || '',
        s.team_code || 'TEAM_A',
        reqRole,
        s.staff_id || '',
        s.staff_name || s.staff_id || '',
        s.assignment_source || 'TEAM_PRIMARY',
        s.rebalance_reason || ''
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const filename = `lich_truc_${data.department_code}_${data.start_date}_${data.end_date}.csv`;
  triggerCsvDownload(filename, lines);
}

/**
 * Exports eligible clinician reference codes to a companion CSV lookup sheet for Excel editing.
 */
export function exportEligibleStaffLookupCsv(data: {
  department_code: string;
  eligible_staff: any[];
}): void {
  const headers = ['employee_code', 'staff_name', 'role', 'role_bucket', 'specialty', 'assigned_team', 'verified_license'];
  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const emp of data.eligible_staff || []) {
    lines.push(
      [
        emp.employee_code,
        emp.staff_name,
        emp.role,
        emp.role_bucket,
        emp.specialty || '',
        emp.assigned_team || '',
        emp.verified_license ? 'VERIFIED' : 'PENDING'
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  triggerCsvDownload(`nhan_su_hop_le_${data.department_code}.csv`, lines);
}

/**
 * Parses uploaded or Excel-pasted CSV/TSV roster rows cleanly, skipping row #2 Vietnamese guidance.
 */
export function parseRosterCsvText(rawText: string): RosterCsvParseResult {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { rows: [], skippedRows: 0, warnings: ['Nội dung CSV/Excel trống.'] };
  }

  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    return { rows: [], skippedRows: 0, warnings: ['Cần tối thiểu 1 dòng tiêu đề và 1 dòng ca trực.'] };
  }

  const delimiter = detectDelimiter(rawLines[0]);
  const headerCells = splitDelimitedLine(rawLines[0], delimiter).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9_]/g, '')
  );

  const findCol = (aliases: string[], fallbackIdx: number) => {
    const idx = headerCells.findIndex((h) => aliases.includes(h));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const colMap = {
    shift_row_id: findCol(['shift_row_id', 'id', 'row_id'], 0),
    date: findCol(['date', 'shift_date'], 1),
    shift_type: findCol(['shift_type', 'loai_ca'], 2),
    start_time: findCol(['start_time', 'bat_dau'], 3),
    end_time: findCol(['end_time', 'ket_thuc'], 4),
    team_code: findCol(['team_code', 'kip'], 5),
    required_role: findCol(['required_role', 'role_bucket', 'role'], 6),
    staff_id: findCol(['staff_id', 'employee_code', 'ma_nhan_su'], 7),
    staff_name: findCol(['staff_name', 'ho_ten'], 8),
    assignment_source: findCol(['assignment_source'], 9),
    rebalance_reason: findCol(['rebalance_reason'], 10)
  };

  const rows: RosterCsvShiftRow[] = [];
  const warnings: string[] = [];
  let skippedRows = 0;

  for (let i = 1; i < rawLines.length; i += 1) {
    const cells = splitDelimitedLine(rawLines[i], delimiter);
    const firstCell = (cells[0] || '').trim();

    if (
      firstCell.startsWith('#HUONG_DAN') ||
      firstCell.toLowerCase().includes('khong sua') ||
      (cells[1] || '').trim() === 'YYYY-MM-DD'
    ) {
      skippedRows += 1;
      continue;
    }

    const staffId = (cells[colMap.staff_id] || '').trim();
    const startTime = (cells[colMap.start_time] || '').trim();
    const endTime = (cells[colMap.end_time] || '').trim();

    if (!staffId || !startTime || !endTime) {
      warnings.push(`Dòng ${i + 1}: Thiếu staff_id, start_time hoặc end_time -- đã bỏ qua.`);
      skippedRows += 1;
      continue;
    }

    rows.push({
      shift_row_id: firstCell || `row-${i}`,
      date: (cells[colMap.date] || startTime.slice(0, 10)).trim(),
      shift_type: (cells[colMap.shift_type] || 'MORNING').trim(),
      start_time: startTime,
      end_time: endTime,
      team_code: (cells[colMap.team_code] || 'TEAM_A').trim(),
      required_role: (cells[colMap.required_role] || 'DOCTOR').trim(),
      staff_id: staffId,
      staff_name: (cells[colMap.staff_name] || staffId).trim(),
      assignment_source: (cells[colMap.assignment_source] || 'CSV_REIMPORT').trim(),
      rebalance_reason: (cells[colMap.rebalance_reason] || 'Chỉnh sửa và nạp lại từ Excel CSV').trim()
    });
  }

  return { rows, skippedRows, warnings };
}
