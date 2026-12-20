import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Modal, Form, Alert, ButtonGroup } from 'react-bootstrap';
import {
  Menu,
  ChevronLeft,
  ChevronRight,
  Plus,
  Calendar as CalendarIcon,
  Clock,
  Building2,
  User,
  Check,
  Trash2,
  FileText,
  ShieldCheck,
  Stethoscope,
  Moon,
  Sun,
  Activity,
  ArrowRight,
  CornerDownRight,
  X,
  Users,
  Phone,
  Mail,
  Briefcase,
  RotateCw,
  Calendar,
  AlertTriangle,
  ShieldAlert,
  Sliders
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { shiftApi } from '../api/shiftApi';
import { surgeDispatchApi } from '../api/surgeDispatchApi';
import { employeeApi } from '../api/employeeApi';
import { departmentApi, Department } from '../api/departmentApi';
import { useAuthStore } from '../store/authStore';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles';
import { useTranslation } from '../i18n/useTranslation';
import type { Language } from '../i18n/useLanguageStore';
import { getClinicalTitlePrefix, formatClinicalName } from '../utils/clinicalTitle';
import { TheoryOfNextLoader } from '../components/common/TheoryOfNextLoader';
import { SurgeDispatchModal } from '../components/SurgeDispatchModal';
import { ActiveSurgeAlertBanner } from '../components/ActiveSurgeAlertBanner';
import { RosterStudioWorkspace } from '../components/RosterStudioWorkspace';
import { ReportExportToolbar } from '../components/common/ReportExportToolbar';
import { OperationalPolicyConfigPanel } from '../components/common/OperationalPolicyConfigPanel';
import {
  ShiftCategoryKey,
  SHIFT_CATEGORIES,
  getRoleAwareShiftLabel,
  formatDateYMD,
  parseDateYMD,
  offsetDateString
} from '../constants/shiftCategories';
import './ShiftRostering.css';

export interface ShiftItem {
  id: string;
  staff_id: string;
  staff_name: string;
  role: string;
  department_code?: string;
  department_id?: number;
  department_name: string;
  shift_type: 'MORNING' | 'AFTERNOON' | 'NIGHT' | 'SWING' | 'ON_CALL' | 'EMERGENCY_COVER';
  on_call_tier?: string;
  team_code?: string;
  is_24h_on_call?: boolean;
  start_time: string;
  end_time: string;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'SWAPPED';
  requires_handover: boolean;
  scheduled_end_time?: string;
  is_overrun?: boolean;
  overrun_minutes?: number;
  overrun_reason?: string;
  clinical_case_ref?: string;
  overrun_notes?: string;
  overrun_approval_status?: 'NOT_APPLICABLE' | 'AUTO_APPROVED' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  overrun_approved_by?: string;
  approval_status?: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED';
  submitted_by?: string;
  approved_by?: string;
}

export type { ShiftCategoryKey };
export { getRoleAwareShiftLabel };

// Classify ShiftItem into ShiftCategoryKey
function classifyShift(s: ShiftItem): ShiftCategoryKey {
  if (s.on_call_tier === 'LEADERSHIP' || s.shift_type === 'ON_CALL') {
    return 'LEADERSHIP';
  }
  if (s.shift_type === 'NIGHT' || (s.start_time || '').includes('21:00')) {
    return 'CA3';
  }
  if ((s.start_time || '').includes('16:30') && (s.end_time || '').includes('20:00')) {
    return 'OVERTIME';
  }
  if ((s.start_time || '').includes('07:00') && (s.end_time || '').includes('14:00')) {
    return 'CA1';
  }
  if ((s.start_time || '').includes('14:00') && (s.end_time || '').includes('21:00')) {
    return 'CA2';
  }
  return 'OFFICE';
}

// Cross-Midnight / Overnight Shift Segment Structure
export interface ShiftSegment {
  shift: ShiftItem;
  segmentKey: string;
  startMin: number;
  endMin: number;
  topPx: number;
  heightPx: number;
  isContinuationFromYesterday: boolean;
  isContinuingToTomorrow: boolean;
  displayTitle: string;
  displayTime: string;
  badgeNote?: string;
}

/**
 * Decomposes shifts into daily visual segments for a given column date.
 * Perfectly reflects overnight shifts (e.g. 21:00 - 07:00 next day):
 * - Starting day: from 21:00 to 24:00 (marked as continuing tomorrow)
 * - Next day: from 00:00 to 07:00 (marked as continuing from yesterday)
 */
function getShiftSegmentsForDay(
  shifts: ShiftItem[],
  colDateStr: string,
  staffRole?: string,
  staffDept?: string,
  lang: Language = 'vi',
  labels?: {
    untilTomorrow: string;
    nextMorningNote: string;
    contSuffix: string;
    fromLastNightNote: string;
  }
): ShiftSegment[] {
  const segments: ShiftSegment[] = [];

  for (const s of shifts) {
    const startDate = (s.start_time || '').slice(0, 10);
    const endDate = (s.end_time || '').slice(0, 10);
    const cat = classifyShift(s);
    const roleAwareLabel = getRoleAwareShiftLabel(cat, s.role || staffRole, s.department_code || staffDept, lang);

    const startH = Number(s.start_time.slice(11, 13));
    const startM = Number(s.start_time.slice(14, 16));
    const startTotalMin = (isNaN(startH) ? 7 : startH) * 60 + (isNaN(startM) ? 0 : startM);

    const endH = Number(s.end_time.slice(11, 13));
    const endM = Number(s.end_time.slice(14, 16));
    const endTotalMin = (isNaN(endH) ? 16 : endH) * 60 + (isNaN(endM) ? 0 : endM);

    // Case 1: Same-day shift (e.g. 07:30 to 16:30, or 07:00 to 14:00)
    if (startDate === colDateStr && (endDate === colDateStr || !endDate || endDate < startDate)) {
      const topPx = startTotalMin * (52 / 60);
      const duration = Math.max(30, endTotalMin - startTotalMin);
      const heightPx = Math.max(34, duration * (52 / 60) - 2);

      segments.push({
        shift: s,
        segmentKey: `${s.id}-sameday`,
        startMin: startTotalMin,
        endMin: endTotalMin,
        topPx,
        heightPx,
        isContinuationFromYesterday: false,
        isContinuingToTomorrow: false,
        displayTitle: roleAwareLabel,
        displayTime: `${s.start_time.slice(11, 16)} - ${s.end_time.slice(11, 16)}`
      });
      continue;
    }

    // Case 2: Multi-day / Overnight shift (startDate < endDate)
    if (startDate < endDate) {
      // 2A: Today is the starting day (e.g. 21:00 to 24:00)
      if (startDate === colDateStr) {
        const topPx = startTotalMin * (52 / 60);
        const duration = Math.max(30, 1440 - startTotalMin);
        const heightPx = Math.max(34, duration * (52 / 60) - 2);

        segments.push({
          shift: s,
          segmentKey: `${s.id}-start`,
          startMin: startTotalMin,
          endMin: 1440,
          topPx,
          heightPx,
          isContinuationFromYesterday: false,
          isContinuingToTomorrow: true,
          displayTitle: `${roleAwareLabel} (${labels?.untilTomorrow || 'Until tomorrow morning'})`,
          displayTime: `${s.start_time.slice(11, 16)} - ${s.end_time.slice(11, 16)}`,
          badgeNote: labels?.nextMorningNote || 'Continues next morning'
        });
      }

      // 2B: Today is the next day morning (e.g. 00:00 to 07:00)
      if (endDate === colDateStr) {
        const topPx = 0;
        const duration = Math.max(30, endTotalMin);
        const heightPx = Math.max(34, duration * (52 / 60) - 2);

        segments.push({
          shift: s,
          segmentKey: `${s.id}-end`,
          startMin: 0,
          endMin: endTotalMin,
          topPx,
          heightPx,
          isContinuationFromYesterday: true,
          isContinuingToTomorrow: false,
          displayTitle: `${roleAwareLabel} (${labels?.contSuffix || 'cont.'})`,
          displayTime: `00:00 - ${s.end_time.slice(11, 16)}`,
          badgeNote: labels?.fromLastNightNote || 'From last night shift'
        });
      }
    }
  }

  return segments;
}

export const ShiftRostering: React.FC = () => {
  const { t, lang } = useTranslation();
  const segmentLabels = useMemo(
    () => ({
      untilTomorrow: t('shifts.cal_until_tomorrow'),
      nextMorningNote: t('shifts.cal_next_morning_note'),
      contSuffix: t('shifts.cal_cont_suffix'),
      fromLastNightNote: t('shifts.cal_from_last_night_note')
    }),
    [t]
  );
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryStaffId = searchParams.get('staffId');
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();

  // Role Restriction: HR goes to wide /hr?tab=roster_studio tab; Dept Heads/QA/Secretaries keep popup modal
  const isHrOperations = hasAnyRole(user, ROLE_GROUPS.HR_OPERATIONS);
  const isHR = ['HR_MANAGER', 'SUPER_ADMIN', 'HEAD_OF_HR', 'HOSPITAL_DIRECTOR', 'VICE_DIRECTOR', 'HEAD_OF_GENERAL_PLANNING', 'HEAD_OF_NURSING'].includes(user?.role || '');
  const isDeptHead = user?.role === 'DEPARTMENT_HEAD' || user?.role === 'CHIEF_NURSE';
  const userDeptCode = user?.department_code || 'DEP-HSTC';

  // Ward Secretary Delegation Query
  const { data: activeDelegate, refetch: refetchDelegate } = useQuery({
    queryKey: ['wardDelegate', userDeptCode],
    queryFn: () => shiftApi.getDepartmentRosterDelegate(userDeptCode),
    enabled: Boolean(userDeptCode)
  });

  const isWardSecretary = activeDelegate?.delegated_staff_id === user?.employee_code;
  const canSchedule = isHR || isDeptHead || isWardSecretary;
  const [isRosterPolicyModalOpen, setIsRosterPolicyModalOpen] = useState(false);

  // Delegation Modal & Approval State
  const [isDelegateModalOpen, setIsDelegateModalOpen] = useState<boolean>(false);
  const [delegatedSecretaryId, setDelegatedSecretaryId] = useState<string>('');
  const [delegationNotes, setDelegationNotes] = useState<string>('');
  const [isSavingDelegate, setIsSavingDelegate] = useState<boolean>(false);
  const [isApprovingPending, setIsApprovingPending] = useState<boolean>(false);

  // 1. Staff selection: default to ?staffId query param, logged-in user, or doctor EMP-DOC-001
  const defaultStaffId = queryStaffId || user?.employee_code || 'EMP-DOC-001';
  const [selectedStaffId, setSelectedStaffId] = useState<string>(defaultStaffId);

  useEffect(() => {
    if (queryStaffId) {
      setSelectedStaffId(queryStaffId);
    }
  }, [queryStaffId]);

  // 2. View Mode: 'WEEK' | 'MONTH' | 'AGENDA'
  const [viewMode, setViewMode] = useState<'WEEK' | 'MONTH' | 'AGENDA'>('WEEK');

  // 3. UI State: Left Sidebar Toggle & Modals
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [selectedShiftDetail, setSelectedShiftDetail] = useState<ShiftItem | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // 4. Anchor Date: Today as base date
  const todayDate = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => formatDateYMD(todayDate), [todayDate]);
  const [activeDate, setActiveDate] = useState<Date>(() => new Date());

  // 5. Mini Month Calendar browsing month
  const [miniCalMonth, setMiniCalMonth] = useState<Date>(() => new Date());

  // 6. Active shift category filters (all checked by default)
  const [enabledCategories, setEnabledCategories] = useState<Record<ShiftCategoryKey, boolean>>({
    OFFICE: true,
    CA1: true,
    CA2: true,
    CA3: true,
    OVERTIME: true,
    LEADERSHIP: true
  });

  // 7. Time grid scroller ref for auto-scrolling to 07:00
  const gridScrollerRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll time grid to ~07:00 AM on initial mount
  useEffect(() => {
    if (gridScrollerRef.current && viewMode === 'WEEK') {
      gridScrollerRef.current.scrollTop = 7 * 52; // ~364px
    }
  }, [viewMode]);

  // Current system minute tracker for red line indicator
  const [currentMinuteOfDay, setCurrentMinuteOfDay] = useState<number>(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const n = new Date();
      setCurrentMinuteOfDay(n.getHours() * 60 + n.getMinutes());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  // TanStack Query: Live shifts from MySQL
  const {
    data: serverShifts,
    isLoading: isShiftsLoading,
    isFetching: isShiftsFetching
  } = useQuery({
    queryKey: ['shifts'],
    queryFn: () => shiftApi.getAll(),
    staleTime: 10000
  });
  const shifts: ShiftItem[] = Array.isArray(serverShifts) ? serverShifts : [];

  const isSurgeDispatchShift = (s: ShiftItem) =>
    s.shift_type === 'EMERGENCY_COVER' ||
    (s.status as string) === 'EMERGENCY_ACTIVE' ||
    String(s.id || '').startsWith('SHF-SURGE-');

  // Filter pending shifts waiting for department head approval (excluding surge dispatch shifts)
  const pendingShifts = useMemo(() => {
    return shifts.filter((s) => s.approval_status === 'PENDING_APPROVAL' && !isSurgeDispatchShift(s));
  }, [shifts]);

  // Query employees for staff switcher dropdown
  const { data: serverEmployees } = useQuery({
    queryKey: ['employeesList'],
    queryFn: () => employeeApi.getAll(),
    staleTime: 60000
  });
  const employees: any[] = Array.isArray(serverEmployees) ? serverEmployees : [];

  // Query departments
  const { data: serverDepartments = [] } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll(),
    staleTime: 60000
  });

  // Group staff dropdown options by department (current user's department first)
  const staffByDepartment = useMemo(() => {
    const deptNameByCode = new Map(
      serverDepartments.map((d) => [d.department_code, d.name])
    );
    const groups = new Map<string, { code: string; name: string; staff: any[] }>();
    for (const emp of employees) {
      const code = emp.department_code || 'OTHER';
      const name = deptNameByCode.get(code) || code;
      if (!groups.has(code)) {
        groups.set(code, { code, name, staff: [] });
      }
      groups.get(code)!.staff.push(emp);
    }
    const rolePriority: Record<string, number> = {
      DEPARTMENT_HEAD: 1,
      CHIEF_NURSE: 2,
      DOCTOR: 3,
      NURSE: 4,
      TECHNICIAN: 5
    };
    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        staff: [...g.staff].sort((a, b) => {
          const pa = rolePriority[a.role] || 9;
          const pb = rolePriority[b.role] || 9;
          if (pa !== pb) return pa - pb;
          return `${a.last_name || ''} ${a.first_name || ''}`.localeCompare(
            `${b.last_name || ''} ${b.first_name || ''}`,
            'vi'
          );
        })
      }))
      .sort((a, b) => {
        if (a.code === userDeptCode) return -1;
        if (b.code === userDeptCode) return 1;
        return a.name.localeCompare(b.name, 'vi');
      });
  }, [employees, serverDepartments, userDeptCode]);

  // Selected Staff Details
  const selectedStaff = useMemo(() => {
    const found = employees.find((e: any) => e.employee_code === selectedStaffId);
    if (found) return found;
    return {
      employee_code: selectedStaffId,
      first_name: lang === 'en' ? 'Van B' : 'V\u0103n B',
      last_name: lang === 'en' ? 'Nguyen' : 'Nguy\u1ec5n',
      role: 'DEPARTMENT_HEAD',
      department_code: 'DEP-HSTC',
      specialty: t('shifts.cal_default_specialty')
    };
  }, [employees, selectedStaffId, lang, t]);

  const isHead = selectedStaff.role === 'DEPARTMENT_HEAD';
  const isDoctor = selectedStaff.role === 'DOCTOR' || isHead;
  const isNurse = selectedStaff.role === 'NURSE' || selectedStaff.role === 'CHIEF_NURSE';
  const staffTitle = isHead
    ? t('shifts.cal_role_head')
    : isDoctor
    ? t('shifts.cal_role_doctor')
    : isNurse
    ? t('shifts.cal_role_nurse')
    : selectedStaff.role;
  const resolvedStaffPrefix = getClinicalTitlePrefix(
    selectedStaff.role,
    (selectedStaff as any).highest_degree_level,
    (selectedStaff as any).clinical_title_prefix,
    lang
  );
  const staffPrefix = resolvedStaffPrefix ? `${resolvedStaffPrefix} ` : '';
  const initials = `${(selectedStaff.last_name || '').slice(0, 1)}${(selectedStaff.first_name || '').slice(0, 1)}`.toUpperCase() || 'BS';

  const deptObj = serverDepartments.find((d) => d.department_code === selectedStaff.department_code);
  const deptName = deptObj?.name || selectedStaff.department_code || t('shifts.cal_default_dept');

  // State for inspecting an employee profile (Chức danh, Tên, Thư, Điện thoại)
  const [inspectedStaffCode, setInspectedStaffCode] = useState<string | null>(null);

  // Fetch employee profile when inspected
  const { data: fetchedEmployeeProfile } = useQuery({
    queryKey: ['employeeProfile', inspectedStaffCode],
    queryFn: () => employeeApi.getById(inspectedStaffCode!),
    enabled: !!inspectedStaffCode,
    staleTime: 60000
  });

  const inspectedEmployee = useMemo(() => {
    if (!inspectedStaffCode) return null;
    if (fetchedEmployeeProfile) return fetchedEmployeeProfile;
    const foundInList = employees.find((e: any) => e.employee_code === inspectedStaffCode);
    if (foundInList) return foundInList;
    return null;
  }, [inspectedStaffCode, fetchedEmployeeProfile, employees]);

  // Colleagues in the same shift team (STRICTLY same department - "chỉ thấy cùng khoa")
  const teamColleagues = useMemo(() => {
    if (!selectedShiftDetail) return [];

    return shifts.filter((s) => {
      // 1. Exclude the current staff member
      if (s.staff_id === selectedShiftDetail.staff_id) return false;

      // 2. Exclude cancelled shifts
      if (s.status === 'CANCELLED') return false;

      // 3. STRICT DENY / BUSINESS RULE: SAME DEPARTMENT ONLY ("chỉ thấy cùng khoa")
      if (s.department_code !== selectedShiftDetail.department_code) return false;

      // 4. Overlapping duty slot: start_time < selectedEnd AND end_time > selectedStart
      const hasTimeOverlap = s.start_time < selectedShiftDetail.end_time && s.end_time > selectedShiftDetail.start_time;

      return hasTimeOverlap;
    });
  }, [selectedShiftDetail, shifts]);

  // Compute 7 days of the active week (Monday to Sunday)
  const currentWeekDays = useMemo(() => {
    const day = activeDate.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const mon = new Date(activeDate);
    mon.setDate(activeDate.getDate() + diffToMon);

    const weekDays = [];
    const dowNamesVi = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    const dowNamesEn = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      const dateStr = formatDateYMD(d);
      weekDays.push({
        date: d,
        dateStr,
        dayNum: d.getDate(),
        monthNum: d.getMonth() + 1,
        year: d.getFullYear(),
        labelVi: dowNamesVi[i],
        labelEn: dowNamesEn[i],
        isToday: dateStr === todayStr
      });
    }
    return weekDays;
  }, [activeDate, todayStr]);

  // Compute Active Title based on activeDate and viewMode
  const activeViewTitle = useMemo(() => {
    const m = activeDate.getMonth() + 1;
    const y = activeDate.getFullYear();
    if (viewMode === 'WEEK') {
      const first = currentWeekDays[0];
      const last = currentWeekDays[6];
      if (first.monthNum === last.monthNum) {
        return lang === 'en'
          ? new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
          : `${t('shifts.cal_month_prefix')} ${m} / ${y}`;
      }
      return lang === 'en'
        ? `${new Date(first.year, first.monthNum - 1, 1).toLocaleDateString('en-US', { month: 'short' })} ${first.year} - ${new Date(last.year, last.monthNum - 1, 1).toLocaleDateString('en-US', { month: 'short' })} ${last.year}`
        : `${t('shifts.cal_month_prefix')} ${first.monthNum} - ${t('shifts.cal_month_prefix')} ${last.monthNum} / ${y}`;
    }
    return lang === 'en'
      ? new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : `${t('shifts.cal_month_prefix')} ${m} / ${y}`;
  }, [activeDate, viewMode, currentWeekDays, lang, t]);

  // Filter personal shifts: strictly selectedStaffId + enabledCategories (Surge Dispatch shifts are excluded from planned roster)
  const personalShifts = useMemo(() => {
    return shifts.filter((s) => {
      if (isSurgeDispatchShift(s)) return false;
      if (s.staff_id !== selectedStaffId) return false;
      const cat = classifyShift(s);
      return enabledCategories[cat];
    });
  }, [shifts, selectedStaffId, enabledCategories]);

  // Shifts strictly in the active week (including shifts starting or ending in the week)
  const personalWeekShifts = useMemo(() => {
    const weekStart = currentWeekDays[0]?.dateStr || '';
    const weekEnd = currentWeekDays[6]?.dateStr || '';
    return personalShifts.filter((s) => {
      const sStart = (s.start_time || '').slice(0, 10);
      const sEnd = (s.end_time || '').slice(0, 10);
      return (sStart >= weekStart && sStart <= weekEnd) || (sEnd >= weekStart && sEnd <= weekEnd);
    });
  }, [personalShifts, currentWeekDays]);

  // Weekly hours workload
  const weeklyHoursCount = useMemo(() => {
    let total = 0;
    personalWeekShifts.forEach((s) => {
      try {
        const st = new Date(s.start_time.replace(' ', 'T')).getTime();
        const et = new Date(s.end_time.replace(' ', 'T')).getTime();
        if (!isNaN(st) && !isNaN(et) && et > st) {
          total += (et - st) / (1000 * 60 * 60);
        } else {
          total += 7;
        }
      } catch {
        total += 7;
      }
    });
    return Math.round(total * 10) / 10;
  }, [personalWeekShifts]);

  // Night shifts count
  const nightShiftsCount = useMemo(() => {
    return personalWeekShifts.filter((s) => classifyShift(s) === 'CA3').length;
  }, [personalWeekShifts]);

  // Mini Month Calendar Days Generation (7 cols x 6 rows = 42 days standard Google Calendar)
  const miniCalDays = useMemo(() => {
    const y = miniCalMonth.getFullYear();
    const m = miniCalMonth.getMonth();
    const firstDay = new Date(y, m, 1);
    const day = firstDay.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const start = new Date(y, m, 1 + diffToMon);

    const days = [];
    const activeDateStr = formatDateYMD(activeDate);

    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dStr = formatDateYMD(d);
      days.push({
        date: d,
        dateStr: dStr,
        dayNum: d.getDate(),
        isCurrentMonth: d.getMonth() === m,
        isToday: dStr === todayStr,
        isSelected: dStr === activeDateStr
      });
    }
    return days;
  }, [miniCalMonth, activeDate, todayStr]);

  // Month View Days Generation (standard 6 weeks = 42 days, ensures complete coverage for 31-day months)
  const monthViewWeeks = useMemo(() => {
    const y = activeDate.getFullYear();
    const m = activeDate.getMonth();
    const firstDay = new Date(y, m, 1);
    const day = firstDay.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const start = new Date(y, m, 1 + diffToMon);

    const weeks = [];
    let currentWeek = [];

    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dStr = formatDateYMD(d);

      // Collect shifts that either start today or end today (overnight continuation)
      const daySegments = getShiftSegmentsForDay(
        personalShifts,
        dStr,
        selectedStaff.role,
        selectedStaff.department_code,
        lang,
        segmentLabels
      );

      currentWeek.push({
        date: d,
        dateStr: dStr,
        dayNum: d.getDate(),
        isCurrentMonth: d.getMonth() === m,
        isToday: dStr === todayStr,
        segments: daySegments
      });

      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
    }
    return weeks;
  }, [activeDate, todayStr, personalShifts, selectedStaff.role, selectedStaff.department_code, lang, segmentLabels]);

  // Agenda View Grouped Shifts
  const agendaGroupedShifts = useMemo(() => {
    const map: Record<string, ShiftItem[]> = {};
    personalShifts.forEach((s) => {
      const dateStr = (s.start_time || '').slice(0, 10);
      if (!map[dateStr]) map[dateStr] = [];
      map[dateStr].push(s);
    });

    const sortedDates = Object.keys(map).sort();
    return sortedDates.map((dateStr) => {
      const d = parseDateYMD(dateStr);
      const isToday = dateStr === todayStr;
      const dowLabel = lang === 'en'
        ? d.toLocaleDateString('en-US', { weekday: 'long' })
        : d.toLocaleDateString('vi-VN', { weekday: 'long' });
      const monthLabel = lang === 'en'
        ? d.toLocaleDateString('en-US', { month: 'short' })
        : `${t('shifts.cal_month_prefix')} ${d.getMonth() + 1}`;
      return {
        dateStr,
        date: d,
        dayNum: d.getDate(),
        monthNum: d.getMonth() + 1,
        dowLabel,
        monthLabel,
        isToday,
        shifts: map[dateStr]
      };
    });
  }, [personalShifts, todayStr, lang, t]);

  // Handlers for Navigation
  const handleTodayClick = () => {
    const now = new Date();
    setActiveDate(now);
    setMiniCalMonth(now);
  };

  const handlePrev = () => {
    if (viewMode === 'WEEK') {
      const d = new Date(activeDate);
      d.setDate(d.getDate() - 7);
      setActiveDate(d);
      setMiniCalMonth(d);
    } else {
      const d = new Date(activeDate.getFullYear(), activeDate.getMonth() - 1, 1);
      setActiveDate(d);
      setMiniCalMonth(d);
    }
  };

  const handleNext = () => {
    if (viewMode === 'WEEK') {
      const d = new Date(activeDate);
      d.setDate(d.getDate() + 7);
      setActiveDate(d);
      setMiniCalMonth(d);
    } else {
      const d = new Date(activeDate.getFullYear(), activeDate.getMonth() + 1, 1);
      setActiveDate(d);
      setMiniCalMonth(d);
    }
  };

  const toggleCategoryFilter = (catKey: ShiftCategoryKey) => {
    setEnabledCategories((prev) => ({
      ...prev,
      [catKey]: !prev[catKey]
    }));
  };

  // Delete shift handler (Reserved for HR/Admin)
  const handleDeleteShift = async () => {
    if (!selectedShiftDetail) return;
    if (!window.confirm(t('shifts.cal_confirm_delete'))) return;

    try {
      setIsDeleting(true);
      await shiftApi.delete(selectedShiftDetail.id);
      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      setSelectedShiftDetail(null);
    } catch (err: any) {
      alert(`${t('shifts.cal_err_delete')} ` + (err.response?.data?.message || err.message));
    } finally {
      setIsDeleting(false);
    }
  };

  // Ward Secretary Delegation & Batch Shift Approval Handlers
  const handleSaveDelegation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!delegatedSecretaryId) return;
    setIsSavingDelegate(true);
    try {
      await shiftApi.setDepartmentRosterDelegate(userDeptCode, {
        delegated_staff_id: delegatedSecretaryId,
        notes: delegationNotes,
        is_active: true
      });
      await refetchDelegate();
      setIsDelegateModalOpen(false);
      setDelegationNotes('');
      alert(t('shifts.cal_delegate_saved'));
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || t('shifts.cal_delegate_err'));
    } finally {
      setIsSavingDelegate(false);
    }
  };

  const handleApproveAllPending = async () => {
    setIsApprovingPending(true);
    try {
      await shiftApi.approveDepartmentShifts({
        department_code: userDeptCode
      });
      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      alert(t('shifts.cal_approve_all_ok'));
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || t('shifts.cal_approve_err'));
    } finally {
      setIsApprovingPending(false);
    }
  };

  const handleApproveSingleShift = async (shiftId: string) => {
    try {
      await shiftApi.approveDepartmentShifts({
        department_code: userDeptCode,
        shift_ids: [shiftId]
      });
      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      setSelectedShiftDetail((prev) => (prev ? { ...prev, approval_status: 'APPROVED' } : null));
      alert(t('shifts.cal_approve_one_ok'));
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || t('shifts.cal_approve_err'));
    }
  };

  // Emergency Surge & Fill-Gap State
  const [isFillGapModalOpen, setIsFillGapModalOpen] = useState<boolean>(false);
  const [fillGapDept, setFillGapDept] = useState<string>(selectedStaff.department_code || 'DEP-HSTC');
  const [fillGapShiftType, setFillGapShiftType] = useState<string>('CA1');
  const [fillGapRole, setFillGapRole] = useState<string>('ALL');
  const [fillGapDate, setFillGapDate] = useState<string>(todayStr);
  const [fillGapReasonCustom, setFillGapReasonCustom] = useState<string | null>(null);
  const fillGapReason = fillGapReasonCustom ?? t('shifts.cal_fg_default_reason');
  const [isDispatching, setIsDispatching] = useState<boolean>(false);
  const [dispatchSuccessMsg, setDispatchSuccessMsg] = useState<string | null>(null);
  const [dispatchErrorMsg, setDispatchErrorMsg] = useState<string | null>(null);

  // Shift Overrun State (inside shift detail modal)
  const [isOverrunExpanded, setIsOverrunExpanded] = useState<boolean>(false);
  const [overrunMinutes, setOverrunMinutes] = useState<number>(60);
  const [overrunReasonCustom, setOverrunReasonCustom] = useState<string | null>(null);
  const overrunReason = overrunReasonCustom ?? t('shifts.cal_ovr_default_reason');
  const [overrunCaseRef, setOverrunCaseRef] = useState<string>('');
  const [isSubmittingOverrun, setIsSubmittingOverrun] = useState<boolean>(false);
  const [overrunSuccessMsg, setOverrunSuccessMsg] = useState<string | null>(null);
  const [overrunErrorMsg, setOverrunErrorMsg] = useState<string | null>(null);
  const [circadianWarningInfo, setCircadianWarningInfo] = useState<any>(null);

  // Pending Overruns for Approval (Trưởng khoa & HR)
  const [isPendingOverrunsModalOpen, setIsPendingOverrunsModalOpen] = useState<boolean>(false);
  const [approvingShiftId, setApprovingShiftId] = useState<string | null>(null);

  const { data: pendingOverrunsData, refetch: refetchPendingOverruns } = useQuery({
    queryKey: ['pendingOverrunShifts', selectedStaff?.department_code],
    queryFn: () => shiftApi.getPendingOverrunShifts(selectedStaff?.department_code),
    enabled: isDeptHead || isHR
  });

  const pendingOverrunsList = Array.isArray(pendingOverrunsData) ? pendingOverrunsData : [];

  const handleApproveOverrun = async (shiftId: string, decision: 'APPROVED' | 'REJECTED') => {
    try {
      setApprovingShiftId(shiftId);
      await shiftApi.approveShiftOverrun(shiftId, { decision });
      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      await refetchPendingOverruns();
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || t('shifts.cal_overrun_err_approve'));
    } finally {
      setApprovingShiftId(null);
    }
  };

  // Smart Clinical Surge Dispatcher & On-Call Fill-Gap State
  const [isSurgeModalOpen, setIsSurgeModalOpen] = useState<boolean>(false);
  const surgeTargetDept = userDeptCode || selectedStaff?.department_code || 'DEP-HSTC';

  const { data: activeSurgeDispatches, refetch: refetchActiveSurges } = useQuery({
    queryKey: ['activeSurgeDispatches', surgeTargetDept],
    queryFn: () => surgeDispatchApi.getActiveDispatches(surgeTargetDept),
    refetchInterval: 15000
  });

  const activeSurgeSession = activeSurgeDispatches && activeSurgeDispatches.length > 0 ? activeSurgeDispatches[0] : null;

  // Sync default fillGapDept when selected staff changes
  useEffect(() => {
    if (selectedStaff?.department_code) {
      setFillGapDept(selectedStaff.department_code);
    }
  }, [selectedStaff?.department_code]);

  // Query Fill-Gap Candidates with workload fairness and rest hours
  const {
    data: fillGapCandidatesData,
    isLoading: isCandidatesLoading,
    refetch: refetchCandidates
  } = useQuery({
    queryKey: ['fillGapCandidates', fillGapDept, fillGapDate, fillGapShiftType, fillGapRole],
    queryFn: () =>
      shiftApi.getFillGapCandidates({
        department_code: fillGapDept,
        shift_date: fillGapDate,
        shift_type: fillGapShiftType,
        required_role: fillGapRole === 'ALL' ? undefined : fillGapRole
      }),
    enabled: isFillGapModalOpen
  });

  // Handler for dispatching emergency substitute
  const handleDispatchCandidate = async (substituteCode: string) => {
    setIsDispatching(true);
    setDispatchErrorMsg(null);
    setDispatchSuccessMsg(null);
    try {
      const res = await shiftApi.dispatchSurgeCover({
        staff_id: substituteCode,
        substitute_staff_id: substituteCode,
        department_code: fillGapDept,
        shift_date: fillGapDate,
        shift_type: fillGapShiftType,
        reason: fillGapReason
      });
      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      await refetchCandidates();
      setDispatchSuccessMsg(res.message || `${t('shifts.cal_dispatch_ok')} ${substituteCode}!`);
    } catch (err: any) {
      setDispatchErrorMsg(err.response?.data?.message || err.message || t('shifts.cal_dispatch_err'));
    } finally {
      setIsDispatching(false);
    }
  };

  // Handler for recording shift overrun
  const handleRecordOverrun = async () => {
    if (!selectedShiftDetail) return;
    setIsSubmittingOverrun(true);
    setOverrunErrorMsg(null);
    setOverrunSuccessMsg(null);
    setCircadianWarningInfo(null);
    try {
      const res = await shiftApi.recordShiftOverrun(selectedShiftDetail.id, {
        overrun_minutes: overrunMinutes,
        reason: overrunReason,
        clinical_case_ref: overrunCaseRef
      });
      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      await refetchPendingOverruns();
      setOverrunSuccessMsg(res.message || `${t('shifts.cal_overrun_ok_prefix')} ${overrunMinutes} ${t('shifts.cal_overrun_min_unit')}!`);
      if (res.data?.end_time) {
        setSelectedShiftDetail((prev) => (prev ? { ...prev, end_time: res.data.end_time, is_overrun: true, overrun_minutes: overrunMinutes, overrun_approval_status: res.data?.overrun_approval_status } : null));
      }
      if (res.data?.circadian_warning?.has_violation) {
        setCircadianWarningInfo(res.data.circadian_warning);
      }
    } catch (err: any) {
      setOverrunErrorMsg(err.response?.data?.message || err.message || t('shifts.cal_overrun_err'));
    } finally {
      setIsSubmittingOverrun(false);
    }
  };

  return (
    <div className="gcal-wrapper my-2">
      {/* 1. GOOGLE CALENDAR TOPBAR */}
      <header className="gcal-topbar">
        {/* Left: Hamburger, Dynamic Calendar Emblem, Brand, [Hôm nay], < >, Date Title */}
        <div className="gcal-topbar-left">
          <button
            type="button"
            className="gcal-icon-btn"
            onClick={() => setIsSidebarOpen((prev) => !prev)}
            title={t('shifts.cal_toggle_sidebar')}
            aria-label="Toggle sidebar"
          >
            <Menu size={20} />
          </button>

          <div className="gcal-brand">
            <div className="gcal-calendar-icon">
              <div className="gcal-cal-top" />
              <div className="gcal-cal-number">{todayDate.getDate()}</div>
            </div>
            <span className="gcal-brand-title">{t('shifts.cal_brand_title')}</span>
          </div>

          <button
            type="button"
            className="gcal-today-btn"
            onClick={handleTodayClick}
          >
            {t('shifts.cal_today_btn')}
          </button>

          <div className="gcal-nav-group">
            <button
              type="button"
              className="gcal-icon-btn gcal-icon-btn-sm"
              onClick={handlePrev}
              title={t('shifts.cal_prev_title')}
              aria-label="Previous"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              className="gcal-icon-btn gcal-icon-btn-sm"
              onClick={handleNext}
              title={t('shifts.cal_next_title')}
              aria-label="Next"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          <h1 className="gcal-date-title mb-0">{activeViewTitle}</h1>
        </div>

        {/* Right: Staff Switcher Dropdown, View Mode Segmented Switcher, Clock-in Link */}
        <div className="gcal-topbar-right">
          {/* Staff Switcher Dropdown grouped by Department */}
          <select
            aria-label={t('shifts.cal_select_staff_aria')}
            value={selectedStaffId}
            onChange={(e) => setSelectedStaffId(e.target.value)}
            className="gcal-select"
            style={{ maxWidth: '260px' }}
          >
            {staffByDepartment.map((deptGroup) => (
              <optgroup key={deptGroup.code} label={deptGroup.name}>
                {deptGroup.staff.map((emp) => (
                  <option key={emp.employee_code} value={emp.employee_code}>
                    {formatClinicalName(
                      lang === 'vi' ? `${emp.last_name} ${emp.first_name}` : `${emp.first_name} ${emp.last_name}`,
                      {
                        prefix: (emp as any).clinical_title_prefix,
                        role: emp.role,
                        degreeLevel: (emp as any).highest_degree_level,
                        lang
                      }
                    )}{' '}
                    ({emp.employee_code})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          {/* View Mode Segmented Switcher */}
          <div className="gcal-view-switch">
            <button
              type="button"
              className={`gcal-view-btn ${viewMode === 'WEEK' ? 'active' : ''}`}
              onClick={() => setViewMode('WEEK')}
            >
              {t('shifts.cal_view_week')}
            </button>
            <button
              type="button"
              className={`gcal-view-btn ${viewMode === 'MONTH' ? 'active' : ''}`}
              onClick={() => setViewMode('MONTH')}
            >
              {t('shifts.cal_view_month')}
            </button>
            <button
              type="button"
              className={`gcal-view-btn ${viewMode === 'AGENDA' ? 'active' : ''}`}
              onClick={() => setViewMode('AGENDA')}
            >
              {t('shifts.cal_view_agenda')}
            </button>
          </div>

          <ReportExportToolbar
            compact
            filename="lich_truc_benh_vien"
            title={lang === 'vi' ? 'Báo Cáo Lịch Trực & Phân Ca Bệnh Viện' : 'Hospital Shift Roster Report'}
            columns={[
              { key: 'staff_id', label: lang === 'vi' ? 'Mã NV' : 'Staff ID' },
              { key: 'staff_name', label: lang === 'vi' ? 'Nhân sự' : 'Staff Name' },
              { key: 'role', label: lang === 'vi' ? 'Chức danh' : 'Role', formatter: (v) => v || '-' },
              { key: 'department_code', label: lang === 'vi' ? 'Khoa' : 'Dept' },
              { key: 'team_code', label: lang === 'vi' ? 'Kíp trực' : 'Team', formatter: (v) => v || '-' },
              { key: 'shift_type', label: lang === 'vi' ? 'Loại ca' : 'Shift Type', formatter: (v) => v === 'NIGHT' ? 'Đêm' : v === 'AFTERNOON' ? 'Chiều' : v === 'MORNING' ? 'Sáng' : v === 'ON_CALL' ? 'Trực 24h/Cấp cứu' : v },
              { key: 'start_time', label: lang === 'vi' ? 'Bắt đầu' : 'Start' },
              { key: 'end_time', label: lang === 'vi' ? 'Kết thúc' : 'End' },
              { key: 'status', label: lang === 'vi' ? 'Trạng thái' : 'Status' },
              { key: 'approval_status', label: lang === 'vi' ? 'Phê duyệt' : 'Approval', formatter: (v) => v || 'APPROVED' },
              { key: 'overrun_minutes', label: lang === 'vi' ? 'Tăng ca (phút)' : 'Overrun (m)', formatter: (v) => v ? `${v}p` : '0' }
            ]}
            rows={shifts}
            monthlyReport={{
              dateKeys: ['start_time'],
              buildReport: (filtered, month) => {
                const byStaff = new Map<string, {
                  staff_id: string;
                  staff_name: string;
                  department_code: string;
                  morning_shifts: number;
                  afternoon_shifts: number;
                  night_shifts: number;
                  oncall_shifts: number;
                  total_shifts: number;
                  total_hours: number;
                  cancelled_shifts: number;
                  completion_rate: string;
                }>();

                filtered.forEach((s) => {
                  const sid = s.staff_id || 'UNKNOWN';
                  const cur = byStaff.get(sid) || {
                    staff_id: sid,
                    staff_name: s.staff_name || sid,
                    department_code: s.department_code || '-',
                    morning_shifts: 0,
                    afternoon_shifts: 0,
                    night_shifts: 0,
                    oncall_shifts: 0,
                    total_shifts: 0,
                    total_hours: 0,
                    cancelled_shifts: 0,
                    completion_rate: '100%'
                  };

                  if (s.status === 'CANCELLED') {
                    cur.cancelled_shifts += 1;
                  } else {
                    cur.total_shifts += 1;
                    const st = s.shift_type?.toUpperCase();
                    if (st === 'MORNING') cur.morning_shifts += 1;
                    else if (st === 'AFTERNOON') cur.afternoon_shifts += 1;
                    else if (st === 'NIGHT') cur.night_shifts += 1;
                    else if (st === 'ON_CALL' || st === 'EMERGENCY') cur.oncall_shifts += 1;

                    if (s.start_time && s.end_time) {
                      const dur = (new Date(s.end_time).getTime() - new Date(s.start_time).getTime()) / (1000 * 60 * 60);
                      if (dur > 0 && dur < 48) cur.total_hours += Math.round(dur * 10) / 10;
                    }
                  }
                  const activeShifts = cur.total_shifts;
                  const totalScheduled = activeShifts + cur.cancelled_shifts;
                  cur.completion_rate = totalScheduled > 0 ? `${Math.round((activeShifts / totalScheduled) * 100)}%` : '100%';
                  byStaff.set(sid, cur);
                });

                const rows = Array.from(byStaff.values()).sort((a, b) => b.total_shifts - a.total_shifts);
                const totalShifts = rows.reduce((s, x) => s + x.total_shifts, 0);
                const totalNight = rows.reduce((s, x) => s + x.night_shifts, 0);
                const totalHours = rows.reduce((s, x) => s + x.total_hours, 0);
                const mostShifts = rows[0];
                const leastShifts = rows[rows.length - 1];
                const mostNight = [...rows].sort((a, b) => b.night_shifts - a.night_shifts)[0];

                return {
                  title: lang === 'vi' ? `Báo Cáo Lịch Trực Phân Ca Tháng ${month}` : `Shift Roster Report (${month})`,
                  subtitle: lang === 'vi' ? 'Thống kê tổng hợp số ca sáng, chiều, đêm, trực cấp cứu và tổng giờ công y tế' : 'Monthly shifts and duty hours per medical staff',
                  filename: `report_lich_truc_${month}`,
                  summaryItems: [
                    { label: 'Tổng số ca phân công', value: totalShifts },
                    { label: 'Tổng số ca đêm', value: totalNight },
                    { label: 'Tổng giờ công ước tính', value: `${Math.round(totalHours)} giờ` },
                    { label: 'Trực nhiều ca nhất', value: mostShifts ? `${mostShifts.staff_name} (${mostShifts.total_shifts} ca)` : '-' },
                    { label: 'Trực ít ca nhất', value: leastShifts ? `${leastShifts.staff_name} (${leastShifts.total_shifts} ca)` : '-' },
                    { label: 'Trực đêm nhiều nhất', value: mostNight ? `${mostNight.staff_name} (${mostNight.night_shifts} ca)` : '-' },
                    { label: 'Số nhân sự trực', value: rows.length }
                  ],
                  columns: [
                    { key: 'staff_id', label: 'Mã NV' },
                    { key: 'staff_name', label: 'Họ tên' },
                    { key: 'department_code', label: 'Khoa' },
                    { key: 'morning_shifts', label: 'Ca sáng' },
                    { key: 'afternoon_shifts', label: 'Ca chiều' },
                    { key: 'night_shifts', label: 'Ca đêm' },
                    { key: 'oncall_shifts', label: 'Trực 24h/Cấp cứu' },
                    { key: 'total_shifts', label: 'Tổng ca' },
                    { key: 'total_hours', label: 'Tổng giờ (h)' },
                    { key: 'cancelled_shifts', label: 'Ca hủy' },
                    { key: 'completion_rate', label: 'Tỷ lệ hoàn thành' }
                  ],
                  rows
                };
              }
            }}
          />

          {canSchedule && (
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
              onClick={() => setIsRosterPolicyModalOpen(true)}
              title={lang === 'vi' ? 'Cấu hình định mức khoa & kịch bản tăng cường' : 'Department Rostering & Playbook Config'}
            >
              <Sliders size={14} />
              <span className="d-none d-xl-inline">{lang === 'vi' ? 'Định Mức Trực' : 'Roster Config'}</span>
            </button>
          )}
        </div>
      </header>

      {/* 2. MAIN BODY: LEFT SIDEBAR + CALENDAR CONTENT */}
      <div className="gcal-body">
        {/* LEFT SIDEBAR (256px) */}
        <aside className={`gcal-sidebar ${isSidebarOpen ? '' : 'collapsed'}`}>
          {/* Action Buttons - HR, Department Head, and Delegated Ward Secretary */}
          {(canSchedule || isDeptHead) && (
            <div className="d-flex flex-column gap-2 mb-2">
              {canSchedule && (
                <button
                  type="button"
                  className="gcal-fab"
                  onClick={() => {
                    if (isHrOperations) {
                      navigate('/hr?tab=roster_studio');
                    } else {
                      setIsCreateModalOpen(true);
                    }
                  }}
                  title={isHrOperations ? t('shifts.cal_fab_hr_title') : t('shifts.cal_fab_add_title')}
                >
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center text-white"
                    style={{ width: '28px', height: '28px', backgroundColor: '#1a73e8' }}
                  >
                    <Plus size={18} strokeWidth={2.8} />
                  </div>
                  <span>{isWardSecretary ? t('shifts.cal_fab_secretary') : t('shifts.cal_fab_create')}</span>
                </button>
              )}
              {isDeptHead && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary d-flex align-items-center justify-content-center gap-2 py-2 px-3 rounded-pill shadow-xs"
                  onClick={() => {
                    setDelegatedSecretaryId(activeDelegate?.delegated_staff_id || '');
                    setDelegationNotes(activeDelegate?.notes || '');
                    setIsDelegateModalOpen(true);
                  }}
                  style={{ fontSize: '12.5px', fontWeight: 600 }}
                  title={t('shifts.cal_delegate_title')}
                >
                  <Users size={15} />
                  <span>{t('shifts.cal_delegate_btn')}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-danger text-white d-flex align-items-center justify-content-center gap-2 py-2 px-3 rounded-pill shadow-xs"
                onClick={() => setIsSurgeModalOpen(true)}
                style={{ fontSize: '12.5px', fontWeight: 600 }}
                title={t('shifts.cal_surge_title')}
              >
                <ShieldAlert size={15} className="text-warning" />
                <span>{t('shifts.cal_surge_btn')}</span>
              </button>
            </div>
          )}

          {activeDelegate && (
            <div className="p-2 mb-2 rounded border bg-light text-muted" style={{ fontSize: '11px' }}>
              <div className="fw-bold text-dark d-flex align-items-center gap-1 mb-0.5">
                <ShieldCheck size={12} className="text-primary" />
                <span>{t('shifts.cal_secretary_badge')} {userDeptCode}:</span>
              </div>
              <div className="fw-semibold text-dark">{activeDelegate.last_name} {activeDelegate.first_name}</div>
              <div className="font-mono">{activeDelegate.delegated_staff_id} | {activeDelegate.role}</div>
            </div>
          )}

          {/* MINI MONTH CALENDAR WIDGET */}
          <div className="gcal-mini-cal">
            <div className="gcal-mini-cal-header">
              <span className="gcal-mini-cal-title">
                {lang === 'en'
                  ? miniCalMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                  : `${t('shifts.cal_month_prefix')} ${miniCalMonth.getMonth() + 1} / ${miniCalMonth.getFullYear()}`}
              </span>
              <div className="d-flex align-items-center gap-1">
                <button
                  type="button"
                  className="gcal-icon-btn gcal-icon-btn-sm"
                  onClick={() =>
                    setMiniCalMonth(
                      new Date(miniCalMonth.getFullYear(), miniCalMonth.getMonth() - 1, 1)
                    )
                  }
                  title={t('shifts.cal_prev_month_title')}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="gcal-icon-btn gcal-icon-btn-sm"
                  onClick={() =>
                    setMiniCalMonth(
                      new Date(miniCalMonth.getFullYear(), miniCalMonth.getMonth() + 1, 1)
                    )
                  }
                  title={t('shifts.cal_next_month_title')}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="gcal-mini-cal-grid">
              {(lang === 'en' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['H', 'B', 'T', 'N', 'S', 'B', 'C']).map((dow, idx) => (
                <div key={idx} className="gcal-mini-cal-dow">
                  {dow}
                </div>
              ))}
              {miniCalDays.map((d) => (
                <div
                  key={d.dateStr}
                  onClick={() => {
                    setActiveDate(d.date);
                    setMiniCalMonth(d.date);
                  }}
                  className={`gcal-mini-cal-day ${d.isCurrentMonth ? '' : 'other-month'} ${
                    d.isToday ? 'today' : ''
                  } ${d.isSelected ? 'selected' : ''}`}
                >
                  {d.dayNum}
                </div>
              ))}
            </div>
          </div>

          {/* SELECTED STAFF PROFILE CARD */}
          <div className="gcal-staff-card">
            <div className="d-flex align-items-center gap-2.5">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center fw-bold text-white shadow-xs flex-shrink-0"
                style={{
                  width: '40px',
                  height: '40px',
                  fontSize: '15px',
                  backgroundColor: isHead ? '#7c3aed' : isDoctor ? '#1a73e8' : isNurse ? '#137333' : '#5f6368'
                }}
              >
                {initials}
              </div>
              <div className="overflow-hidden">
                <div className="fw-bold text-dark text-truncate" style={{ fontSize: '13px' }}>
                  {staffPrefix}{selectedStaff.last_name} {selectedStaff.first_name}
                </div>
                <div className="text-muted text-truncate" style={{ fontSize: '11px' }}>
                  {staffTitle} | {selectedStaff.employee_code}
                </div>
                <div className="text-secondary text-truncate mt-0.5" style={{ fontSize: '11px' }}>
                  {deptName}
                </div>
              </div>
            </div>
          </div>

          {/* "LỊCH CỦA TÔI" (SHIFT CATEGORIES CHECKBOX FILTER) */}
          <div>
            <div className="gcal-calendar-list-title">
              <span>{t('shifts.cal_my_calendar')}</span>
              <span className="badge bg-light text-muted border font-mono" style={{ fontSize: '10px' }}>
                {personalShifts.length} {t('shifts.cal_shift_unit')}
              </span>
            </div>

            <div className="d-flex flex-column gap-1">
              {(Object.keys(SHIFT_CATEGORIES) as ShiftCategoryKey[]).map((catKey) => {
                const meta = SHIFT_CATEGORIES[catKey];
                const isChecked = enabledCategories[catKey];

                return (
                  <div
                    key={catKey}
                    className="gcal-filter-item"
                    onClick={() => toggleCategoryFilter(catKey)}
                  >
                    <div
                      className="gcal-checkbox-custom"
                      style={{
                        backgroundColor: isChecked ? meta.color : 'transparent',
                        border: `2px solid ${meta.color}`
                      }}
                    >
                      {isChecked && <Check size={12} strokeWidth={3} />}
                    </div>
                    <div className="d-flex flex-column" style={{ lineHeight: 1.2 }}>
                      <span className="fw-medium text-dark" style={{ fontSize: '12.5px' }}>
                        {getRoleAwareShiftLabel(catKey, selectedStaff.role, selectedStaff.department_code, lang)}
                      </span>
                      <span className="text-muted font-mono" style={{ fontSize: '10.5px' }}>
                        {meta.timeRange}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* PERSONAL WEEKLY SUMMARY STATS */}
          <div className="p-2.5 rounded-2 bg-light border mt-auto" style={{ fontSize: '11.5px' }}>
            <div className="fw-bold text-dark mb-1">{t('shifts.cal_weekly_stats')}</div>
            <div className="d-flex justify-content-between text-muted mb-0.5">
              <span>{t('shifts.cal_weekly_total_shifts')}</span>
              <strong className="text-dark font-mono">{personalWeekShifts.length} {t('shifts.cal_shift_unit')}</strong>
            </div>
            <div className="d-flex justify-content-between text-muted mb-0.5">
              <span>{t('shifts.cal_weekly_total_hours')}</span>
              <strong className="text-dark font-mono">{weeklyHoursCount} {t('shifts.cal_hours_unit')}</strong>
            </div>
            <div className="d-flex justify-content-between text-muted">
              <span>{t('shifts.cal_weekly_night_shifts')}</span>
              <strong className="text-purple font-mono">{nightShiftsCount} {t('shifts.cal_shift_unit')}</strong>
            </div>
          </div>
        </aside>

        {/* RIGHT MAIN CALENDAR AREA */}
        <main className="gcal-view-area position-relative">
          {(isShiftsLoading || isShiftsFetching) && (
            <TheoryOfNextLoader variant="calendar" />
          )}

          {/* Active Emergency Surge Dispatch Banner */}
          {activeSurgeSession && (
            <div className="mx-3 mt-2 mb-1 z-3 position-relative">
              <ActiveSurgeAlertBanner
                session={activeSurgeSession}
                onOpenCockpit={() => setIsSurgeModalOpen(true)}
              />
            </div>
          )}

          {/* Overrun Pending Approval Banner for Department Head / Leadership */}
          {pendingOverrunsList.length > 0 && (isDeptHead || isHR) && (
            <div className="alert alert-warning py-2 px-3 mx-3 mt-2 mb-1 d-flex align-items-center justify-content-between rounded-2 shadow-xs z-3 position-relative" style={{ borderLeft: '4px solid #d97706', backgroundColor: '#fffbeb' }}>
              <div className="d-flex align-items-center gap-2">
                <Clock size={16} className="text-warning flex-shrink-0" />
                <span style={{ fontSize: '13px' }}>
                  {t('shifts.cal_overrun_banner_p1')} <strong>{pendingOverrunsList.length}</strong> {t('shifts.cal_overrun_banner_p2')}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-warning text-dark fw-semibold px-3 py-1 rounded-pill d-inline-flex align-items-center gap-1 shadow-xs"
                style={{ fontSize: '12px' }}
                onClick={() => setIsPendingOverrunsModalOpen(true)}
              >
                <Clock size={13} />
                {t('shifts.cal_overrun_banner_btn')} ({pendingOverrunsList.length})
              </button>
            </div>
          )}

          {/* Ward Approval Banner for Department Head / Leadership */}
          {pendingShifts.length > 0 && (isDeptHead || isHR) && (
            <div className="alert alert-warning py-2 px-3 mx-3 mt-2 mb-1 d-flex align-items-center justify-content-between rounded-2 shadow-xs z-3 position-relative">
              <div className="d-flex align-items-center gap-2">
                <AlertTriangle size={16} className="text-warning flex-shrink-0" />
                <span style={{ fontSize: '13px' }}>
                  {t('shifts.cal_ward_banner_p1')} <strong>{pendingShifts.length}</strong> {t('shifts.cal_ward_banner_p2')}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-success fw-semibold px-3 py-1 rounded-pill d-inline-flex align-items-center gap-1"
                style={{ fontSize: '12px' }}
                onClick={handleApproveAllPending}
                disabled={isApprovingPending}
              >
                {isApprovingPending ? <RotateCw size={14} className="spin" /> : <Check size={14} />}
                <span>{isApprovingPending ? t('shifts.cal_approving_btn') : t('shifts.cal_approve_all_btn')}</span>
              </button>
            </div>
          )}
          {/* ===================== 1. WEEK VIEW ===================== */}
          {viewMode === 'WEEK' && (
            <div className="d-flex flex-column flex-1 overflow-hidden h-100">
              {/* Scrollable 24-Hour Time Grid with Integrated Sticky Header */}
              <div ref={gridScrollerRef} className="gcal-grid-scroller">
                {/* Sticky Top Header: GMT+07 + 7 Columns (Placed inside scroller for 100% column alignment!) */}
                <div className="gcal-week-header">
                  <div className="gcal-timezone-corner">GMT+07</div>
                  <div className="gcal-week-cols-header">
                    {currentWeekDays.map((col) => (
                      <div key={col.dateStr} className="gcal-col-header-cell">
                        <div className={`gcal-dow-name ${col.isToday ? 'today' : ''}`}>
                          {lang === 'en' ? col.labelEn : col.labelVi}
                        </div>
                        <div className={`gcal-day-circle ${col.isToday ? 'today' : ''}`}>
                          {col.dayNum}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 24-Hour Grid Body */}
                <div className="gcal-time-grid">
                  {/* Left Column: Time Axis (00:00 - 23:00) */}
                  <div className="gcal-time-axis">
                    {Array.from({ length: 24 }).map((_, hour) => (
                      <div key={hour} className="gcal-time-label">
                        {hour > 0 ? `${String(hour).padStart(2, '0')}:00` : ''}
                      </div>
                    ))}
                  </div>

                  {/* 7 Columns: Monday to Sunday */}
                  <div className="gcal-days-grid">
                    {currentWeekDays.map((col) => {
                      // Get all shift segments active on this day column (including overnight portions)
                      const daySegments = getShiftSegmentsForDay(
                        personalShifts,
                        col.dateStr,
                        selectedStaff.role,
                        selectedStaff.department_code,
                        lang,
                        segmentLabels
                      );

                      return (
                        <div key={col.dateStr} className="gcal-day-column">
                          {/* 24 Hour Slots */}
                          {Array.from({ length: 24 }).map((_, hour) => (
                            <div key={hour} className="gcal-hour-slot" />
                          ))}

                          {/* RED CURRENT TIME INDICATOR (Only on today's column) */}
                          {col.isToday && (
                            <div
                              className="gcal-current-time-marker"
                              style={{
                                top: `${currentMinuteOfDay * (52 / 60)}px`
                              }}
                            >
                              <div className="gcal-current-time-dot" />
                            </div>
                          )}

                          {/* Shift Event Segment Cards */}
                          {daySegments.map((segment) => {
                            const shift = segment.shift;
                            const cat = classifyShift(shift);
                            const meta = SHIFT_CATEGORIES[cat];

                            return (
                              <div
                                key={segment.segmentKey}
                                onClick={() => setSelectedShiftDetail(shift)}
                                className={`gcal-event-card ${
                                  segment.isContinuingToTomorrow ? 'overnight-start' : ''
                                } ${segment.isContinuationFromYesterday ? 'overnight-end' : ''}`}
                                style={{
                                  top: `${segment.topPx}px`,
                                  height: `${segment.heightPx}px`,
                                  backgroundColor: meta.color
                                }}
                                title={`${segment.displayTitle}: ${shift.start_time.slice(11, 16)} - ${shift.end_time.slice(11, 16)}`}
                              >
                                <div className="gcal-event-title d-flex align-items-center gap-1">
                                  {segment.isContinuationFromYesterday && <CornerDownRight size={11} className="flex-shrink-0" />}
                                  <span className="text-truncate">{segment.displayTitle}</span>
                                  {shift.approval_status === 'PENDING_APPROVAL' && (
                                    <span className="badge bg-warning text-dark px-1 py-0 ms-auto" style={{ fontSize: '8px', fontWeight: 700 }}>{t('shifts.cal_pending_badge')}</span>
                                  )}
                                </div>
                                <div className="gcal-event-time">
                                  {segment.displayTime}
                                </div>
                                {segment.heightPx > 48 && (
                                  <div className="gcal-event-meta">
                                    {deptName}
                                  </div>
                                )}
                                {segment.badgeNote && segment.heightPx > 60 && (
                                  <div className="gcal-event-note">
                                    {segment.badgeNote}
                                  </div>
                                )}
                                {segment.heightPx > 80 && shift.requires_handover && (
                                  <div className="gcal-event-meta d-flex align-items-center gap-1 mt-auto">
                                    <FileText size={10} />
                                    <span>{t('shifts.cal_handover_req')}</span>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {/* Empty slots remain clean without filler labels matching Google Calendar */}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ===================== 2. MONTH VIEW ===================== */}
          {viewMode === 'MONTH' && (
            <div className="gcal-month-grid">
              {/* Day Headers (T2 to CN) */}
              <div className="gcal-month-header-row">
                {(lang === 'en'
                  ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
                  : [`Th\u1ee9 2`, `Th\u1ee9 3`, `Th\u1ee9 4`, `Th\u1ee9 5`, `Th\u1ee9 6`, `Th\u1ee9 7`, `Ch\u1ee7 Nh\u1eadt`]
                ).map((dow, idx) => (
                  <div key={idx} className="gcal-month-header-cell">
                    {dow}
                  </div>
                ))}
              </div>

              {/* Weeks Container */}
              <div className="gcal-month-weeks-container">
                {monthViewWeeks.map((week, wIdx) => (
                  <div key={wIdx} className="gcal-month-week-row">
                    {week.map((cell) => (
                      <div
                        key={cell.dateStr}
                        onClick={() => {
                          setActiveDate(cell.date);
                          setViewMode('WEEK');
                        }}
                        className={`gcal-month-cell ${cell.isCurrentMonth ? '' : 'other-month'}`}
                      >
                        <div className="gcal-month-cell-header">
                          <div
                            className={`gcal-month-day-num ${
                              cell.isToday ? 'today' : ''
                            } ${cell.isCurrentMonth ? '' : 'other-month'}`}
                          >
                            {cell.dayNum}
                          </div>
                        </div>

                        {/* Event Chips (Including overnight continuation chips) */}
                        <div className="d-flex flex-column gap-1 flex-grow-1 overflow-hidden w-100" style={{ minWidth: 0 }}>
                          {cell.segments.slice(0, 3).map((segment) => {
                            const shift = segment.shift;
                            const cat = classifyShift(shift);
                            const meta = SHIFT_CATEGORIES[cat];
                            return (
                              <div
                                key={segment.segmentKey}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedShiftDetail(shift);
                                }}
                                className="gcal-month-chip"
                                style={{ backgroundColor: meta.color }}
                                title={`${segment.displayTitle} (${shift.start_time.slice(11, 16)} - ${shift.end_time.slice(11, 16)})`}
                              >
                                {segment.isContinuationFromYesterday ? (
                                  <span className="d-inline-flex align-items-center gap-0.5 flex-shrink-0 font-mono">
                                    <ArrowRight size={10} />
                                    <span>{shift.end_time.slice(11, 16)}</span>
                                  </span>
                                ) : (
                                  <span className="flex-shrink-0 font-mono">{shift.start_time.slice(11, 16)}</span>
                                )}
                                <span className="text-truncate flex-grow-1" style={{ minWidth: 0 }}>
                                  {segment.displayTitle}
                                </span>
                                {shift.approval_status === 'PENDING_APPROVAL' && (
                                  <span className="badge bg-warning text-dark px-1 py-0 ms-auto flex-shrink-0" style={{ fontSize: '8px', fontWeight: 700 }}>{t('shifts.cal_pending_badge')}</span>
                                )}
                              </div>
                            );
                          })}
                          {cell.segments.length > 3 && (
                            <div className="text-muted fw-bold px-1" style={{ fontSize: '10px' }}>
                              +{cell.segments.length - 3} {t('shifts.cal_more_items')}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ===================== 3. AGENDA (LỊCH BIỂU) VIEW ===================== */}
          {viewMode === 'AGENDA' && (
            <div className="gcal-agenda-container">
              {agendaGroupedShifts.length > 0 ? (
                agendaGroupedShifts.map((group) => (
                  <div key={group.dateStr} className="gcal-agenda-group">
                    {/* Date Column */}
                    <div className="gcal-agenda-date-col">
                      <div className={`gcal-agenda-day-circle ${group.isToday ? 'today' : ''}`}>
                        {group.dayNum}
                      </div>
                      <div>
                        <div className="fw-bold text-dark" style={{ fontSize: '13px' }}>
                          {group.dowLabel}
                        </div>
                        <div className="text-muted" style={{ fontSize: '11px' }}>
                          {group.monthLabel}
                        </div>
                        {group.isToday && (
                          <span className="badge bg-primary-subtle text-primary mt-1" style={{ fontSize: '9px' }}>
                            {t('shifts.cal_today_btn')}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Shifts for this date */}
                    <div className="gcal-agenda-items">
                      {group.shifts.map((shift) => {
                        const cat = classifyShift(shift);
                        const meta = SHIFT_CATEGORIES[cat];
                        const isOvernight = shift.start_time.slice(0, 10) < shift.end_time.slice(0, 10);

                        return (
                          <div
                            key={shift.id}
                            onClick={() => setSelectedShiftDetail(shift)}
                            className="gcal-agenda-card"
                          >
                            <div className="d-flex align-items-center gap-3">
                              {/* Color bar */}
                              <div
                                style={{
                                  width: '4px',
                                  height: '36px',
                                  borderRadius: '2px',
                                  backgroundColor: meta.color
                                }}
                              />
                              <div>
                                <div className="fw-bold text-dark fs-6 d-flex align-items-center gap-2">
                                  <span>{getRoleAwareShiftLabel(cat, shift.role || selectedStaff.role, shift.department_code || selectedStaff.department_code, lang)}</span>
                                  <span className="badge bg-light text-dark border font-mono d-inline-flex align-items-center gap-1" style={{ fontSize: '11px' }}>
                                    <span>{shift.start_time.slice(11, 16)} - {shift.end_time.slice(11, 16)}</span>
                                    {isOvernight && (
                                      <span className="d-inline-flex align-items-center gap-0.5 text-muted">
                                        (<ArrowRight size={10} /> {t('shifts.cal_next_day')})
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <div className="text-muted small mt-0.5">
                                  {deptName} | {t('shifts.cal_assigned_prefix')} {staffPrefix}{lang === 'vi' ? `${selectedStaff.last_name} ${selectedStaff.first_name}` : `${selectedStaff.first_name} ${selectedStaff.last_name}`}
                                </div>
                              </div>
                            </div>

                            <div className="d-flex align-items-center gap-2">
                              {shift.requires_handover && (
                                <span className="badge bg-success-subtle text-success border border-success-subtle small d-inline-flex align-items-center gap-1">
                                  <Check size={11} />
                                  <span>{t('shifts.cal_handover_book')}</span>
                                </span>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary px-2.5 py-1"
                                style={{ fontSize: '12px' }}
                              >
                                {t('shifts.cal_details_btn')}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-5 text-muted">
                  <CalendarIcon size={32} className="opacity-25 mb-2" />
                  <div>{t('shifts.cal_no_agenda')}</div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* ===================== SHIFT DETAIL MODAL (Google Style Popover) ===================== */}
      <Modal
        show={!!selectedShiftDetail}
        onHide={() => {
          setSelectedShiftDetail(null);
          setIsOverrunExpanded(false);
          setOverrunErrorMsg(null);
          setOverrunSuccessMsg(null);
        }}
        centered
      >
        {selectedShiftDetail && (() => {
          const cat = classifyShift(selectedShiftDetail);
          const meta = SHIFT_CATEGORIES[cat];
          const isOvernight = selectedShiftDetail.start_time.slice(0, 10) < selectedShiftDetail.end_time.slice(0, 10);

          return (
            <>
              {/* Header colored banner */}
              <div
                style={{
                  height: '8px',
                  backgroundColor: meta.color,
                  borderTopLeftRadius: 'var(--bs-modal-inner-border-radius)',
                  borderTopRightRadius: 'var(--bs-modal-inner-border-radius)'
                }}
              />
              <Modal.Header closeButton className="border-bottom-0 pb-0">
                <Modal.Title className="fw-bold fs-5 text-dark d-flex align-items-center gap-2">
                  <div
                    className="rounded-circle"
                    style={{ width: '12px', height: '12px', backgroundColor: meta.color }}
                  />
                  <span>{getRoleAwareShiftLabel(cat, selectedShiftDetail.role || selectedStaff.role, selectedShiftDetail.department_code || selectedStaff.department_code, lang)}</span>
                </Modal.Title>
              </Modal.Header>

              <Modal.Body className="pt-2">
                <div className="d-flex flex-column gap-3">
                  {/* Time Row */}
                  <div className="d-flex align-items-start gap-3">
                    <Clock size={18} className="text-secondary mt-0.5" />
                    <div>
                      <div className="fw-semibold text-dark d-flex align-items-center gap-1.5">
                        <span>{selectedShiftDetail.start_time.slice(0, 10)}</span>
                        {isOvernight && (
                          <span className="d-inline-flex align-items-center gap-1 text-muted">
                            <ArrowRight size={13} />
                            <span>{selectedShiftDetail.end_time.slice(0, 10)} {t('shifts.cal_overnight_tag')}</span>
                          </span>
                        )}
                      </div>
                      <div className="text-muted font-mono" style={{ fontSize: '13px' }}>
                        {selectedShiftDetail.start_time.slice(11, 16)} - {selectedShiftDetail.end_time.slice(11, 16)}
                      </div>
                    </div>
                  </div>

                  {/* Staff Row */}
                  <div className="d-flex align-items-start gap-3">
                    <User size={18} className="text-secondary mt-0.5" />
                    <div className="flex-grow-1">
                      <div className="d-flex align-items-center justify-content-between">
                        <div className="fw-semibold text-dark">
                          {staffPrefix}{lang === 'vi' ? `${selectedStaff.last_name || ''} ${selectedStaff.first_name || ''}`.trim() : `${selectedStaff.first_name || ''} ${selectedStaff.last_name || ''}`.trim()}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-link p-0 text-primary text-decoration-none"
                          style={{ fontSize: '12px' }}
                          onClick={() => setInspectedStaffCode(selectedShiftDetail.staff_id)}
                        >
                          {t('shifts.view_profile')}
                        </button>
                      </div>
                      <div className="text-muted" style={{ fontSize: '12px' }}>
                        {staffTitle} | {t('shifts.cal_code_prefix')} <span className="font-mono">{selectedShiftDetail.staff_id}</span>
                      </div>
                    </div>
                  </div>

                  {/* Department Row */}
                  <div className="d-flex align-items-start gap-3">
                    <Building2 size={18} className="text-secondary mt-0.5" />
                    <div>
                      <div className="fw-semibold text-dark">{deptName}</div>
                      <div className="text-muted" style={{ fontSize: '12px' }}>
                        {t('shifts.cal_assigned_dept_sub')}
                      </div>
                    </div>
                  </div>

                  {/* Handover Policy Row */}
                  <div className="d-flex align-items-start gap-3">
                    <FileText size={18} className="text-secondary mt-0.5" />
                    <div>
                      <div className="fw-semibold text-dark">
                        {selectedShiftDetail.requires_handover
                          ? t('shifts.cal_handover_required_full')
                          : t('shifts.cal_handover_optional_full')}
                      </div>
                      <div className="text-muted" style={{ fontSize: '12px' }}>
                        {t('shifts.cal_handover_policy_sub')}
                      </div>
                    </div>
                  </div>

                  {/* Colleagues in same shift team (Strictly same department) */}
                  <div className="border-top pt-3 mt-1">
                    <div className="d-flex align-items-center justify-content-between mb-2">
                      <div className="d-flex align-items-center gap-2">
                        <Users size={16} className="text-secondary" />
                        <span className="fw-semibold text-dark" style={{ fontSize: '13px' }}>
                          {t('shifts.colleagues_title')}
                        </span>
                      </div>
                      <span className="badge bg-light text-secondary border font-mono" style={{ fontSize: '11px' }}>
                        {teamColleagues.length} {t('shifts.colleagues_count')}
                      </span>
                    </div>

                    {teamColleagues.length === 0 ? (
                      <div className="p-2.5 rounded-2 text-muted fst-italic border bg-light text-center" style={{ fontSize: '12px' }}>
                        {t('shifts.no_colleagues')}
                      </div>
                    ) : (
                      <div className="d-flex flex-column gap-2" style={{ maxHeight: '180px', overflowY: 'auto' }}>
                        {teamColleagues.map((colleague) => {
                          const emp = employees.find((e: any) => e.employee_code === colleague.staff_id);
                          const colRole = emp?.role || colleague.role;
                          const isDoc = colRole === 'DOCTOR' || colRole === 'DEPARTMENT_HEAD';
                          const isNur = colRole === 'NURSE' || colRole === 'CHIEF_NURSE';
                          const resolvedPfx = getClinicalTitlePrefix(
                            colRole,
                            (emp as any)?.highest_degree_level,
                            (emp as any)?.clinical_title_prefix,
                            lang
                          );
                          const pfx = resolvedPfx ? `${resolvedPfx} ` : '';
                          const name = emp
                            ? (lang === 'vi'
                                ? `${pfx}${emp.last_name || ''} ${emp.first_name || ''}`.trim()
                                : `${pfx}${emp.first_name || ''} ${emp.last_name || ''}`.trim())
                            : `${pfx}${colleague.staff_name}`;
                          const initials = emp
                            ? `${(emp.last_name || '').slice(0, 1)}${(emp.first_name || '').slice(0, 1)}`.toUpperCase()
                            : colleague.staff_name.slice(0, 2).toUpperCase();
                          const roleLabel = colRole === 'DEPARTMENT_HEAD'
                            ? t('shifts.cal_role_head')
                            : colRole === 'DOCTOR'
                            ? t('shifts.cal_role_doctor')
                            : colRole === 'NURSE'
                            ? t('shifts.cal_role_nurse')
                            : colRole === 'TECHNICIAN'
                            ? t('shifts.cal_role_tech')
                            : colRole;

                          return (
                            <div
                              key={colleague.id}
                              onClick={() => setInspectedStaffCode(colleague.staff_id)}
                              className="p-2 rounded-2 border d-flex align-items-center justify-content-between gcal-colleague-item"
                              style={{ cursor: 'pointer', backgroundColor: '#fcfcfd' }}
                            >
                              <div className="d-flex align-items-center gap-2.5 overflow-hidden">
                                <div
                                  className="rounded-circle d-flex align-items-center justify-content-center text-white fw-bold"
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    fontSize: '12px',
                                    backgroundColor: isDoc ? '#1a73e8' : isNur ? '#137333' : '#7c3aed',
                                    flexShrink: 0
                                  }}
                                >
                                  {initials}
                                </div>
                                <div className="overflow-hidden">
                                  <div className="fw-semibold text-dark text-truncate" style={{ fontSize: '13px' }}>
                                    {name}
                                  </div>
                                  <div className="text-muted text-truncate" style={{ fontSize: '11px' }}>
                                    <span className="font-mono">{colleague.staff_id}</span> | {roleLabel}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                className="btn btn-sm btn-outline-primary py-0.5 px-2 text-nowrap"
                                style={{ fontSize: '11px', borderRadius: '12px' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInspectedStaffCode(colleague.staff_id);
                                }}
                              >
                                {t('shifts.view_profile', 'Xem thông tin')}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* SHIFT OVERRUN (Kéo Dài Ca / Tăng Giờ Đột Xuất) */}
                  <div className="border rounded-2 p-2.5 bg-light-subtle mt-3">
                    <div className="d-flex align-items-center justify-content-between">
                      <div className="d-flex align-items-center gap-2">
                        <Clock size={16} className="text-warning" />
                        <span className="fw-semibold text-dark" style={{ fontSize: '13px' }}>
                          {t('shifts.overrun_title')}
                        </span>
                        {selectedShiftDetail?.is_overrun && (
                          <span className="badge bg-warning text-dark font-mono" style={{ fontSize: '11px' }}>
                            +{selectedShiftDetail.overrun_minutes}m ({selectedShiftDetail.overrun_approval_status === 'APPROVED' ? t('shifts.cal_ovr_approved') : selectedShiftDetail.overrun_approval_status === 'AUTO_APPROVED' ? t('shifts.cal_ovr_auto') : t('shifts.cal_ovr_pending')})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-warning py-0.5 px-2 fw-medium text-dark"
                        style={{ fontSize: '11px', borderRadius: '12px' }}
                        onClick={() => setIsOverrunExpanded((prev) => !prev)}
                      >
                        {isOverrunExpanded ? t('shifts.cal_ovr_collapse') : t('shifts.cal_ovr_expand')}
                      </button>
                    </div>

                    {isOverrunExpanded && (
                      <div className="mt-2 pt-2 border-top">
                        {overrunErrorMsg && (
                          <Alert variant="danger" className="py-1.5 px-2.5 small mb-2">
                            {overrunErrorMsg}
                          </Alert>
                        )}
                        {overrunSuccessMsg && (
                          <Alert variant="success" className="py-1.5 px-2.5 small mb-2 d-flex align-items-center gap-1">
                            <Check size={14} />
                            <span>{overrunSuccessMsg}</span>
                          </Alert>
                        )}

                        {circadianWarningInfo && (
                          <div className="alert alert-danger py-2 px-2.5 small mb-2 rounded-2">
                            <div className="d-flex align-items-center gap-1.5 fw-bold text-danger mb-1">
                              <ShieldAlert size={14} />
                              <span>{t('shifts.overrun_circadian_warning', 'Cảnh Báo An Toàn Nhịp Sinh Học')}</span>
                            </div>
                            <div className="text-dark mb-1.5" style={{ fontSize: '11.5px' }}>
                              {circadianWarningInfo.message}
                            </div>
                            <button
                              type="button"
                              className="btn btn-xs btn-outline-danger py-0.5 px-2 fw-semibold rounded-pill"
                              style={{ fontSize: '11px' }}
                              onClick={() => {
                                setFillGapDate(circadianWarningInfo.next_shift_start.slice(0, 10));
                                setIsFillGapModalOpen(true);
                              }}
                            >
                              {t('shifts.cal_ovr_fillgap_btn')}
                            </button>
                          </div>
                        )}

                        <div className="mb-2">
                          <div className="d-flex justify-content-between align-items-center mb-1">
                            <label className="form-label text-muted small mb-0">
                              {t('shifts.overrun_minutes_label')}
                            </label>
                            <span
                              className={`badge ${overrunMinutes <= 30 ? 'bg-success-subtle text-success border border-success' : 'bg-warning-subtle text-warning-emphasis border border-warning'}`}
                              style={{ fontSize: '10.5px' }}
                            >
                              {overrunMinutes <= 30
                                ? t('shifts.overrun_auto_approved')
                                : t('shifts.overrun_pending')}
                            </span>
                          </div>
                          <div className="d-flex gap-1 mb-1.5 flex-wrap">
                            {[15, 30, 45, 60, 90, 120].map((m) => (
                              <button
                                key={m}
                                type="button"
                                className={`btn btn-sm ${overrunMinutes === m ? 'btn-primary' : 'btn-outline-secondary'} py-0.5 px-2`}
                                style={{ fontSize: '11px' }}
                                onClick={() => setOverrunMinutes(m)}
                              >
                                +{m} {t('shifts.cal_overrun_min_unit')}
                              </button>
                            ))}
                          </div>
                          <input
                            type="number"
                            min="5"
                            max="720"
                            step="5"
                            className="form-control form-control-sm font-mono"
                            value={overrunMinutes}
                            onChange={(e) => setOverrunMinutes(Number(e.target.value))}
                            style={{ fontSize: '12px' }}
                          />
                        </div>

                        <div className="mb-2">
                          <label className="form-label text-muted small mb-1">
                            {t('shifts.overrun_reason_label')}
                          </label>
                          <div className="d-flex gap-1 mb-1.5 flex-wrap">
                            {[
                              { key: 'CPR', label: t('shifts.cal_ovr_preset_cpr'), full: t('shifts.cal_ovr_preset_cpr_full') },
                              { key: 'SURGERY', label: t('shifts.cal_ovr_preset_surgery'), full: t('shifts.cal_ovr_preset_surgery_full') },
                              { key: 'CRITICAL', label: t('shifts.cal_ovr_preset_critical'), full: t('shifts.cal_ovr_preset_critical_full') },
                              { key: 'SBAR', label: t('shifts.cal_ovr_preset_sbar'), full: t('shifts.cal_ovr_preset_sbar_full') },
                              { key: 'MASS', label: t('shifts.cal_ovr_preset_mass'), full: t('shifts.cal_ovr_preset_mass_full') }
                            ].map((r) => (
                              <button
                                key={r.key}
                                type="button"
                                className={`btn btn-xs ${overrunReason === r.full || overrunReason.includes(r.label) || overrunReason.includes(r.key) ? 'btn-secondary text-white' : 'btn-outline-secondary'} py-0.5 px-1.5`}
                                style={{ fontSize: '10.5px' }}
                                onClick={() => setOverrunReasonCustom(r.full)}
                              >
                                {r.label}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            value={overrunReason}
                            onChange={(e) => setOverrunReasonCustom(e.target.value)}
                            placeholder={t('shifts.cal_ovr_notes_ph')}
                            style={{ fontSize: '12px' }}
                          />
                        </div>

                        <div className="mb-2">
                          <label className="form-label text-muted small mb-1">
                            {t('shifts.overrun_case_ref_label')}
                          </label>
                          <input
                            type="text"
                            className="form-control form-control-sm font-mono"
                            value={overrunCaseRef}
                            onChange={(e) => setOverrunCaseRef(e.target.value)}
                            placeholder={t('shifts.overrun_case_ref_placeholder')}
                            style={{ fontSize: '12px' }}
                          />
                        </div>

                        <div className="d-flex justify-content-end">
                          <button
                            type="button"
                            className="btn btn-sm btn-warning text-dark fw-semibold d-inline-flex align-items-center gap-1 px-3 py-1"
                            style={{ fontSize: '12px' }}
                            disabled={isSubmittingOverrun}
                            onClick={handleRecordOverrun}
                          >
                            {isSubmittingOverrun ? t('common.saving') : t('shifts.cal_ovr_submit_btn')}
                          </button>
                        </div>
                      </div>
                    )}
                    {selectedShiftDetail && selectedShiftDetail.approval_status === 'PENDING_APPROVAL' && (
                      <div className="alert alert-warning py-2 px-2.5 mt-3 mb-0 rounded-2 d-flex align-items-center justify-content-between" style={{ fontSize: '12px' }}>
                        <div className="d-flex align-items-center gap-1.5">
                          <AlertTriangle size={14} className="text-warning flex-shrink-0" />
                          <span>{t('shifts.cal_ward_pending_note')}</span>
                        </div>
                        {(isDeptHead || isHR) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-success rounded-pill px-2.5 py-0.5 fw-semibold d-inline-flex align-items-center gap-1"
                            style={{ fontSize: '11px' }}
                            onClick={() => selectedShiftDetail && handleApproveSingleShift(selectedShiftDetail.id)}
                          >
                            <Check size={12} />
                            <span>{t('shifts.cal_approve_now_btn')}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </Modal.Body>

              <Modal.Footer className="border-top py-2 d-flex justify-content-between">
                {/* Delete button: ONLY FOR HR/ADMIN */}
                {isHR ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
                    onClick={handleDeleteShift}
                    disabled={isDeleting}
                  >
                    <Trash2 size={14} />
                    <span>{isDeleting ? t('shifts.cal_deleting_btn') : t('shifts.cal_delete_shift_btn')}</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="d-flex align-items-center gap-2">
                  {selectedShiftDetail && selectedShiftDetail.start_time && selectedShiftDetail.start_time.startsWith(todayStr) && (
                    <Link
                      to="/attendance"
                      className="btn btn-sm btn-outline-primary px-3"
                      onClick={() => setSelectedShiftDetail(null)}
                    >
                      {t('shifts.cal_clock_in_link')}
                    </Link>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-primary text-white px-3"
                    onClick={() => setSelectedShiftDetail(null)}
                  >
                    {t('common.close')}
                  </button>
                </div>
              </Modal.Footer>
            </>
          );
        })()}
      </Modal>

      {/* ===================== STREAMLINED STAFF PROFILE MODAL (Chức danh, Tên, Thư, Điện thoại) ===================== */}
      <Modal
        show={!!inspectedStaffCode}
        onHide={() => setInspectedStaffCode(null)}
        centered
        size="sm"
        style={{ zIndex: 1060 }}
      >
        {inspectedEmployee && (() => {
          const role = inspectedEmployee.role;
          const isHead = role === 'DEPARTMENT_HEAD';
          const isDoctor = role === 'DOCTOR' || isHead;
          const isNurse = role === 'NURSE';
          const isTech = role === 'TECHNICIAN';
          const titleLabel = isHead
            ? t('shifts.cal_role_head')
            : isDoctor
            ? t('shifts.cal_role_doctor')
            : isNurse
            ? t('shifts.cal_role_nurse')
            : isTech
            ? t('shifts.cal_role_tech')
            : role || t('shifts.cal_role_staff');
          const clinicalTitle = inspectedEmployee.specialty
            ? inspectedEmployee.specialty
            : titleLabel;
          const resolvedInspectedPfx = getClinicalTitlePrefix(
            role,
            (inspectedEmployee as any)?.highest_degree_level,
            (inspectedEmployee as any)?.clinical_title_prefix,
            lang
          );
          const prefix = resolvedInspectedPfx ? `${resolvedInspectedPfx} ` : '';
          const fullName = inspectedEmployee
            ? (lang === 'vi'
                ? `${prefix}${inspectedEmployee.last_name || ''} ${inspectedEmployee.first_name || ''}`.trim()
                : `${prefix}${inspectedEmployee.first_name || ''} ${inspectedEmployee.last_name || ''}`.trim())
            : inspectedStaffCode;
          const initials = `${(inspectedEmployee.last_name || '').slice(0, 1)}${(inspectedEmployee.first_name || '').slice(0, 1)}`.toUpperCase() || 'CB';

          return (
            <>
              <Modal.Header closeButton className="border-bottom py-2.5">
                <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
                  <User size={18} className="text-primary" />
                  <span>{t('shifts.profile_modal_title', 'Thông Tin Cán Bộ Y Tế')}</span>
                </Modal.Title>
              </Modal.Header>

              <Modal.Body className="p-3">
                {/* Header Card: Avatar + Name + Title badge */}
                <div className="d-flex align-items-center gap-3 p-3 bg-light rounded-3 mb-3 border">
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center text-white fw-bold shadow-sm"
                    style={{
                      width: '46px',
                      height: '46px',
                      fontSize: '16px',
                      backgroundColor: isDoctor ? '#1a73e8' : isNurse ? '#137333' : '#7c3aed',
                      flexShrink: 0
                    }}
                  >
                    {initials}
                  </div>
                  <div className="overflow-hidden">
                    <div className="fw-bold text-dark text-truncate" style={{ fontSize: '15px' }}>
                      {fullName}
                    </div>
                    <div className="text-muted text-truncate font-mono" style={{ fontSize: '11px' }}>
                      {inspectedStaffCode}
                    </div>
                  </div>
                </div>

                {/* 4 Essential Fields Only: Chức danh, Họ và tên, Thư, Điện thoại */}
                <div className="d-flex flex-column gap-2">
                  {/* 1. Chức danh */}
                  <div className="p-2.5 rounded-2 border bg-white">
                    <div className="d-flex align-items-center gap-1.5 text-muted fw-semibold mb-1" style={{ fontSize: '11.5px' }}>
                      <Briefcase size={13} className="text-secondary" />
                      <span>{t('shifts.profile_role', 'Chức Danh')}</span>
                    </div>
                    <div className="fw-semibold text-dark ps-4" style={{ fontSize: '13px' }}>
                      {clinicalTitle}
                    </div>
                  </div>

                  {/* 2. Tên */}
                  <div className="p-2.5 rounded-2 border bg-white">
                    <div className="d-flex align-items-center gap-1.5 text-muted fw-semibold mb-1" style={{ fontSize: '11.5px' }}>
                      <User size={13} className="text-secondary" />
                      <span>{t('shifts.profile_name', 'Họ và Tên')}</span>
                    </div>
                    <div className="fw-semibold text-dark ps-4" style={{ fontSize: '13px' }}>
                      {fullName}
                    </div>
                  </div>

                  {/* 3. Thư */}
                  <div className="p-2.5 rounded-2 border bg-white">
                    <div className="d-flex align-items-center gap-1.5 text-muted fw-semibold mb-1" style={{ fontSize: '11.5px' }}>
                      <Mail size={13} className="text-secondary" />
                      <span>{t('shifts.profile_email', 'Hòm Thư')}</span>
                    </div>
                    <div className="ps-4">
                      {inspectedEmployee.email ? (
                        <a
                          href={`mailto:${inspectedEmployee.email}`}
                          className="fw-semibold text-primary text-decoration-none text-truncate d-block"
                          style={{ fontSize: '13px' }}
                        >
                          {inspectedEmployee.email}
                        </a>
                      ) : (
                        <span className="text-muted fst-italic" style={{ fontSize: '12px' }}>{t('shifts.cal_not_updated')}</span>
                      )}
                    </div>
                  </div>

                  {/* 4. Điện thoại */}
                  <div className="p-2.5 rounded-2 border bg-white">
                    <div className="d-flex align-items-center gap-1.5 text-muted fw-semibold mb-1" style={{ fontSize: '11.5px' }}>
                      <Phone size={13} className="text-secondary" />
                      <span>{t('shifts.profile_phone')}</span>
                    </div>
                    <div className="ps-4">
                      {inspectedEmployee.phone ? (
                        <a
                          href={`tel:${inspectedEmployee.phone}`}
                          className="fw-semibold text-primary text-decoration-none font-mono text-truncate d-block"
                          style={{ fontSize: '13px' }}
                        >
                          {inspectedEmployee.phone}
                        </a>
                      ) : (
                        <span className="text-muted fst-italic" style={{ fontSize: '12px' }}>{t('shifts.cal_not_updated')}</span>
                      )}
                    </div>
                    {selectedShiftDetail && selectedShiftDetail.approval_status === 'PENDING_APPROVAL' && (
                      <div className="alert alert-warning py-2 px-2.5 mt-3 mb-0 rounded-2 d-flex align-items-center justify-content-between" style={{ fontSize: '12px' }}>
                        <div className="d-flex align-items-center gap-1.5">
                          <AlertTriangle size={14} className="text-warning flex-shrink-0" />
                          <span>{t('shifts.cal_ward_pending_note')}</span>
                        </div>
                        {(isDeptHead || isHR) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-success rounded-pill px-2.5 py-0.5 fw-semibold d-inline-flex align-items-center gap-1"
                            style={{ fontSize: '11px' }}
                            onClick={() => selectedShiftDetail && handleApproveSingleShift(selectedShiftDetail.id)}
                          >
                            <Check size={12} />
                            <span>{t('shifts.cal_approve_now_btn')}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </Modal.Body>

              <Modal.Footer className="border-top py-2 d-flex justify-content-end">
                <button
                  type="button"
                  className="btn btn-sm btn-secondary px-3"
                  onClick={() => setInspectedStaffCode(null)}
                >
                  {t('common.close')}
                </button>
              </Modal.Footer>
            </>
          );
        })()}
      </Modal>

      {/* ===================== "+ TẠO CA" POPUP MODAL FOR DEPARTMENT HEADS / WARD SECRETARIES ===================== */}
      {canSchedule && !isHrOperations && (
        <Modal show={isCreateModalOpen} onHide={() => setIsCreateModalOpen(false)} size="lg" centered>
          <Modal.Header closeButton className="border-bottom py-2.5">
            <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
              <Plus size={18} className="text-primary" />
              <span>
                {isWardSecretary
                  ? t('shifts.cal_create_sec_title')
                  : isDeptHead
                  ? t('shifts.cal_create_head_title')
                  : t('shifts.modal_assign_title')}
              </span>
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-0">
            <RosterStudioWorkspace
              isModalMode
              isOpen={isCreateModalOpen}
              defaultStaffId={selectedStaffId}
              defaultDeptCode={user?.department_code || selectedStaff.department_code || 'DEP-HSTC'}
              isDeptHeadLocked={isDeptHead}
              isWardSecretary={isWardSecretary}
              onClose={() => setIsCreateModalOpen(false)}
            />
          </Modal.Body>
        </Modal>
      )}

      {/* ===================== EMERGENCY FILL-GAP & SURGE MODAL ===================== */}
      <Modal
        show={isFillGapModalOpen}
        onHide={() => {
          setIsFillGapModalOpen(false);
          setDispatchSuccessMsg(null);
          setDispatchErrorMsg(null);
        }}
        size="lg"
        centered
      >
        <Modal.Header closeButton className="border-bottom py-2.5 bg-danger-subtle">
          <Modal.Title className="fw-bold fs-6 text-danger d-flex align-items-center gap-2">
            <Activity size={18} />
            <span>{t('shifts.fillgap_title', 'Điều Động Khẩn Cấp & Bù Ca Quá Tải')}</span>
          </Modal.Title>
        </Modal.Header>

        <Modal.Body className="p-3">
          {/* Clinical Context Description */}
          <div className="p-2.5 rounded-2 bg-light border mb-3 text-secondary" style={{ fontSize: '12.5px' }}>
            {t('shifts.cal_fg_desc')}
          </div>

          {/* Filter controls */}
          <div className="row g-2 mb-3 p-2.5 border rounded-2 bg-white">
            <div className="col-md-3">
              <label className="form-label text-muted small mb-1 fw-semibold">{t('shifts.dept_filter')}</label>
              <select
                className="form-select form-select-sm"
                value={fillGapDept}
                onChange={(e) => setFillGapDept(e.target.value)}
                style={{ fontSize: '12px' }}
              >
                {serverDepartments.map((dept) => (
                  <option key={dept.department_code} value={dept.department_code}>
                    {dept.name} ({dept.department_code})
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-3">
              <label className="form-label text-muted small mb-1 fw-semibold">{t('shifts.modal_date')}</label>
              <input
                type="date"
                className="form-control form-control-sm"
                value={fillGapDate}
                onChange={(e) => setFillGapDate(e.target.value)}
                style={{ fontSize: '12px' }}
              />
            </div>

            <div className="col-md-3">
              <label className="form-label text-muted small mb-1 fw-semibold">{t('shifts.modal_type_label')}</label>
              <select
                className="form-select form-select-sm"
                value={fillGapShiftType}
                onChange={(e) => setFillGapShiftType(e.target.value)}
                style={{ fontSize: '12px' }}
              >
                <option value="CA1">{t('shifts.cal_fg_opt_ca1')}</option>
                <option value="CA2">{t('shifts.cal_fg_opt_ca2')}</option>
                <option value="CA3">{t('shifts.cal_fg_opt_ca3')}</option>
                <option value="OFFICE">{t('shifts.cal_fg_opt_office')}</option>
              </select>
            </div>

            <div className="col-md-3">
              <label className="form-label text-muted small mb-1 fw-semibold">{t('shifts.cal_fg_role_req')}</label>
              <select
                className="form-select form-select-sm"
                value={fillGapRole}
                onChange={(e) => setFillGapRole(e.target.value)}
                style={{ fontSize: '12px' }}
              >
                <option value="ALL">{t('shifts.cal_fg_role_all')}</option>
                <option value="DOCTOR">{t('shifts.cal_fg_role_doctor')}</option>
                <option value="NURSE">{t('shifts.cal_fg_role_nurse')}</option>
                <option value="TECHNICIAN">{t('shifts.cal_fg_role_tech')}</option>
              </select>
            </div>

            <div className="col-12 mt-2">
              <label className="form-label text-muted small mb-1 fw-semibold">{t('shifts.cal_fg_reason_label')}</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={fillGapReason}
                onChange={(e) => setFillGapReasonCustom(e.target.value)}
                placeholder={t('shifts.cal_fg_reason_ph')}
                style={{ fontSize: '12px' }}
              />
            </div>
          </div>

          {/* Alerts */}
          {dispatchErrorMsg && (
            <Alert variant="danger" className="py-2 px-3 small mb-3">
              {dispatchErrorMsg}
            </Alert>
          )}
          {dispatchSuccessMsg && (
            <Alert variant="success" className="py-2 px-3 small mb-3 d-flex align-items-center gap-2">
              <Check size={16} />
              <span>{dispatchSuccessMsg}</span>
            </Alert>
          )}

          {/* Candidates Ranking List */}
          <div className="d-flex align-items-center justify-content-between mb-2">
            <span className="fw-semibold text-dark" style={{ fontSize: '13px' }}>
              {t('shifts.cal_fg_list_title')}
            </span>
            {isCandidatesLoading && (
              <span className="text-muted small fst-italic">{t('shifts.cal_fg_analyzing')}</span>
            )}
          </div>

          {fillGapCandidatesData?.candidates?.length === 0 ? (
            <div className="p-4 text-center border rounded-2 bg-light text-muted" style={{ fontSize: '13px' }}>
              {t('shifts.cal_fg_empty')}
            </div>
          ) : (
            <div className="d-flex flex-column gap-2" style={{ maxHeight: '360px', overflowY: 'auto' }}>
              {fillGapCandidatesData?.candidates?.map((candidate) => {
                const isDoc = candidate.role === 'DOCTOR' || candidate.role === 'DEPARTMENT_HEAD';
                const isNur = candidate.role === 'NURSE';
                const resolvedCandPfx = getClinicalTitlePrefix(candidate.role, undefined, undefined, lang);
                const pfx = resolvedCandPfx ? `${resolvedCandPfx} ` : '';
                const initials = `${(candidate.last_name || '').slice(0, 1)}${(candidate.first_name || '').slice(0, 1)}`.toUpperCase() || 'CB';

                const isPrimaryTier = candidate.suitability_tier === 'ON_CALL_PRIMARY';
                const isWarningTier = candidate.suitability_tier === 'REST_WARNING';

                return (
                  <div
                    key={candidate.employee_code}
                    className={`p-2.5 rounded-2 border d-flex align-items-center justify-content-between gap-3 ${
                      isPrimaryTier
                        ? 'bg-success-subtle border-success'
                        : isWarningTier
                        ? 'bg-warning-subtle border-warning'
                        : 'bg-white'
                    }`}
                  >
                    <div className="d-flex align-items-center gap-3 overflow-hidden">
                      <div
                        className="rounded-circle d-flex align-items-center justify-content-center text-white fw-bold flex-shrink-0"
                        style={{
                          width: '38px',
                          height: '38px',
                          fontSize: '13px',
                          backgroundColor: isDoc ? '#1a73e8' : isNur ? '#137333' : '#7c3aed'
                        }}
                      >
                        {initials}
                      </div>

                      <div className="overflow-hidden">
                        <div className="d-flex align-items-center gap-2">
                          <span className="fw-semibold text-dark text-truncate" style={{ fontSize: '13.5px' }}>
                            {pfx}{lang === 'vi' ? `${candidate.last_name} ${candidate.first_name}` : `${candidate.first_name} ${candidate.last_name}`}
                          </span>
                          <span className="badge bg-light text-secondary border font-mono" style={{ fontSize: '11px' }}>
                            {candidate.employee_code}
                          </span>
                          {/* Suitability Tier Badge */}
                          {isPrimaryTier && (
                            <span className="badge bg-success text-white" style={{ fontSize: '10.5px' }}>
                              {t('shifts.cal_fg_tier_primary')}
                            </span>
                          )}
                          {candidate.suitability_tier === 'BACKUP_AVAILABLE' && (
                            <span className="badge bg-primary text-white" style={{ fontSize: '10.5px' }}>
                              {t('shifts.cal_fg_tier_backup')}
                            </span>
                          )}
                          {isWarningTier && (
                            <span className="badge bg-warning text-dark border border-warning" style={{ fontSize: '10.5px' }}>
                              {t('shifts.cal_fg_tier_warning')}
                            </span>
                          )}
                        </div>

                        {/* Metrics Row: Role, CCHN, Rest Hours, Monthly Hours */}
                        <div className="d-flex flex-wrap align-items-center gap-2 mt-1" style={{ fontSize: '11.5px' }}>
                          <span className="text-secondary fw-medium">
                            {candidate.role === 'DEPARTMENT_HEAD'
                              ? t('shifts.cal_role_head')
                              : candidate.role === 'DOCTOR'
                              ? t('shifts.cal_role_doctor')
                              : candidate.role === 'NURSE'
                              ? t('shifts.cal_role_nurse')
                              : candidate.role}
                          </span>
                          |
                          {/* CCHN Badge */}
                          {candidate.license_status === 'VERIFIED' ? (
                            <span className="text-success d-inline-flex align-items-center gap-0.5">
                              <ShieldCheck size={12} />
                              {t('shifts.cal_fg_cchn_valid')}
                            </span>
                          ) : (
                            <span className="text-warning d-inline-flex align-items-center gap-0.5">
                              <AlertTriangle size={12} />
                              {t('shifts.cal_fg_cchn_unverified')}
                            </span>
                          )}
                          |
                          <span className="text-muted">
                            {t('shifts.cal_fg_rest_label')} <strong className="text-dark font-mono">{candidate.rest_hours_before ? `${candidate.rest_hours_before}h` : t('shifts.cal_fg_rest_full')}</strong>
                          </span>
                          |
                          <span className="text-muted">
                            {t('shifts.cal_fg_monthly_label')} <strong className="text-dark font-mono">{candidate.monthly_duty_hours}h</strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Dispatch Action Button */}
                    <button
                      type="button"
                      className={`btn btn-sm ${isPrimaryTier ? 'btn-success' : 'btn-primary'} px-3 py-1.5 text-nowrap d-inline-flex align-items-center gap-1.5 fw-semibold shadow-xs`}
                      style={{ fontSize: '12px' }}
                      disabled={isDispatching}
                      onClick={() => handleDispatchCandidate(candidate.employee_code)}
                    >
                      <Activity size={13} />
                      <span>{isDispatching ? t('shifts.cal_fg_dispatching') : t('shifts.cal_fg_dispatch_btn')}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </Modal.Body>

        <Modal.Footer className="border-top py-2 d-flex justify-content-between">
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary px-3"
            onClick={() => refetchCandidates()}
            disabled={isCandidatesLoading}
          >
            {t('shifts.cal_fg_refresh_btn')}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary px-3"
            onClick={() => {
              setIsFillGapModalOpen(false);
              setDispatchSuccessMsg(null);
              setDispatchErrorMsg(null);
            }}
          >
            {t('common.close')}
          </button>
        </Modal.Footer>
      </Modal>

      {/* ===================== DELEGATE WARD SECRETARY MODAL ===================== */}
      <Modal show={isDelegateModalOpen} onHide={() => setIsDelegateModalOpen(false)} centered>
        <Form onSubmit={handleSaveDelegation}>
          <Modal.Header closeButton className="border-bottom py-2.5">
            <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
              <Users size={18} className="text-primary" />
              <span>{t('shifts.cal_del_modal_title')} ({userDeptCode})</span>
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-3.5">
            <div className="mb-3 p-2.5 rounded-2 bg-light border text-muted" style={{ fontSize: '12px', lineHeight: 1.5 }}>
              <div className="fw-bold text-dark mb-1">{t('shifts.cal_del_rules_title')}</div>
              - {t('shifts.cal_del_rule_1')} <strong>{t('shifts.cal_del_rule_1_bold')}</strong>.<br />
              - {t('shifts.cal_del_rule_2')} <em>{t('shifts.cal_del_rule_2_em')}</em>).<br />
              - {t('shifts.cal_del_rule_3')} <strong>{t('shifts.cal_del_rule_3_bold')}</strong> {t('shifts.cal_del_rule_3_tail')}<br />
              - <em>{t('shifts.cal_del_note_label')}</em> {t('shifts.cal_del_note_body')}
            </div>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('shifts.cal_del_select_label')}</label>
              <select
                className="wd-select w-100"
                value={delegatedSecretaryId}
                onChange={(e) => setDelegatedSecretaryId(e.target.value)}
                required
              >
                <option value="">{t('shifts.cal_del_select_ph')} {userDeptCode} --</option>
                {employees
                  .filter((e) => e.department_code === userDeptCode)
                  .map((e) => (
                    <option key={e.employee_code} value={e.employee_code}>
                      {e.last_name} {e.first_name} ({e.employee_code}) - {e.role}
                    </option>
                  ))}
              </select>
            </Form.Group>

            <Form.Group className="mb-2">
              <label className="wd-label">{t('shifts.cal_del_notes_label')}</label>
              <input
                type="text"
                className="wd-input w-100"
                placeholder={t('shifts.cal_del_notes_ph')}
                value={delegationNotes}
                onChange={(e) => setDelegationNotes(e.target.value)}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer className="border-top py-2 d-flex justify-content-between">
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => setIsDelegateModalOpen(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={!delegatedSecretaryId || isSavingDelegate}
              className="btn btn-sm btn-primary rounded-pill px-3"
            >
              {isSavingDelegate ? t('common.saving') : t('shifts.cal_del_save_btn')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* ===================== MODAL DUYỆT GIỜ VƯỢT TRỰC LÂM SÀNG ===================== */}
      <Modal
        show={isPendingOverrunsModalOpen}
        onHide={() => setIsPendingOverrunsModalOpen(false)}
        centered
        size="lg"
      >
        <Modal.Header closeButton className="border-bottom py-2.5">
          <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
            <Clock size={18} className="text-warning" />
            <span>{t('shifts.cal_ovr_modal_title')} ({pendingOverrunsList.length} {t('shifts.cal_ovr_modal_pending_unit')})</span>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3">
          <p className="text-muted small mb-3">
            {t('shifts.cal_ovr_modal_desc')}
          </p>
          {pendingOverrunsList.length === 0 ? (
            <div className="alert alert-secondary text-center py-4 rounded-2">
              <Check size={24} className="text-success mb-2" />
              <div className="fw-semibold">{t('shifts.cal_ovr_empty_title')}</div>
              <div className="text-muted small">{t('shifts.cal_ovr_empty_sub')}</div>
            </div>
          ) : (
            <div className="table-responsive border rounded-2">
              <table className="table table-hover align-middle mb-0" style={{ fontSize: '12px' }}>
                <thead className="table-light">
                  <tr>
                    <th>{t('shifts.cal_ovr_col_staff')}</th>
                    <th>{t('shifts.cal_ovr_col_time')}</th>
                    <th>{t('shifts.cal_ovr_col_overrun')}</th>
                    <th>{t('shifts.cal_ovr_col_reason')}</th>
                    <th className="text-end">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingOverrunsList.map((item: any) => (
                    <tr key={item.id}>
                      <td>
                        <div className="fw-semibold text-dark">{item.staff_name}</div>
                        <span className="badge bg-light text-secondary border font-mono" style={{ fontSize: '10px' }}>
                          {item.staff_id} - {item.staff_role}
                        </span>
                      </td>
                      <td>
                        <div className="text-muted">{item.start_time?.slice(0, 10)}</div>
                        <div className="font-mono text-dark">
                          {item.start_time?.slice(11, 16)} - {item.end_time?.slice(11, 16)}
                        </div>
                      </td>
                      <td>
                        <span className="badge bg-warning-subtle text-warning-emphasis border border-warning font-mono" style={{ fontSize: '11px' }}>
                          +{item.overrun_minutes} {t('shifts.cal_overrun_min_unit')}
                        </span>
                      </td>
                      <td>
                        <div className="text-dark fw-medium">{item.overrun_reason || t('shifts.cal_ovr_default_item_reason')}</div>
                        {item.clinical_case_ref && (
                          <div className="text-muted font-mono" style={{ fontSize: '10.5px' }}>
                            {t('shifts.cal_ovr_case_ref_prefix')} <strong className="text-primary">{item.clinical_case_ref}</strong>
                          </div>
                        )}
                      </td>
                      <td className="text-end">
                        <div className="d-flex justify-content-end gap-1.5">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger py-0.5 px-2"
                            style={{ fontSize: '11px', borderRadius: '12px' }}
                            disabled={approvingShiftId === item.id}
                            onClick={() => handleApproveOverrun(item.id, 'REJECTED')}
                          >
                            {t('shifts.cal_ovr_reject_btn')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-success py-0.5 px-2.5 fw-semibold"
                            style={{ fontSize: '11px', borderRadius: '12px' }}
                            disabled={approvingShiftId === item.id}
                            onClick={() => handleApproveOverrun(item.id, 'APPROVED')}
                          >
                            {approvingShiftId === item.id ? t('shifts.cal_approving_btn') : t('shifts.cal_ovr_approve_btn')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal.Body>
        <Modal.Footer className="border-top py-2">
          <button
            type="button"
            className="btn btn-sm btn-secondary rounded-pill px-3"
            onClick={() => setIsPendingOverrunsModalOpen(false)}
          >
            {t('common.close')}
          </button>
        </Modal.Footer>
      </Modal>

      {/* ===================== SMART CLINICAL SURGE DISPATCH MODAL ===================== */}
      <SurgeDispatchModal
        show={isSurgeModalOpen}
        onHide={() => setIsSurgeModalOpen(false)}
        departmentCode={surgeTargetDept}
        departmentName={selectedStaff?.department_name}
        onSuccess={() => {
          refetchActiveSurges();
          queryClient.invalidateQueries({ queryKey: ['shifts'] });
        }}
      />

      {/* ===================== ROSTER & SURGE PLAYBOOK DYNAMIC CONFIG MODAL ===================== */}
      <Modal show={isRosterPolicyModalOpen} onHide={() => setIsRosterPolicyModalOpen(false)} size="xl" centered>
        <Modal.Header closeButton className="border-bottom py-2.5">
          <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
            <Sliders size={17} className="text-primary" />
            <span>{lang === 'vi' ? 'Cấu Hình Định Mức Nhân Lực Theo Khoa & Kịch Bản Tăng Cường' : 'Department Staffing & Surge Playbook Config'}</span>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3">
          <OperationalPolicyConfigPanel focusSection="rostering" />
        </Modal.Body>
      </Modal>
    </div>
  );
};

export default ShiftRostering;
