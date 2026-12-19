import { ImportPaySlipRow } from '../api/payrollApi';

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = FORMULA_PREFIX_REGEX.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function triggerCsvDownload(filename: string, csvBody: string): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadAccountingTemplateCsv(): void {
  const headers = [
    'staff_id',
    'base_pay',
    'night_differential',
    'overtime_pay',
    'on_call_allowance',
    'surgery_allowance',
    'kpi_bonus',
    'social_insurance',
    'tax_deductions',
    'other_deductions',
    'net_pay',
    'notes'
  ];
  const descriptions = [
    'Mã nhân viên',
    'Lương cơ bản (VND)',
    'Phụ cấp trực đêm (VND)',
    'Tiền tăng ca / vượt trực (VND)',
    'Phụ cấp thường trực 24/24 (VND)',
    'Phụ cấp phẫu thuật thủ thuật (VND)',
    'Thưởng KPI / thu nhập tăng thêm (VND)',
    'Khấu trừ bảo hiểm bắt buộc (VND)',
    'Thuế TNCN (VND)',
    'Khấu trừ khác (VND)',
    'Thực lĩnh (VND)',
    'Ghi chú đối soát'
  ];
  const sampleRows = [
    ['EMP-DOC-001', '18000000', '2400000', '1600000', '1200000', '3500000', '2000000', '1890000', '610000', '0', '26200000', 'Bang luong TCKT'],
    ['EMP-NUR-001', '13500000', '1600000', '1200000', '800000', '0', '1000000', '1417500', '182500', '0', '16500000', 'Bang luong TCKT']
  ];
  const lines = [
    headers.join(','),
    descriptions.map(escapeCsvCell).join(','),
    ...sampleRows.map((r) => r.map(escapeCsvCell).join(','))
  ];
  triggerCsvDownload('mau_bang_luong_ke_toan_benh_vien.csv', lines.join('\r\n'));
}

export function exportTimesheetsToCsv(exportData: {
  run: { id: string; start_date: string; end_date: string };
  rows: any[];
}): void {
  const headers = [
    'staff_id',
    'staff_name',
    'department_code',
    'department_name',
    'role',
    'base_hourly_rate',
    'tax_tier',
    'total_work_hours',
    'approved_overtime_hours',
    'night_shifts',
    'on_call_shifts',
    'surge_shifts',
    'approved_leave_days',
    'late_count',
    'kpi_score',
    'kpi_grade'
  ];
  const descriptions = [
    'Mã nhân viên',
    'Họ và tên',
    'Mã khoa phòng',
    'Tên khoa phòng',
    'Chức danh / Vai trò',
    'Đơn giá giờ cơ bản (VND)',
    'Bậc thuế TNCN',
    'Tổng giờ làm thực tế',
    'Giờ vượt trực đã duyệt',
    'Số ca trực đêm',
    'Số ca thường trực',
    'Số ca điều động khẩn',
    'Số ngày nghỉ phép đã duyệt',
    'Số lần đi trễ',
    'Điểm KPI tháng',
    'Xếp loại KPI'
  ];

  const lines = [
    headers.join(','),
    descriptions.map(escapeCsvCell).join(','),
    ...(exportData.rows || []).map((row) =>
      headers.map((col) => escapeCsvCell(row[col])).join(',')
    )
  ];

  const filename = `bang_tong_hop_cong_truc_kpi_${exportData.run.start_date}_${exportData.run.end_date}.csv`;
  triggerCsvDownload(filename, lines.join('\r\n'));
}

export function exportBankDisbursementToCsv(disbursementData: {
  run: { id: string; start_date: string; end_date: string };
  rows: any[];
}): void {
  const headers = [
    'staff_id',
    'staff_name',
    'department_code',
    'department_name',
    'bank_name',
    'account_number',
    'routing_number',
    'net_pay',
    'transfer_reference',
    'missing_bank_account'
  ];
  const descriptions = [
    'Mã nhân viên',
    'Họ và tên thụ hưởng',
    'Mã khoa phòng',
    'Tên khoa phòng',
    'Tên ngân hàng',
    'Số tài khoản ngân hàng',
    'Mã chi nhánh / SWIFT',
    'Số tiền thực lĩnh chuyển khoản (VND)',
    'Nội dung chuyển khoản',
    'Thiếu số tài khoản (true/false)'
  ];

  const lines = [
    headers.join(','),
    descriptions.map(escapeCsvCell).join(','),
    ...(disbursementData.rows || []).map((row) =>
      headers.map((col) => escapeCsvCell(row[col])).join(',')
    )
  ];

  const start = String(disbursementData.run?.start_date || '').slice(0, 10);
  const end = String(disbursementData.run?.end_date || '').slice(0, 10);
  const filename = `uy_nhiem_chi_chuyen_khoan_${start}_${end}.csv`;
  triggerCsvDownload(filename, lines.join('\r\n'));
}

function stripLeadingFormulaQuote(raw: string): string {
  return raw.startsWith("'") ? raw.slice(1) : raw;
}

function normalizeHeaderKey(raw: string): string {
  return stripLeadingFormulaQuote(raw.trim().replace(/^["']|["']$/g, ''))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const HEADER_ALIASES: Record<string, string> = {
  staff_id: 'staff_id',
  employee_code: 'staff_id',
  ma_nhan_vien: 'staff_id',
  ma_nv: 'staff_id',
  manv: 'staff_id',
  base_pay: 'base_pay',
  luong_co_ban: 'base_pay',
  luong_cb: 'base_pay',
  night_differential: 'night_differential',
  phu_cap_truc_dem: 'night_differential',
  phu_cap_dem: 'night_differential',
  overtime_pay: 'overtime_pay',
  tien_tang_ca_vuot_truc: 'overtime_pay',
  tien_tang_ca: 'overtime_pay',
  luong_tang_ca: 'overtime_pay',
  tang_ca: 'overtime_pay',
  on_call_allowance: 'on_call_allowance',
  phu_cap_thuong_truc_24_24: 'on_call_allowance',
  phu_cap_thuong_truc: 'on_call_allowance',
  phu_cap_truc: 'on_call_allowance',
  surgery_allowance: 'surgery_allowance',
  phu_cap_phau_thuat_thu_thuat: 'surgery_allowance',
  phu_cap_phau_thuat: 'surgery_allowance',
  kpi_bonus: 'kpi_bonus',
  thuong_kpi_thu_nhap_tang_them: 'kpi_bonus',
  thuong_kpi: 'kpi_bonus',
  kpi: 'kpi_bonus',
  social_insurance: 'social_insurance',
  khau_tru_bao_hiem_bat_buoc: 'social_insurance',
  bao_hiem_bat_buoc: 'social_insurance',
  bao_hiem: 'social_insurance',
  bhxh: 'social_insurance',
  tax_deductions: 'tax_deductions',
  thue_tncn: 'tax_deductions',
  thue: 'tax_deductions',
  other_deductions: 'other_deductions',
  deductions: 'other_deductions',
  khau_tru_khac: 'other_deductions',
  net_pay: 'net_pay',
  thuc_linh: 'net_pay',
  notes: 'notes',
  ghi_chu_doi_soat: 'notes',
  ghi_chu: 'notes',
  // Timesheet CSV aliases (bang_tong_hop_cong_truc_kpi_*.csv)
  base_hourly_rate: 'base_hourly_rate',
  don_gia_gio_co_ban: 'base_hourly_rate',
  don_gia_gio: 'base_hourly_rate',
  total_work_hours: 'total_work_hours',
  tong_gio_lam_thuc_te: 'total_work_hours',
  tong_gio_lam: 'total_work_hours',
  approved_overtime_hours: 'approved_overtime_hours',
  gio_vuot_truc_da_duyet: 'approved_overtime_hours',
  night_shifts: 'night_shifts',
  so_ca_truc_dem: 'night_shifts',
  on_call_shifts: 'on_call_shifts',
  so_ca_thuong_truc: 'on_call_shifts',
  surge_shifts: 'surge_shifts',
  so_ca_dieu_dong_khan: 'surge_shifts',
  approved_leave_days: 'approved_leave_days',
  so_ngay_nghi_phep_da_duyet: 'approved_leave_days',
  kpi_score: 'kpi_score',
  diem_kpi_thang: 'kpi_score',
  kpi_grade: 'kpi_grade',
  xep_loai_kpi: 'kpi_grade'
};

const PAYROLL_MONEY_COLUMNS = [
  'base_pay',
  'night_differential',
  'overtime_pay',
  'on_call_allowance',
  'surgery_allowance',
  'kpi_bonus',
  'net_pay'
] as const;

const TIMESHEET_REQUIRED_ANY = [
  'total_work_hours',
  'approved_overtime_hours',
  'base_hourly_rate',
  'night_shifts',
  'on_call_shifts'
] as const;

const TIMESHEET_ONLY_HEADERS = new Set<string>(TIMESHEET_REQUIRED_ANY);

const BANK_EXPORT_ONLY_HEADERS = new Set([
  'bank_name',
  'account_number',
  'routing_number',
  'transfer_reference'
]);

function countDelimiterOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      count += 1;
    }
  }
  return count;
}

function detectAccountingDelimiter(sampleLines: string[]): string {
  const combined = sampleLines.slice(0, 3);
  const score = (delim: string) =>
    combined.reduce((acc, l) => acc + countDelimiterOutsideQuotes(l, delim), 0);

  const tabCount = score('\t');
  const semiCount = score(';');
  const commaCount = score(',');

  if (tabCount > 0 && tabCount >= semiCount && tabCount >= commaCount) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

interface ParsedNumberResult {
  value: number;
  invalid: boolean;
}

/**
 * Parses Vietnamese / English / Excel regional currency strings such as:
 * "15000000", "15.000.000", "15,000,000", "15.000.000,50", "15,000,000.50", "15 000 000 VNĐ"
 */
function parseNumericCell(raw: string | undefined): ParsedNumberResult {
  if (raw === undefined || raw === null) return { value: 0, invalid: false };
  let cleaned = stripLeadingFormulaQuote(String(raw).trim())
    .replace(/vn[dđ]/gi, '')
    .replace(/[đĐ₫\u00A0\s]/g, '');

  if (!cleaned || cleaned === '-' || cleaned === '–' || cleaned === '—') {
    return { value: 0, invalid: false };
  }

  // Convert accounting parentheses negative format e.g. "(500.000)" -> "-500.000"
  if (/^\(.+\)$/.test(cleaned)) {
    cleaned = `-${cleaned.slice(1, -1)}`;
  }

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    // Whichever separator appears last is the decimal separator
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasDot) {
    if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/\./g, '');
    }
  } else if (hasComma) {
    if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  }

  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { value: 0, invalid: true };
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { value: 0, invalid: true };
  }
  return { value: num, invalid: false };
}

/**
 * Normalizes Vietnamese / English currency strings like "15,000,000", "15.000.000", "15 000 000 đ"
 */
export function parseVietnameseNumber(raw: string | undefined): number {
  return parseNumericCell(raw).value;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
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
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

const DEFAULT_COLUMNS = [
  'staff_id',
  'base_pay',
  'night_differential',
  'overtime_pay',
  'on_call_allowance',
  'surgery_allowance',
  'kpi_bonus',
  'social_insurance',
  'tax_deductions',
  'other_deductions',
  'net_pay',
  'notes'
];

export interface PayrollDynamicConfig {
  default_base_hourly_rate?: number;
  night_shift_multiplier?: number;
  overtime_multiplier?: number;
  social_insurance_rate?: number;
  personal_tax_deduction?: number;
  tax_rate?: number;
  default_on_call_allowance?: number;
  default_surge_allowance?: number;
  kpi_bonus_grade_a?: number;
  kpi_bonus_grade_b?: number;
  kpi_bonus_grade_c?: number;
  kpi_bonus_grade_d?: number;
}

function computeKpiBonusFromGrade(
  gradeRaw: string | undefined,
  score: number,
  cfg?: PayrollDynamicConfig
): number {
  const gradeA = Number(cfg?.kpi_bonus_grade_a ?? 2000000);
  const gradeB = Number(cfg?.kpi_bonus_grade_b ?? 1000000);
  const gradeC = Number(cfg?.kpi_bonus_grade_c ?? 0);
  const gradeD = Number(cfg?.kpi_bonus_grade_d ?? 0);
  const grade = String(gradeRaw || '').trim().toUpperCase();
  if (grade.startsWith('A')) return gradeA;
  if (grade.startsWith('B')) return gradeB;
  if (grade.startsWith('C')) return gradeC;
  if (grade.startsWith('D')) return gradeD;
  if (!grade && score >= 90) return gradeA;
  if (!grade && score >= 80) return gradeB;
  if (!grade && score >= 70) return gradeC;
  return gradeD;
}

export function parseAccountingSpreadsheetText(
  rawText: string,
  defaultStatus: 'DRAFT' | 'CALCULATED' = 'CALCULATED',
  dynamicConfig?: PayrollDynamicConfig
): { rows: ImportPaySlipRow[]; errors: string[]; sourceKind: 'ACCOUNTING' | 'TIMESHEET' } {
  const text = rawText.replace(/^\uFEFF/, '').replace(/\u0000/g, '').trim();
  if (!text) {
    return { rows: [], errors: [], sourceKind: 'ACCOUNTING' };
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { rows: [], errors: [], sourceKind: 'ACCOUNTING' };
  }

  const delimiter = detectAccountingDelimiter(lines);
  const firstLine = lines[0];
  const rawFirstCells = splitDelimitedLine(firstLine, delimiter);
  const normalizedFirstCells = rawFirstCells.map((c) => normalizeHeaderKey(c));
  const canonicalFirstCells = normalizedFirstCells.map((k) => HEADER_ALIASES[k] || k);

  const recognizedCount = canonicalFirstCells.filter((k) => k in HEADER_ALIASES || DEFAULT_COLUMNS.includes(k)).length;
  const hasHeader =
    canonicalFirstCells.includes('staff_id') ||
    canonicalFirstCells.includes('base_pay') ||
    recognizedCount >= 2;

  let isTimesheetMode = false;

  if (hasHeader) {
    const hasTimesheetMarkers = canonicalFirstCells.some((k) => TIMESHEET_ONLY_HEADERS.has(k));
    const hasBankMarkers = normalizedFirstCells.some((k) => BANK_EXPORT_ONLY_HEADERS.has(k));
    const hasAnyEarningCol = PAYROLL_MONEY_COLUMNS.some((col) => canonicalFirstCells.includes(col));

    if (!hasAnyEarningCol) {
      if (hasTimesheetMarkers) {
        isTimesheetMode = true;
      } else if (hasBankMarkers) {
        return {
          rows: [],
          errors: [
            'Tệp bạn vừa chọn là "Ủy nhiệm chi chuyển khoản" (không có cột lương cơ bản hoặc giờ công). Vui lòng tải "File Mẫu CSV" hoặc "Bảng tổng hợp công trực & KPI".'
          ],
          sourceKind: 'ACCOUNTING'
        };
      } else {
        return {
          rows: [],
          errors: [
            'Không tìm thấy các cột tiền lương (base_pay, net_pay...) hoặc cột công trực (base_hourly_rate, total_work_hours...) trong dòng tiêu đề. Vui lòng dùng đúng File Mẫu CSV.'
          ],
          sourceKind: 'ACCOUNTING'
        };
      }
    }
  } else {
    // Reject unrecognized header lines whose money column is non-numeric text (prevents silent 0,0,0 rows)
    const sampleCell = rawFirstCells[1];
    if (sampleCell !== undefined && sampleCell !== '' && parseNumericCell(sampleCell).invalid) {
      return {
        rows: [],
        errors: [
          `Dòng tiêu đề chưa khớp mẫu chuẩn (cột 2 có giá trị "${sampleCell}" không phải số và không nhận diện được tên cột như base_pay / Lương cơ bản). Vui lòng dùng File Mẫu CSV.`
        ],
        sourceKind: 'ACCOUNTING'
      };
    }
  }

  const columns = hasHeader ? canonicalFirstCells : DEFAULT_COLUMNS;
  const dataLines = hasHeader ? lines.slice(1) : lines;

  const rows: ImportPaySlipRow[] = [];
  const errors: string[] = [];

  dataLines.forEach((line, idx) => {
    const lineNum = hasHeader ? idx + 2 : idx + 1;
    const cells = splitDelimitedLine(line, delimiter);

    // Ignore blank trailing separator lines produced by Excel (e.g. ",,,,,,,,,,,")
    if (cells.every((c) => c === '')) {
      return;
    }

    const record: Record<string, string> = {};
    columns.forEach((col, colIdx) => {
      if (col && record[col] === undefined) {
        record[col] = cells[colIdx] ?? '';
      }
    });

    const staffId = stripLeadingFormulaQuote((record.staff_id || '').replace(/\u00A0/g, ' ').trim());
    if (!staffId) {
      errors.push(`Dòng ${lineNum}: Thiếu mã nhân viên (staff_id).`);
      return;
    }

    // Automatically skip Row 2 Vietnamese description header when HR re-uploads exported/template CSV
    const normalizedStaffId = normalizeHeaderKey(staffId);
    const normalizedSecondCol = normalizeHeaderKey(
      isTimesheetMode ? record.total_work_hours || record.base_hourly_rate || '' : record.base_pay || ''
    );
    const isDescriptionRow =
      idx === 0 &&
      hasHeader &&
      (/^(ma_nhan_vien|ma_nv|mo_ta|chu_thich|ghi_chu|employee_code)/.test(normalizedStaffId) ||
        (/luong_co_ban|luong_cb|tong_gio_lam|don_gia_gio/.test(normalizedSecondCol) && /[a-z]/.test(normalizedStaffId)));
    if (isDescriptionRow) {
      return;
    }

    if (isTimesheetMode) {
      const timesheetFields = [
        'base_hourly_rate',
        'total_work_hours',
        'approved_overtime_hours',
        'night_shifts',
        'on_call_shifts',
        'surge_shifts',
        'approved_leave_days',
        'kpi_score'
      ] as const;

      const tsVals: Record<(typeof timesheetFields)[number], number> = {
        base_hourly_rate: 0,
        total_work_hours: 0,
        approved_overtime_hours: 0,
        night_shifts: 0,
        on_call_shifts: 0,
        surge_shifts: 0,
        approved_leave_days: 0,
        kpi_score: 0
      };

      for (const field of timesheetFields) {
        const res = parseNumericCell(record[field]);
        if (res.invalid) {
          errors.push(`Dòng ${lineNum} (${staffId}): Giá trị cột "${field}" không hợp lệ ("${record[field]}").`);
          return;
        }
        if (res.value < 0) {
          errors.push(`Dòng ${lineNum} (${staffId}): Giá trị cột "${field}" không được âm.`);
          return;
        }
        tsVals[field] = res.value;
      }

      const defaultHourlyRate = Number(dynamicConfig?.default_base_hourly_rate ?? 100000);
      const nightMult = Number(dynamicConfig?.night_shift_multiplier ?? 0.3);
      const otMult = Number(dynamicConfig?.overtime_multiplier ?? 1.5);
      const onCallUnit = Number(dynamicConfig?.default_on_call_allowance ?? 200000);
      const surgeUnit = Number(dynamicConfig?.default_surge_allowance ?? onCallUnit);
      const siRate = Number(dynamicConfig?.social_insurance_rate ?? 0.105);
      const taxFreeThreshold = Number(dynamicConfig?.personal_tax_deduction ?? 11000000);
      const taxRate = Number(dynamicConfig?.tax_rate ?? 0.1);

      const effectiveHourlyRate = tsVals.base_hourly_rate > 0 ? tsVals.base_hourly_rate : defaultHourlyRate;
      const paidHours = tsVals.total_work_hours + tsVals.approved_leave_days * 8;
      const base_pay = Math.round(effectiveHourlyRate * paidHours);
      const night_differential = Math.round(effectiveHourlyRate * tsVals.night_shifts * 8 * nightMult);
      const overtime_pay = Math.round(effectiveHourlyRate * tsVals.approved_overtime_hours * otMult);
      const on_call_allowance = Math.round(tsVals.on_call_shifts * onCallUnit + tsVals.surge_shifts * surgeUnit);
      const kpi_bonus = computeKpiBonusFromGrade(record.kpi_grade, tsVals.kpi_score, dynamicConfig);
      const gross = base_pay + night_differential + overtime_pay + on_call_allowance + kpi_bonus;
      const social_insurance = Math.round(base_pay * siRate);
      const taxable = Math.max(0, gross - social_insurance - taxFreeThreshold);
      const tax_deductions = Math.round(taxable * taxRate);
      const net_pay = Math.max(0, gross - social_insurance - tax_deductions);

      rows.push({
        staff_id: staffId,
        base_pay,
        night_differential,
        overtime_pay,
        on_call_allowance,
        surgery_allowance: 0,
        kpi_bonus,
        social_insurance,
        tax_deductions,
        other_deductions: 0,
        net_pay,
        status: defaultStatus,
        notes: `Quy đổi từ phiếu công (${tsVals.total_work_hours}h công, ${tsVals.approved_overtime_hours}h OT, ${tsVals.night_shifts} ca đêm)`
      });
      return;
    }

    const moneyFields = [
      'base_pay',
      'night_differential',
      'overtime_pay',
      'on_call_allowance',
      'surgery_allowance',
      'kpi_bonus',
      'social_insurance',
      'tax_deductions',
      'other_deductions'
    ] as const;

    const parsedMoney: Record<(typeof moneyFields)[number], number> = {
      base_pay: 0,
      night_differential: 0,
      overtime_pay: 0,
      on_call_allowance: 0,
      surgery_allowance: 0,
      kpi_bonus: 0,
      social_insurance: 0,
      tax_deductions: 0,
      other_deductions: 0
    };

    for (const field of moneyFields) {
      const res = parseNumericCell(record[field]);
      if (res.invalid) {
        errors.push(`Dòng ${lineNum} (${staffId}): Giá trị cột "${field}" không hợp lệ ("${record[field]}").`);
        return;
      }
      parsedMoney[field] = res.value;
    }

    const gross =
      parsedMoney.base_pay +
      parsedMoney.night_differential +
      parsedMoney.overtime_pay +
      parsedMoney.on_call_allowance +
      parsedMoney.surgery_allowance +
      parsedMoney.kpi_bonus;

    let net_pay: number;
    if (record.net_pay !== undefined && record.net_pay.trim() !== '') {
      const netRes = parseNumericCell(record.net_pay);
      if (netRes.invalid) {
        errors.push(`Dòng ${lineNum} (${staffId}): Giá trị cột "net_pay" không hợp lệ ("${record.net_pay}").`);
        return;
      }
      net_pay = netRes.value;
    } else {
      net_pay = Math.max(
        0,
        Math.round(gross - parsedMoney.social_insurance - parsedMoney.tax_deductions - parsedMoney.other_deductions)
      );
    }

    if (
      parsedMoney.base_pay < 0 ||
      parsedMoney.night_differential < 0 ||
      parsedMoney.overtime_pay < 0 ||
      parsedMoney.on_call_allowance < 0 ||
      parsedMoney.surgery_allowance < 0 ||
      parsedMoney.kpi_bonus < 0 ||
      parsedMoney.social_insurance < 0 ||
      parsedMoney.tax_deductions < 0 ||
      parsedMoney.other_deductions < 0 ||
      net_pay < 0
    ) {
      errors.push(`Dòng ${lineNum} (${staffId}): Giá trị tiền lương hoặc khấu trừ không được âm.`);
      return;
    }

    rows.push({
      staff_id: staffId,
      base_pay: parsedMoney.base_pay,
      night_differential: parsedMoney.night_differential,
      overtime_pay: parsedMoney.overtime_pay,
      on_call_allowance: parsedMoney.on_call_allowance,
      surgery_allowance: parsedMoney.surgery_allowance,
      kpi_bonus: parsedMoney.kpi_bonus,
      social_insurance: parsedMoney.social_insurance,
      tax_deductions: parsedMoney.tax_deductions,
      other_deductions: parsedMoney.other_deductions,
      net_pay,
      status: defaultStatus,
      notes: record.notes ? stripLeadingFormulaQuote(record.notes).slice(0, 500) : null
    });
  });

  return { rows, errors, sourceKind: isTimesheetMode ? 'TIMESHEET' : 'ACCOUNTING' };
}
