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
  ShieldAlert
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { shiftApi } from '../api/shiftApi';
import { surgeDispatchApi } from '../api/surgeDispatchApi';
import { employeeApi } from '../api/employeeApi';
import { departmentApi, Department } from '../api/departmentApi';
import { useAuthStore } from '../store/authStore';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles';
import { useTranslation } from '../i18n/useTranslation';
import { getClinicalTitlePrefix, formatClinicalName } from '../utils/clinicalTitle';
import { TheoryOfNextLoader } from '../components/common/TheoryOfNextLoader';
import { SurgeDispatchModal } from '../components/SurgeDispatchModal';
import { ActiveSurgeAlertBanner } from '../components/ActiveSurgeAlertBanner';
import { RosterStudioWorkspace } from '../components/RosterStudioWorkspace';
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
  staffDept?: string
): ShiftSegment[] {
  const segments: ShiftSegment[] = [];

  for (const s of shifts) {
    const startDate = (s.start_time || '').slice(0, 10);
    const endDate = (s.end_time || '').slice(0, 10);
    const cat = classifyShift(s);
    const roleAwareLabel = getRoleAwareShiftLabel(cat, s.role || staffRole, s.department_code || staffDept);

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
          displayTitle: `${roleAwareLabel} (Đến sáng mai)`,
          displayTime: `${s.start_time.slice(11, 16)} - ${s.end_time.slice(11, 16)}`,
          badgeNote: 'Tiếp tục sáng hôm sau'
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
          displayTitle: `${roleAwareLabel} (tiếp)`,
          displayTime: `00:00 - ${s.end_time.slice(11, 16)}`,
          badgeNote: 'Từ ca đêm hôm qua'
        });
      }
    }
  }

  return segments;
}

export const ShiftRostering: React.FC = () => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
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

  // Delegation Modal & Approval State
  const [isDelegateModalOpen, setIsDelegateModalOpen] = useState<boolean>(false);
  const [delegatedSecretaryId, setDelegatedSecretaryId] = useState<string>('');
  const [delegationNotes, setDelegationNotes] = useState<string>('');
  const [isSavingDelegate, setIsSavingDelegate] = useState<boolean>(false);
  const [isApprovingPending, setIsApprovingPending] = useState<boolean>(false);

  // 1. Staff selection: default to logged-in user or doctor EMP-DOC-001
  const defaultStaffId = user?.employee_code || 'EMP-DOC-001';
  const [selectedStaffId, setSelectedStaffId] = useState<string>(defaultStaffId);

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

  // Filter pending shifts waiting for department head approval
  const pendingShifts = useMemo(() => {
    return shifts.filter((s) => s.approval_status === 'PENDING_APPROVAL');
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

  // Selected Staff Details
  const selectedStaff = useMemo(() => {
    const found = employees.find((e: any) => e.employee_code === selectedStaffId);
    if (found) return found;
    return {
      employee_code: selectedStaffId,
      first_name: 'Văn B',
      last_name: 'Nguyễn',
      role: 'DEPARTMENT_HEAD',
      department_code: 'DEP-HSTC',
      specialty: 'Hồi Sức Cấp Cứu'
    };
  }, [employees, selectedStaffId]);

  const isHead = selectedStaff.role === 'DEPARTMENT_HEAD';
  const isDoctor = selectedStaff.role === 'DOCTOR' || isHead;
  const isNurse = selectedStaff.role === 'NURSE' || selectedStaff.role === 'CHIEF_NURSE';
  const staffTitle = isHead ? 'Trưởng Khoa' : isDoctor ? 'Bác Sĩ' : isNurse ? 'Điều Dưỡng' : selectedStaff.role;
  const resolvedStaffPrefix = getClinicalTitlePrefix(
    selectedStaff.role,
    (selectedStaff as any).highest_degree_level,
    (selectedStaff as any).clinical_title_prefix
  );
  const staffPrefix = resolvedStaffPrefix ? `${resolvedStaffPrefix} ` : '';
  const initials = `${(selectedStaff.last_name || '').slice(0, 1)}${(selectedStaff.first_name || '').slice(0, 1)}`.toUpperCase() || 'BS';

  const deptObj = serverDepartments.find((d) => d.department_code === selectedStaff.department_code);
  const deptName = deptObj?.name || selectedStaff.department_code || 'Khoa Khám Bệnh';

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
        return lang === 'en' ? `October ${y}` : `Tháng ${m} năm ${y}`;
      }
      return lang === 'en'
        ? `${first.monthNum}/${first.year} - ${last.monthNum}/${last.year}`
        : `Tháng ${first.monthNum} - Tháng ${last.monthNum} năm ${y}`;
    }
    return lang === 'en' ? `October ${y}` : `Tháng ${m} năm ${y}`;
  }, [activeDate, viewMode, currentWeekDays, lang]);

  // Filter personal shifts: strictly selectedStaffId + enabledCategories
  const personalShifts = useMemo(() => {
    return shifts.filter((s) => {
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
      const daySegments = getShiftSegmentsForDay(personalShifts, dStr, selectedStaff.role, selectedStaff.department_code);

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
  }, [activeDate, todayStr, personalShifts]);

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
      const dowVi = ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][d.getDay()];
      return {
        dateStr,
        date: d,
        dayNum: d.getDate(),
        monthNum: d.getMonth() + 1,
        dowVi,
        isToday,
        shifts: map[dateStr]
      };
    });
  }, [personalShifts, todayStr]);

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
    if (!window.confirm('Bạn có chắc chắn muốn xóa/hủy ca công tác này khỏi lịch?')) return;

    try {
      setIsDeleting(true);
      await shiftApi.delete(selectedShiftDetail.id);
      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      setSelectedShiftDetail(null);
    } catch (err: any) {
      alert('Không thể xóa ca trực: ' + (err.response?.data?.message || err.message));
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
      alert('Đã chỉ định Thư ký khoa lập lịch thành công!');
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Lỗi khi chỉ định thư ký khoa');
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
      alert('Đã phê duyệt toàn bộ ca trực của khoa thành công!');
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Lỗi khi phê duyệt ca trực');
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
      alert('Đã phê duyệt ca trực này thành công!');
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Lỗi khi phê duyệt ca trực');
    }
  };

  // Emergency Surge & Fill-Gap State
  const [isFillGapModalOpen, setIsFillGapModalOpen] = useState<boolean>(false);
  const [fillGapDept, setFillGapDept] = useState<string>(selectedStaff.department_code || 'DEP-HSTC');
  const [fillGapShiftType, setFillGapShiftType] = useState<string>('CA1');
  const [fillGapRole, setFillGapRole] = useState<string>('ALL');
  const [fillGapDate, setFillGapDate] = useState<string>(todayStr);
  const [fillGapReason, setFillGapReason] = useState<string>('Quá tải cấp cứu đột xuất lúc giao ca');
  const [isDispatching, setIsDispatching] = useState<boolean>(false);
  const [dispatchSuccessMsg, setDispatchSuccessMsg] = useState<string | null>(null);
  const [dispatchErrorMsg, setDispatchErrorMsg] = useState<string | null>(null);

  // Shift Overrun State (inside shift detail modal)
  const [isOverrunExpanded, setIsOverrunExpanded] = useState<boolean>(false);
  const [overrunMinutes, setOverrunMinutes] = useState<number>(60);
  const [overrunReason, setOverrunReason] = useState<string>('Cấp cứu người bệnh nặng kéo dài sau giờ trực');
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
      alert(err.response?.data?.message || err.message || 'Lỗi khi phê duyệt giờ vượt trực');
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
      setDispatchSuccessMsg(res.message || `Đã điều động khẩn cấp thành công cán bộ ${substituteCode}!`);
    } catch (err: any) {
      setDispatchErrorMsg(err.response?.data?.message || err.message || 'Không thể điều động nhân sự bù ca');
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
      setOverrunSuccessMsg(res.message || `Đã ghi nhận kéo dài ca thêm ${overrunMinutes} phút!`);
      if (res.data?.end_time) {
        setSelectedShiftDetail((prev) => (prev ? { ...prev, end_time: res.data.end_time, is_overrun: true, overrun_minutes: overrunMinutes, overrun_approval_status: res.data?.overrun_approval_status } : null));
      }
      if (res.data?.circadian_warning?.has_violation) {
        setCircadianWarningInfo(res.data.circadian_warning);
      }
    } catch (err: any) {
      setOverrunErrorMsg(err.response?.data?.message || err.message || 'Không thể ghi nhận kéo dài ca');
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
            title="Ẩn / Hiện menu chính"
            aria-label="Toggle sidebar"
          >
            <Menu size={20} />
          </button>

          <div className="gcal-brand">
            <div className="gcal-calendar-icon">
              <div className="gcal-cal-top" />
              <div className="gcal-cal-number">{todayDate.getDate()}</div>
            </div>
            <span className="gcal-brand-title">Lịch Công Tác</span>
          </div>

          <button
            type="button"
            className="gcal-today-btn"
            onClick={handleTodayClick}
          >
            Hôm nay
          </button>

          <div className="gcal-nav-group">
            <button
              type="button"
              className="gcal-icon-btn gcal-icon-btn-sm"
              onClick={handlePrev}
              title="Kỳ trước"
              aria-label="Previous"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              className="gcal-icon-btn gcal-icon-btn-sm"
              onClick={handleNext}
              title="Kỳ tiếp"
              aria-label="Next"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          <h1 className="gcal-date-title mb-0">{activeViewTitle}</h1>
        </div>

        {/* Right: Staff Switcher Dropdown, View Mode Segmented Switcher, Clock-in Link */}
        <div className="gcal-topbar-right">
          {/* Staff Switcher Dropdown */}
          <select
            aria-label="Chọn cán bộ y tế"
            value={selectedStaffId}
            onChange={(e) => setSelectedStaffId(e.target.value)}
            className="gcal-select"
            style={{ maxWidth: '240px' }}
          >
            <optgroup label="Bác Sĩ & Trưởng Khoa">
              {employees
                .filter((e) => e.role === 'DOCTOR' || e.role === 'DEPARTMENT_HEAD')
                .map((emp) => (
                  <option key={emp.employee_code} value={emp.employee_code}>
                    {formatClinicalName(`${emp.last_name} ${emp.first_name}`, {
                      prefix: (emp as any).clinical_title_prefix,
                      role: emp.role,
                      degreeLevel: (emp as any).highest_degree_level
                    })}{' '}
                    ({emp.employee_code})
                  </option>
                ))}
            </optgroup>
            <optgroup label="Điều Dưỡng Viên">
              {employees
                .filter((e) => e.role === 'NURSE' || e.role === 'CHIEF_NURSE')
                .map((emp) => (
                  <option key={emp.employee_code} value={emp.employee_code}>
                    {formatClinicalName(`${emp.last_name} ${emp.first_name}`, {
                      prefix: (emp as any).clinical_title_prefix,
                      role: emp.role,
                      degreeLevel: (emp as any).highest_degree_level
                    })}{' '}
                    ({emp.employee_code})
                  </option>
                ))}
            </optgroup>
            <optgroup label="Cán Bộ Y Tế Khác">
              {employees
                .filter((e) => e.role !== 'DOCTOR' && e.role !== 'DEPARTMENT_HEAD' && e.role !== 'NURSE' && e.role !== 'CHIEF_NURSE')
                .map((emp) => (
                  <option key={emp.employee_code} value={emp.employee_code}>
                    {formatClinicalName(`${emp.last_name} ${emp.first_name}`, {
                      prefix: (emp as any).clinical_title_prefix,
                      role: emp.role,
                      degreeLevel: (emp as any).highest_degree_level
                    })}{' '}
                    ({emp.employee_code})
                  </option>
                ))}
            </optgroup>
          </select>

          {/* View Mode Segmented Switcher */}
          <div className="gcal-view-switch">
            <button
              type="button"
              className={`gcal-view-btn ${viewMode === 'WEEK' ? 'active' : ''}`}
              onClick={() => setViewMode('WEEK')}
            >
              Tuần
            </button>
            <button
              type="button"
              className={`gcal-view-btn ${viewMode === 'MONTH' ? 'active' : ''}`}
              onClick={() => setViewMode('MONTH')}
            >
              Tháng
            </button>
            <button
              type="button"
              className={`gcal-view-btn ${viewMode === 'AGENDA' ? 'active' : ''}`}
              onClick={() => setViewMode('AGENDA')}
            >
              Lịch biểu
            </button>
          </div>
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
                  title={isHrOperations ? 'Mở tab Tạo Ca & Xếp Kíp trong HR' : 'Thêm ca làm việc hoặc trực'}
                >
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center text-white"
                    style={{ width: '28px', height: '28px', backgroundColor: '#1a73e8' }}
                  >
                    <Plus size={18} strokeWidth={2.8} />
                  </div>
                  <span>{isWardSecretary ? 'Thư Ký Lập Ca' : 'Tạo Ca'}</span>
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
                  title="Chỉ định nhân viên / điều dưỡng làm thư ký lập lịch cho khoa"
                >
                  <Users size={15} />
                  <span>Chỉ Định Thư Ký Khoa</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-danger text-white d-flex align-items-center justify-content-center gap-2 py-2 px-3 rounded-pill shadow-xs"
                onClick={() => setIsSurgeModalOpen(true)}
                style={{ fontSize: '12.5px', fontWeight: 600 }}
                title="Hệ Thống Điều Động Tăng Cường & Bù Đắp Nhân Lực (QĐ 1895 & QĐ 73/2011)"
              >
                <ShieldAlert size={15} className="text-warning" />
                <span>Điều Động Tăng Cường</span>
              </button>
            </div>
          )}

          {activeDelegate && (
            <div className="p-2 mb-2 rounded border bg-light text-muted" style={{ fontSize: '11px' }}>
              <div className="fw-bold text-dark d-flex align-items-center gap-1 mb-0.5">
                <ShieldCheck size={12} className="text-primary" />
                <span>Thư ký khoa {userDeptCode}:</span>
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
                  ? `October ${miniCalMonth.getFullYear()}`
                  : `Tháng ${miniCalMonth.getMonth() + 1} năm ${miniCalMonth.getFullYear()}`}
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
                  title="Tháng trước"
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
                  title="Tháng sau"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="gcal-mini-cal-grid">
              {['H', 'B', 'T', 'N', 'S', 'B', 'C'].map((dow, idx) => (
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
              <span>Lịch Của Tôi</span>
              <span className="badge bg-light text-muted border font-mono" style={{ fontSize: '10px' }}>
                {personalShifts.length} ca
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
                        {getRoleAwareShiftLabel(catKey, selectedStaff.role, selectedStaff.department_code)}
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
            <div className="fw-bold text-dark mb-1">Thống Kê Tuần Này</div>
            <div className="d-flex justify-content-between text-muted mb-0.5">
              <span>Tổng ca phân bổ:</span>
              <strong className="text-dark font-mono">{personalWeekShifts.length} ca</strong>
            </div>
            <div className="d-flex justify-content-between text-muted mb-0.5">
              <span>Tổng giờ làm việc:</span>
              <strong className="text-dark font-mono">{weeklyHoursCount} giờ</strong>
            </div>
            <div className="d-flex justify-content-between text-muted">
              <span>Ca trực đêm:</span>
              <strong className="text-purple font-mono">{nightShiftsCount} ca</strong>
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
                  Có <strong>{pendingOverrunsList.length}</strong> ca vượt trực cấp cứu (&gt; 30 phút) đang chờ Trưởng khoa xác nhận chi trả chế độ.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-warning text-dark fw-semibold px-3 py-1 rounded-pill d-inline-flex align-items-center gap-1 shadow-xs"
                style={{ fontSize: '12px' }}
                onClick={() => setIsPendingOverrunsModalOpen(true)}
              >
                <Clock size={13} />
                Duyệt Giờ Vượt Trực ({pendingOverrunsList.length})
              </button>
            </div>
          )}

          {/* Ward Approval Banner for Department Head / Leadership */}
          {pendingShifts.length > 0 && (isDeptHead || isHR) && (
            <div className="alert alert-warning py-2 px-3 mx-3 mt-2 mb-1 d-flex align-items-center justify-content-between rounded-2 shadow-xs z-3 position-relative">
              <div className="d-flex align-items-center gap-2">
                <AlertTriangle size={16} className="text-warning flex-shrink-0" />
                <span style={{ fontSize: '13px' }}>
                  Khoa có <strong>{pendingShifts.length}</strong> ca trực do Thư ký lập đang chờ Trưởng khoa phê duyệt.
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
                <span>{isApprovingPending ? 'Đang duyệt...' : 'Phê Duyệt Toàn Bộ'}</span>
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
                      const daySegments = getShiftSegmentsForDay(personalShifts, col.dateStr, selectedStaff.role, selectedStaff.department_code);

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
                                  <span className="badge bg-warning text-dark px-1 py-0 ms-auto" style={{ fontSize: '8px', fontWeight: 700 }}>Chờ duyệt</span>
                                )}
                                  {shift.approval_status === 'PENDING_APPROVAL' && (
                                    <span className="badge bg-warning text-dark px-1 py-0 ms-auto" style={{ fontSize: '9px', fontWeight: 700 }}>
                                      Chờ duyệt
                                    </span>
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
                                    <span>Giao ca bắt buộc</span>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {/* NOTE: If no shifts on this day, grid slot remains completely empty and clean. 
                              0 cards saying "Nghỉ Ngơi", matching authentic Google Calendar behavior! */}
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
                  : ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật']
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
                        <div className="d-flex flex-column gap-1 flex-grow-1 overflow-hidden">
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
                                  <span className="d-inline-flex align-items-center gap-0.5">
                                    <ArrowRight size={10} />
                                    <span>{shift.end_time.slice(11, 16)}</span>
                                  </span>
                                ) : (
                                  <span>{shift.start_time.slice(11, 16)}</span>
                                )}
                                <span className="text-truncate">{segment.displayTitle}</span>
                                {shift.approval_status === 'PENDING_APPROVAL' && (
                                  <span className="badge bg-warning text-dark px-1 py-0 ms-auto" style={{ fontSize: '8px', fontWeight: 700 }}>Chờ duyệt</span>
                                )}
                              </div>
                            );
                          })}
                          {cell.segments.length > 3 && (
                            <div className="text-muted fw-bold px-1" style={{ fontSize: '10px' }}>
                              +{cell.segments.length - 3} mục khác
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
                          {group.dowVi}
                        </div>
                        <div className="text-muted" style={{ fontSize: '11px' }}>
                          Tháng {group.monthNum}
                        </div>
                        {group.isToday && (
                          <span className="badge bg-primary-subtle text-primary mt-1" style={{ fontSize: '9px' }}>
                            Hôm nay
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
                                  <span>{getRoleAwareShiftLabel(cat, shift.role || selectedStaff.role, shift.department_code || selectedStaff.department_code)}</span>
                                  <span className="badge bg-light text-dark border font-mono d-inline-flex align-items-center gap-1" style={{ fontSize: '11px' }}>
                                    <span>{shift.start_time.slice(11, 16)} - {shift.end_time.slice(11, 16)}</span>
                                    {isOvernight && (
                                      <span className="d-inline-flex align-items-center gap-0.5 text-muted">
                                        (<ArrowRight size={10} /> Hôm sau)
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <div className="text-muted small mt-0.5">
                                  {deptName} | Phân bổ: {staffPrefix}{selectedStaff.last_name} {selectedStaff.first_name}
                                </div>
                              </div>
                            </div>

                            <div className="d-flex align-items-center gap-2">
                              {shift.requires_handover && (
                                <span className="badge bg-success-subtle text-success border border-success-subtle small d-inline-flex align-items-center gap-1">
                                  <Check size={11} />
                                  <span>Sổ giao ca</span>
                                </span>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary px-2.5 py-1"
                                style={{ fontSize: '12px' }}
                              >
                                Chi Tiết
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
                  <div>Không có lịch công tác nào phù hợp với bộ lọc hiện tại.</div>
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
                  <span>{getRoleAwareShiftLabel(cat, selectedShiftDetail.role || selectedStaff.role, selectedShiftDetail.department_code || selectedStaff.department_code)}</span>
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
                            <span>{selectedShiftDetail.end_time.slice(0, 10)} (Qua đêm)</span>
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
                          {t('shifts.view_profile', 'Xem thông tin')}
                        </button>
                      </div>
                      <div className="text-muted" style={{ fontSize: '12px' }}>
                        {staffTitle} | Mã: <span className="font-mono">{selectedShiftDetail.staff_id}</span>
                      </div>
                    </div>
                  </div>

                  {/* Department Row */}
                  <div className="d-flex align-items-start gap-3">
                    <Building2 size={18} className="text-secondary mt-0.5" />
                    <div>
                      <div className="fw-semibold text-dark">{deptName}</div>
                      <div className="text-muted" style={{ fontSize: '12px' }}>
                        Khoa phòng lâm sàng được phân bổ
                      </div>
                    </div>
                  </div>

                  {/* Handover Policy Row */}
                  <div className="d-flex align-items-start gap-3">
                    <FileText size={18} className="text-secondary mt-0.5" />
                    <div>
                      <div className="fw-semibold text-dark">
                        {selectedShiftDetail.requires_handover
                          ? 'Bắt buộc ký sổ bàn giao ca trực'
                          : 'Không yêu cầu ký sổ giao ca'}
                      </div>
                      <div className="text-muted" style={{ fontSize: '12px' }}>
                        Quy chế an toàn người bệnh & hồ sơ bệnh án
                      </div>
                    </div>
                  </div>

                  {/* Colleagues in same shift team (Strictly same department - "chỉ thấy cùng khoa") */}
                  <div className="border-top pt-3 mt-1">
                    <div className="d-flex align-items-center justify-content-between mb-2">
                      <div className="d-flex align-items-center gap-2">
                        <Users size={16} className="text-secondary" />
                        <span className="fw-semibold text-dark" style={{ fontSize: '13px' }}>
                          {t('shifts.colleagues_title', 'Đồng Nghiệp Trong Kíp Trực (Cùng Khoa)')}
                        </span>
                      </div>
                      <span className="badge bg-light text-secondary border font-mono" style={{ fontSize: '11px' }}>
                        {teamColleagues.length} {t('shifts.colleagues_count', 'cán bộ cùng khoa')}
                      </span>
                    </div>

                    {teamColleagues.length === 0 ? (
                      <div className="p-2.5 rounded-2 text-muted fst-italic border bg-light text-center" style={{ fontSize: '12px' }}>
                        {t('shifts.no_colleagues', 'Chưa có cán bộ cùng khoa khác trong kíp trực này.')}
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
                            (emp as any)?.clinical_title_prefix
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
                            ? 'Trưởng Khoa'
                            : colRole === 'DOCTOR'
                            ? 'Bác Sĩ'
                            : colRole === 'NURSE'
                            ? 'Điều Dưỡng'
                            : colRole === 'TECHNICIAN'
                            ? 'Kỹ Thuật Viên'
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
                          {t('shifts.overrun_title', 'Kéo Dài Ca / Quá Tải Cấp Cứu (Overrun)')}
                        </span>
                        {selectedShiftDetail?.is_overrun && (
                          <span className="badge bg-warning text-dark font-mono" style={{ fontSize: '11px' }}>
                            +{selectedShiftDetail.overrun_minutes}m ({selectedShiftDetail.overrun_approval_status === 'APPROVED' ? 'Đã duyệt' : selectedShiftDetail.overrun_approval_status === 'AUTO_APPROVED' ? 'Tự động duyệt' : 'Chờ duyệt'})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-warning py-0.5 px-2 fw-medium text-dark"
                        style={{ fontSize: '11px', borderRadius: '12px' }}
                        onClick={() => setIsOverrunExpanded((prev) => !prev)}
                      >
                        {isOverrunExpanded ? 'Thu gọn' : '+ Kéo dài ca'}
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
                              + Kích Hoạt Tìm Người Trực Thay (Fill-Gap)
                            </button>
                          </div>
                        )}

                        <div className="mb-2">
                          <div className="d-flex justify-content-between align-items-center mb-1">
                            <label className="form-label text-muted small mb-0">
                              {t('shifts.overrun_minutes_label', 'Thời gian kéo dài thêm (phút):')}
                            </label>
                            <span
                              className={`badge ${overrunMinutes <= 30 ? 'bg-success-subtle text-success border border-success' : 'bg-warning-subtle text-warning-emphasis border border-warning'}`}
                              style={{ fontSize: '10.5px' }}
                            >
                              {overrunMinutes <= 30
                                ? t('shifts.overrun_auto_approved', 'Tự động phê duyệt (<= 30 phút)')
                                : t('shifts.overrun_pending', 'Chờ Trưởng khoa duyệt (> 30 phút)')}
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
                                +{m} phút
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
                            {t('shifts.overrun_reason_label', 'Lý do chuyên môn lâm sàng:')}
                          </label>
                          <div className="d-flex gap-1 mb-1.5 flex-wrap">
                            {[
                              { key: 'CPR', label: 'CPR Ngừng Tuần Hoàn', full: 'Cấp cứu CPR / Ngừng tuần hoàn hô hấp' },
                              { key: 'SURGERY', label: 'Phẫu Thuật Kéo Dài', full: 'Phẫu thuật cấp cứu kéo dài ngoài giờ' },
                              { key: 'CRITICAL', label: 'Bệnh Nhân Nguy Kịch', full: 'Bệnh nhân nặng nguy kịch đột xuất' },
                              { key: 'SBAR', label: 'Bàn Giao SBAR', full: 'Bàn giao buồng bệnh Bedside SBAR cho ca sau' },
                              { key: 'MASS', label: 'Cấp Cứu Thảm Họa', full: 'Cấp cứu thảm họa / Tai nạn liên hoàn' }
                            ].map((r) => (
                              <button
                                key={r.key}
                                type="button"
                                className={`btn btn-xs ${overrunReason.includes(r.label) || overrunReason.includes(r.key) ? 'btn-secondary text-white' : 'btn-outline-secondary'} py-0.5 px-1.5`}
                                style={{ fontSize: '10.5px' }}
                                onClick={() => setOverrunReason(r.full)}
                              >
                                {r.label}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            value={overrunReason}
                            onChange={(e) => setOverrunReason(e.target.value)}
                            placeholder="Nhập chi tiết diễn biến cấp cứu..."
                            style={{ fontSize: '12px' }}
                          />
                        </div>

                        <div className="mb-2">
                          <label className="form-label text-muted small mb-1">
                            {t('shifts.overrun_case_ref_label', 'Mã Bệnh Án / Phiếu Mổ (Đối chiếu BHYT):')}
                          </label>
                          <input
                            type="text"
                            className="form-control form-control-sm font-mono"
                            value={overrunCaseRef}
                            onChange={(e) => setOverrunCaseRef(e.target.value)}
                            placeholder={t('shifts.overrun_case_ref_placeholder', 'VD: BA-2026-0812 hoặc PT-ICU-04')}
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
                            {isSubmittingOverrun ? 'Đang lưu...' : 'Xác Nhận Kéo Dài Ca'}
                          </button>
                        </div>
                      </div>
                    )}
                    {selectedShiftDetail && selectedShiftDetail.approval_status === 'PENDING_APPROVAL' && (
                      <div className="alert alert-warning py-2 px-2.5 mt-3 mb-0 rounded-2 d-flex align-items-center justify-content-between" style={{ fontSize: '12px' }}>
                        <div className="d-flex align-items-center gap-1.5">
                          <AlertTriangle size={14} className="text-warning flex-shrink-0" />
                          <span>Ca trực do Thư ký khoa lập, đang chờ Trưởng khoa phê duyệt.</span>
                        </div>
                        {(isDeptHead || isHR) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-success rounded-pill px-2.5 py-0.5 fw-semibold d-inline-flex align-items-center gap-1"
                            style={{ fontSize: '11px' }}
                            onClick={() => selectedShiftDetail && handleApproveSingleShift(selectedShiftDetail.id)}
                          >
                            <Check size={12} />
                            <span>Phê Duyệt Ngay</span>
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
                    <span>{isDeleting ? 'Đang xóa...' : 'Hủy Ca Này'}</span>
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
                      Chấm Công
                    </Link>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-primary text-white px-3"
                    onClick={() => setSelectedShiftDetail(null)}
                  >
                    Đóng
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
            ? 'Trưởng Khoa'
            : isDoctor
            ? 'Bác Sĩ'
            : isNurse
            ? 'Điều Dưỡng'
            : isTech
            ? 'Kỹ Thuật Viên'
            : role || 'Cán Bộ Y Tế';
          const clinicalTitle = inspectedEmployee.specialty
            ? inspectedEmployee.specialty
            : titleLabel;
          const resolvedInspectedPfx = getClinicalTitlePrefix(
            role,
            (inspectedEmployee as any)?.highest_degree_level,
            (inspectedEmployee as any)?.clinical_title_prefix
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
                        <span className="text-muted fst-italic" style={{ fontSize: '12px' }}>Chưa cập nhật</span>
                      )}
                    </div>
                  </div>

                  {/* 4. Điện thoại */}
                  <div className="p-2.5 rounded-2 border bg-white">
                    <div className="d-flex align-items-center gap-1.5 text-muted fw-semibold mb-1" style={{ fontSize: '11.5px' }}>
                      <Phone size={13} className="text-secondary" />
                      <span>{t('shifts.profile_phone', 'Điện Thoại')}</span>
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
                        <span className="text-muted fst-italic" style={{ fontSize: '12px' }}>Chưa cập nhật</span>
                      )}
                    </div>
                    {selectedShiftDetail && selectedShiftDetail.approval_status === 'PENDING_APPROVAL' && (
                      <div className="alert alert-warning py-2 px-2.5 mt-3 mb-0 rounded-2 d-flex align-items-center justify-content-between" style={{ fontSize: '12px' }}>
                        <div className="d-flex align-items-center gap-1.5">
                          <AlertTriangle size={14} className="text-warning flex-shrink-0" />
                          <span>Ca trực do Thư ký khoa lập, đang chờ Trưởng khoa phê duyệt.</span>
                        </div>
                        {(isDeptHead || isHR) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-success rounded-pill px-2.5 py-0.5 fw-semibold d-inline-flex align-items-center gap-1"
                            style={{ fontSize: '11px' }}
                            onClick={() => selectedShiftDetail && handleApproveSingleShift(selectedShiftDetail.id)}
                          >
                            <Check size={12} />
                            <span>Phê Duyệt Ngay</span>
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
                  {t('common.close', 'Đóng')}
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
                  ? 'Phân Bổ Lịch Trực Khoa (Tài Khoản Thư Ký - Chờ Trưởng Khoa Phê Duyệt)'
                  : isDeptHead
                  ? 'Phân Bổ Lịch Làm Việc & Ca Trực (Trưởng Khoa Lâm Sàng)'
                  : t('shifts.modal_assign_title', 'Phân Bổ Lịch Làm Việc & Ca Trực')}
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
            <span>{t('shifts.fillgap_title', 'Điều Động Khẩn Cấp & Bù Ca Quá Tải (Surge Cover & Fill-Gap)')}</span>
          </Modal.Title>
        </Modal.Header>

        <Modal.Body className="p-3">
          {/* Clinical Context Description */}
          <div className="p-2.5 rounded-2 bg-light border mb-3 text-secondary" style={{ fontSize: '12.5px' }}>
            Hệ thống hỗ trợ Trưởng khoa & Ban Giám đốc phát hiện và điều động nhân sự dự bị tức thời khi khoa lâm sàng rơi vào tình trạng quá tải bệnh nhân khẩn cấp hoặc thiếu vắng ca đột xuất.
          </div>

          {/* Filter controls */}
          <div className="row g-2 mb-3 p-2.5 border rounded-2 bg-white">
            <div className="col-md-3">
              <label className="form-label text-muted small mb-1 fw-semibold">{t('shifts.dept_filter', 'Khoa phòng')}</label>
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
              <label className="form-label text-muted small mb-1 fw-semibold">{t('shifts.modal_date', 'Ngày điều động')}</label>
              <input
                type="date"
                className="form-control form-control-sm"
                value={fillGapDate}
                onChange={(e) => setFillGapDate(e.target.value)}
                style={{ fontSize: '12px' }}
              />
            </div>

            <div className="col-md-3">
              <label className="form-label text-muted small mb-1 fw-semibold">{t('shifts.modal_type_label', 'Ca cần bù')}</label>
              <select
                className="form-select form-select-sm"
                value={fillGapShiftType}
                onChange={(e) => setFillGapShiftType(e.target.value)}
                style={{ fontSize: '12px' }}
              >
                <option value="CA1">Ca 1: Sáng (07:00 - 14:00)</option>
                <option value="CA2">Ca 2: Chiều (14:00 - 21:00)</option>
                <option value="CA3">Ca 3: Trực Đêm (21:00 - 07:00)</option>
                <option value="OFFICE">Hành Chính (07:30 - 16:30)</option>
              </select>
            </div>

            <div className="col-md-3">
              <label className="form-label text-muted small mb-1 fw-semibold">Chức danh yêu cầu</label>
              <select
                className="form-select form-select-sm"
                value={fillGapRole}
                onChange={(e) => setFillGapRole(e.target.value)}
                style={{ fontSize: '12px' }}
              >
                <option value="ALL">Tất cả chức danh</option>
                <option value="DOCTOR">Bác sĩ (Doctor)</option>
                <option value="NURSE">Điều dưỡng (Nurse)</option>
                <option value="TECHNICIAN">Kỹ thuật viên (Technician)</option>
              </select>
            </div>

            <div className="col-12 mt-2">
              <label className="form-label text-muted small mb-1 fw-semibold">Lý do điều động / Tình trạng quá tải</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={fillGapReason}
                onChange={(e) => setFillGapReason(e.target.value)}
                placeholder="Quá tải cấp cứu đột xuất lúc giao ca / Cần tăng cường nhân lực khẩn cấp"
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
              Danh Sách Nhân Sự Khả Dụng (Xếp Hạng Phù Hợp & Cân Bằng Tải)
            </span>
            {isCandidatesLoading && (
              <span className="text-muted small fst-italic">Đang phân tích dữ liệu...</span>
            )}
          </div>

          {fillGapCandidatesData?.candidates?.length === 0 ? (
            <div className="p-4 text-center border rounded-2 bg-light text-muted" style={{ fontSize: '13px' }}>
              Không tìm thấy nhân sự khả dụng cho tiêu chí đã chọn hoặc tất cả nhân sự đang có ca trùng / nghỉ phép.
            </div>
          ) : (
            <div className="d-flex flex-column gap-2" style={{ maxHeight: '360px', overflowY: 'auto' }}>
              {fillGapCandidatesData?.candidates?.map((candidate) => {
                const isDoc = candidate.role === 'DOCTOR' || candidate.role === 'DEPARTMENT_HEAD';
                const isNur = candidate.role === 'NURSE';
                const pfx = isDoc ? 'BS. ' : isNur ? 'ĐD. ' : '';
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
                            {pfx}{candidate.last_name} {candidate.first_name}
                          </span>
                          <span className="badge bg-light text-secondary border font-mono" style={{ fontSize: '11px' }}>
                            {candidate.employee_code}
                          </span>
                          {/* Suitability Tier Badge */}
                          {isPrimaryTier && (
                            <span className="badge bg-success text-white" style={{ fontSize: '10.5px' }}>
                              Trực Dự Bị (Ưu Tiên Số 1)
                            </span>
                          )}
                          {candidate.suitability_tier === 'BACKUP_AVAILABLE' && (
                            <span className="badge bg-primary text-white" style={{ fontSize: '10.5px' }}>
                              Sẵn Sàng Hỗ Trợ
                            </span>
                          )}
                          {isWarningTier && (
                            <span className="badge bg-warning text-dark border border-warning" style={{ fontSize: '10.5px' }}>
                              Cảnh Báo Nghỉ &lt; 12h
                            </span>
                          )}
                        </div>

                        {/* Metrics Row: Role, CCHN, Rest Hours, Monthly Hours */}
                        <div className="d-flex flex-wrap align-items-center gap-2 mt-1" style={{ fontSize: '11.5px' }}>
                          <span className="text-secondary fw-medium">
                            {candidate.role === 'DEPARTMENT_HEAD'
                              ? 'Trưởng Khoa'
                              : candidate.role === 'DOCTOR'
                              ? 'Bác Sĩ'
                              : candidate.role === 'NURSE'
                              ? 'Điều Dưỡng'
                              : candidate.role}
                          </span>
                          |
                          {/* CCHN Badge */}
                          {candidate.license_status === 'VERIFIED' ? (
                            <span className="text-success d-inline-flex align-items-center gap-0.5">
                              <ShieldCheck size={12} />
                              CCHN Hợp Lệ
                            </span>
                          ) : (
                            <span className="text-warning d-inline-flex align-items-center gap-0.5">
                              <AlertTriangle size={12} />
                              CCHN Chưa Xác Thực
                            </span>
                          )}
                          |
                          <span className="text-muted">
                            Nghỉ từ ca trước: <strong className="text-dark font-mono">{candidate.rest_hours_before ? `${candidate.rest_hours_before}h` : 'Nghỉ đủ'}</strong>
                          </span>
                          |
                          <span className="text-muted">
                            Đã trực tháng này: <strong className="text-dark font-mono">{candidate.monthly_duty_hours}h</strong>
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
                      <span>{isDispatching ? 'Đang điều động...' : 'Điều Động Ngay'}</span>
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
            Làm Mới Danh Sách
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
            Đóng
          </button>
        </Modal.Footer>
      </Modal>

      {/* ===================== DELEGATE WARD SECRETARY MODAL ===================== */}
      <Modal show={isDelegateModalOpen} onHide={() => setIsDelegateModalOpen(false)} centered>
        <Form onSubmit={handleSaveDelegation}>
          <Modal.Header closeButton className="border-bottom py-2.5">
            <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
              <Users size={18} className="text-primary" />
              <span>Phân Quyền Thư Ký Lập Lịch Khoa ({userDeptCode})</span>
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-3.5">
            <div className="mb-3 p-2.5 rounded-2 bg-light border text-muted" style={{ fontSize: '12px', lineHeight: 1.5 }}>
              <div className="fw-bold text-dark mb-1">Quy định phân quyền & kiểm duyệt:</div>
              - Trưởng khoa chỉ định 1 cán bộ y tế (điều dưỡng, y tá hoặc nhân viên hành chính) làm <strong>Thư ký khoa</strong>.<br />
              - Thư ký khoa đăng nhập bằng tài khoản của mình để nhập lịch trực (trạng thái: <em>Chờ duyệt</em>).<br />
              - Sau khi thư ký nhập xong, Trưởng khoa sẽ đối chiếu và bấm <strong>Phê Duyệt</strong> bằng tài khoản của Trưởng khoa.<br />
              - <em>Ghi chú:</em> Đối với bệnh viện ít nhân sự, Trưởng khoa tự lập lịch thì ca trực sẽ được duyệt ngay.
            </div>

            <Form.Group className="mb-3">
              <label className="wd-label">Chọn Cán Bộ Làm Thư Ký Khoa</label>
              <select
                className="wd-select w-100"
                value={delegatedSecretaryId}
                onChange={(e) => setDelegatedSecretaryId(e.target.value)}
                required
              >
                <option value="">-- Chọn cán bộ thuộc khoa {userDeptCode} --</option>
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
              <label className="wd-label">Ghi Chú Phân Công</label>
              <input
                type="text"
                className="wd-input w-100"
                placeholder="VD: Ủy quyền thư ký lập lịch trực tháng 11/2026"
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
              Hủy
            </button>
            <button
              type="submit"
              disabled={!delegatedSecretaryId || isSavingDelegate}
              className="btn btn-sm btn-primary rounded-pill px-3"
            >
              {isSavingDelegate ? 'Đang lưu...' : 'Lưu Chỉ Định Thư Ký'}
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
            <span>Duyệt Giờ Vượt Trực Lâm Sàng ({pendingOverrunsList.length} ca chờ duyệt)</span>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3">
          <p className="text-muted small mb-3">
            Theo Quy chế Bệnh viện (QĐ 1895) và QĐ 73/2011/QĐ-TTg, các ca vượt trực trên 30 phút vì cấp cứu/phẫu thuật kéo dài cần được Trưởng khoa hoặc Lãnh đạo viện phê duyệt để hạch toán phụ cấp và làm thêm giờ.
          </p>
          {pendingOverrunsList.length === 0 ? (
            <div className="alert alert-secondary text-center py-4 rounded-2">
              <Check size={24} className="text-success mb-2" />
              <div className="fw-semibold">Không có ca vượt trực nào đang chờ duyệt.</div>
              <div className="text-muted small">Mọi ca vượt trực của khoa đã được xử lý hoàn tất.</div>
            </div>
          ) : (
            <div className="table-responsive border rounded-2">
              <table className="table table-hover align-middle mb-0" style={{ fontSize: '12px' }}>
                <thead className="table-light">
                  <tr>
                    <th>Cán bộ y tế</th>
                    <th>Thời gian ca</th>
                    <th>Vượt trực</th>
                    <th>Lý do & Mã BA</th>
                    <th className="text-end">Thao tác</th>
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
                          +{item.overrun_minutes} phút
                        </span>
                      </td>
                      <td>
                        <div className="text-dark fw-medium">{item.overrun_reason || 'Cấp cứu ngoài giờ'}</div>
                        {item.clinical_case_ref && (
                          <div className="text-muted font-mono" style={{ fontSize: '10.5px' }}>
                            Mã BA: <strong className="text-primary">{item.clinical_case_ref}</strong>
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
                            Từ chối
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-success py-0.5 px-2.5 fw-semibold"
                            style={{ fontSize: '11px', borderRadius: '12px' }}
                            disabled={approvingShiftId === item.id}
                            onClick={() => handleApproveOverrun(item.id, 'APPROVED')}
                          >
                            {approvingShiftId === item.id ? 'Đang duyệt...' : 'Duyệt Giờ'}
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
            Đóng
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
    </div>
  );
};

export default ShiftRostering;
