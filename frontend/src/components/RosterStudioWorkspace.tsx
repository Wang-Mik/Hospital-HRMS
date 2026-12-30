import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Form, Alert } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import {
  Clock,
  Building2,
  User,
  Check,
  Users,
  RotateCw,
  CalendarDays,
  Calendar,
  AlertTriangle
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { shiftApi } from '../api/shiftApi';
import { employeeApi } from '../api/employeeApi';
import { departmentApi, Department } from '../api/departmentApi';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/useTranslation';
import { getClinicalTitlePrefix } from '../utils/clinicalTitle';
import { DeliberateRosterReviewTab } from './DeliberateRosterReviewTab';
import { ScenarioBenchmarkLab } from './ScenarioBenchmarkLab';
import {
  useRosterDraftStorage,
  PolicyConstraintsDraft
} from '../hooks/useRosterDraftStorage';
import {
  ShiftCategoryKey,
  SHIFT_CATEGORIES,
  getRoleAwareShiftLabel,
  formatDateYMD,
  parseDateYMD,
  offsetDateString,
  countMatchingDays
} from '../constants/shiftCategories';

const DEPT_ROTATE_PRESETS: Record<
  string,
  {
    model: '3CA_4KIP' | '2CA_3KIP' | 'HYBRID_OFFICE_NIGHT';
    min_doctors: number;
    min_nurses: number;
    min_technicians: number;
    night_slot_mode?: 'NIGHT_21_07' | 'NIGHT_1630_0730';
    weekend_24h?: boolean;
  }
> = {
  'DEP-CDHA': {
    model: 'HYBRID_OFFICE_NIGHT',
    min_doctors: 0,
    min_nurses: 0,
    min_technicians: 1,
    night_slot_mode: 'NIGHT_1630_0730',
    weekend_24h: true
  },
  'DEP-NOI': {
    model: 'HYBRID_OFFICE_NIGHT',
    min_doctors: 1,
    min_nurses: 2,
    min_technicians: 0,
    night_slot_mode: 'NIGHT_1630_0730',
    weekend_24h: true
  },
  'DEP-NGOAI': {
    model: 'HYBRID_OFFICE_NIGHT',
    min_doctors: 1,
    min_nurses: 2,
    min_technicians: 0,
    night_slot_mode: 'NIGHT_1630_0730',
    weekend_24h: true
  },
  'DEP-SANNHI': {
    model: 'HYBRID_OFFICE_NIGHT',
    min_doctors: 1,
    min_nurses: 2,
    min_technicians: 0,
    night_slot_mode: 'NIGHT_1630_0730',
    weekend_24h: true
  },
  'DEP-KHB': {
    model: 'HYBRID_OFFICE_NIGHT',
    min_doctors: 1,
    min_nurses: 1,
    min_technicians: 0,
    night_slot_mode: 'NIGHT_21_07',
    weekend_24h: false
  },
  'DEP-HSTC': { model: '3CA_4KIP', min_doctors: 1, min_nurses: 2, min_technicians: 0 },
  'DEP-CC-HSTC': { model: '3CA_4KIP', min_doctors: 1, min_nurses: 2, min_technicians: 0 },
  'DEP-EMERG': { model: '3CA_4KIP', min_doctors: 1, min_nurses: 2, min_technicians: 0 },
  'DEP-ICU': { model: '3CA_4KIP', min_doctors: 1, min_nurses: 2, min_technicians: 0 }
};

export interface RosterStudioWorkspaceProps {
  isModalMode?: boolean;
  defaultStaffId?: string;
  defaultDeptCode?: string;
  isDeptHeadLocked?: boolean;
  isWardSecretary?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
}

export const RosterStudioWorkspace: React.FC<RosterStudioWorkspaceProps> = ({
  isModalMode = false,
  defaultStaffId,
  defaultDeptCode,
  isDeptHeadLocked = false,
  isWardSecretary = false,
  isOpen = true,
  onClose
}) => {
  const { t, lang, locale } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();

  const todayStr = useMemo(() => formatDateYMD(new Date()), []);
  const resolvedDefaultStaff = defaultStaffId || user?.employee_code || 'EMP-DOC-001';

  const { data: serverEmployees } = useQuery({
    queryKey: ['employeesList'],
    queryFn: () => employeeApi.getAll(),
    staleTime: 60000
  });
  const employees: any[] = Array.isArray(serverEmployees) ? serverEmployees : [];

  const { data: serverDepartments = [] } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll(),
    staleTime: 60000
  });

  const resolvedDefaultDept = useMemo(() => {
    if (defaultDeptCode) return defaultDeptCode;
    const empMatch = employees.find((e: any) => e.employee_code === resolvedDefaultStaff);
    return empMatch?.department_code || user?.department_code || 'DEP-HSTC';
  }, [defaultDeptCode, employees, resolvedDefaultStaff, user]);

  const [createTab, setCreateTab] = useState<'SINGLE' | 'BATCH' | 'AUTO_ROTATE'>('SINGLE');
  const [modalDeptFilter, setModalDeptFilter] = useState<string>('ALL');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [restConfirmationNeeded, setRestConfirmationNeeded] = useState<boolean>(false);
  const [licenseConfirmationNeeded, setLicenseConfirmationNeeded] = useState<boolean>(false);

  const modalEmployees = useMemo(() => {
    if (isDeptHeadLocked) {
      return employees.filter((e: any) => e.department_code === resolvedDefaultDept);
    }
    if (modalDeptFilter === 'ALL') return employees;
    return employees.filter((e: any) => e.department_code === modalDeptFilter);
  }, [employees, modalDeptFilter, isDeptHeadLocked, resolvedDefaultDept]);

  const [createForm, setCreateForm] = useState({
    staff_id: resolvedDefaultStaff,
    category: 'OFFICE' as ShiftCategoryKey,
    date: todayStr,
    start_time: '07:30',
    end_time: '16:30',
    requires_handover: false
  });

  const [batchForm, setBatchForm] = useState({
    staff_id: resolvedDefaultStaff,
    work_type: 'OFFICE' as 'OFFICE' | 'CA1' | 'CA2' | 'CA3' | 'LEADERSHIP' | 'OVERTIME' | 'CUSTOM',
    start_date: todayStr,
    end_date: offsetDateString(todayStr, 28),
    days_of_week: [1, 2, 3, 4, 5],
    custom_start: '07:30',
    custom_end: '16:30',
    requires_handover: false,
    exclude_dates: [] as string[],
    enforce_post_night_rest: true
  });
  const [batchExcludeInput, setBatchExcludeInput] = useState<string>(todayStr);

  // Keep Single Shift and Batch Staff selectors in sync whenever department filter or employee list updates
  const resolveValidStaffId = (currentId: string) => {
    if (modalEmployees.length === 0) return currentId;
    return modalEmployees.some((e: any) => e.employee_code === currentId)
      ? currentId
      : modalEmployees[0].employee_code;
  };

  useEffect(() => {
    if (modalEmployees.length === 0) return;
    const firstCode = modalEmployees[0].employee_code;
    setCreateForm((prev) =>
      modalEmployees.some((e: any) => e.employee_code === prev.staff_id)
        ? prev
        : { ...prev, staff_id: firstCode }
    );
    setBatchForm((prev) =>
      modalEmployees.some((e: any) => e.employee_code === prev.staff_id)
        ? prev
        : { ...prev, staff_id: firstCode }
    );
  }, [modalEmployees]);

  const buildDefaultCrewByShift = (doc: number, nur: number, tech: number) => ({
    MORNING: { DOCTOR: doc, NURSE: nur, TECHNICIAN: tech },
    AFTERNOON: { DOCTOR: doc, NURSE: nur, TECHNICIAN: tech },
    NIGHT: { DOCTOR: doc, NURSE: nur, TECHNICIAN: tech },
    ON_CALL: { DOCTOR: doc, NURSE: nur, TECHNICIAN: tech }
  });

  const [rotateForm, setRotateForm] = useState({
    rotation_model: '3CA_4KIP' as '3CA_4KIP' | '2CA_3KIP' | 'HYBRID_OFFICE_NIGHT',
    department_code: resolvedDefaultDept,
    start_date: todayStr,
    end_date: offsetDateString(todayStr, 28),
    min_doctors: 1,
    min_nurses: 1,
    min_technicians: 0,
    use_per_shift_crew: false,
    min_crew_by_shift: buildDefaultCrewByShift(1, 1, 0),
    enable_auto_backfill: true,
    hybrid_night_slot_mode: 'NIGHT_1630_0730' as 'NIGHT_21_07' | 'NIGHT_1630_0730',
    hybrid_weekend_24h: true,
    hybrid_min_day_office: 1,
    exclude_dates: [] as string[]
  });
  const [rotateExcludeInput, setRotateExcludeInput] = useState<string>(todayStr);

  const [selectedStaffForRotate, setSelectedStaffForRotate] = useState<string[]>([]);
  const [rotatePreviewData, setRotatePreviewData] = useState<any | null>(null);
  const [isGeneratingPreview, setIsGeneratingPreview] = useState<boolean>(false);
  const [previewFilterSearch, setPreviewFilterSearch] = useState<string>('');
  const [previewSubTab, setPreviewSubTab] = useState<'SHIFTS' | 'COVERAGE' | 'WORKLOAD' | 'BENCHMARK'>('SHIFTS');
  const [isPreviewEdited, setIsPreviewEdited] = useState<boolean>(false);
  const [policyConstraints, setPolicyConstraints] = useState<PolicyConstraintsDraft>({
    max_night_shifts_per_staff: '',
    fairness_mode: 'BALANCED_30D',
    strict_11h_turnaround: true,
    avoid_staff_dates: [],
    pin_staff_shifts: []
  });
  const [avoidInputStaff, setAvoidInputStaff] = useState<string>('');
  const [avoidInputDate, setAvoidInputDate] = useState<string>(todayStr);
  const [pinInputStaff, setPinInputStaff] = useState<string>('');
  const [pinInputDate, setPinInputDate] = useState<string>(todayStr);
  const [pinInputShift, setPinInputShift] = useState<string>('NIGHT');
  const [reviewStatuses, setReviewStatuses] = useState<Record<string, 'PENDING_REVIEW' | 'APPROVED' | 'MODIFIED'>>({});
  const [isValidatingDraft, setIsValidatingDraft] = useState<boolean>(false);

  const {
    restoredDraft,
    saveDraft,
    clearDraft,
    dismissRecoveryBanner
  } = useRosterDraftStorage(resolvedDefaultStaff, rotateForm.department_code);

  // Sync draft immediately & on tab close for browser crash recovery
  useEffect(() => {
    if (rotatePreviewData?.shifts?.length > 0) {
      saveDraft({
        rotateForm,
        policyConstraints,
        selectedStaffForRotate,
        rotatePreviewData,
        reviewStatuses
      });
    }
  }, [rotateForm, policyConstraints, selectedStaffForRotate, rotatePreviewData, reviewStatuses, saveDraft]);

  useEffect(() => {
    const flushDraft = () => {
      if (rotatePreviewData?.shifts?.length > 0) {
        saveDraft({
          rotateForm,
          policyConstraints,
          selectedStaffForRotate,
          rotatePreviewData,
          reviewStatuses
        });
      }
    };
    window.addEventListener('beforeunload', flushDraft);
    window.addEventListener('pagehide', flushDraft);
    return () => {
      window.removeEventListener('beforeunload', flushDraft);
      window.removeEventListener('pagehide', flushDraft);
    };
  }, [rotateForm, policyConstraints, selectedStaffForRotate, rotatePreviewData, reviewStatuses, saveDraft]);

  const deptEmployeesForRotate = useMemo(() => {
    if (!employees || employees.length === 0) return [];
    return employees.filter((emp: any) => emp.department_code === rotateForm.department_code);
  }, [employees, rotateForm.department_code]);

  const skipNextPreviewResetRef = useRef(false);

  useEffect(() => {
    if (skipNextPreviewResetRef.current) {
      skipNextPreviewResetRef.current = false;
      return;
    }
    if (deptEmployeesForRotate.length > 0) {
      setSelectedStaffForRotate(deptEmployeesForRotate.map((e: any) => e.employee_code));
    } else {
      setSelectedStaffForRotate([]);
    }
    setRotatePreviewData(null);
  }, [rotateForm.department_code, deptEmployeesForRotate.length]);

  const previewShiftsToRender = useMemo(() => {
    if (!rotatePreviewData?.shifts) return [];
    if (!previewFilterSearch.trim()) return rotatePreviewData.shifts;
    const q = previewFilterSearch.toLowerCase().trim();
    return rotatePreviewData.shifts.filter((s: any) => {
      const name = (s.staff_name || '').toLowerCase();
      const code = (s.staff_id || '').toLowerCase();
      const type = (s.shift_type || '').toLowerCase();
      const team = (s.team_code || '').toLowerCase();
      const role = (s.staff_role || '').toLowerCase();
      return name.includes(q) || code.includes(q) || type.includes(q) || team.includes(q) || role.includes(q);
    });
  }, [rotatePreviewData, previewFilterSearch]);

  const batchPreviewCount = useMemo(() => {
    const rawCount = countMatchingDays(batchForm.start_date, batchForm.end_date, batchForm.days_of_week);
    if (!batchForm.exclude_dates || batchForm.exclude_dates.length === 0) return rawCount;
    const dowSet = new Set(batchForm.days_of_week);
    let excludedMatching = 0;
    for (const dt of batchForm.exclude_dates) {
      if (dt >= batchForm.start_date && dt <= batchForm.end_date) {
        const dObj = parseDateYMD(dt);
        if (!isNaN(dObj.getTime()) && dowSet.has(dObj.getDay())) {
          excludedMatching += 1;
        }
      }
    }
    return Math.max(0, rawCount - excludedMatching);
  }, [batchForm.start_date, batchForm.end_date, batchForm.days_of_week, batchForm.exclude_dates]);

  useEffect(() => {
    if (isDeptHeadLocked && resolvedDefaultDept) {
      setModalDeptFilter(resolvedDefaultDept);
      setRotateForm((prev) => ({ ...prev, department_code: resolvedDefaultDept }));
    }
  }, [isDeptHeadLocked, resolvedDefaultDept]);

  useEffect(() => {
    if (isOpen) {
      setFormError(null);
      setFormSuccess(null);
      setRestConfirmationNeeded(false);
      setLicenseConfirmationNeeded(false);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const handleCreateCategoryChange = (cat: ShiftCategoryKey) => {
    const meta = SHIFT_CATEGORIES[cat];
    setCreateForm((prev) => ({
      ...prev,
      category: cat,
      start_time: meta.defaultStart,
      end_time: meta.defaultEnd
    }));
  };

  const toggleBatchDay = (dayNum: number) => {
    setBatchForm((prev) => {
      const exists = prev.days_of_week.includes(dayNum);
      const nextDays = exists
        ? prev.days_of_week.filter((d) => d !== dayNum)
        : [...prev.days_of_week, dayNum];
      return { ...prev, days_of_week: nextDays };
    });
  };

  const handleCreateSubmit = async (
    e?: React.FormEvent,
    overrideRest: boolean = false,
    overrideLicense: boolean = false
  ) => {
    if (e) e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (!overrideRest) setRestConfirmationNeeded(false);
    if (!overrideLicense) setLicenseConfirmationNeeded(false);

    const meta = SHIFT_CATEGORIES[createForm.category];
    const fullStart = `${createForm.date} ${createForm.start_time}:00`;

    let endDateStr = createForm.date;
    if (createForm.category === 'CA3' || createForm.category === 'LEADERSHIP') {
      const startH = Number(createForm.start_time.split(':')[0]);
      const endH = Number(createForm.end_time.split(':')[0]);
      if (endH <= startH) {
        const d = parseDateYMD(createForm.date);
        d.setDate(d.getDate() + 1);
        endDateStr = formatDateYMD(d);
      }
    }
    const fullEnd = `${endDateStr} ${createForm.end_time}:00`;

    const effectiveStaffId = resolveValidStaffId(createForm.staff_id);
    const assignedEmp = employees.find((emp: any) => emp.employee_code === effectiveStaffId);
    const actualDeptCode = assignedEmp?.department_code || resolvedDefaultDept;

    try {
      setIsSubmitting(true);
      await shiftApi.create({
        staff_id: effectiveStaffId,
        department_code: actualDeptCode,
        start_time: fullStart,
        end_time: fullEnd,
        shift_type: meta.shiftType,
        on_call_tier: (meta.onCallTier as any) || undefined,
        requires_handover: createForm.requires_handover,
        allow_insufficient_rest: overrideRest,
        allow_unverified_license: overrideLicense
      });

      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      setRestConfirmationNeeded(false);
      setLicenseConfirmationNeeded(false);
      setFormSuccess(
        overrideLicense
          ? t('roster.studio.success_license_override')
          : overrideRest
          ? t('roster.studio.success_rest_override')
          : t('roster.studio.success_created')
      );
      if (isModalMode && onClose) {
        setTimeout(() => {
          onClose();
          setFormSuccess(null);
        }, 1000);
      }
    } catch (err: any) {
      const errData = err.response?.data;
      if (errData?.requires_confirmation || errData?.code === 'INSUFFICIENT_REST_INTERVAL') {
        setRestConfirmationNeeded(true);
      }
      if (errData?.requires_license_confirmation || errData?.code === 'INVALID_MEDICAL_LICENSE') {
        setLicenseConfirmationNeeded(true);
      }
      setFormError(errData?.message || err.message || t('roster.studio.err_create'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (batchForm.days_of_week.length === 0) {
      setFormError(t('roster.studio.err_no_days'));
      return;
    }

    const effectiveStaffId = resolveValidStaffId(batchForm.staff_id);
    const assignedEmp = employees.find((emp: any) => emp.employee_code === effectiveStaffId);
    const actualDeptCode = assignedEmp?.department_code || resolvedDefaultDept;

    try {
      setIsSubmitting(true);
      const res = await shiftApi.createBatch({
        staff_id: effectiveStaffId,
        department_code: actualDeptCode,
        work_type: batchForm.work_type,
        start_date: batchForm.start_date,
        end_date: batchForm.end_date,
        days_of_week: batchForm.days_of_week,
        requires_handover: batchForm.requires_handover,
        custom_start_time: batchForm.work_type === 'CUSTOM' ? batchForm.custom_start : undefined,
        custom_end_time: batchForm.work_type === 'CUSTOM' ? batchForm.custom_end : undefined,
        exclude_dates: batchForm.exclude_dates,
        enforce_post_night_rest: batchForm.enforce_post_night_rest
      });

      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      const createdCount = res.data?.created_count ?? res.created_count ?? 0;
      const conflictsCount = res.data?.conflicts_count ?? res.conflicts_count ?? 0;
      const breakdown = res.data?.breakdown || res.breakdown || {};

      let msg = `${t('roster.studio.batch_ok_prefix')} ${createdCount} ${t('roster.studio.batch_ok_suffix')}`;
      if (conflictsCount > 0) {
        const parts: string[] = [];
        if (breakdown.rest_off_count > 0) parts.push(`${breakdown.rest_off_count} ${t('roster.studio.batch_bk_rest')}`);
        if (breakdown.excluded_date_count > 0) parts.push(`${breakdown.excluded_date_count} ${t('roster.studio.batch_bk_excl')}`);
        if (breakdown.leave_count > 0) parts.push(`${breakdown.leave_count} ${t('roster.studio.batch_bk_leave')}`);
        if (breakdown.overlap_count > 0) parts.push(`${breakdown.overlap_count} ${t('roster.studio.batch_bk_ov')}`);
        msg += parts.length > 0
          ? ` (${conflictsCount} ${t('roster.studio.batch_conflicts_prefix')}: ${parts.join(', ')})`
          : ` (${conflictsCount} ${t('roster.studio.batch_conflicts_prefix')})`;
      }
      setFormSuccess(msg);
      if (isModalMode && onClose) {
        setTimeout(() => {
          onClose();
          setFormSuccess(null);
        }, 1600);
      }
    } catch (err: any) {
      setFormError(err.response?.data?.message || err.message || t('roster.studio.err_batch'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const getActivePerShiftKeys = (): Array<'MORNING' | 'AFTERNOON' | 'NIGHT' | 'ON_CALL'> => {
    if (rotateForm.rotation_model === '2CA_3KIP') {
      return ['MORNING', 'NIGHT'];
    }
    if (rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT') {
      return rotateForm.hybrid_weekend_24h ? ['NIGHT', 'ON_CALL'] : ['NIGHT'];
    }
    return ['MORNING', 'AFTERNOON', 'NIGHT'];
  };

  const buildMinCrewByShiftPayload = () => {
    if (!rotateForm.use_per_shift_crew) return undefined;
    const payload: Record<string, { DOCTOR: number; NURSE: number; TECHNICIAN: number }> = {};
    for (const key of getActivePerShiftKeys()) {
      const q = rotateForm.min_crew_by_shift[key] || {
        DOCTOR: rotateForm.min_doctors,
        NURSE: rotateForm.min_nurses,
        TECHNICIAN: rotateForm.min_technicians
      };
      payload[key] = {
        DOCTOR: Math.max(0, Math.floor(Number(q.DOCTOR) || 0)),
        NURSE: Math.max(0, Math.floor(Number(q.NURSE) || 0)),
        TECHNICIAN: Math.max(0, Math.floor(Number(q.TECHNICIAN) || 0))
      };
    }
    return payload;
  };

  const buildCleanPolicyPayload = () => ({
    max_night_shifts_per_staff:
      policyConstraints.max_night_shifts_per_staff === ''
        ? null
        : Number(policyConstraints.max_night_shifts_per_staff),
    fairness_mode: policyConstraints.fairness_mode,
    strict_11h_turnaround: policyConstraints.strict_11h_turnaround,
    avoid_staff_dates: policyConstraints.avoid_staff_dates,
    pin_staff_shifts: policyConstraints.pin_staff_shifts
  });

  const handleAutoRotatePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const minRequired =
      rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT'
        ? 2
        : rotateForm.rotation_model === '2CA_3KIP'
          ? 3
          : 4;
    if (selectedStaffForRotate.length < minRequired) {
      setFormError(
        `${t('roster.studio.err_min_staff_prefix')} ${minRequired} ${t('roster.studio.err_min_staff_suffix')}`
      );
      return;
    }

    const hybridPayload =
      rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT'
        ? {
            night_slot_mode: rotateForm.hybrid_night_slot_mode,
            weekend_24h: rotateForm.hybrid_weekend_24h,
            min_day_office: rotateForm.hybrid_min_day_office
          }
        : undefined;

    try {
      setIsGeneratingPreview(true);
      const res = await shiftApi.autoRotate({
        department_code: rotateForm.department_code,
        start_date: rotateForm.start_date,
        end_date: rotateForm.end_date,
        rotation_model: rotateForm.rotation_model,
        staff_ids: selectedStaffForRotate,
        min_doctors: rotateForm.min_doctors,
        min_nurses: rotateForm.min_nurses,
        min_technicians: rotateForm.min_technicians,
        min_crew_by_shift: buildMinCrewByShiftPayload(),
        enable_auto_backfill: rotateForm.enable_auto_backfill,
        policy_constraints: buildCleanPolicyPayload(),
        exclude_dates: rotateForm.exclude_dates,
        hybrid_config: hybridPayload,
        include_benchmark: true,
        preview_only: true
      });

      if (res.data?.shifts) {
        const initStatuses: Record<string, 'PENDING_REVIEW' | 'APPROVED' | 'MODIFIED'> = {};
        for (const sh of res.data.shifts) {
          initStatuses[sh.id] = 'PENDING_REVIEW';
        }
        setRotatePreviewData(res.data);
        setReviewStatuses(initStatuses);
        setPreviewSubTab('SHIFTS');
        setIsPreviewEdited(false);
      } else {
        setFormError(t('roster.studio.err_preview'));
      }
    } catch (err: any) {
      setFormError(err.response?.data?.message || err.message || t('roster.studio.err_rotate_calc'));
    } finally {
      setIsGeneratingPreview(false);
    }
  };

  const handleValidateDraftWithServer = async (customShifts: any[]) => {
    setIsValidatingDraft(true);
    try {
      return await shiftApi.validateDraft({
        department_code: rotateForm.department_code,
        start_date: rotateForm.start_date,
        end_date: rotateForm.end_date,
        rotation_model: rotateForm.rotation_model,
        min_doctors: rotateForm.min_doctors,
        min_nurses: rotateForm.min_nurses,
        min_technicians: rotateForm.min_technicians,
        min_crew_by_shift: buildMinCrewByShiftPayload(),
        custom_shifts: customShifts,
        policy_constraints: buildCleanPolicyPayload(),
        exclude_dates: rotateForm.exclude_dates,
        hybrid_config:
          rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT'
            ? {
                night_slot_mode: rotateForm.hybrid_night_slot_mode,
                weekend_24h: rotateForm.hybrid_weekend_24h,
                min_day_office: rotateForm.hybrid_min_day_office
              }
            : undefined,
        expected_shift_count_snapshot: rotatePreviewData?.snapshot_token || null
      });
    } finally {
      setIsValidatingDraft(false);
    }
  };

  const handleInlinePreviewSwap = (shiftId: string, newStaffCode: string) => {
    if (!rotatePreviewData?.shifts) return;
    const staffObj = (rotatePreviewData.eligible_staff || []).find((e: any) => e.employee_code === newStaffCode);
    const updatedShifts = rotatePreviewData.shifts.map((s: any) =>
      s.id === shiftId
        ? {
            ...s,
            staff_id: newStaffCode,
            staff_name: staffObj?.staff_name || newStaffCode,
            staff_role: staffObj?.role || s.staff_role,
            specialty: staffObj?.specialty || s.specialty,
            assignment_source: 'MANUAL_OVERRIDE',
            rebalance_reason: t('roster.studio.rebalance_inline_edit')
          }
        : s
    );
    setRotatePreviewData((prev: any) => (prev ? { ...prev, shifts: updatedShifts } : prev));
    setReviewStatuses((prev) => ({ ...prev, [shiftId]: 'MODIFIED' }));
    setIsPreviewEdited(true);

    handleValidateDraftWithServer(updatedShifts)
      .then((validated) => {
        if (validated?.audit) {
          setRotatePreviewData((prev: any) =>
            prev
              ? {
                  ...prev,
                  shifts: validated.shifts || updatedShifts,
                  audit: validated.audit,
                  coverage_matrix: validated.coverage_matrix || prev.coverage_matrix,
                  staff_workload: validated.staff_workload || prev.staff_workload,
                  is_stale_against_db: validated.is_stale_against_db
                }
              : prev
          );
        }
      })
      .catch(() => {
        // Offline / local unit fallback preserves inline edits cleanly
      });
  };

  const handleConfirmAutoRotate = async () => {
    setFormError(null);
    setFormSuccess(null);

    const shiftsList: any[] = rotatePreviewData?.shifts || [];
    const pendingItems = shiftsList.filter((s) => (reviewStatuses[s.id] || 'PENDING_REVIEW') !== 'APPROVED');
    if (pendingItems.length > 0) {
      setFormError(`${t('roster.studio.err_pending_review_prefix')} ${pendingItems.length} ${t('roster.studio.err_pending_review_suffix')}`);
      return;
    }

    try {
      setIsSubmitting(true);
      const customShiftsPayload =
        shiftsList.length > 0
          ? shiftsList.map((s: any) => ({
              staff_id: s.staff_id,
              start_time: s.start_time,
              end_time: s.end_time,
              shift_type: s.shift_type,
              on_call_tier: s.on_call_tier || 'CLINICAL',
              team_code: s.team_code || 'TEAM_A'
            }))
          : undefined;

      const res = await shiftApi.autoRotate({
        department_code: rotateForm.department_code,
        start_date: rotateForm.start_date,
        end_date: rotateForm.end_date,
        rotation_model: rotateForm.rotation_model,
        staff_ids: selectedStaffForRotate,
        min_doctors: rotateForm.min_doctors,
        min_nurses: rotateForm.min_nurses,
        min_technicians: rotateForm.min_technicians,
        min_crew_by_shift: buildMinCrewByShiftPayload(),
        enable_auto_backfill: rotateForm.enable_auto_backfill,
        policy_constraints: buildCleanPolicyPayload(),
        exclude_dates: rotateForm.exclude_dates,
        hybrid_config:
          rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT'
            ? {
                night_slot_mode: rotateForm.hybrid_night_slot_mode,
                weekend_24h: rotateForm.hybrid_weekend_24h,
                min_day_office: rotateForm.hybrid_min_day_office
              }
            : undefined,
        expected_shift_count_snapshot: rotatePreviewData?.snapshot_token || null,
        deliberate_review_meta: {
          approved_count: shiftsList.length,
          modified_count: Object.values(reviewStatuses).filter((v) => v === 'MODIFIED').length,
          pending_count: 0,
          reviewed_at: new Date().toISOString()
        },
        custom_shifts: customShiftsPayload,
        preview_only: false
      });

      clearDraft();
      setRotatePreviewData(null);
      setReviewStatuses({});
      setIsPreviewEdited(false);
      await queryClient.invalidateQueries({ queryKey: ['shifts'] });
      const createdCount = res.data?.count ?? res.count ?? 0;
      setFormSuccess(res.message || `${t('roster.studio.save_rotate_ok_prefix')} ${createdCount} ${t('roster.studio.save_rotate_ok_suffix')}`);
      if (isModalMode && onClose) {
        setTimeout(() => {
          onClose();
          setFormSuccess(null);
        }, 1500);
      }
    } catch (err: any) {
      setFormError(err.response?.data?.message || err.message || t('roster.studio.err_save_rotate'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderExcludeDatesPicker = (
    datesList: string[],
    inputValue: string,
    setInputValue: (val: string) => void,
    onUpdateDates: (next: string[]) => void,
    idSuffix: string
  ) => {
    const normalizedDates = Array.isArray(datesList) ? datesList : [];
    const handleAddDate = () => {
      const cleaned = String(inputValue || '').trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cleaned) || normalizedDates.includes(cleaned)) return;
      onUpdateDates([...normalizedDates, cleaned].sort());
    };

    return (
      <div className="p-2.5 rounded-2 border bg-light d-flex flex-column gap-2" data-testid={`exclude-dates-${idSuffix}`}>
        <Form.Label className="fw-semibold small text-dark mb-0" style={{ fontSize: '12px' }}>
          {t('roster.studio.batch_exclude_label')}
        </Form.Label>
        <div className="d-flex gap-2 align-items-center">
          <Form.Control
            type="date"
            size="sm"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            style={{ maxWidth: '180px', fontSize: '12px' }}
            aria-label={`${t('roster.studio.batch_exclude_label')} (${idSuffix})`}
          />
          <button
            type="button"
            className="btn btn-sm btn-outline-primary"
            style={{ fontSize: '12px' }}
            onClick={handleAddDate}
          >
            {t('roster.studio.batch_exclude_add')}
          </button>
        </div>
        {normalizedDates.length === 0 ? (
          <div className="text-muted" style={{ fontSize: '11px' }}>
            {t('roster.studio.batch_exclude_empty')}
          </div>
        ) : (
          <div className="d-flex flex-wrap gap-1.5">
            {normalizedDates.map((dStr) => (
              <span
                key={dStr}
                className="badge bg-warning-subtle text-dark border border-warning d-inline-flex align-items-center gap-1 font-mono"
                style={{ fontSize: '11px' }}
              >
                <span>{dStr}</span>
                <button
                  type="button"
                  className="btn-close"
                  style={{ fontSize: '7px' }}
                  aria-label={`Remove excluded date ${dStr}`}
                  onClick={() => onUpdateDates(normalizedDates.filter((item) => item !== dStr))}
                />
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  const calendarTargetStaffId =
    createTab === 'SINGLE'
      ? createForm.staff_id
      : createTab === 'BATCH'
      ? batchForm.staff_id
      : selectedStaffForRotate[0] || resolvedDefaultStaff;
  const calendarTargetHref = calendarTargetStaffId
    ? `/shifts?staffId=${encodeURIComponent(calendarTargetStaffId)}`
    : '/shifts';

  return (
    <div className={isModalMode ? '' : 'wd-card p-3'}>
      {/* Mode Tab Bar */}
      <div
        className={
          isModalMode
            ? 'px-3 pt-2 bg-light border-bottom'
            : 'd-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 mb-3 border-bottom'
        }
      >
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className={`btn btn-sm d-flex align-items-center gap-1.5 px-3 py-1.5 ${
              createTab === 'SINGLE'
                ? 'btn-primary text-white fw-semibold'
                : 'btn-light text-secondary border'
            }`}
            onClick={() => {
              setCreateTab('SINGLE');
              setFormError(null);
              setFormSuccess(null);
            }}
          >
            <Clock size={14} />
            <span>{t('shifts.modal_tab_single', 'Ca Đơn Lẻ')}</span>
          </button>

          <button
            type="button"
            className={`btn btn-sm d-flex align-items-center gap-1.5 px-3 py-1.5 ${
              createTab === 'BATCH'
                ? 'btn-primary text-white fw-semibold'
                : 'btn-light text-secondary border'
            }`}
            onClick={() => {
              setCreateTab('BATCH');
              setFormError(null);
              setFormSuccess(null);
            }}
          >
            <CalendarDays size={14} />
            <span>{t('shifts.modal_tab_batch', 'Lịch Định Kỳ')}</span>
          </button>

          <button
            type="button"
            className={`btn btn-sm d-flex align-items-center gap-1.5 px-3 py-1.5 ${
              createTab === 'AUTO_ROTATE'
                ? 'btn-primary text-white fw-semibold'
                : 'btn-light text-secondary border'
            }`}
            onClick={() => {
              setCreateTab('AUTO_ROTATE');
              setFormError(null);
              setFormSuccess(null);
            }}
          >
            <RotateCw size={14} />
            <span>{t('shifts.modal_tab_rotate', 'Tự Động Xoay Kíp 24/7')}</span>
          </button>
        </div>

        {!isModalMode && (
          <Link
            to={calendarTargetHref}
            className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1.5 text-decoration-none"
          >
            <Calendar size={14} />
            <span>{t('roster.studio.open_calendar_link')}</span>
          </Link>
        )}
      </div>

      <div className={isModalMode ? 'p-3' : ''}>
        {formError && (
          <Alert
            variant={restConfirmationNeeded || licenseConfirmationNeeded ? 'warning' : 'danger'}
            className="py-2.5 px-3 small mb-3 border"
            style={{
              backgroundColor: restConfirmationNeeded || licenseConfirmationNeeded ? '#fffbeb' : undefined,
              borderColor: restConfirmationNeeded || licenseConfirmationNeeded ? '#f59e0b' : undefined,
              color: restConfirmationNeeded || licenseConfirmationNeeded ? '#92400e' : undefined
            }}
          >
            <div className="d-flex align-items-start gap-2">
              <AlertTriangle
                size={17}
                className={`flex-shrink-0 mt-0.5 ${
                  restConfirmationNeeded || licenseConfirmationNeeded ? 'text-warning' : 'text-danger'
                }`}
              />
              <div className="flex-grow-1">
                <div className="fw-semibold mb-1">{formError}</div>
                {restConfirmationNeeded && (
                  <div className="mt-2 pt-2 border-top border-warning-subtle d-flex align-items-center justify-content-between">
                    <span style={{ fontSize: '12px' }}>
                      {t('roster.studio.rest_confirm_prompt')}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-warning text-dark fw-semibold px-2.5 py-1"
                      style={{ fontSize: '12px' }}
                      onClick={() => handleCreateSubmit(undefined, true, licenseConfirmationNeeded)}
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? t('roster.studio.processing') : t('roster.studio.rest_confirm_btn')}
                    </button>
                  </div>
                )}
                {licenseConfirmationNeeded && (
                  <div className="mt-2 pt-2 border-top border-warning-subtle d-flex align-items-center justify-content-between">
                    <span style={{ fontSize: '12px' }}>
                      {t('roster.studio.license_confirm_prompt')}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-warning text-dark fw-semibold px-2.5 py-1"
                      style={{ fontSize: '12px' }}
                      onClick={() => handleCreateSubmit(undefined, restConfirmationNeeded, true)}
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? t('roster.studio.processing') : t('roster.studio.license_confirm_btn')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </Alert>
        )}

        {formSuccess && (
          <Alert variant="success" className="py-2 px-3 small mb-3 d-flex align-items-center justify-content-between gap-2">
            <div className="d-flex align-items-center gap-2">
              <Check size={16} className="flex-shrink-0 text-success" />
              <span>{formSuccess}</span>
            </div>
            {!isModalMode && (
              <Link to={calendarTargetHref} className="fw-semibold text-success text-decoration-underline">
                {t('roster.studio.view_on_calendar')}
              </Link>
            )}
          </Alert>
        )}

        {/* TAB 1: SINGLE SHIFT */}
        {createTab === 'SINGLE' && (
          <Form onSubmit={handleCreateSubmit}>
            <div className="d-flex flex-column gap-3">
              <div className="row g-2">
                <div className="col-md-6">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark d-flex align-items-center gap-1">
                      <Building2 size={13} className="text-secondary" />
                      <span>{t('shifts.dept_filter', 'Lọc Theo Khoa Phòng')}</span>
                    </Form.Label>
                    <Form.Select
                      value={modalDeptFilter}
                      onChange={(e) => setModalDeptFilter(e.target.value)}
                      disabled={isDeptHeadLocked}
                      style={{ fontSize: '13px' }}
                    >
                      {!isDeptHeadLocked && (
                        <option value="ALL">-- {t('shifts.all_depts', 'Tất Cả Khoa Phòng')} --</option>
                      )}
                      {serverDepartments
                        .filter((dept) => !isDeptHeadLocked || dept.department_code === resolvedDefaultDept)
                        .map((dept) => (
                          <option key={dept.department_code} value={dept.department_code}>
                            {dept.name} ({dept.department_code})
                          </option>
                        ))}
                    </Form.Select>
                  </Form.Group>
                </div>

                <div className="col-md-6">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark d-flex align-items-center gap-1">
                      <User size={13} className="text-secondary" />
                      <span>{t('shifts.modal_staff_label', 'Cán Bộ Y Tế Nhận Ca')} *</span>
                    </Form.Label>
                    <Form.Select
                      value={createForm.staff_id}
                      onChange={(e) => setCreateForm({ ...createForm, staff_id: e.target.value })}
                      required
                      style={{ fontSize: '13px' }}
                    >
                      {modalEmployees.map((emp) => {
                        const pfx = getClinicalTitlePrefix(emp.role, emp.highest_degree_level, emp.clinical_title_prefix, lang);
                        return (
                          <option key={emp.employee_code} value={emp.employee_code}>
                            {pfx ? `${pfx} ` : ''}{emp.last_name} {emp.first_name} ({emp.employee_code}) - {emp.department_code}
                          </option>
                        );
                      })}
                    </Form.Select>
                  </Form.Group>
                </div>
              </div>

              <div className="row g-2">
                <div className="col-md-6">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark">
                      {t('shifts.modal_type_label', 'Loại Hình Công Tác')}
                    </Form.Label>
                    <Form.Select
                      value={createForm.category}
                      onChange={(e) => handleCreateCategoryChange(e.target.value as ShiftCategoryKey)}
                      style={{ fontSize: '13px' }}
                    >
                      {(() => {
                        const targetEmp = modalEmployees.find((e) => e.employee_code === createForm.staff_id);
                        return (Object.keys(SHIFT_CATEGORIES) as ShiftCategoryKey[]).map((cat) => (
                          <option key={cat} value={cat}>
                            {getRoleAwareShiftLabel(cat, targetEmp?.role, targetEmp?.department_code, lang)} ({SHIFT_CATEGORIES[cat].timeRange})
                          </option>
                        ));
                      })()}
                    </Form.Select>
                  </Form.Group>
                </div>

                <div className="col-md-6">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark">
                      {t('shifts.modal_date', 'Ngày Trực / Làm Việc')}
                    </Form.Label>
                    <Form.Control
                      type="date"
                      value={createForm.date}
                      onChange={(e) => setCreateForm({ ...createForm, date: e.target.value })}
                      required
                      style={{ fontSize: '13px' }}
                    />
                  </Form.Group>
                </div>
              </div>

              <div className="row g-2">
                <div className="col-6">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark">
                      {t('shifts.modal_start_time', 'Giờ Bắt Đầu')}
                    </Form.Label>
                    <Form.Control
                      type="time"
                      value={createForm.start_time}
                      onChange={(e) => setCreateForm({ ...createForm, start_time: e.target.value })}
                      required
                      style={{ fontSize: '13px' }}
                    />
                  </Form.Group>
                </div>
                <div className="col-6">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark">
                      {t('shifts.modal_end_time', 'Giờ Kết Thúc')}
                    </Form.Label>
                    <Form.Control
                      type="time"
                      value={createForm.end_time}
                      onChange={(e) => setCreateForm({ ...createForm, end_time: e.target.value })}
                      required
                      style={{ fontSize: '13px' }}
                    />
                  </Form.Group>
                </div>
              </div>

              <Form.Check
                type="checkbox"
                id={`handover-req-single-${isModalMode ? 'modal' : 'hr'}`}
                label={t('shifts.modal_handover_req_label', 'Bắt buộc ký sổ bàn giao ca trực')}
                checked={createForm.requires_handover}
                onChange={(e) => setCreateForm({ ...createForm, requires_handover: e.target.checked })}
                className="small text-dark"
              />

              <div className="d-flex justify-content-end gap-2 pt-2 border-top">
                {isModalMode && onClose && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary px-3"
                    onClick={onClose}
                    disabled={isSubmitting}
                  >
                    {t('common.cancel', 'Hủy')}
                  </button>
                )}
                <button
                  type="submit"
                  className="btn btn-sm btn-primary text-white px-3"
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? t('shifts.modal_submitting', 'Đang xử lý...')
                    : t('shifts.modal_confirm_duty_btn', 'Lưu Ca Công Tác')}
                </button>
              </div>
            </div>
          </Form>
        )}

        {/* TAB 2: BATCH RECURRING SCHEDULE */}
        {createTab === 'BATCH' && (
          <Form onSubmit={handleBatchSubmit}>
            <div className="d-flex flex-column gap-3">
              <div className="row g-2">
                <div className="col-md-6">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark d-flex align-items-center gap-1">
                      <Building2 size={13} className="text-secondary" />
                      <span>{t('shifts.dept_filter', 'Lọc Theo Khoa Phòng')}</span>
                    </Form.Label>
                    <Form.Select
                      value={modalDeptFilter}
                      onChange={(e) => setModalDeptFilter(e.target.value)}
                      disabled={isDeptHeadLocked}
                      style={{ fontSize: '13px' }}
                    >
                      {!isDeptHeadLocked && (
                        <option value="ALL">-- {t('shifts.all_depts', 'Tất Cả Khoa Phòng')} --</option>
                      )}
                      {serverDepartments
                        .filter((dept) => !isDeptHeadLocked || dept.department_code === resolvedDefaultDept)
                        .map((dept) => (
                          <option key={dept.department_code} value={dept.department_code}>
                            {dept.name} ({dept.department_code})
                          </option>
                        ))}
                    </Form.Select>
                  </Form.Group>
                </div>

                <div className="col-md-6">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark d-flex align-items-center gap-1">
                      <User size={13} className="text-secondary" />
                      <span>{t('shifts.modal_staff_label', 'Cán Bộ Y Tế Nhận Ca')} *</span>
                    </Form.Label>
                    <Form.Select
                      value={batchForm.staff_id}
                      onChange={(e) => setBatchForm({ ...batchForm, staff_id: e.target.value })}
                      required
                      style={{ fontSize: '13px' }}
                    >
                      {modalEmployees.map((emp) => {
                        const pfx = getClinicalTitlePrefix(emp.role, emp.highest_degree_level, emp.clinical_title_prefix, lang);
                        return (
                          <option key={emp.employee_code} value={emp.employee_code}>
                            {pfx ? `${pfx} ` : ''}{emp.last_name} {emp.first_name} ({emp.employee_code}) - {emp.department_code}
                          </option>
                        );
                      })}
                    </Form.Select>
                  </Form.Group>
                </div>
              </div>

              <div className="row g-2">
                <div className="col-md-6">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark">
                      {t('shifts.work_time_slot_label', 'Khung Giờ Làm Việc / Ca Trực')}
                    </Form.Label>
                    <Form.Select
                      value={batchForm.work_type}
                      onChange={(e) => setBatchForm({ ...batchForm, work_type: e.target.value as any })}
                      style={{ fontSize: '13px' }}
                    >
                      {(() => {
                        const targetEmp = modalEmployees.find((e) => e.employee_code === batchForm.staff_id);
                        return (
                          <>
                            <option value="OFFICE">{getRoleAwareShiftLabel('OFFICE', targetEmp?.role, targetEmp?.department_code, lang)} (07:30 - 16:30)</option>
                            <option value="CA1">{getRoleAwareShiftLabel('CA1', targetEmp?.role, targetEmp?.department_code, lang)} (07:00 - 14:00)</option>
                            <option value="CA2">{getRoleAwareShiftLabel('CA2', targetEmp?.role, targetEmp?.department_code, lang)} (14:00 - 21:00)</option>
                            <option value="CA3">{getRoleAwareShiftLabel('CA3', targetEmp?.role, targetEmp?.department_code, lang)} {t('roster.studio.ca3_overnight_range')}</option>
                            <option value="LEADERSHIP">{t('roster.studio.leadership_24h_opt')}</option>
                            <option value="OVERTIME">{getRoleAwareShiftLabel('OVERTIME', targetEmp?.role, targetEmp?.department_code, lang)} (16:30 - 20:00)</option>
                            <option value="CUSTOM">{t('roster.studio.custom_slot_opt')}</option>
                          </>
                        );
                      })()}
                    </Form.Select>
                  </Form.Group>
                </div>

                <div className="col-md-3">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark">{t('shifts.date_from', 'Từ Ngày')}</Form.Label>
                    <Form.Control
                      type="date"
                      value={batchForm.start_date}
                      onChange={(e) => setBatchForm({ ...batchForm, start_date: e.target.value })}
                      required
                      style={{ fontSize: '13px' }}
                    />
                  </Form.Group>
                </div>
                <div className="col-md-3">
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-dark">{t('shifts.date_to', 'Đến Ngày')}</Form.Label>
                    <Form.Control
                      type="date"
                      value={batchForm.end_date}
                      onChange={(e) => setBatchForm({ ...batchForm, end_date: e.target.value })}
                      required
                      style={{ fontSize: '13px' }}
                    />
                  </Form.Group>
                </div>
              </div>

              {batchForm.work_type === 'CUSTOM' && (
                <div className="row g-2">
                  <div className="col-6">
                    <Form.Group>
                      <Form.Label className="fw-semibold small text-dark">
                        {t('shifts.modal_start_time', 'Giờ Bắt Đầu')}
                      </Form.Label>
                      <Form.Control
                        type="time"
                        value={batchForm.custom_start}
                        onChange={(e) => setBatchForm({ ...batchForm, custom_start: e.target.value })}
                        required
                        style={{ fontSize: '13px' }}
                      />
                    </Form.Group>
                  </div>
                  <div className="col-6">
                    <Form.Group>
                      <Form.Label className="fw-semibold small text-dark">
                        {t('shifts.modal_end_time', 'Giờ Kết Thúc')}
                      </Form.Label>
                      <Form.Control
                        type="time"
                        value={batchForm.custom_end}
                        onChange={(e) => setBatchForm({ ...batchForm, custom_end: e.target.value })}
                        required
                        style={{ fontSize: '13px' }}
                      />
                    </Form.Group>
                  </div>
                </div>
              )}

              <div>
                <div className="d-flex align-items-center justify-content-between mb-1.5">
                  <Form.Label className="fw-semibold small text-dark mb-0">
                    {t('shifts.dow_label', 'Chọn Các Thứ Trong Tuần')}
                  </Form.Label>
                  <div className="d-flex gap-1">
                    <button
                      type="button"
                      className="btn btn-xs btn-outline-secondary py-0.5 px-2"
                      style={{ fontSize: '11px' }}
                      onClick={() => setBatchForm((p) => ({ ...p, days_of_week: [1, 2, 3, 4, 5] }))}
                    >
                      {t('shifts.dow_weekdays_btn', 'Thứ 2 - Thứ 6')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-outline-secondary py-0.5 px-2"
                      style={{ fontSize: '11px' }}
                      onClick={() => setBatchForm((p) => ({ ...p, days_of_week: [1, 2, 3, 4, 5, 6, 0] }))}
                    >
                      {t('shifts.dow_all_btn', 'Cả Tuần')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-outline-danger py-0.5 px-2"
                      style={{ fontSize: '11px' }}
                      onClick={() => setBatchForm((p) => ({ ...p, days_of_week: [] }))}
                    >
                      {t('shifts.dow_clear_btn', 'Bỏ Chọn')}
                    </button>
                  </div>
                </div>

                <div className="d-flex flex-wrap gap-1.5">
                  {[
                    { num: 1, label: t('roster.studio.day_mon') },
                    { num: 2, label: t('roster.studio.day_tue') },
                    { num: 3, label: t('roster.studio.day_wed') },
                    { num: 4, label: t('roster.studio.day_thu') },
                    { num: 5, label: t('roster.studio.day_fri') },
                    { num: 6, label: t('roster.studio.day_sat') },
                    { num: 0, label: t('roster.studio.day_sun') }
                  ].map((day) => {
                    const isSelected = batchForm.days_of_week.includes(day.num);
                    return (
                      <button
                        key={day.num}
                        type="button"
                        onClick={() => toggleBatchDay(day.num)}
                        className={`btn btn-sm py-1 px-2.5 rounded-2 font-mono ${
                          isSelected ? 'btn-primary text-white' : 'btn-outline-secondary'
                        }`}
                        style={{ fontSize: '12px' }}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {renderExcludeDatesPicker(
                batchForm.exclude_dates,
                batchExcludeInput,
                setBatchExcludeInput,
                (next) => setBatchForm((prev) => ({ ...prev, exclude_dates: next })),
                isModalMode ? 'batch-modal' : 'batch-hr'
              )}

              <div className="p-2.5 rounded-2 border bg-light text-secondary d-flex align-items-center gap-2" style={{ fontSize: '12.5px' }}>
                <CalendarDays size={16} className="text-primary flex-shrink-0" />
                <span>
                  {t('roster.studio.batch_summary_1')} <strong>{batchForm.days_of_week.length}</strong> {t('roster.studio.batch_summary_2')}{' '}
                  <strong className="text-primary">{batchPreviewCount}</strong> {t('roster.studio.batch_summary_3')}
                </span>
              </div>

              <Form.Check
                type="checkbox"
                id={`post-night-rest-batch-${isModalMode ? 'modal' : 'hr'}`}
                label={t('roster.studio.batch_rest_skip_label')}
                checked={batchForm.enforce_post_night_rest}
                onChange={(e) => setBatchForm({ ...batchForm, enforce_post_night_rest: e.target.checked })}
                className="small text-dark"
              />

              <Form.Check
                type="checkbox"
                id={`handover-req-batch-${isModalMode ? 'modal' : 'hr'}`}
                label={t('shifts.modal_handover_req_label', 'Bắt buộc ký sổ bàn giao ca trực')}
                checked={batchForm.requires_handover}
                onChange={(e) => setBatchForm({ ...batchForm, requires_handover: e.target.checked })}
                className="small text-dark"
              />

              <div className="d-flex justify-content-end gap-2 pt-2 border-top">
                {isModalMode && onClose && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary px-3"
                    onClick={onClose}
                    disabled={isSubmitting}
                  >
                    {t('common.cancel', 'Hủy')}
                  </button>
                )}
                <button
                  type="submit"
                  className="btn btn-sm btn-primary text-white px-3"
                  disabled={isSubmitting || batchPreviewCount === 0}
                >
                  {isSubmitting ? t('shifts.modal_submitting', 'Đang xử lý...') : `${t('roster.studio.batch_submit_prefix')} ${batchPreviewCount} ${t('roster.studio.batch_submit_suffix')}`}
                </button>
              </div>
            </div>
          </Form>
        )}

        {/* TAB 3: AUTO-ROTATE TEAMS */}
        {createTab === 'AUTO_ROTATE' && (
          <>
            {restoredDraft && !rotatePreviewData && (
              <div
                className="p-2.5 rounded-2 border mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2"
                style={{ backgroundColor: '#eff6ff', borderColor: '#93c5fd', fontSize: '12px' }}
              >
                <div>
                  <strong className="text-primary">
                    {t('roster.studio.draft_restore_prefix')}{' '}
                    {new Date(restoredDraft.savedAt).toLocaleTimeString(locale, {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                    )
                  </strong>
                  <div className="text-muted" style={{ fontSize: '11px' }}>
                    {t('roster.studio.draft_dept_prefix')} {restoredDraft.departmentCode} | {restoredDraft.rotatePreviewData?.shifts?.length || 0} {t('roster.studio.draft_shifts_mid')}
                    {Object.values(restoredDraft.reviewStatuses || {}).filter((s) => s === 'APPROVED').length} {t('roster.studio.draft_approved_suffix')}
                  </div>
                </div>
                <div className="d-flex gap-1.5">
                  <button
                    type="button"
                    className="btn btn-xs btn-primary text-white py-1 px-2"
                    style={{ fontSize: '11px' }}
                    onClick={() => {
                      skipNextPreviewResetRef.current = true;
                      setRotateForm((prev) => ({
                        ...prev,
                        ...restoredDraft.rotateForm,
                        use_per_shift_crew: restoredDraft.rotateForm.use_per_shift_crew ?? false,
                        min_crew_by_shift: {
                          ...buildDefaultCrewByShift(
                            restoredDraft.rotateForm.min_doctors,
                            restoredDraft.rotateForm.min_nurses,
                            restoredDraft.rotateForm.min_technicians
                          ),
                          ...(restoredDraft.rotateForm.min_crew_by_shift || {})
                        },
                        hybrid_night_slot_mode: restoredDraft.rotateForm.hybrid_night_slot_mode || 'NIGHT_1630_0730',
                        hybrid_weekend_24h: restoredDraft.rotateForm.hybrid_weekend_24h ?? true,
                        hybrid_min_day_office: restoredDraft.rotateForm.hybrid_min_day_office ?? 1,
                        exclude_dates: restoredDraft.rotateForm.exclude_dates || []
                      }));
                      setPolicyConstraints(restoredDraft.policyConstraints);
                      setSelectedStaffForRotate(restoredDraft.selectedStaffForRotate);
                      setRotatePreviewData(restoredDraft.rotatePreviewData);
                      setReviewStatuses(restoredDraft.reviewStatuses || {});
                      dismissRecoveryBanner();
                    }}
                  >
                    {t('roster.studio.draft_resume_btn')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-outline-danger py-1 px-2"
                    style={{ fontSize: '11px' }}
                    onClick={clearDraft}
                  >
                    {t('roster.studio.draft_discard_btn')}
                  </button>
                </div>
              </div>
            )}

            {rotatePreviewData ? (
              <div className="d-flex flex-column gap-3">
                <div className="p-3 rounded-2 border bg-light d-flex flex-column gap-2" style={{ borderColor: '#cbd5e1' }}>
                  <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
                    <div className="d-flex align-items-center gap-2">
                      <span className="fw-bold text-dark" style={{ fontSize: '14px' }}>
                        {t('roster.studio.preview_title')}
                      </span>
                      <span className="badge bg-success rounded-pill fw-semibold font-mono" style={{ fontSize: '11px' }}>
                        {rotatePreviewData.count} {t('roster.studio.preview_shifts_badge')}
                      </span>
                    </div>
                    <div className="d-flex align-items-center gap-1.5">
                      <span className="badge bg-primary-subtle text-primary border border-primary-subtle" style={{ fontSize: '11px' }}>
                        {rotatePreviewData.rotation_model === '2CA_3KIP'
                          ? t('roster.studio.model_2ca')
                          : rotatePreviewData.rotation_model === 'HYBRID_OFFICE_NIGHT'
                          ? t('roster.studio.model_hybrid')
                          : t('roster.studio.model_3ca')}
                      </span>
                      <span className="badge bg-light text-secondary border font-mono" style={{ fontSize: '11px' }}>
                        {rotateForm.start_date} -&gt; {rotateForm.end_date}
                      </span>
                    </div>
                  </div>
                  <div className="text-muted small" style={{ fontSize: '12px' }}>
                    {t('roster.studio.dept_applied')} <strong>{rotatePreviewData.department_code}</strong> |{' '}
                    <strong>{selectedStaffForRotate.length} {t('roster.studio.staff_count_unit')}</strong> {t('roster.studio.preview_desc')}
                  </div>
                </div>

                {((rotatePreviewData.excluded_unlicensed && rotatePreviewData.excluded_unlicensed.length > 0) ||
                  (rotatePreviewData.skipped_conflicts && rotatePreviewData.skipped_conflicts.length > 0) ||
                  (rotatePreviewData.uncovered_gaps && rotatePreviewData.uncovered_gaps.length > 0)) && (
                  <div
                    className="rounded-2 p-2.5 border d-flex flex-column gap-1"
                    style={{ backgroundColor: '#fef7e0', borderColor: '#f9ab00', fontSize: '12px', color: '#5f370e' }}
                  >
                    <div className="d-flex align-items-center gap-1.5 fw-semibold">
                      <AlertTriangle size={14} />
                      <span>{t('roster.studio.gate_warning_title')}</span>
                    </div>
                    {rotatePreviewData.excluded_unlicensed && rotatePreviewData.excluded_unlicensed.length > 0 && (
                      <div>
                        {t('roster.studio.gate_c1_prefix')} <strong>{rotatePreviewData.excluded_unlicensed.length}</strong> {t('roster.studio.gate_c1_suffix')}{' '}
                        {rotatePreviewData.excluded_unlicensed.map((u: any) => u.staff_id).join(', ')}
                      </div>
                    )}
                    {rotatePreviewData.skipped_conflicts && rotatePreviewData.skipped_conflicts.length > 0 && (
                      <div>
                        {t('roster.studio.gate_c3_prefix')} <strong>{rotatePreviewData.skipped_conflicts.length}</strong> {t('roster.studio.gate_c3_suffix')}
                        {rotatePreviewData.auto_backfills && rotatePreviewData.auto_backfills.length > 0
                          ? ` ${t('roster.studio.gate_backfill_prefix')} ${rotatePreviewData.auto_backfills.length} ${t('roster.studio.gate_backfill_suffix')}`
                          : '.'}
                      </div>
                    )}
                    {rotatePreviewData.uncovered_gaps && rotatePreviewData.uncovered_gaps.length > 0 && (
                      <div className="text-danger fw-semibold">
                        {t('roster.studio.gate_gap_prefix')} <strong>{rotatePreviewData.uncovered_gaps.length}</strong> {t('roster.studio.gate_gap_suffix')}
                      </div>
                    )}
                  </div>
                )}

                {/* Concise Operational Summary Cards */}
                {rotatePreviewData.optimization_metrics && (
                  <div className="row g-2">
                    <div className="col-12 col-md-4">
                      <div className="p-2 rounded-2 border bg-white h-100">
                        <div className="text-muted" style={{ fontSize: '11px' }}>{t('roster.studio.kpi_est_shifts')}</div>
                        <div className="fw-bold font-mono text-primary" style={{ fontSize: '16px' }}>
                          {rotatePreviewData.shifts?.length || rotatePreviewData.count || 0} {t('roster.studio.shift_unit')}
                        </div>
                        <div className="text-muted font-mono" style={{ fontSize: '10px' }}>
                          {rotatePreviewData.rotation_model === '2CA_3KIP'
                            ? t('roster.studio.model_2ca_sub')
                            : rotatePreviewData.rotation_model === 'HYBRID_OFFICE_NIGHT'
                            ? t('roster.studio.model_hybrid_sub')
                            : t('roster.studio.model_3ca_sub')}
                        </div>
                      </div>
                    </div>
                    <div className="col-6 col-md-4">
                      <div className="p-2 rounded-2 border bg-white h-100">
                        <div className="text-muted" style={{ fontSize: '11px' }}>{t('roster.studio.kpi_autobackfill')}</div>
                        <div className="fw-bold font-mono text-warning" style={{ fontSize: '16px' }}>
                          {rotatePreviewData.optimization_metrics.auto_backfilled_count}
                        </div>
                        <div className="text-muted" style={{ fontSize: '10px' }}>{t('roster.studio.kpi_autobackfill_sub')}</div>
                      </div>
                    </div>
                    <div className="col-6 col-md-4">
                      <div className="p-2 rounded-2 border bg-white h-100">
                        <div className="text-muted" style={{ fontSize: '11px' }}>{t('roster.studio.kpi_c1_gaps')}</div>
                        <div className="fw-bold font-mono text-danger" style={{ fontSize: '16px' }}>
                          {rotatePreviewData.optimization_metrics.excluded_unlicensed_count} |{' '}
                          {rotatePreviewData.optimization_metrics.understaffed_slots}
                        </div>
                        <div className="text-muted font-mono" style={{ fontSize: '10px' }}>
                          {t('roster.studio.kpi_compute')} {rotatePreviewData.optimization_metrics.compute_ms} ms
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Interactive Preview Studio Sub-Tabs */}
                <div className="d-flex flex-wrap gap-1.5 border-bottom pb-2">
                  {[
                    { key: 'SHIFTS', label: `${t('roster.studio.subtab_shifts')} (${rotatePreviewData.shifts?.length || 0})` },
                    { key: 'COVERAGE', label: t('roster.studio.subtab_coverage') },
                    { key: 'WORKLOAD', label: t('roster.studio.subtab_workload') },
                    { key: 'BENCHMARK', label: t('roster.studio.subtab_benchmark') }
                  ].map((tb) => (
                    <button
                      key={tb.key}
                      type="button"
                      onClick={() => setPreviewSubTab(tb.key as any)}
                      className={`btn btn-sm py-1 px-2.5 rounded-2 ${
                        previewSubTab === tb.key ? 'btn-primary text-white fw-semibold' : 'btn-outline-secondary'
                      }`}
                      style={{ fontSize: '11.5px' }}
                    >
                      {tb.label}
                    </button>
                  ))}
                  {isPreviewEdited && (
                    <span
                      className="badge bg-info-subtle text-info border border-info-subtle ms-auto align-self-center"
                      style={{ fontSize: '10.5px' }}
                    >
                      {t('roster.studio.edited_badge')}
                    </span>
                  )}
                </div>

                {previewSubTab === 'SHIFTS' && (
                  <DeliberateRosterReviewTab
                    rotateForm={rotateForm}
                    rotatePreviewData={rotatePreviewData}
                    previewShiftsToRender={previewShiftsToRender}
                    previewFilterSearch={previewFilterSearch}
                    onSearchChange={setPreviewFilterSearch}
                    reviewStatuses={reviewStatuses}
                    onMarkRowStatus={(shiftId, status) =>
                      setReviewStatuses((prev) => ({ ...prev, [shiftId]: status }))
                    }
                    onApproveAllValidRows={() => {
                      const nextStatuses: Record<string, 'PENDING_REVIEW' | 'APPROVED' | 'MODIFIED'> = {};
                      const invalidIds = new Set(
                        (rotatePreviewData?.audit?.item_violations || []).map((v: any) => v.shift_id)
                      );
                      for (const sh of rotatePreviewData?.shifts || []) {
                        nextStatuses[sh.id] = invalidIds.has(sh.id)
                          ? reviewStatuses[sh.id] || 'PENDING_REVIEW'
                          : 'APPROVED';
                      }
                      setReviewStatuses(nextStatuses);
                    }}
                    onInlineSwap={handleInlinePreviewSwap}
                    onReimportValidated={(validatedData) => {
                      const updatedStatuses: Record<string, 'PENDING_REVIEW' | 'APPROVED' | 'MODIFIED'> = {};
                      for (const s of validatedData?.shifts || []) {
                        updatedStatuses[s.id] = 'MODIFIED';
                      }
                      setRotatePreviewData((prev: any) =>
                        prev
                          ? {
                              ...prev,
                              shifts: validatedData.shifts || prev.shifts,
                              audit: validatedData.audit || prev.audit,
                              coverage_matrix: validatedData.coverage_matrix || prev.coverage_matrix,
                              staff_workload: validatedData.staff_workload || prev.staff_workload,
                              is_stale_against_db: validatedData.is_stale_against_db
                            }
                          : validatedData
                      );
                      setReviewStatuses(updatedStatuses);
                      setIsPreviewEdited(true);
                    }}
                    isValidating={isValidatingDraft}
                    onValidateWithServer={handleValidateDraftWithServer}
                    tableMaxHeight={isModalMode ? '310px' : '460px'}
                  />
                )}

                {previewSubTab === 'COVERAGE' && (
                  <div
                    className="table-responsive border rounded-2"
                    style={{ maxHeight: isModalMode ? '320px' : '460px', overflowY: 'auto' }}
                  >
                    <table className="table table-sm align-middle mb-0" style={{ fontSize: '11.5px' }}>
                      <thead className="table-light sticky-top">
                        <tr>
                          <th>{t('roster.studio.cov_date')}</th>
                          {rotatePreviewData.rotation_model === '2CA_3KIP' ? (
                            <>
                              <th>{t('roster.studio.cov_day_shift')}</th>
                              <th>{t('roster.studio.cov_night_shift')}</th>
                            </>
                          ) : rotatePreviewData.rotation_model === 'HYBRID_OFFICE_NIGHT' ? (
                            <>
                              <th>{t('roster.studio.cov_office_col')}</th>
                              <th>{t('roster.studio.cov_duty_col')}</th>
                            </>
                          ) : (
                            <>
                              <th>{t('roster.studio.cov_ca1')}</th>
                              <th>{t('roster.studio.cov_ca2')}</th>
                              <th>{t('roster.studio.cov_ca3')}</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {(rotatePreviewData.coverage_matrix || []).map((day: any) => (
                          <tr key={day.date}>
                            <td className="font-mono fw-semibold">
                              <div>{day.date}</div>
                              <div className="d-flex flex-wrap gap-1 mt-0.5">
                                {day.is_weekend ? (
                                  <span className="badge bg-light text-secondary border" style={{ fontSize: '9.5px' }}>
                                    {t('roster.studio.cov_weekend')}
                                  </span>
                                ) : null}
                                {day.is_excluded_date ? (
                                  <span className="badge bg-warning-subtle text-dark border border-warning" style={{ fontSize: '9.5px' }}>
                                    OFF
                                  </span>
                                ) : null}
                                {day.post_night_off_count > 0 ? (
                                  <span className="badge bg-info-subtle text-dark border border-info-subtle" style={{ fontSize: '9.5px' }}>
                                    {t('roster.studio.wl_ra_truc')}: {day.post_night_off_count}
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            {(day.slots || []).map((sl: any) => {
                              const bg =
                                sl.status === 'UNDERSTAFFED'
                                  ? '#fce8e6'
                                  : sl.status === 'REBALANCED'
                                  ? '#fef7e0'
                                  : '#e6f4ea';
                              const color =
                                sl.status === 'UNDERSTAFFED'
                                  ? '#b3261e'
                                  : sl.status === 'REBALANCED'
                                  ? '#5f370e'
                                  : '#137333';
                              return (
                                <td key={`${day.date}-${sl.shift_type}`} style={{ backgroundColor: bg, color }}>
                                  <div className="font-mono fw-semibold">
                                    {t('roster.studio.cov_doc_short')} {sl.doctors}
                                    {sl.required_doctors !== undefined && sl.total_required > 0 ? `/${sl.required_doctors}` : ''} |{' '}
                                    {t('roster.studio.cov_nur_short')} {sl.nurses}
                                    {sl.required_nurses !== undefined && sl.total_required > 0 ? `/${sl.required_nurses}` : ''} |{' '}
                                    {t('roster.studio.cov_tech_short')} {sl.technicians}
                                    {sl.required_technicians !== undefined && sl.total_required > 0 ? `/${sl.required_technicians}` : ''}
                                  </div>
                                  <div style={{ fontSize: '10px' }}>
                                    {sl.team_code?.replace('TEAM_', t('roster.studio.cov_team_prefix'))} | {t('roster.studio.cov_total')} {sl.total}
                                    {sl.total_required > 0 ? `/${sl.total_required}` : ''}
                                    {sl.backfilled_count > 0 ? ` (${t('roster.studio.cov_backfilled')} ${sl.backfilled_count})` : ''}
                                    {sl.status === 'UNDERSTAFFED' ? ` ${t('roster.studio.cov_understaffed')}` : ''}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {previewSubTab === 'WORKLOAD' && (
                  <div
                    className="table-responsive border rounded-2"
                    style={{ maxHeight: isModalMode ? '320px' : '460px', overflowY: 'auto' }}
                  >
                    <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '11.5px' }}>
                      <thead className="table-light sticky-top">
                        <tr>
                          <th>{t('roster.studio.wl_staff')}</th>
                          <th>{t('roster.studio.wl_role')}</th>
                          {rotatePreviewData.rotation_model === 'HYBRID_OFFICE_NIGHT' ? (
                            <>
                              <th className="text-center">{t('roster.studio.wl_office')}</th>
                              <th className="text-center">{t('roster.studio.wl_ra_truc')}</th>
                            </>
                          ) : (
                            <>
                              <th className="text-center">{t('roster.studio.wl_morning')}</th>
                              <th className="text-center">{t('roster.studio.wl_afternoon')}</th>
                            </>
                          )}
                          <th className="text-center">{t('roster.studio.wl_night')}</th>
                          <th className="text-center">{t('roster.studio.wl_weekend')}</th>
                          <th className="text-center">{t('roster.studio.wl_backfill')}</th>
                          <th className="text-end">{t('roster.studio.wl_hours')}</th>
                          <th className="text-center">{t('roster.studio.wl_hist_nights')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(rotatePreviewData.staff_workload || []).map((w: any) => (
                          <tr key={w.staff_id}>
                            <td>
                              <div className="fw-semibold text-dark">{w.staff_name}</div>
                              <div className="text-muted font-mono" style={{ fontSize: '10px' }}>
                                {w.staff_id}
                              </div>
                            </td>
                            <td>
                              <span className="badge bg-light text-secondary border">{w.role}</span>
                            </td>
                            {rotatePreviewData.rotation_model === 'HYBRID_OFFICE_NIGHT' ? (
                              <>
                                <td className="text-center font-mono">{w.office_shifts || 0}</td>
                                <td className="text-center font-mono text-secondary">{w.post_night_off_days || 0}</td>
                              </>
                            ) : (
                              <>
                                <td className="text-center font-mono">{w.morning_shifts}</td>
                                <td className="text-center font-mono">{w.afternoon_shifts}</td>
                              </>
                            )}
                            <td className="text-center font-mono fw-semibold text-primary">{w.night_shifts}</td>
                            <td className="text-center font-mono">{w.weekend_shifts}</td>
                            <td className="text-center font-mono">{w.backfill_shifts}</td>
                            <td className="text-end font-mono fw-semibold">{w.total_hours}h</td>
                            <td className="text-center font-mono text-muted">{w.historical_nights_30d}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {previewSubTab === 'BENCHMARK' && (
                  <ScenarioBenchmarkLab
                    liveBenchmark={rotatePreviewData.benchmark}
                    startDate={rotateForm.start_date}
                    endDate={rotateForm.end_date}
                  />
                )}

                {(() => {
                  const totalShifts = (rotatePreviewData.shifts || []).length;
                  const pendingCnt = (rotatePreviewData.shifts || []).filter(
                    (s: any) => (reviewStatuses[s.id] || 'PENDING_REVIEW') !== 'APPROVED'
                  ).length;
                  const violationCnt = rotatePreviewData.audit?.total_violations || 0;
                  const isLocked =
                    pendingCnt > 0 || violationCnt > 0 || Boolean(rotatePreviewData.is_stale_against_db);

                  return (
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-2 border-top">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary px-3"
                        onClick={() => setRotatePreviewData(null)}
                        disabled={isSubmitting}
                      >
                        &lsaquo; {t('roster.studio.back_edit')}
                      </button>
                      <div className="d-flex align-items-center gap-2">
                        {isLocked && (
                          <span className="text-danger small" style={{ fontSize: '11px' }}>
                            {violationCnt > 0
                              ? `${violationCnt} ${t('roster.studio.lock_violations')}`
                              : rotatePreviewData.is_stale_against_db
                              ? t('roster.studio.lock_stale')
                              : totalShifts > 0
                              ? `${t('roster.studio.lock_pending_prefix')} ${pendingCnt}/${totalShifts} ${t('roster.studio.lock_pending_suffix')}`
                              : ''}
                          </span>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-success text-white px-3 d-flex align-items-center gap-1.5"
                          onClick={handleConfirmAutoRotate}
                          disabled={isSubmitting || isLocked}
                        >
                          <Check size={14} />
                          <span>
                            {isSubmitting
                              ? t('roster.studio.saving_db')
                              : `${t('roster.studio.publish_btn')} (${rotatePreviewData.count} ${t('roster.studio.shift_unit')})`}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <Form onSubmit={handleAutoRotatePreview}>
                <div className="row g-3">
                  <div className={isModalMode ? 'col-12 d-flex flex-column gap-3' : 'col-12 col-lg-7 d-flex flex-column gap-3'}>
                    <Form.Group>
                      <Form.Label className="fw-semibold small text-dark d-flex align-items-center gap-1 mb-2">
                        <RotateCw size={14} className="text-primary" />
                        <span>{t('roster.studio.choose_model')}</span>
                      </Form.Label>
                      <div className="d-flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={`btn btn-sm flex-fill text-start p-2.5 rounded-2 border ${
                            rotateForm.rotation_model === '3CA_4KIP'
                              ? 'border-primary bg-primary-subtle text-primary fw-semibold'
                              : 'bg-white text-dark'
                          }`}
                          onClick={() => setRotateForm({ ...rotateForm, rotation_model: '3CA_4KIP' })}
                        >
                          <div className="d-flex align-items-center justify-content-between mb-1">
                            <span style={{ fontSize: '13px' }}>{t('roster.studio.model_3ca_title')}</span>
                            {rotateForm.rotation_model === '3CA_4KIP' && <Check size={14} className="text-primary" />}
                          </div>
                          <div className="small text-muted fw-normal" style={{ fontSize: '11px', lineHeight: '1.4' }}>
                            {t('roster.studio.model_3ca_desc')}
                          </div>
                        </button>

                        <button
                          type="button"
                          className={`btn btn-sm flex-fill text-start p-2.5 rounded-2 border ${
                            rotateForm.rotation_model === '2CA_3KIP'
                              ? 'border-primary bg-primary-subtle text-primary fw-semibold'
                              : 'bg-white text-dark'
                          }`}
                          onClick={() => setRotateForm({ ...rotateForm, rotation_model: '2CA_3KIP' })}
                        >
                          <div className="d-flex align-items-center justify-content-between mb-1">
                            <span style={{ fontSize: '13px' }}>{t('roster.studio.model_2ca_title')}</span>
                            {rotateForm.rotation_model === '2CA_3KIP' && <Check size={14} className="text-primary" />}
                          </div>
                          <div className="small text-muted fw-normal" style={{ fontSize: '11px', lineHeight: '1.4' }}>
                            {t('roster.studio.model_2ca_desc')}
                          </div>
                        </button>

                        <button
                          type="button"
                          className={`btn btn-sm flex-fill text-start p-2.5 rounded-2 border ${
                            rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT'
                              ? 'border-primary bg-primary-subtle text-primary fw-semibold'
                              : 'bg-white text-dark'
                          }`}
                          onClick={() => setRotateForm({ ...rotateForm, rotation_model: 'HYBRID_OFFICE_NIGHT' })}
                        >
                          <div className="d-flex align-items-center justify-content-between mb-1">
                            <span style={{ fontSize: '13px' }}>{t('roster.studio.model_hybrid_title')}</span>
                            {rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT' && <Check size={14} className="text-primary" />}
                          </div>
                          <div className="small text-muted fw-normal" style={{ fontSize: '11px', lineHeight: '1.4' }}>
                            {t('roster.studio.model_hybrid_desc')}
                          </div>
                        </button>
                      </div>
                    </Form.Group>

                    <div className="row g-2">
                      <div className="col-md-6">
                        <Form.Group>
                          <Form.Label className="fw-semibold small text-dark d-flex align-items-center gap-1">
                            <Building2 size={13} className="text-secondary" />
                            <span>{t('shifts.rotate_dept', 'Khoa Phòng Áp Dụng Xoay Kíp')} *</span>
                          </Form.Label>
                          <Form.Select
                            value={rotateForm.department_code}
                            onChange={(e) => {
                              const nextDept = e.target.value;
                              const preset = DEPT_ROTATE_PRESETS[nextDept];
                              if (preset) {
                                setRotateForm((prev) => ({
                                  ...prev,
                                  department_code: nextDept,
                                  rotation_model: preset.model,
                                  min_doctors: preset.min_doctors,
                                  min_nurses: preset.min_nurses,
                                  min_technicians: preset.min_technicians,
                                  min_crew_by_shift: buildDefaultCrewByShift(
                                    preset.min_doctors,
                                    preset.min_nurses,
                                    preset.min_technicians
                                  ),
                                  hybrid_night_slot_mode: preset.night_slot_mode || prev.hybrid_night_slot_mode,
                                  hybrid_weekend_24h:
                                    preset.weekend_24h !== undefined ? preset.weekend_24h : prev.hybrid_weekend_24h
                                }));
                              } else {
                                setRotateForm((prev) => ({ ...prev, department_code: nextDept }));
                              }
                            }}
                            disabled={isDeptHeadLocked}
                            required
                            style={{ fontSize: '13px' }}
                          >
                            {serverDepartments
                              .filter((dept) => !isDeptHeadLocked || dept.department_code === resolvedDefaultDept)
                              .map((dept) => (
                                <option key={dept.department_code} value={dept.department_code}>
                                  {dept.name} ({dept.department_code})
                                </option>
                              ))}
                          </Form.Select>
                        </Form.Group>
                      </div>

                      <div className="col-md-3">
                        <Form.Group>
                          <Form.Label className="fw-semibold small text-dark">{t('shifts.date_from', 'Từ Ngày')}</Form.Label>
                          <Form.Control
                            type="date"
                            value={rotateForm.start_date}
                            onChange={(e) => setRotateForm({ ...rotateForm, start_date: e.target.value })}
                            required
                            style={{ fontSize: '13px' }}
                          />
                        </Form.Group>
                      </div>
                      <div className="col-md-3">
                        <Form.Group>
                          <Form.Label className="fw-semibold small text-dark">{t('shifts.date_to', 'Đến Ngày')}</Form.Label>
                          <Form.Control
                            type="date"
                            value={rotateForm.end_date}
                            onChange={(e) => setRotateForm({ ...rotateForm, end_date: e.target.value })}
                            required
                            style={{ fontSize: '13px' }}
                          />
                        </Form.Group>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-2 border bg-light d-flex flex-column gap-2">
                      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <div className="fw-semibold text-dark small" style={{ fontSize: '12px' }}>
                          {t('roster.studio.min_crew_title')}
                        </div>
                        <Form.Check
                          type="switch"
                          id={`per-shift-crew-toggle-${isModalMode ? 'modal' : 'hr'}`}
                          label={t('roster.studio.per_shift_toggle')}
                          checked={rotateForm.use_per_shift_crew}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setRotateForm((prev) => ({
                              ...prev,
                              use_per_shift_crew: checked,
                              min_crew_by_shift: checked
                                ? buildDefaultCrewByShift(prev.min_doctors, prev.min_nurses, prev.min_technicians)
                                : prev.min_crew_by_shift
                            }));
                          }}
                          className="small text-primary mb-0"
                          style={{ fontSize: '11.5px' }}
                        />
                      </div>

                      {!rotateForm.use_per_shift_crew ? (
                        <div className="row g-2">
                          <div className="col-4">
                            <Form.Label className="small text-muted mb-0.5" style={{ fontSize: '11px' }}>
                              {t('roster.studio.min_doc')}
                            </Form.Label>
                            <Form.Control
                              type="number"
                              min={0}
                              max={20}
                              size="sm"
                              value={rotateForm.min_doctors}
                              onChange={(e) =>
                                setRotateForm({ ...rotateForm, min_doctors: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="font-mono"
                            />
                          </div>
                          <div className="col-4">
                            <Form.Label className="small text-muted mb-0.5" style={{ fontSize: '11px' }}>
                              {t('roster.studio.min_nur')}
                            </Form.Label>
                            <Form.Control
                              type="number"
                              min={0}
                              max={20}
                              size="sm"
                              value={rotateForm.min_nurses}
                              onChange={(e) =>
                                setRotateForm({ ...rotateForm, min_nurses: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="font-mono"
                            />
                          </div>
                          <div className="col-4">
                            <Form.Label className="small text-muted mb-0.5" style={{ fontSize: '11px' }}>
                              {t('roster.studio.min_tech')}
                            </Form.Label>
                            <Form.Control
                              type="number"
                              min={0}
                              max={20}
                              size="sm"
                              value={rotateForm.min_technicians}
                              onChange={(e) =>
                                setRotateForm({
                                  ...rotateForm,
                                  min_technicians: Math.max(0, Number(e.target.value) || 0)
                                })
                              }
                              className="font-mono"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="d-flex flex-column gap-1.5" data-testid="per-shift-crew-matrix">
                          <div className="text-muted" style={{ fontSize: '11px' }}>
                            {t('roster.studio.per_shift_hint')}
                          </div>
                          <div className="table-responsive">
                            <table className="table table-sm table-bordered align-middle mb-0 bg-white" style={{ fontSize: '11.5px' }}>
                              <thead className="table-light">
                                <tr>
                                  <th>{t('roster.studio.per_shift_shift_col')}</th>
                                  <th className="text-center" style={{ width: '74px' }}>{t('roster.studio.per_shift_doc_col')}</th>
                                  <th className="text-center" style={{ width: '74px' }}>{t('roster.studio.per_shift_nur_col')}</th>
                                  <th className="text-center" style={{ width: '74px' }}>{t('roster.studio.per_shift_tech_col')}</th>
                                  <th className="text-center" style={{ width: '68px' }}>{t('roster.studio.per_shift_total_col')}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {getActivePerShiftKeys().map((shiftKey) => {
                                  const quota = rotateForm.min_crew_by_shift[shiftKey] || {
                                    DOCTOR: rotateForm.min_doctors,
                                    NURSE: rotateForm.min_nurses,
                                    TECHNICIAN: rotateForm.min_technicians
                                  };
                                  const total = quota.DOCTOR + quota.NURSE + quota.TECHNICIAN;
                                  const label =
                                    rotateForm.rotation_model === '2CA_3KIP'
                                      ? shiftKey === 'MORNING'
                                        ? t('roster.studio.per_shift_day_10h')
                                        : t('roster.studio.per_shift_night_14h')
                                      : rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT'
                                        ? shiftKey === 'ON_CALL'
                                          ? t('roster.studio.per_shift_oncall_24h')
                                          : t('roster.studio.per_shift_night_hybrid')
                                        : shiftKey === 'MORNING'
                                          ? t('roster.studio.per_shift_morning')
                                          : shiftKey === 'AFTERNOON'
                                            ? t('roster.studio.per_shift_afternoon')
                                            : t('roster.studio.per_shift_night');

                                  const updateCell = (role: 'DOCTOR' | 'NURSE' | 'TECHNICIAN', val: number) => {
                                    setRotateForm((prev) => ({
                                      ...prev,
                                      min_crew_by_shift: {
                                        ...prev.min_crew_by_shift,
                                        [shiftKey]: {
                                          ...(prev.min_crew_by_shift[shiftKey] || {
                                            DOCTOR: prev.min_doctors,
                                            NURSE: prev.min_nurses,
                                            TECHNICIAN: prev.min_technicians
                                          }),
                                          [role]: Math.max(0, Math.min(20, Math.floor(Number(val) || 0)))
                                        }
                                      }
                                    }));
                                  };

                                  return (
                                    <tr key={shiftKey} data-testid={`per-shift-row-${shiftKey}`}>
                                      <td className="fw-medium text-dark">{label}</td>
                                      <td>
                                        <Form.Control
                                          type="number"
                                          min={0}
                                          max={20}
                                          size="sm"
                                          aria-label={`${label} ${t('roster.studio.per_shift_doc_col')}`}
                                          value={quota.DOCTOR}
                                          onChange={(e) => updateCell('DOCTOR', Number(e.target.value))}
                                          className="font-mono text-center px-1"
                                        />
                                      </td>
                                      <td>
                                        <Form.Control
                                          type="number"
                                          min={0}
                                          max={20}
                                          size="sm"
                                          aria-label={`${label} ${t('roster.studio.per_shift_nur_col')}`}
                                          value={quota.NURSE}
                                          onChange={(e) => updateCell('NURSE', Number(e.target.value))}
                                          className="font-mono text-center px-1"
                                        />
                                      </td>
                                      <td>
                                        <Form.Control
                                          type="number"
                                          min={0}
                                          max={20}
                                          size="sm"
                                          aria-label={`${label} ${t('roster.studio.per_shift_tech_col')}`}
                                          value={quota.TECHNICIAN}
                                          onChange={(e) => updateCell('TECHNICIAN', Number(e.target.value))}
                                          className="font-mono text-center px-1"
                                        />
                                      </td>
                                      <td className="text-center">
                                        <span
                                          className="badge bg-primary-subtle text-primary border border-primary-subtle font-mono"
                                          data-testid={`per-shift-total-${shiftKey}`}
                                        >
                                          {total}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          {!rotateForm.enable_auto_backfill && (
                            <div className="text-warning-emphasis" style={{ fontSize: '11px' }}>
                              {t('roster.studio.per_shift_backfill_warn')}
                            </div>
                          )}
                        </div>
                      )}

                      <Form.Check
                        type="checkbox"
                        id={`auto-backfill-toggle-${isModalMode ? 'modal' : 'hr'}`}
                        label={t('roster.studio.autobackfill_label')}
                        checked={rotateForm.enable_auto_backfill}
                        onChange={(e) => setRotateForm({ ...rotateForm, enable_auto_backfill: e.target.checked })}
                        className="small text-dark"
                        style={{ fontSize: '11.5px' }}
                      />
                    </div>

                    {rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT' && (
                      <div className="p-2.5 rounded-2 border bg-white d-flex flex-column gap-2" data-testid="hybrid-config-box">
                        <div className="fw-semibold text-primary small" style={{ fontSize: '12px' }}>
                          {t('roster.studio.hybrid_cfg_title')}
                        </div>
                        <div className="row g-2">
                          <div className="col-md-8">
                            <Form.Label className="small text-muted mb-0.5" style={{ fontSize: '11px' }}>
                              {t('roster.studio.hybrid_night_slot')}
                            </Form.Label>
                            <Form.Select
                              size="sm"
                              value={rotateForm.hybrid_night_slot_mode}
                              onChange={(e) =>
                                setRotateForm({
                                  ...rotateForm,
                                  hybrid_night_slot_mode: e.target.value as 'NIGHT_21_07' | 'NIGHT_1630_0730'
                                })
                              }
                            >
                              <option value="NIGHT_1630_0730">{t('roster.studio.hybrid_night_1630')}</option>
                              <option value="NIGHT_21_07">{t('roster.studio.hybrid_night_21')}</option>
                            </Form.Select>
                          </div>
                          <div className="col-md-4">
                            <Form.Label className="small text-muted mb-0.5" style={{ fontSize: '11px' }}>
                              {t('roster.studio.hybrid_min_day')}
                            </Form.Label>
                            <Form.Control
                              type="number"
                              min={0}
                              max={20}
                              size="sm"
                              value={rotateForm.hybrid_min_day_office}
                              onChange={(e) =>
                                setRotateForm({
                                  ...rotateForm,
                                  hybrid_min_day_office: Math.max(0, Number(e.target.value) || 0)
                                })
                              }
                              className="font-mono"
                            />
                          </div>
                        </div>
                        <Form.Check
                          type="checkbox"
                          id={`hybrid-weekend-24h-${isModalMode ? 'modal' : 'hr'}`}
                          label={t('roster.studio.hybrid_weekend_24h')}
                          checked={rotateForm.hybrid_weekend_24h}
                          onChange={(e) => setRotateForm({ ...rotateForm, hybrid_weekend_24h: e.target.checked })}
                          className="small text-dark"
                          style={{ fontSize: '11.5px' }}
                        />
                      </div>
                    )}

                    {renderExcludeDatesPicker(
                      rotateForm.exclude_dates,
                      rotateExcludeInput,
                      setRotateExcludeInput,
                      (next) => setRotateForm((prev) => ({ ...prev, exclude_dates: next })),
                      isModalMode ? 'rotate-modal' : 'rotate-hr'
                    )}

                    <div className="p-2.5 rounded-2 border bg-light d-flex flex-column gap-2">
                      <div className="fw-semibold text-dark small" style={{ fontSize: '12px' }}>
                        {t('roster.studio.policy_title')}
                      </div>
                      <div className="row g-2">
                        <div className="col-6">
                          <Form.Label className="small text-muted mb-0.5" style={{ fontSize: '11px' }}>
                            {t('roster.studio.max_nights_label')}
                          </Form.Label>
                          <Form.Control
                            type="number"
                            min={1}
                            max={15}
                            size="sm"
                            placeholder={t('roster.studio.unlimited_placeholder')}
                            className="font-mono"
                            value={policyConstraints.max_night_shifts_per_staff}
                            onChange={(e) =>
                              setPolicyConstraints({
                                ...policyConstraints,
                                max_night_shifts_per_staff:
                                  e.target.value === '' ? '' : Math.max(1, Number(e.target.value) || 1)
                              })
                            }
                          />
                        </div>
                        <div className="col-6">
                          <Form.Label className="small text-muted mb-0.5" style={{ fontSize: '11px' }}>
                            {t('roster.studio.fairness_label')}
                          </Form.Label>
                          <Form.Select
                            size="sm"
                            value={policyConstraints.fairness_mode}
                            onChange={(e) =>
                              setPolicyConstraints({
                                ...policyConstraints,
                                fairness_mode: e.target.value as any
                              })
                            }
                            style={{ fontSize: '11.5px' }}
                          >
                            <option value="BALANCED_30D">{t('roster.studio.fairness_balanced')}</option>
                            <option value="PROTECT_FATIGUED">{t('roster.studio.fairness_fatigue')}</option>
                            <option value="MINIMIZE_NIGHT_SPREAD">{t('roster.studio.fairness_spread')}</option>
                          </Form.Select>
                        </div>
                      </div>

                      <Form.Check
                        type="checkbox"
                        id={`strict-11h-toggle-${isModalMode ? 'modal' : 'hr'}`}
                        label={t('roster.studio.strict_11h_label')}
                        checked={policyConstraints.strict_11h_turnaround}
                        onChange={(e) =>
                          setPolicyConstraints({
                            ...policyConstraints,
                            strict_11h_turnaround: e.target.checked
                          })
                        }
                        className="small text-dark"
                        style={{ fontSize: '11.5px' }}
                      />

                      <div className="row g-2 align-items-end pt-1 border-top">
                        <div className="col-5">
                          <label className="small text-muted mb-0.5" style={{ fontSize: '10.5px' }}>
                            {t('roster.studio.avoid_date_label')}
                          </label>
                          <Form.Select
                            size="sm"
                            style={{ fontSize: '11px' }}
                            value={avoidInputStaff}
                            onChange={(e) => setAvoidInputStaff(e.target.value)}
                          >
                            <option value="">{t('roster.studio.select_staff_opt')}</option>
                            {deptEmployeesForRotate.map((emp: any) => (
                              <option key={emp.employee_code} value={emp.employee_code}>
                                {emp.last_name} {emp.first_name} ({emp.employee_code})
                              </option>
                            ))}
                          </Form.Select>
                        </div>
                        <div className="col-4">
                          <Form.Control
                            type="date"
                            size="sm"
                            style={{ fontSize: '11px' }}
                            value={avoidInputDate}
                            onChange={(e) => setAvoidInputDate(e.target.value)}
                          />
                        </div>
                        <div className="col-3">
                          <button
                            type="button"
                            className="btn btn-xs btn-outline-secondary w-100 py-1"
                            style={{ fontSize: '11px' }}
                            onClick={() => {
                              if (!avoidInputStaff || !avoidInputDate) return;
                              setPolicyConstraints((prev) => ({
                                ...prev,
                                avoid_staff_dates: [
                                  ...prev.avoid_staff_dates,
                                  { staff_id: avoidInputStaff, date: avoidInputDate }
                                ]
                              }));
                            }}
                          >
                            {t('roster.studio.add_avoid_btn')}
                          </button>
                        </div>
                      </div>

                      <div className="row g-2 align-items-end">
                        <div className="col-4">
                          <label className="small text-muted mb-0.5" style={{ fontSize: '10.5px' }}>
                            {t('roster.studio.pin_shift_label')}
                          </label>
                          <Form.Select
                            size="sm"
                            style={{ fontSize: '11px' }}
                            value={pinInputStaff}
                            onChange={(e) => setPinInputStaff(e.target.value)}
                          >
                            <option value="">{t('roster.studio.select_staff_opt')}</option>
                            {deptEmployeesForRotate.map((emp: any) => (
                              <option key={emp.employee_code} value={emp.employee_code}>
                                {emp.last_name} {emp.first_name} ({emp.employee_code})
                              </option>
                            ))}
                          </Form.Select>
                        </div>
                        <div className="col-3">
                          <Form.Control
                            type="date"
                            size="sm"
                            style={{ fontSize: '11px' }}
                            value={pinInputDate}
                            onChange={(e) => setPinInputDate(e.target.value)}
                          />
                        </div>
                        <div className="col-3">
                          <Form.Select
                            size="sm"
                            style={{ fontSize: '11px' }}
                            value={pinInputShift}
                            onChange={(e) => setPinInputShift(e.target.value)}
                          >
                            <option value="MORNING">{t('roster.studio.pin_morning')}</option>
                            <option value="AFTERNOON">{t('roster.studio.pin_afternoon')}</option>
                            <option value="NIGHT">{t('roster.studio.pin_night')}</option>
                          </Form.Select>
                        </div>
                        <div className="col-2">
                          <button
                            type="button"
                            className="btn btn-xs btn-outline-primary w-100 py-1"
                            style={{ fontSize: '11px' }}
                            onClick={() => {
                              if (!pinInputStaff || !pinInputDate) return;
                              setPolicyConstraints((prev) => ({
                                ...prev,
                                pin_staff_shifts: [
                                  ...prev.pin_staff_shifts,
                                  { staff_id: pinInputStaff, date: pinInputDate, shift_type: pinInputShift }
                                ]
                              }));
                            }}
                          >
                            {t('roster.studio.add_pin_btn')}
                          </button>
                        </div>
                      </div>

                      {(policyConstraints.avoid_staff_dates.length > 0 ||
                        policyConstraints.pin_staff_shifts.length > 0) && (
                        <div className="d-flex flex-wrap gap-1 pt-1">
                          {policyConstraints.avoid_staff_dates.map((av, idx) => (
                            <span
                              key={`av-${idx}`}
                              className="badge bg-warning-subtle text-dark border border-warning d-inline-flex align-items-center gap-1"
                              style={{ fontSize: '10px' }}
                            >
                              {t('roster.studio.avoid_tag_prefix')} {av.staff_id} ({av.date})
                              <button
                                type="button"
                                className="btn-close"
                                style={{ fontSize: '7px' }}
                                onClick={() =>
                                  setPolicyConstraints((prev) => ({
                                    ...prev,
                                    avoid_staff_dates: prev.avoid_staff_dates.filter((_, i) => i !== idx)
                                  }))
                                }
                              />
                            </span>
                          ))}
                          {policyConstraints.pin_staff_shifts.map((pn, idx) => (
                            <span
                              key={`pn-${idx}`}
                              className="badge bg-primary-subtle text-primary border border-primary-subtle d-inline-flex align-items-center gap-1"
                              style={{ fontSize: '10px' }}
                            >
                              {t('roster.studio.pin_tag_prefix')} {pn.staff_id} ({pn.date} {pn.shift_type})
                              <button
                                type="button"
                                className="btn-close"
                                style={{ fontSize: '7px' }}
                                onClick={() =>
                                  setPolicyConstraints((prev) => ({
                                    ...prev,
                                    pin_staff_shifts: prev.pin_staff_shifts.filter((_, i) => i !== idx)
                                  }))
                                }
                              />
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right column (or stacked in Modal): Staff Picker */}
                  <div className={isModalMode ? 'col-12 d-flex flex-column gap-3' : 'col-12 col-lg-5 d-flex flex-column gap-3'}>
                    <div className="p-3 rounded-2 border bg-light" style={{ borderColor: '#cbd5e1' }}>
                      <div className="fw-semibold text-dark d-flex align-items-center gap-1.5 mb-1" style={{ fontSize: '13px' }}>
                        <RotateCw size={14} className="text-primary" />
                        <span>
                          {rotateForm.rotation_model === '2CA_3KIP'
                            ? t('roster.studio.card_2ca_title')
                            : rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT'
                            ? t('roster.studio.model_hybrid_title')
                            : t('roster.studio.card_3ca_title')}
                        </span>
                      </div>
                      <div className="text-muted small" style={{ fontSize: '11.5px', lineHeight: '1.5' }}>
                        {rotateForm.rotation_model === '2CA_3KIP'
                          ? t('roster.studio.card_2ca_desc')
                          : rotateForm.rotation_model === 'HYBRID_OFFICE_NIGHT'
                          ? t('roster.studio.model_hybrid_desc')
                          : t('roster.studio.card_3ca_desc')}
                      </div>
                    </div>

                    <Form.Group className="flex-grow-1 d-flex flex-column">
                      <div className="d-flex align-items-center justify-content-between mb-1.5">
                        <Form.Label className="fw-semibold small text-dark d-flex align-items-center gap-1 mb-0">
                          <Users size={13} className="text-secondary" />
                          <span>{t('roster.studio.pick_staff_title')}</span>
                          <span
                            className="badge bg-primary-subtle text-primary border border-primary-subtle ms-1"
                            style={{ fontSize: '10px' }}
                          >
                            {selectedStaffForRotate.length} / {deptEmployeesForRotate.length}
                          </span>
                        </Form.Label>
                        <div className="d-flex align-items-center gap-2">
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-decoration-none small"
                            style={{ fontSize: '11px' }}
                            onClick={() =>
                              setSelectedStaffForRotate(deptEmployeesForRotate.map((e: any) => e.employee_code))
                            }
                          >
                            {t('roster.studio.select_all')}
                          </button>
                          <span className="text-muted" style={{ fontSize: '11px' }}>|</span>
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-decoration-none small text-danger"
                            style={{ fontSize: '11px' }}
                            onClick={() => setSelectedStaffForRotate([])}
                          >
                            {t('roster.studio.clear_all')}
                          </button>
                        </div>
                      </div>

                      <div
                        className="p-2.5 rounded-2 border bg-white"
                        style={{ maxHeight: isModalMode ? '180px' : '420px', overflowY: 'auto', borderColor: '#e2e8f0' }}
                      >
                        {deptEmployeesForRotate.length > 0 ? (
                          deptEmployeesForRotate.map((emp: any) => {
                            const isChecked = selectedStaffForRotate.includes(emp.employee_code);
                            return (
                              <label
                                key={emp.employee_code}
                                className={`d-flex align-items-center justify-content-between p-2 rounded-2 mb-1 transition-all ${
                                  isChecked
                                    ? 'bg-primary-subtle border border-primary-subtle'
                                    : 'border border-transparent'
                                }`}
                                style={{ cursor: 'pointer' }}
                              >
                                <div className="d-flex align-items-center gap-2">
                                  <input
                                    type="checkbox"
                                    className="form-check-input mt-0"
                                    checked={isChecked}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setSelectedStaffForRotate([...selectedStaffForRotate, emp.employee_code]);
                                      } else {
                                        setSelectedStaffForRotate(
                                          selectedStaffForRotate.filter((c) => c !== emp.employee_code)
                                        );
                                      }
                                    }}
                                  />
                                  <div>
                                    <span className="fw-semibold text-dark small" style={{ fontSize: '12px' }}>
                                      {emp.last_name} {emp.first_name}
                                    </span>
                                    <span className="text-muted font-mono ms-1.5" style={{ fontSize: '11px' }}>
                                      {emp.employee_code}
                                    </span>
                                  </div>
                                </div>
                                <span
                                  className="badge bg-light text-secondary border font-normal"
                                  style={{ fontSize: '10px' }}
                                >
                                  {emp.specialty || emp.role}
                                </span>
                              </label>
                            );
                          })
                        ) : (
                          <div className="text-muted small text-center py-3">
                            {t('roster.studio.no_dept_staff')}
                          </div>
                        )}
                      </div>
                    </Form.Group>
                  </div>
                </div>

                <div className="d-flex justify-content-end gap-2 pt-3 mt-3 border-top">
                  {isModalMode && onClose && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary px-3"
                      onClick={onClose}
                      disabled={isGeneratingPreview}
                    >
                      {t('common.cancel', 'Hủy')}
                    </button>
                  )}
                  <button
                    type="submit"
                    className="btn btn-sm btn-primary text-white px-3 d-flex align-items-center gap-1.5"
                    disabled={
                      isGeneratingPreview ||
                      selectedStaffForRotate.length < (rotateForm.rotation_model === '2CA_3KIP' ? 3 : 4)
                    }
                  >
                    {isGeneratingPreview ? (
                      <span>{t('roster.studio.calculating_preview')}</span>
                    ) : (
                      <>
                        <Calendar size={14} />
                        <span>{t('roster.studio.preview_btn')}</span>
                      </>
                    )}
                  </button>
                </div>
              </Form>
            )}
          </>
        )}
      </div>
    </div>
  );
};
