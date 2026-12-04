export type ShiftCategoryKey = 'OFFICE' | 'CA1' | 'CA2' | 'CA3' | 'OVERTIME' | 'LEADERSHIP';

export interface ShiftCategoryMeta {
  key: ShiftCategoryKey;
  label: string;
  timeRange: string;
  color: string;
  defaultStart: string;
  defaultEnd: string;
  shiftType: string;
  onCallTier?: string;
}

export const SHIFT_CATEGORIES: Record<ShiftCategoryKey, ShiftCategoryMeta> = {
  OFFICE: {
    key: 'OFFICE',
    label: 'Hành Chính',
    timeRange: '07:30 - 16:30',
    color: '#1a73e8',
    defaultStart: '07:30',
    defaultEnd: '16:30',
    shiftType: 'SWING'
  },
  CA1: {
    key: 'CA1',
    label: 'Ca 1: Sáng',
    timeRange: '07:00 - 14:00',
    color: '#f9ab00',
    defaultStart: '07:00',
    defaultEnd: '14:00',
    shiftType: 'MORNING'
  },
  CA2: {
    key: 'CA2',
    label: 'Ca 2: Chiều',
    timeRange: '14:00 - 21:00',
    color: '#137333',
    defaultStart: '14:00',
    defaultEnd: '21:00',
    shiftType: 'AFTERNOON'
  },
  CA3: {
    key: 'CA3',
    label: 'Ca 3: Trực Đêm',
    timeRange: '21:00 - 07:00',
    color: '#7c3aed',
    defaultStart: '21:00',
    defaultEnd: '07:00',
    shiftType: 'NIGHT'
  },
  OVERTIME: {
    key: 'OVERTIME',
    label: 'Ngoài Giờ',
    timeRange: '16:30 - 20:00',
    color: '#e37400',
    defaultStart: '16:30',
    defaultEnd: '20:00',
    shiftType: 'SWING'
  },
  LEADERSHIP: {
    key: 'LEADERSHIP',
    label: 'Trực Lãnh Đạo Viện',
    timeRange: '16:30 - 07:30',
    color: '#d93025',
    defaultStart: '16:30',
    defaultEnd: '07:30',
    shiftType: 'ON_CALL',
    onCallTier: 'LEADERSHIP'
  }
};

/**
 * Returns role-aware Vietnamese shift labels aligned with clinical hospital operations.
 */
export function getRoleAwareShiftLabel(
  cat: ShiftCategoryKey,
  role?: string,
  deptCode?: string
): string {
  const isDoctor = role === 'DOCTOR' || role === 'DEPARTMENT_HEAD';
  const isNurse = role === 'NURSE';
  const isTech = role === 'TECHNICIAN';
  const isPharm = deptCode === 'DEP-DUOC' || role === 'STAFF';
  const isHRorAdmin = role === 'HR_MANAGER' || role === 'SUPER_ADMIN' || deptCode === 'DEP-KHTH';

  switch (cat) {
    case 'OFFICE':
      if (isDoctor) return 'Khám Bệnh Hành Chính';
      if (isNurse) return 'Hành Chính Điều Dưỡng';
      if (isTech) return 'Kỹ Thuật Cận Lâm Sàng';
      if (isPharm) return 'Cấp Phát Dược Phẩm BHYT';
      if (isHRorAdmin) return 'Làm Việc Hành Chính';
      return 'Làm Việc Hành Chính';

    case 'CA1':
      if (isDoctor) return 'Ca 1: Sáng (Khám Lâm Sàng)';
      if (isNurse) return 'Ca 1: Sáng (Chăm Sóc & Buồng Bệnh)';
      if (isTech) return 'Ca 1: Sáng (Kỹ Thuật CĐHA)';
      return 'Ca 1: Sáng';

    case 'CA2':
      if (isDoctor) return 'Ca 2: Chiều (Khám Lâm Sàng)';
      if (isNurse) return 'Ca 2: Chiều (Chăm Sóc & Theo Dõi)';
      if (isTech) return 'Ca 2: Chiều (Kỹ Thuật CĐHA)';
      return 'Ca 2: Chiều';

    case 'CA3':
      if (isDoctor) return 'Ca 3: Trực Đêm Lâm Sàng';
      if (isNurse) return 'Ca 3: Trực Đêm Điều Dưỡng';
      if (isTech) return 'Ca 3: Trực Đêm CĐHA 24/7';
      return 'Ca 3: Trực Đêm';

    case 'OVERTIME':
      if (isDoctor) return 'Khám Ngoài Giờ';
      if (isNurse) return 'Trực Điều Dưỡng Tăng Cường';
      if (isTech) return 'Kỹ Thuật Ngoài Giờ';
      if (isPharm) return 'Thường Trực Kho Dược';
      if (isHRorAdmin) return 'Xử Lý Nghiệp Vụ Ngoài Giờ';
      return 'Làm Ngoài Giờ';

    case 'LEADERSHIP':
      return 'Trực Lãnh Đạo Viện';

    default:
      return 'Ca Làm Việc';
  }
}

export function formatDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateYMD(str: string): Date {
  const parts = str.split('-');
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

export function offsetDateString(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return formatDateYMD(dt);
}

export function countMatchingDays(startStr: string, endStr: string, daysList: number[]): number {
  if (!startStr || !endStr || daysList.length === 0) return 0;
  const daysSet = new Set(daysList.map((n) => (n === 7 ? 0 : n)));
  const start = new Date(`${startStr}T00:00:00`);
  const end = new Date(`${endStr}T23:59:59`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return 0;
  let count = 0;
  const curr = new Date(start);
  while (curr <= end) {
    if (daysSet.has(curr.getDay())) {
      count += 1;
    }
    curr.setDate(curr.getDate() + 1);
  }
  return count;
}
