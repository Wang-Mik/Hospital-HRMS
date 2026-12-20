import React, { useState, useEffect, useMemo } from 'react';
import { Modal, Form, Button, Alert } from 'react-bootstrap';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ShieldAlert,
  PhoneCall,
  Users,
  BarChart3,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  Search,
  ArrowUpRight,
  Radio,
  Filter,
  ShieldCheck,
  History,
  FileText,
  Calendar,
  XCircle,
  Eye
} from 'lucide-react';
import axiosClient from '../api/axiosClient';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/useTranslation';
import { localizeClinicalPrefix, getClinicalTitlePrefix } from '../utils/clinicalTitle';
import {
  surgeDispatchApi,
  AlertLevel,
  CallOutcome,
  SurgeDispatchSession
} from '../api/surgeDispatchApi';
import { ReportExportToolbar } from './common/ReportExportToolbar';

interface SurgeDispatchModalProps {
  show: boolean;
  onHide: () => void;
  departmentCode: string;
  departmentName?: string;
  onSuccess?: () => void;
}

export const SurgeDispatchModal: React.FC<SurgeDispatchModalProps> = ({
  show,
  onHide,
  departmentCode,
  departmentName,
  onSuccess
}) => {
  const { t, lang, locale } = useTranslation();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const isHospitalCoordinator = [
    'SUPER_ADMIN',
    'HOSPITAL_DIRECTOR',
    'VICE_DIRECTOR',
    'HR_MANAGER',
    'HEAD_OF_HR',
    'HR_STAFF',
    'HEAD_OF_GENERAL_PLANNING',
    'HEAD_OF_NURSING'
  ].includes(user?.role || '');

  const enforcedDeptCode =
    !isHospitalCoordinator && user?.department_code
      ? user.department_code
      : departmentCode && departmentCode !== 'ALL'
        ? departmentCode
        : 'DEP-HSTC';

  // Form & Navigation State
  const [targetDeptCode, setTargetDeptCode] = useState<string>(enforcedDeptCode);
  const [alertLevel, setAlertLevel] = useState<AlertLevel>('LEVEL_1_SURGE');
  const [reason, setReason] = useState<string>(t('surge.modal.default_reason'));
  const [staffType, setStaffType] = useState<'ANY' | 'DOCTOR' | 'NURSE'>('ANY');
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>('');
  const [activeSession, setActiveSession] = useState<SurgeDispatchSession | null>(null);
  const [modalTab, setModalTab] = useState<'DISPATCH' | 'TEAM' | 'ANALYTICS' | 'HISTORY'>('DISPATCH');
  const [isViewingHistoryInActive, setIsViewingHistoryInActive] = useState<boolean>(false);
  const [historyDeptFilter, setHistoryDeptFilter] = useState<string>('ALL');
  const [historyAlertFilter, setHistoryAlertFilter] = useState<string>('ALL');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('ALL');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [selectedDetailSession, setSelectedDetailSession] = useState<SurgeDispatchSession | null>(null);
  const [activePlaybookId, setActivePlaybookId] = useState<string | null>(null);
  const [teamSpec, setTeamSpec] = useState<{ DOCTOR: number; NURSE: number; TECHNICIAN: number }>({
    DOCTOR: 1,
    NURSE: 1,
    TECHNICIAN: 0
  });

  // Progressive Disclosure Toggles (Clean by default)
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [escalatePickerLevel, setEscalatePickerLevel] = useState<'LEVEL_2_DISASTER' | 'CODE_RED' | null>(null);
  const [escalateSelectedIds, setEscalateSelectedIds] = useState<string[]>([]);
  const [showRankBasis, setShowRankBasis] = useState<boolean>(false);
  const [showExcluded, setShowExcluded] = useState<boolean>(false);

  // Search, Filter & Pagination State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'ON_CALL' | 'INTERNAL' | 'CROSS'>('ALL');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 5;

  // Resolution State
  const [isResolving, setIsResolving] = useState<boolean>(false);
  const [resolutionNotes, setResolutionNotes] = useState<string>(t('surge.modal.default_resolve_notes'));

  // Feedback Alerts
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isHospitalCoordinator && user?.department_code) {
      setTargetDeptCode(user.department_code);
      setAlertLevel('LEVEL_1_SURGE');
    } else if (departmentCode && departmentCode !== 'ALL') {
      setTargetDeptCode(departmentCode);
    }
  }, [departmentCode, isHospitalCoordinator, user?.department_code]);

  // 0. Fetch Departments
  const { data: departmentsList = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const res = await axiosClient.get('/departments');
      return res.data?.data || [];
    },
    enabled: show
  });

  // 1. Check Active Dispatches
  const { data: activeDispatches } = useQuery({
    queryKey: ['activeSurgeDispatches', targetDeptCode],
    queryFn: () => surgeDispatchApi.getActiveDispatches(targetDeptCode),
    enabled: show && !!targetDeptCode
  });

  useEffect(() => {
    if (activeDispatches && activeDispatches.length > 0) {
      setActiveSession(activeDispatches[0]);
    } else {
      setActiveSession(null);
    }
  }, [activeDispatches]);

  // 2. Fetch Eligible Candidates + Playbooks + Team Builder + Benchmark
  const { data: candidatesData, isLoading: isCandidatesLoading } = useQuery({
    queryKey: [
      'surgeCandidates',
      targetDeptCode,
      staffType,
      alertLevel,
      teamSpec.DOCTOR,
      teamSpec.NURSE,
      teamSpec.TECHNICIAN
    ],
    queryFn: () =>
      surgeDispatchApi.getCandidates(
        targetDeptCode,
        staffType === 'ANY' ? undefined : staffType,
        alertLevel,
        teamSpec
      ),
    enabled: show && !!targetDeptCode && !activeSession
  });

  const { data: escalatePoolData, isLoading: isEscalatePoolLoading } = useQuery({
    queryKey: ['surgeEscalatePool', activeSession?.department_code || targetDeptCode, escalatePickerLevel],
    queryFn: () =>
      surgeDispatchApi.getCandidates(
        activeSession?.department_code || targetDeptCode,
        undefined,
        escalatePickerLevel || 'LEVEL_2_DISASTER'
      ),
    enabled: show && Boolean(activeSession) && Boolean(escalatePickerLevel) && isHospitalCoordinator
  });

  // 2B. Fetch SLA Analytics
  const { data: analyticsData } = useQuery({
    queryKey: ['surgeAnalytics', targetDeptCode],
    queryFn: () => surgeDispatchApi.getAnalytics(targetDeptCode),
    enabled: show && modalTab === 'ANALYTICS'
  });

  // 2C. Fetch Surge Dispatch History & Reports
  const {
    data: historyDispatches = [],
    isLoading: isHistoryLoading,
    refetch: refetchHistory
  } = useQuery({
    queryKey: ['surgeDispatchesHistory', historyDeptFilter, historyAlertFilter, historyStatusFilter],
    queryFn: () =>
      surgeDispatchApi.getDispatchHistory({
        department_code: historyDeptFilter !== 'ALL' ? historyDeptFilter : undefined,
        alert_level: historyAlertFilter !== 'ALL' ? historyAlertFilter : undefined,
        status: historyStatusFilter !== 'ALL' ? historyStatusFilter : undefined
      }),
    enabled: show && (modalTab === 'HISTORY' || isViewingHistoryInActive)
  });

  const playbooks = candidatesData?.playbooks || [];
  const rapidResponseTeam = candidatesData?.rapid_response_team || null;
  const surgeBenchmark = candidatesData?.benchmark || null;
  const candidateList = useMemo(
    () => candidatesData?.candidates || candidatesData?.top_candidates || [],
    [candidatesData]
  );
  const excludedList = candidatesData?.excluded_candidates || [];
  const isMultiResponderLevel = (lvl?: AlertLevel | string) =>
    lvl === 'LEVEL_2_DISASTER' ||
    lvl === 'LEVEL_2_SURGE' ||
    lvl === 'LEVEL_3_SURGE' ||
    lvl === 'CODE_RED';
  const isMultiSelectMode = isMultiResponderLevel(alertLevel);

  // Filter candidates
  const filteredCandidates = useMemo(() => {
    let list = [...candidateList];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((c) => {
        const name = (c.full_name || c.staff_name || '').toLowerCase();
        const id = (c.staff_id || '').toLowerCase();
        const spec = (c.specialty || '').toLowerCase();
        const role = (c.job_title || c.role || '').toLowerCase();
        return name.includes(q) || id.includes(q) || spec.includes(q) || role.includes(q);
      });
    }
    if (filterMode === 'ON_CALL') {
      list = list.filter((c) => c.has_on_call_today);
    } else if (filterMode === 'INTERNAL') {
      list = list.filter((c) => !c.is_cross_department);
    } else if (filterMode === 'CROSS') {
      list = list.filter((c) => c.is_cross_department);
    }
    return list;
  }, [candidateList, searchQuery, filterMode]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterMode, targetDeptCode, staffType, alertLevel]);

  const totalPages = Math.max(1, Math.ceil(filteredCandidates.length / pageSize));
  const paginatedCandidates = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredCandidates.slice(start, start + pageSize);
  }, [filteredCandidates, currentPage, pageSize]);

  const selectedCandidate = useMemo(() => {
    return (
      candidateList.find((c) => c.staff_id === selectedCandidateId) ||
      filteredCandidates[0] ||
      candidateList[0] ||
      null
    );
  }, [candidateList, filteredCandidates, selectedCandidateId]);

  useEffect(() => {
    if (candidateList.length > 0) {
      const stillExists = candidateList.some((c) => c.staff_id === selectedCandidateId);
      if (!selectedCandidateId || !stillExists) {
        setSelectedCandidateId(candidateList[0].staff_id);
      }
      const validSet = new Set(candidateList.map((c) => c.staff_id));
      setSelectedCandidateIds((prev) => {
        const kept = prev.filter((id) => validSet.has(id));
        const next = isMultiSelectMode
          ? (kept.length > 0 ? kept : candidateList.slice(0, 3).map((c) => c.staff_id))
          : [candidateList[0].staff_id];
        if (next.length === prev.length && next.every((v, i) => v === prev[i])) return prev;
        return next;
      });
    } else {
      setSelectedCandidateId((prev) => (prev === '' ? prev : ''));
      setSelectedCandidateIds((prev) => (prev.length === 0 ? prev : []));
    }
  }, [candidateList, selectedCandidateId, isMultiSelectMode]);

  const escalateAvailableCandidates = useMemo(() => {
    const existingSnap = activeSession?.candidates_snapshot || [];
    const blockedIds = new Set(
      existingSnap
        .filter((c) => c && (c.attempted || c.call_status === 'CALLING' || c.call_status === 'ACCEPTED' || c.call_status === 'UNREACHABLE' || c.call_status === 'REJECTED'))
        .map((c) => c.staff_id)
    );
    if (activeSession?.selected_staff_id) blockedIds.add(activeSession.selected_staff_id);
    const pool = escalatePoolData?.candidates || escalatePoolData?.top_candidates || [];
    return pool.filter((c) => c?.staff_id && !blockedIds.has(c.staff_id));
  }, [escalatePoolData, activeSession]);

  useEffect(() => {
    if (escalatePickerLevel && escalateAvailableCandidates.length > 0) {
      const autoTop = escalateAvailableCandidates.slice(0, 2).map((c) => c.staff_id);
      setEscalateSelectedIds((prev) => {
        if (autoTop.length === prev.length && autoTop.every((v, i) => v === prev[i])) return prev;
        return autoTop;
      });
    } else if (!escalatePickerLevel) {
      setEscalateSelectedIds((prev) => (prev.length === 0 ? prev : []));
    }
  }, [escalatePickerLevel, escalateAvailableCandidates]);

  // 3. Mutation: Create Dispatch
  const createDispatchMutation = useMutation({
    mutationFn: (payload: {
      department_code: string;
      alert_level: AlertLevel;
      reason: string;
      staff_type?: 'DOCTOR' | 'NURSE' | 'ANY';
      selected_candidate_id?: string;
      team_member_ids?: string[];
    }) => surgeDispatchApi.createDispatch(payload),
    onSuccess: (data) => {
      setActiveSession(data);
      setEscalatePickerLevel(null);
      setSuccessMessage(t('shifts.surge_dispatch_success'));
      setErrorMessage(null);
      queryClient.invalidateQueries({ queryKey: ['activeSurgeDispatches'] });
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
      if (onSuccess) onSuccess();
    },
    onError: (err: any) => {
      setErrorMessage(err.response?.data?.message || err.message || t('surge.modal.create_err'));
      setSuccessMessage(null);
    }
  });

  // 4. Mutation: Log Call Outcome
  const logCallMutation = useMutation({
    mutationFn: (payload: { dispatchId: string; outcome: CallOutcome; targetStaffId?: string }) =>
      surgeDispatchApi.logCallResult(payload.dispatchId, {
        call_outcome: payload.outcome,
        call_result: payload.outcome,
        target_staff_id: payload.targetStaffId
      }),
    onSuccess: (data, variables) => {
      if (data) setActiveSession(data);
      setSuccessMessage(
        variables.outcome === 'UNREACHABLE' || variables.outcome === 'REJECTED'
          ? t('shifts.surge_candidate_promoted_msg')
          : `${t('shifts.surge_call_logged')} ${t('surge.modal.call_extra_ok')}`
      );
      setErrorMessage(null);
      queryClient.invalidateQueries({ queryKey: ['activeSurgeDispatches'] });
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err: any) => {
      setErrorMessage(err.response?.data?.message || err.message || t('surge.modal.call_err'));
    }
  });

  // 5. Mutation: Escalate Cross-Department
  const escalateMutation = useMutation({
    mutationFn: (payload: {
      dispatchId: string;
      targetLevel: 'LEVEL_2_DISASTER' | 'CODE_RED';
      additionalStaffIds?: string[];
    }) =>
      surgeDispatchApi.escalateDispatch(payload.dispatchId, {
        target_alert_level: payload.targetLevel,
        additional_staff_ids: payload.additionalStaffIds
      }),
    onSuccess: (res) => {
      if (res.data) setActiveSession(res.data);
      setEscalatePickerLevel(null);
      setSuccessMessage(res.message || t('surge.modal.escalate_ok'));
      setErrorMessage(null);
      queryClient.invalidateQueries({ queryKey: ['activeSurgeDispatches'] });
    },
    onError: (err: any) => {
      setErrorMessage(err.response?.data?.message || err.message || t('surge.modal.escalate_err'));
    }
  });

  // 6. Mutation: Resolve Dispatch
  const resolveMutation = useMutation({
    mutationFn: (payload: { dispatchId: string; notes: string }) =>
      surgeDispatchApi.resolveDispatch(payload.dispatchId, {
        resolution_notes: payload.notes
      }),
    onSuccess: () => {
      setActiveSession(null);
      setIsResolving(false);
      setSuccessMessage(t('shifts.surge_resolved_success'));
      setErrorMessage(null);
      queryClient.invalidateQueries({ queryKey: ['activeSurgeDispatches'] });
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
      if (onSuccess) onSuccess();
    },
    onError: (err: any) => {
      setErrorMessage(err.response?.data?.message || err.message || t('surge.modal.resolve_err'));
    }
  });

  const toggleCandidateSelection = (staffId: string) => {
    if (!isMultiSelectMode) {
      setSelectedCandidateId(staffId);
      setSelectedCandidateIds([staffId]);
      return;
    }
    setSelectedCandidateIds((prev) => {
      if (prev.includes(staffId)) {
        const next = prev.filter((id) => id !== staffId);
        if (next.length > 0) setSelectedCandidateId(next[0]);
        return next;
      }
      const next = [...prev, staffId];
      if (!selectedCandidateId) setSelectedCandidateId(next[0]);
      return next;
    });
  };

  const handleStartDispatch = () => {
    if (!reason.trim()) {
      setErrorMessage(t('surge.modal.reason_required'));
      return;
    }
    setErrorMessage(null);
    const chosenIds = isMultiSelectMode
      ? selectedCandidateIds
      : selectedCandidateId
        ? [selectedCandidateId]
        : [];
    createDispatchMutation.mutate({
      department_code: targetDeptCode,
      alert_level: alertLevel,
      reason: reason.trim(),
      staff_type: staffType,
      selected_candidate_id: chosenIds[0] || selectedCandidateId || undefined,
      team_member_ids: isMultiSelectMode && chosenIds.length > 0 ? chosenIds : undefined
    });
  };

  const handleDispatchTeam = () => {
    if (!rapidResponseTeam?.members?.length) return;
    setErrorMessage(null);
    const teamIds = rapidResponseTeam.members.map((m) => m.staff_id);
    const effectiveLevel: AlertLevel =
      isHospitalCoordinator && alertLevel === 'LEVEL_1_SURGE' ? 'LEVEL_2_DISASTER' : alertLevel;
    createDispatchMutation.mutate({
      department_code: targetDeptCode,
      alert_level: effectiveLevel,
      reason: reason.trim() || t('surge.modal.default_reason'),
      selected_candidate_id: teamIds[0],
      team_member_ids: teamIds
    });
  };

  const handleDispatchSingleFromTeam = (staffId: string) => {
    setErrorMessage(null);
    createDispatchMutation.mutate({
      department_code: targetDeptCode,
      alert_level: alertLevel,
      reason: reason.trim() || t('surge.modal.default_reason'),
      selected_candidate_id: staffId,
      team_member_ids: [staffId]
    });
  };

  const handleLogCall = (outcome: CallOutcome, targetStaffId?: string) => {
    if (!activeSession) return;
    const sessionId = activeSession.dispatch_id || activeSession.id;
    if (!sessionId) return;
    logCallMutation.mutate({ dispatchId: sessionId, outcome, targetStaffId });
  };

  const handleConfirmResolve = () => {
    if (!activeSession) return;
    const sessionId = activeSession.dispatch_id || activeSession.id;
    if (!sessionId) return;
    resolveMutation.mutate({ dispatchId: sessionId, notes: resolutionNotes });
  };

  const renderLevelPill = (level: AlertLevel) => {
    if (level === 'CODE_RED') {
      return (
        <span
          className="d-inline-flex align-items-center px-2 py-0.5 rounded-2 fw-semibold"
          style={{ fontSize: '11.5px', backgroundColor: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' }}
        >
          {t('surge.level.code_red')}
        </span>
      );
    }
    if (level === 'LEVEL_2_DISASTER') {
      return (
        <span
          className="d-inline-flex align-items-center px-2 py-0.5 rounded-2 fw-semibold"
          style={{ fontSize: '11.5px', backgroundColor: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' }}
        >
          {t('surge.level.level_2')}
        </span>
      );
    }
    return (
      <span
        className="d-inline-flex align-items-center px-2 py-0.5 rounded-2 fw-semibold"
        style={{ fontSize: '11.5px', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}
      >
        {t('surge.level.level_1')}
      </span>
    );
  };

  const renderTierPill = (tier?: number, tierLabel?: string) => {
    const tNum = Number(tier ?? 2);
    const label =
      tierLabel ||
      (tNum === 1
        ? t('surge.modal.tier_1')
        : tNum === 2
          ? t('surge.modal.tier_2')
          : tNum === 3
            ? t('surge.modal.tier_3')
            : t('surge.modal.tier_4'));

    const styles: Record<number, { bg: string; color: string; border: string }> = {
      1: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
      2: { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
      3: { bg: '#f1f5f9', color: '#334155', border: '#cbd5e1' },
      4: { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' }
    };
    const st = styles[tNum] || styles[2];

    return (
      <span
        className="d-inline-flex align-items-center px-2 py-0.5 rounded-2 fw-medium text-nowrap"
        style={{
          fontSize: '11.5px',
          backgroundColor: st.bg,
          color: st.color,
          border: `1px solid ${st.border}`
        }}
      >
        {label}
      </span>
    );
  };

  const renderResponsePill = (status: string, etaMinutes?: number) => {
    switch (status) {
      case 'ACCEPTED':
      case 'ACCEPTED_15M':
      case 'ACCEPTED_30M': {
        const is30m = status === 'ACCEPTED_30M' || etaMinutes === 30;
        return (
          <span
            className="d-inline-flex align-items-center gap-1 px-2 py-0.5 rounded-2 fw-medium"
            style={{ fontSize: '11.5px', backgroundColor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}
          >
            <CheckCircle2 size={12} />
            {is30m ? t('shifts.surge_resp_accepted_30m') : t('shifts.surge_resp_accepted_15m')}
          </span>
        );
      }
      case 'UNREACHABLE':
        return (
          <span
            className="d-inline-flex align-items-center px-2 py-0.5 rounded-2 fw-medium"
            style={{ fontSize: '11.5px', backgroundColor: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' }}
          >
            {t('shifts.surge_resp_unreachable')}
          </span>
        );
      case 'REJECTED':
        return (
          <span
            className="d-inline-flex align-items-center px-2 py-0.5 rounded-2 fw-medium"
            style={{ fontSize: '11.5px', backgroundColor: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' }}
          >
            {t('shifts.surge_resp_rejected')}
          </span>
        );
      case 'PENDING':
      default:
        return (
          <span
            className="d-inline-flex align-items-center gap-1 px-2 py-0.5 rounded-2 fw-medium"
            style={{ fontSize: '11.5px', backgroundColor: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1' }}
          >
            <Clock size={12} />
            {t('shifts.surge_resp_pending')}
          </span>
        );
    }
  };

  const renderDonorPill = (riskLevel?: string, summary?: string) => {
    if (!riskLevel) return null;
    if (riskLevel === 'CRITICAL_SHORTAGE') {
      return (
        <span
          className="px-1.5 rounded-1 fw-medium"
          style={{
            fontSize: '10px',
            lineHeight: '16px',
            backgroundColor: '#fef2f2',
            color: '#b91c1c',
            border: '1px solid #fecaca'
          }}
          title={summary}
        >
          {t('surge.modal.donor_critical')}
        </span>
      );
    }
    if (riskLevel === 'CAUTION') {
      return (
        <span
          className="px-1.5 rounded-1 fw-medium"
          style={{
            fontSize: '10px',
            lineHeight: '16px',
            backgroundColor: '#fffbeb',
            color: '#b45309',
            border: '1px solid #fde68a'
          }}
          title={summary}
        >
          {t('surge.modal.donor_caution')}
        </span>
      );
    }
    return null;
  };

  // Compact micro-pill for >200h monthly OT ceiling (Q2)
  const renderOvertimeCapTag = (isOvertimeCap?: boolean, monthHours?: number) => {
    if (!isOvertimeCap && Number(monthHours ?? 0) <= 200) return null;
    return (
      <span
        className="px-1.5 rounded-1 fw-medium text-nowrap"
        style={{
          fontSize: '10px',
          lineHeight: '16px',
          backgroundColor: '#fff7ed',
          color: '#c2410c',
          border: '1px solid #fed7aa'
        }}
        title={t('surge.modal.ot_cap_title')}
      >
        {t('surge.modal.ot_cap_badge')}
      </span>
    );
  };

  const renderNameWithClinicalPrefix = (name: string, prefix?: string, role?: string) => {
    const cleanName = (name || '').trim();
    const prefixMatch = cleanName.match(/^(TS\.BS\.|BS\.CKII\.|BS\.CKI\.|ThS\.BS\.|BS\.|ĐD\.CKII\.|ĐD\.CKI\.|ThS\.ĐD\.|CN\.ĐD\.|ĐD\.|ThS\.KTV\.|CN\.KTV\.|KTV\.)\s*(.*)$/i);
    let resolvedPrefix = '';
    let displayCoreName = cleanName;
    if (prefixMatch) {
      resolvedPrefix = localizeClinicalPrefix(prefixMatch[1], lang);
      displayCoreName = prefixMatch[2].trim();
    } else if (!/^(MD,\s*PhD|Sr\.\s*Spec\.|Spec\.|MSc,|BSN,|BSc,|Dr\.|RN\b|Tech\b)/i.test(cleanName)) {
      resolvedPrefix = prefix
        ? localizeClinicalPrefix(prefix, lang)
        : getClinicalTitlePrefix(role, undefined, undefined, lang);
    }
    return (
      <span className="d-inline-flex align-items-baseline gap-1 text-nowrap">
        {resolvedPrefix ? (
          <span className="fw-semibold" style={{ color: '#1e40af' }}>
            {resolvedPrefix}
          </span>
        ) : null}
        <span className="fw-semibold text-dark">{displayCoreName}</span>
      </span>
    );
  };

  const getRoleBucketLabel = (bucket?: string) => {
    const b = String(bucket || '').toUpperCase();
    if (b === 'DOCTOR') return t('surge.modal.bucket_doctor');
    if (b === 'NURSE') return t('surge.modal.bucket_nurse');
    if (b === 'TECHNICIAN') return t('surge.modal.bucket_tech');
    return bucket || t('surge.modal.bucket_other');
  };

  const selectedDeptObj = departmentsList.find((d: any) => d.department_code === targetDeptCode);
  const displayDeptName = selectedDeptObj?.name || departmentName || targetDeptCode;

  const isAccepted =
    activeSession?.response_status === 'ACCEPTED' ||
    activeSession?.response_status === 'ACCEPTED_15M' ||
    activeSession?.response_status === 'ACCEPTED_30M';

  // Filter history dispatches by search term
  const filteredHistory = useMemo(() => {
    if (!historyDispatches || !Array.isArray(historyDispatches)) return [];
    if (!historySearch.trim()) return historyDispatches;
    const q = historySearch.toLowerCase().trim();
    return historyDispatches.filter((item: any) => {
      const matchId = String(item.dispatch_id || item.id || '').toLowerCase().includes(q);
      const matchReason = String(item.reason || '').toLowerCase().includes(q);
      const matchDept = String(item.department_name || item.department_code || '').toLowerCase().includes(q);
      const matchStaff = String(item.responder_name || item.selected_staff_id || '').toLowerCase().includes(q);
      const matchInitiator = String(item.initiator_name || item.initiated_by || '').toLowerCase().includes(q);
      return matchId || matchReason || matchDept || matchStaff || matchInitiator;
    });
  }, [historyDispatches, historySearch]);

  const historyExportColumns = useMemo(
    () => [
      { key: 'dispatch_id', label: lang === 'vi' ? 'Mã Đợt' : 'ID' },
      {
        key: 'created_at',
        label: lang === 'vi' ? 'Thời Gian Phát Lệnh' : 'Initiated At',
        formatter: (v: any) => (v ? new Date(v).toLocaleString('vi-VN') : '-')
      },
      {
        key: 'department_name',
        label: lang === 'vi' ? 'Khoa Kích Hoạt' : 'Department',
        formatter: (v: any, r: any) => v || r.department_code || '-'
      },
      {
        key: 'alert_level',
        label: lang === 'vi' ? 'Mức Báo Động' : 'Alert Level',
        formatter: (v: any) =>
          v === 'CODE_RED'
            ? 'Code Red'
            : v === 'LEVEL_2_DISASTER'
            ? 'Cấp 2 (Thảm Họa)'
            : 'Cấp 1 (Tăng Cường)'
      },
      { key: 'reason', label: lang === 'vi' ? 'Lý Do Điều Động' : 'Reason' },
      {
        key: 'responder_name',
        label: lang === 'vi' ? 'Cán Bộ Nhận Lệnh' : 'Dispatched Staff',
        formatter: (v: any, r: any) => v || r.selected_staff_id || '-'
      },
      { key: 'phone_contact', label: lang === 'vi' ? 'Số Điện Thoại' : 'Phone', formatter: (v: any) => v || '-' },
      {
        key: 'initiator_name',
        label: lang === 'vi' ? 'Người Phát Lệnh' : 'Initiator',
        formatter: (v: any, r: any) => v || r.initiated_by || '-'
      },
      {
        key: 'response_status',
        label: lang === 'vi' ? 'Phản Hồi Tiếp Nhận' : 'Response Status',
        formatter: (v: any) =>
          v === 'ACCEPTED'
            ? 'Đã Nhận Lệnh'
            : v === 'REJECTED'
            ? 'Từ Chối'
            : v === 'UNREACHABLE'
            ? 'Không Liên Lạc'
            : 'Đang Chờ'
      },
      {
        key: 'estimated_arrival_minutes',
        label: lang === 'vi' ? 'Dự Kiến Đến (phút)' : 'ETA (min)',
        formatter: (v: any) => (v ? `${v} phút` : '15 phút')
      },
      {
        key: 'status',
        label: lang === 'vi' ? 'Trạng Thái Phiên' : 'Session Status',
        formatter: (v: any) =>
          v === 'RESOLVED' ? 'Đã Giải Quyết' : v === 'CANCELLED' ? 'Đã Hủy' : 'Đang Xử Lý'
      },
      {
        key: 'resolved_at',
        label: lang === 'vi' ? 'Thời Gian Kết Thúc' : 'Resolved At',
        formatter: (v: any) => (v ? new Date(v).toLocaleString('vi-VN') : '-')
      },
      {
        key: 'resolution_notes',
        label: lang === 'vi' ? 'Biên Bản Kết Thúc' : 'Resolution Notes',
        formatter: (v: any) => v || '-'
      }
    ],
    [lang]
  );

  const monthlyReportConfig = useMemo(
    () => ({
      dateKeys: ['created_at'],
      buildReport: (filtered: any[], month: string) => {
        const totalSessions = filtered.length;
        const codeRedCount = filtered.filter((s: any) => s.alert_level === 'CODE_RED').length;
        const level2Count = filtered.filter(
          (s: any) => s.alert_level === 'LEVEL_2_DISASTER' || s.alert_level === 'LEVEL_2_SURGE'
        ).length;
        const level1Count = filtered.filter((s: any) => s.alert_level === 'LEVEL_1_SURGE').length;
        const acceptedCount = filtered.filter((s: any) => s.response_status === 'ACCEPTED').length;
        const resolvedCount = filtered.filter((s: any) => s.status === 'RESOLVED').length;
        const acceptanceRate = totalSessions > 0 ? `${Math.round((acceptedCount / totalSessions) * 100)}%` : '100%';

        const deptCountMap = new Map<string, number>();
        filtered.forEach((s: any) => {
          const d = s.department_name || s.department_code || 'Khác';
          deptCountMap.set(d, (deptCountMap.get(d) || 0) + 1);
        });
        const sortedDepts = Array.from(deptCountMap.entries()).sort((a, b) => b[1] - a[1]);
        const topDept = sortedDepts[0] ? `${sortedDepts[0][0]} (${sortedDepts[0][1]} lượt)` : '-';

        return {
          title:
            lang === 'vi'
              ? `Báo Cáo Điều Động Nhân Lực Cấp Cứu Tháng ${month}`
              : `Emergency Surge Dispatch Report (${month})`,
          subtitle:
            lang === 'vi'
              ? 'Tổng hợp các đợt phát lệnh điều động khẩn cấp, thảm họa y tế và điều động liên khoa'
              : 'Summary of emergency surge dispatch activations and clinical mobilization',
          filename: `report_dieu_dong_khan_cap_${month}`,
          summaryItems: [
            { label: lang === 'vi' ? 'Tổng số đợt điều động' : 'Total Dispatches', value: totalSessions },
            { label: lang === 'vi' ? 'Số đợt Code Red' : 'Code Red Dispatches', value: codeRedCount },
            { label: lang === 'vi' ? 'Số đợt Thảm họa Cấp 2' : 'Level 2 Disasters', value: level2Count },
            { label: lang === 'vi' ? 'Số đợt Báo động Cấp 1' : 'Level 1 Surges', value: level1Count },
            { label: lang === 'vi' ? 'Tỷ lệ cán bộ tiếp nhận' : 'Staff Acceptance Rate', value: acceptanceRate },
            { label: lang === 'vi' ? 'Đã giải quyết xong' : 'Resolved Sessions', value: resolvedCount },
            { label: lang === 'vi' ? 'Khoa kích hoạt nhiều nhất' : 'Most Dispatched Dept', value: topDept }
          ],
          columns: [
            { key: 'dispatch_id', label: lang === 'vi' ? 'Mã Đợt' : 'ID' },
            { key: 'created_at', label: lang === 'vi' ? 'Thời Gian' : 'Timestamp' },
            { key: 'department_name', label: lang === 'vi' ? 'Khoa Kích Hoạt' : 'Department' },
            { key: 'alert_level', label: lang === 'vi' ? 'Mức Báo Động' : 'Alert Level' },
            { key: 'reason', label: lang === 'vi' ? 'Lý Do Điều Động' : 'Reason' },
            { key: 'responder_name', label: lang === 'vi' ? 'Cán Bộ Nhận Lệnh' : 'Responder' },
            { key: 'initiator_name', label: lang === 'vi' ? 'Người Phát Lệnh' : 'Initiator' },
            { key: 'response_status', label: lang === 'vi' ? 'Phản Hồi' : 'Response' },
            { key: 'status', label: lang === 'vi' ? 'Trạng Thái' : 'Status' },
            { key: 'estimated_arrival_minutes', label: lang === 'vi' ? 'Dự Kiến Đến' : 'ETA' }
          ],
          rows: filtered.map((item: any) => ({
            dispatch_id: item.dispatch_id || item.id,
            created_at: item.created_at ? new Date(item.created_at).toLocaleString('vi-VN') : '-',
            department_name: item.department_name || item.department_code,
            alert_level:
              item.alert_level === 'CODE_RED'
                ? 'Code Red'
                : item.alert_level === 'LEVEL_2_DISASTER'
                ? 'Cấp 2'
                : 'Cấp 1',
            reason: item.reason || '-',
            responder_name: item.responder_name || item.selected_staff_id || '-',
            initiator_name: item.initiator_name || item.initiated_by || '-',
            response_status:
              item.response_status === 'ACCEPTED'
                ? 'Đã nhận'
                : item.response_status === 'REJECTED'
                ? 'Từ chối'
                : item.response_status === 'UNREACHABLE'
                ? 'Không liên lạc'
                : 'Đang chờ',
            status:
              item.status === 'RESOLVED'
                ? 'Đã giải quyết'
                : item.status === 'CANCELLED'
                ? 'Đã hủy'
                : 'Đang xử lý',
            estimated_arrival_minutes: item.estimated_arrival_minutes
              ? `${item.estimated_arrival_minutes}p`
              : '15p'
          }))
        };
      }
    }),
    [lang]
  );

  const renderHistoryContent = () => (
    <div className="d-flex flex-column gap-3">
      {/* Top filter toolbar */}
      <div className="bg-white p-3 rounded-2 border d-flex flex-wrap align-items-center justify-content-between gap-2.5">
        <div className="d-flex flex-wrap align-items-center gap-2 flex-grow-1">
          {/* Search bar */}
          <div className="position-relative" style={{ minWidth: '220px', maxWidth: '320px' }}>
            <Search
              size={14}
              className="position-absolute text-muted"
              style={{ left: '10px', top: '50%', transform: 'translateY(-50%)' }}
            />
            <Form.Control
              type="text"
              size="sm"
              placeholder={t('surge.modal.search_history_ph')}
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="ps-4"
              style={{ fontSize: '12.5px', borderRadius: '6px' }}
            />
          </div>

          {/* Department filter */}
          <Form.Select
            size="sm"
            value={historyDeptFilter}
            onChange={(e) => setHistoryDeptFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '160px', fontSize: '12.5px', borderRadius: '6px' }}
          >
            <option value="ALL">{lang === 'vi' ? 'Tất cả khoa viện' : 'All Departments'}</option>
            {departmentsList.map((d: any) => (
              <option key={d.department_code} value={d.department_code}>
                {d.name || d.department_code}
              </option>
            ))}
          </Form.Select>

          {/* Alert level filter */}
          <Form.Select
            size="sm"
            value={historyAlertFilter}
            onChange={(e) => setHistoryAlertFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '150px', fontSize: '12.5px', borderRadius: '6px' }}
          >
            <option value="ALL">{lang === 'vi' ? 'Tất cả mức độ' : 'All Alert Levels'}</option>
            <option value="LEVEL_1_SURGE">{lang === 'vi' ? 'Cấp 1 - Tăng cường' : 'Level 1 Surge'}</option>
            <option value="LEVEL_2_DISASTER">{lang === 'vi' ? 'Cấp 2 - Thảm họa' : 'Level 2 Disaster'}</option>
            <option value="CODE_RED">{lang === 'vi' ? 'Code Red - Báo động đỏ' : 'Code Red'}</option>
          </Form.Select>

          {/* Status filter */}
          <Form.Select
            size="sm"
            value={historyStatusFilter}
            onChange={(e) => setHistoryStatusFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '140px', fontSize: '12.5px', borderRadius: '6px' }}
          >
            <option value="ALL">{lang === 'vi' ? 'Tất cả trạng thái' : 'All Statuses'}</option>
            <option value="IN_PROGRESS">{lang === 'vi' ? 'Đang xử lý' : 'In Progress'}</option>
            <option value="RESOLVED">{lang === 'vi' ? 'Đã giải quyết' : 'Resolved'}</option>
            <option value="CANCELLED">{lang === 'vi' ? 'Đã hủy' : 'Cancelled'}</option>
          </Form.Select>
        </div>

        {/* Report Export Toolbar: Export CSV & Monthly Report */}
        <div className="d-flex align-items-center gap-2">
          <ReportExportToolbar
            filename="lich_su_dieu_dong_khan_cap"
            title={lang === 'vi' ? 'Báo Cáo Điều Động Nhân Lực Cấp Cứu Khẩn Cấp' : 'Emergency Surge Dispatch Report'}
            columns={historyExportColumns}
            rows={filteredHistory}
            monthlyReport={monthlyReportConfig}
          />
        </div>
      </div>

      {/* Dispatches table */}
      <div className="bg-white rounded-2 border overflow-hidden">
        <div className="table-responsive" style={{ maxHeight: '480px' }}>
          <table className="table table-hover align-middle mb-0" style={{ fontSize: '12px' }}>
            <thead className="table-light text-muted fw-semibold" style={{ position: 'sticky', top: 0, zIndex: 1 }}>
              <tr>
                <th className="py-2.5 px-3">{lang === 'vi' ? 'Mã Đợt / Thời Gian' : 'ID / Time'}</th>
                <th className="py-2.5 px-3">{lang === 'vi' ? 'Khoa & Mức Báo Động' : 'Dept & Alert'}</th>
                <th className="py-2.5 px-3">{lang === 'vi' ? 'Lý Do Điều Động' : 'Reason'}</th>
                <th className="py-2.5 px-3">{lang === 'vi' ? 'Nhân Sự Điều Động' : 'Dispatched Staff'}</th>
                <th className="py-2.5 px-3">{lang === 'vi' ? 'Người Phát Lệnh' : 'Initiator'}</th>
                <th className="py-2.5 px-3">{lang === 'vi' ? 'Phản Hồi / ETA' : 'Response'}</th>
                <th className="py-2.5 px-3">{lang === 'vi' ? 'Trạng Thái' : 'Status'}</th>
                <th className="py-2.5 px-3 text-end">{lang === 'vi' ? 'Thao Tác' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {isHistoryLoading ? (
                <tr>
                  <td colSpan={8} className="py-4 text-center text-muted">
                    <span className="spinner-border spinner-border-sm me-2" role="status" />
                    <span>{lang === 'vi' ? 'Đang tải dữ liệu lịch sử điều động...' : 'Loading history...'}</span>
                  </td>
                </tr>
              ) : filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-4 text-center text-muted">
                    <History size={24} className="mb-2 text-secondary opacity-50 d-block mx-auto" />
                    <span>{lang === 'vi' ? 'Chưa có đợt điều động nào phù hợp.' : 'No dispatch sessions found.'}</span>
                  </td>
                </tr>
              ) : (
                filteredHistory.map((session: any) => {
                  const sId = session.dispatch_id || session.id || '';
                  const shortId = sId.length > 8 ? sId.slice(0, 8) : sId;
                  const isRespAccepted = session.response_status === 'ACCEPTED';
                  const isRespRejected = session.response_status === 'REJECTED';
                  const isRespUnreachable = session.response_status === 'UNREACHABLE';
                  const isSessResolved = session.status === 'RESOLVED';
                  const isSessCancelled = session.status === 'CANCELLED';

                  return (
                    <tr key={sId}>
                      <td className="py-2 px-3">
                        <div className="font-mono fw-semibold text-dark">#{shortId}</div>
                        <div className="text-muted font-mono" style={{ fontSize: '11px' }}>
                          {session.created_at ? new Date(session.created_at).toLocaleString('vi-VN') : '-'}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="fw-semibold text-dark">
                          {session.department_name || session.department_code}
                        </div>
                        <div className="mt-1">{renderLevelPill(session.alert_level)}</div>
                      </td>
                      <td className="py-2 px-3" style={{ maxWidth: '220px' }}>
                        <div className="text-dark text-truncate" title={session.reason}>
                          {session.reason || '-'}
                        </div>
                        {session.clinical_notes && (
                          <div className="text-muted text-truncate" style={{ fontSize: '11px' }} title={session.clinical_notes}>
                            {session.clinical_notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <div className="fw-semibold text-dark">
                          {session.responder_name || session.selected_staff_id || '-'}
                        </div>
                        <div className="text-muted font-mono" style={{ fontSize: '11px' }}>
                          {session.phone_contact ? session.phone_contact : session.selected_specialty || '-'}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="text-dark">
                          {session.initiator_name || session.initiated_by || '-'}
                        </div>
                        <div className="text-muted" style={{ fontSize: '11px' }}>
                          {session.initiator_role || 'COORDINATOR'}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`d-inline-flex align-items-center px-2 py-0.5 rounded-1 fw-semibold ${
                            isRespAccepted
                              ? 'bg-success-subtle text-success border border-success-subtle'
                              : isRespRejected
                              ? 'bg-danger-subtle text-danger border border-danger-subtle'
                              : isRespUnreachable
                              ? 'bg-warning-subtle text-warning border border-warning-subtle'
                              : 'bg-light text-secondary border'
                          }`}
                          style={{ fontSize: '11px' }}
                        >
                          {isRespAccepted
                            ? (lang === 'vi' ? 'Đã Nhận' : 'Accepted')
                            : isRespRejected
                            ? (lang === 'vi' ? 'Từ Chối' : 'Rejected')
                            : isRespUnreachable
                            ? (lang === 'vi' ? 'Không Liên Lạc' : 'Unreachable')
                            : (lang === 'vi' ? 'Đang Chờ' : 'Pending')}
                        </span>
                        {session.estimated_arrival_minutes && (
                          <div className="text-muted font-mono mt-0.5" style={{ fontSize: '11px' }}>
                            ETA: {session.estimated_arrival_minutes}p
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`d-inline-flex align-items-center px-2 py-0.5 rounded-1 fw-semibold ${
                            isSessResolved
                              ? 'bg-success-subtle text-success border border-success-subtle'
                              : isSessCancelled
                              ? 'bg-secondary-subtle text-secondary border border-secondary-subtle'
                              : 'bg-primary-subtle text-primary border border-primary-subtle'
                          }`}
                          style={{ fontSize: '11px' }}
                        >
                          {isSessResolved
                            ? (lang === 'vi' ? 'Đã Giải Quyết' : 'Resolved')
                            : isSessCancelled
                            ? (lang === 'vi' ? 'Đã Hủy' : 'Cancelled')
                            : (lang === 'vi' ? 'Đang Xử Lý' : 'In Progress')}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-end">
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1 py-1 px-2"
                          style={{ fontSize: '11.5px', borderRadius: '6px' }}
                          onClick={() => setSelectedDetailSession(session)}
                        >
                          <Eye size={12} />
                          <span>{lang === 'vi' ? 'Chi Tiết' : 'Details'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <Modal show={show} onHide={onHide} size="xl" centered backdrop="static" keyboard={false}>
      {/* Clean Enterprise Healthcare Header */}
      <Modal.Header closeButton className="bg-white border-bottom px-4 py-3">
        <div className="d-flex align-items-center gap-2.5 flex-wrap">
          <div
            className="d-flex align-items-center justify-content-center rounded-2 flex-shrink-0"
            style={{ width: '32px', height: '32px', backgroundColor: '#fef2f2', color: '#dc2626' }}
          >
            <ShieldAlert size={17} strokeWidth={1.8} />
          </div>
          <Modal.Title className="fw-semibold text-dark m-0" style={{ fontSize: '15.5px', lineHeight: 1.25 }}>
            {t('shifts.surge_title')}
          </Modal.Title>
          <span
            className="px-2 py-0.5 rounded-2 text-secondary fw-medium"
            style={{ fontSize: '12px', backgroundColor: '#f1f5f9' }}
          >
            {activeSession
              ? activeSession.department_name || activeSession.department_code
              : displayDeptName}
          </span>
          {activeSession && (
            <span className="font-mono text-muted" style={{ fontSize: '11.5px' }}>
              #{(activeSession.dispatch_id || activeSession.id || '').slice(0, 8)}
            </span>
          )}
        </div>
      </Modal.Header>

      <Modal.Body className="p-4" style={{ backgroundColor: '#f8fafc' }}>
        {errorMessage && (
          <Alert
            variant="danger"
            dismissible
            onClose={() => setErrorMessage(null)}
            className="py-2 px-3 mb-3 border-0"
            style={{ fontSize: '12.5px', backgroundColor: '#fef2f2', color: '#991b1b' }}
          >
            {errorMessage}
          </Alert>
        )}

        {successMessage && (
          <Alert
            variant="success"
            dismissible
            onClose={() => setSuccessMessage(null)}
            className="py-2 px-3 mb-3 border-0"
            style={{ fontSize: '12.5px', backgroundColor: '#ecfdf5', color: '#065f46' }}
          >
            {successMessage}
          </Alert>
        )}

        {/* ======================= ACTIVE DISPATCH COCKPIT ======================= */}
        {activeSession && isViewingHistoryInActive ? (
          <div className="d-flex flex-column gap-3">
            <div className="bg-white rounded-3 px-3.5 py-2.5 border d-flex align-items-center justify-content-between gap-2">
              <div className="d-flex align-items-center gap-2">
                <span className="fw-semibold text-dark" style={{ fontSize: '13.5px' }}>
                  {t('surge.modal.dispatch_history_title')}
                </span>
                <span className="badge bg-light text-secondary border font-mono">
                  {filteredHistory.length} {lang === 'vi' ? 'lượt' : 'items'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsViewingHistoryInActive(false)}
                className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1.5 py-1 px-3"
                style={{ fontSize: '12.5px', borderRadius: '6px' }}
              >
                <Radio size={13} />
                <span>{t('surge.modal.back_to_active')}</span>
              </button>
            </div>
            {renderHistoryContent()}
          </div>
        ) : activeSession ? (
          <div className="d-flex flex-column gap-3">
            {/* Compact Top Status Strip */}
            <div className="bg-white rounded-3 px-3.5 py-2.5 border d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <span
                  className="d-inline-block rounded-circle flex-shrink-0"
                  style={{ width: '8px', height: '8px', backgroundColor: '#dc2626' }}
                />
                {renderLevelPill(activeSession.alert_level)}
                <span className="fw-medium text-dark" style={{ fontSize: '13px' }}>
                  {activeSession.reason}
                </span>
              </div>
              <div className="d-flex align-items-center gap-3 text-muted font-mono" style={{ fontSize: '11.5px' }}>
                <button
                  type="button"
                  onClick={() => setIsViewingHistoryInActive(true)}
                  className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1.5 py-1 px-2.5"
                  style={{ fontSize: '12px' }}
                >
                  <History size={13} />
                  <span>{t('surge.modal.view_history')}</span>
                </button>
                <span>
                  {t('surge.modal.dispatched_at')}{' '}
                  {activeSession.created_at
                    ? new Date(activeSession.created_at).toLocaleTimeString(locale, {
                        hour: '2-digit',
                        minute: '2-digit'
                      })
                    : t('common.just_now')}
                </span>
              </div>
            </div>

            {/* 2-Column Cockpit Body */}
            <div className="row g-3">
              {/* Left Column: Current Responder(s) & 1-Touch Actions */}
              <div className="col-lg-7 d-flex flex-column gap-3">
                {(() => {
                  const snapshotActive =
                    Array.isArray(activeSession.active_responders) && activeSession.active_responders.length > 0
                      ? activeSession.active_responders
                      : Array.isArray(activeSession.candidates_snapshot)
                        ? activeSession.candidates_snapshot.filter(
                            (c: any) => c && (c.call_status === 'CALLING' || c.call_status === 'ACCEPTED')
                          )
                        : [];

                  const activeRespondersList: any[] =
                    snapshotActive.length > 0
                      ? snapshotActive
                      : [
                          {
                            staff_id: activeSession.selected_staff_id,
                            full_name: activeSession.responder_name,
                            clinical_title_prefix: activeSession.clinical_title_prefix,
                            role: activeSession.responder_role,
                            specialty: activeSession.responder_specialty,
                            phone_contact: activeSession.phone_contact,
                            priority_tier: activeSession.priority_tier,
                            tier_label: activeSession.tier_label,
                            call_status: isAccepted ? 'ACCEPTED' : 'CALLING',
                            eta_minutes: activeSession.estimated_arrival_minutes
                          }
                        ];

                  return activeRespondersList.map((resp, idx) => {
                    const respAccepted =
                      resp.call_status === 'ACCEPTED' ||
                      (activeRespondersList.length === 1 && isAccepted);
                    const respName =
                      resp.full_name || resp.staff_name || resp.staff_id || t('surge.banner.resident_fallback');
                    const respPhone = resp.phone_contact || activeSession.phone_contact || '0908123456';

                    return (
                      <div
                        key={resp.staff_id || idx}
                        className="bg-white rounded-3 p-3.5 border"
                        style={{ borderLeft: `3px solid ${respAccepted ? '#16a34a' : '#dc2626'}` }}
                      >
                        <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                          <span className="text-muted fw-medium" style={{ fontSize: '12px' }}>
                            {activeRespondersList.length > 1
                              ? `${t('surge.modal.active_responders_prefix')} #${idx + 1}`
                              : t('shifts.surge_calling_candidate')}
                          </span>
                          {renderResponsePill(
                            respAccepted ? 'ACCEPTED' : 'PENDING',
                            resp.eta_minutes || activeSession.estimated_arrival_minutes
                          )}
                        </div>

                        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 pb-3 mb-3 border-bottom">
                          <div>
                            <div className="d-flex align-items-center gap-2 flex-wrap">
                              <span style={{ fontSize: '16px' }}>
                                {renderNameWithClinicalPrefix(
                                  respName,
                                  resp.clinical_title_prefix,
                                  resp.role
                                )}
                              </span>
                              {renderTierPill(resp.priority_tier, resp.tier_label)}
                            </div>
                            <div className="text-muted mt-0.5 font-mono" style={{ fontSize: '12px' }}>
                              {resp.staff_id}
                              {' | '}
                              <span className="font-sans">
                                {resp.department_name ||
                                  resp.department_code ||
                                  resp.specialty ||
                                  t('surge.modal.clinical_doctor_fallback')}
                              </span>
                            </div>
                          </div>

                          <a
                            href={`tel:${respPhone}`}
                            className="btn btn-danger btn-sm d-inline-flex align-items-center gap-1.5 px-3 py-2 fw-medium font-mono text-decoration-none"
                            style={{ fontSize: '12.5px', borderRadius: '8px' }}
                          >
                            <PhoneCall size={14} />
                            <span>{respPhone}</span>
                          </a>
                        </div>

                        {respAccepted && (
                          <div
                            className="d-flex align-items-center gap-2 px-3 py-2 rounded-2 mb-3"
                            style={{
                              fontSize: '12px',
                              backgroundColor: '#ecfdf5',
                              color: '#065f46',
                              border: '1px solid #a7f3d0'
                            }}
                          >
                            <CheckCircle2 size={15} className="flex-shrink-0" />
                            <span>
                              {t('surge.modal.confirmed_arrival_prefix')}{' '}
                              <strong>{resp.eta_minutes || activeSession.estimated_arrival_minutes || 15} {t('surge.modal.minutes_unit')}</strong> -{' '}
                              {t('surge.modal.confirmed_arrival_suffix')}
                            </span>
                          </div>
                        )}

                        <div>
                          <div className="text-muted fw-medium mb-2" style={{ fontSize: '12px' }}>
                            {t('surge.modal.log_call_title')}
                          </div>
                          <div className="d-flex flex-wrap gap-2">
                            <Button
                              variant="success"
                              size="sm"
                              className="px-3 py-1.5 fw-medium"
                              style={{ fontSize: '12px', borderRadius: '8px' }}
                              disabled={logCallMutation.isPending}
                              onClick={() => handleLogCall('ACCEPTED_15M', resp.staff_id)}
                            >
                              {t('shifts.surge_action_accept_15m')}
                            </Button>
                            <Button
                              variant="outline-success"
                              size="sm"
                              className="px-3 py-1.5 fw-medium"
                              style={{ fontSize: '12px', borderRadius: '8px' }}
                              disabled={logCallMutation.isPending}
                              onClick={() => handleLogCall('ACCEPTED_30M', resp.staff_id)}
                            >
                              {t('shifts.surge_action_accept_30m')}
                            </Button>
                            <Button
                              variant="outline-warning"
                              size="sm"
                              className="px-3 py-1.5 fw-medium text-dark"
                              style={{ fontSize: '12px', borderRadius: '8px' }}
                              disabled={logCallMutation.isPending}
                              onClick={() => handleLogCall('UNREACHABLE', resp.staff_id)}
                            >
                              {t('shifts.surge_action_unreachable')}
                            </Button>
                            <Button
                              variant="outline-danger"
                              size="sm"
                              className="px-3 py-1.5 fw-medium"
                              style={{ fontSize: '12px', borderRadius: '8px' }}
                              disabled={logCallMutation.isPending}
                              onClick={() => handleLogCall('REJECTED', resp.staff_id)}
                            >
                              {t('shifts.surge_action_reject')}
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}

                {/* Escalation & Active Multi-Responder Addition Bar (Level 1 -> 2/3, or Level 2/3 Add More) */}
                {(activeSession.alert_level === 'LEVEL_1_SURGE' ||
                  (isHospitalCoordinator && isMultiResponderLevel(activeSession.alert_level))) && (
                  <div
                    className="bg-white rounded-3 px-3.5 py-2.5 border d-flex flex-column gap-2"
                    style={{ borderColor: '#fde68a' }}
                  >
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                      <span className="text-dark fw-medium" style={{ fontSize: '12.5px' }}>
                        {activeSession.alert_level === 'LEVEL_1_SURGE'
                          ? isHospitalCoordinator
                            ? t('surge.modal.escalate_prompt_coord')
                            : t('surge.modal.escalate_prompt_head')
                          : t('surge.modal.add_more_prompt')}
                      </span>
                      <div className="d-flex flex-wrap gap-2">
                        {activeSession.alert_level === 'LEVEL_1_SURGE' ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline-warning"
                              className="text-dark fw-medium d-inline-flex align-items-center gap-1"
                              style={{ fontSize: '12px', borderRadius: '8px' }}
                              disabled={escalateMutation.isPending}
                              onClick={() => {
                                if (isHospitalCoordinator) {
                                  setEscalatePickerLevel((prev) =>
                                    prev === 'LEVEL_2_DISASTER' ? null : 'LEVEL_2_DISASTER'
                                  );
                                } else {
                                  escalateMutation.mutate({
                                    dispatchId: activeSession.dispatch_id || activeSession.id || '',
                                    targetLevel: 'LEVEL_2_DISASTER'
                                  });
                                }
                              }}
                            >
                              <ArrowUpRight size={13} />
                              <span>{isHospitalCoordinator ? t('surge.modal.escalate_l2_coord') : t('surge.modal.escalate_l2_head')}</span>
                            </Button>
                            {isHospitalCoordinator && (
                              <Button
                                size="sm"
                                variant="danger"
                                className="fw-medium"
                                style={{ fontSize: '12px', borderRadius: '8px' }}
                                disabled={escalateMutation.isPending}
                                onClick={() =>
                                  setEscalatePickerLevel((prev) => (prev === 'CODE_RED' ? null : 'CODE_RED'))
                                }
                              >
                                {t('surge.level.code_red')}
                              </Button>
                            )}
                          </>
                        ) : (
                          <>
                            {(activeSession.alert_level === 'LEVEL_2_DISASTER' ||
                              activeSession.alert_level === 'LEVEL_2_SURGE') && (
                              <Button
                                size="sm"
                                variant="outline-warning"
                                className="text-dark fw-medium d-inline-flex align-items-center gap-1"
                                style={{ fontSize: '12px', borderRadius: '8px' }}
                                disabled={escalateMutation.isPending}
                                onClick={() =>
                                  setEscalatePickerLevel((prev) =>
                                    prev === 'LEVEL_2_DISASTER' ? null : 'LEVEL_2_DISASTER'
                                  )
                                }
                              >
                                <Users size={13} />
                                <span>{t('surge.modal.add_more_l2_btn')}</span>
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant={
                                activeSession.alert_level === 'CODE_RED' ||
                                activeSession.alert_level === 'LEVEL_3_SURGE'
                                  ? 'danger'
                                  : 'outline-danger'
                              }
                              className="fw-medium d-inline-flex align-items-center gap-1"
                              style={{ fontSize: '12px', borderRadius: '8px' }}
                              disabled={escalateMutation.isPending}
                              onClick={() =>
                                setEscalatePickerLevel((prev) => (prev === 'CODE_RED' ? null : 'CODE_RED'))
                              }
                            >
                              <Users size={13} />
                              <span>
                                {activeSession.alert_level === 'CODE_RED' ||
                                activeSession.alert_level === 'LEVEL_3_SURGE'
                                  ? t('surge.modal.add_more_l3_btn')
                                  : t('surge.level.code_red')}
                              </span>
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    {isHospitalCoordinator && escalatePickerLevel && (
                      <div className="pt-2 border-top d-flex flex-column gap-2" data-testid="escalate-l2-picker">
                        <div className="fw-semibold text-dark" style={{ fontSize: '12px' }}>
                          {activeSession.alert_level === 'LEVEL_1_SURGE'
                            ? t('surge.modal.escalate_pick_title')
                            : t('surge.modal.add_more_pick_title')}
                        </div>
                        {isEscalatePoolLoading ? (
                          <div className="text-muted small">{t('surge.modal.escalate_loading')}</div>
                        ) : escalateAvailableCandidates.length > 0 ? (
                          <div className="d-flex flex-column gap-1" style={{ maxHeight: '190px', overflowY: 'auto' }}>
                            {escalateAvailableCandidates.slice(0, 15).map((cand) => {
                              const checked = escalateSelectedIds.includes(cand.staff_id);
                              return (
                                <label
                                  key={cand.staff_id}
                                  className="d-flex align-items-center justify-content-between px-2.5 py-1.5 rounded-2 border"
                                  style={{
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                    backgroundColor: checked ? '#fffbeb' : '#ffffff',
                                    borderColor: checked ? '#f59e0b' : '#e2e8f0'
                                  }}
                                >
                                  <div className="d-flex align-items-center gap-2">
                                    <Form.Check
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        setEscalateSelectedIds((prev) =>
                                          prev.includes(cand.staff_id)
                                            ? prev.filter((id) => id !== cand.staff_id)
                                            : [...prev, cand.staff_id]
                                        )
                                      }
                                    />
                                    <span className="fw-medium text-dark">
                                      {cand.full_name || cand.staff_name || cand.staff_id}
                                    </span>
                                    <span className="text-muted font-mono" style={{ fontSize: '11px' }}>
                                      ({cand.department_code || '-'})
                                    </span>
                                  </div>
                                  <span className="font-mono text-secondary" style={{ fontSize: '11px' }}>
                                    {cand.phone_contact || '0908123456'}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="text-muted small">{t('shifts.surge_no_candidates')}</div>
                        )}
                        <div className="d-flex justify-content-end gap-2">
                          <Button
                            size="sm"
                            variant="light"
                            className="border"
                            onClick={() => setEscalatePickerLevel(null)}
                          >
                            {t('common.cancel')}
                          </Button>
                          <Button
                            size="sm"
                            variant={escalatePickerLevel === 'CODE_RED' ? 'danger' : 'warning'}
                            className={escalatePickerLevel === 'CODE_RED' ? 'fw-semibold' : 'fw-semibold text-dark'}
                            data-testid="confirm-escalate-l2-btn"
                            disabled={escalateMutation.isPending || escalateSelectedIds.length === 0}
                            onClick={() =>
                              escalateMutation.mutate({
                                dispatchId: activeSession.dispatch_id || activeSession.id || '',
                                targetLevel: escalatePickerLevel,
                                additionalStaffIds: escalateSelectedIds
                              })
                            }
                          >
                            {activeSession.alert_level === 'LEVEL_1_SURGE'
                              ? t('surge.modal.escalate_confirm_btn')
                              : `${t('surge.modal.add_more_confirm_btn')} (${escalateSelectedIds.length})`}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right Column: Auto-Fallback Queue & Call Timeline */}
              <div className="col-lg-5 d-flex flex-column gap-3">
                {Array.isArray(activeSession.candidates_snapshot) &&
                  activeSession.candidates_snapshot.length > 0 && (
                    <div className="bg-white rounded-3 p-3 border">
                      <div className="text-muted fw-medium mb-2" style={{ fontSize: '12px' }}>
                        {t('surge.modal.fallback_queue')}
                      </div>
                      <div className="d-flex flex-column gap-1.5">
                        {activeSession.candidates_snapshot.map((cand: any, idx: number) => {
                          const isCurrent = cand.staff_id === activeSession.selected_staff_id;
                          const callStatus = cand.call_status || (isCurrent ? 'CALLING' : 'STANDBY');
                          const doneAccepted =
                            callStatus === 'ACCEPTED' || (isCurrent && isAccepted);
                          const isActiveCalling = !doneAccepted && (isCurrent || callStatus === 'CALLING');
                          const isSkipped =
                            callStatus === 'UNREACHABLE' || callStatus === 'REJECTED';
                          const canQuickCallStandby =
                            isHospitalCoordinator &&
                            isMultiResponderLevel(activeSession.alert_level) &&
                            !isSkipped &&
                            !isActiveCalling &&
                            !doneAccepted;

                          return (
                            <div
                              key={cand.staff_id || idx}
                              className="d-flex align-items-center justify-content-between px-2.5 py-1.5 rounded-2 border"
                              style={{
                                fontSize: '12px',
                                backgroundColor: doneAccepted
                                  ? '#ecfdf5'
                                  : isActiveCalling
                                    ? '#fef2f2'
                                    : '#ffffff',
                                borderColor: doneAccepted
                                  ? '#a7f3d0'
                                  : isActiveCalling
                                    ? '#fecaca'
                                    : '#e2e8f0',
                                opacity: isSkipped ? 0.55 : 1
                              }}
                            >
                              <div className={isSkipped ? 'text-decoration-line-through' : ''}>
                                <span className="font-mono text-muted me-1.5">
                                  #{cand.rank || cand.rank_order || idx + 1}
                                </span>
                                <span className="fw-medium text-dark">
                                  {cand.full_name || cand.staff_name || cand.staff_id}
                                </span>
                              </div>
                              <div className="d-flex align-items-center gap-1.5 flex-wrap">
                                {callStatus === 'CALLING' && (
                                  <span className="badge bg-danger-subtle text-danger border border-danger-subtle" style={{ fontSize: '10px' }}>
                                    {t('surge.modal.status_calling')}
                                  </span>
                                )}
                                {doneAccepted && (
                                  <span className="badge bg-success-subtle text-success border border-success-subtle" style={{ fontSize: '10px' }}>
                                    {t('surge.modal.status_accepted')}
                                  </span>
                                )}
                                {!isSkipped && callStatus !== 'CALLING' && !doneAccepted && (
                                  <span className="badge bg-light text-secondary border" style={{ fontSize: '10px' }}>
                                    {t('surge.modal.status_standby')}
                                  </span>
                                )}
                                <span className="font-mono text-muted" style={{ fontSize: '11px' }}>
                                  {cand.phone_contact || '0908123456'}
                                </span>
                                {canQuickCallStandby && (
                                  <Button
                                    size="sm"
                                    variant="outline-danger"
                                    className="px-1.5 py-0 fw-medium"
                                    style={{ fontSize: '10.5px', lineHeight: '18px' }}
                                    disabled={escalateMutation.isPending}
                                    onClick={() =>
                                      escalateMutation.mutate({
                                        dispatchId: activeSession.dispatch_id || activeSession.id || '',
                                        targetLevel:
                                          activeSession.alert_level === 'CODE_RED' ||
                                          activeSession.alert_level === 'LEVEL_3_SURGE'
                                            ? 'CODE_RED'
                                            : 'LEVEL_2_DISASTER',
                                        additionalStaffIds: [cand.staff_id]
                                      })
                                    }
                                  >
                                    {t('surge.modal.standby_call_btn')}
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {activeSession.call_timeline && activeSession.call_timeline.length > 0 && (
                  <div className="bg-white rounded-3 p-3 border">
                    <div className="text-muted fw-medium mb-2" style={{ fontSize: '12px' }}>
                      {t('surge.modal.call_timeline')}
                    </div>
                    <div className="d-flex flex-column gap-1.5">
                      {activeSession.call_timeline.map((ev, idx) => (
                        <div
                          key={`${ev.staff_id}-${idx}`}
                          className="d-flex align-items-center justify-content-between gap-2 py-1 border-bottom"
                          style={{ fontSize: '11.5px' }}
                        >
                          <div className="text-truncate">
                            <span className="fw-medium text-dark">{ev.staff_name}</span>
                            {ev.note ? <span className="text-muted ms-1">- {ev.note}</span> : null}
                          </div>
                          <div className="d-flex align-items-center gap-1.5 flex-shrink-0 font-mono">
                            <span className="text-secondary">{ev.call_status}</span>
                            {ev.timestamp && (
                              <span className="text-muted">
                                {new Date(ev.timestamp).toLocaleTimeString(locale, {
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Resolve Form / Clean Footer */}
            {!isResolving ? (
              <div className="d-flex justify-content-between align-items-center pt-2 border-top">
                <Button
                  variant="light"
                  size="sm"
                  onClick={onHide}
                  className="border text-secondary fw-medium px-3"
                  style={{ fontSize: '12.5px', borderRadius: '8px' }}
                >
                  {t('surge.modal.close_keep_active')}
                </Button>
                <Button
                  variant="outline-success"
                  size="sm"
                  className="fw-medium px-3 py-1.5"
                  style={{ fontSize: '12.5px', borderRadius: '8px' }}
                  onClick={() => setIsResolving(true)}
                >
                  {t('shifts.surge_resolve_btn')}
                </Button>
              </div>
            ) : (
              <div className="bg-white p-3 border rounded-3">
                <div className="fw-semibold text-dark mb-2" style={{ fontSize: '13px' }}>
                  {t('shifts.surge_resolve_title')}
                </div>
                <Form.Control
                  as="textarea"
                  rows={2}
                  size="sm"
                  className="mb-2.5"
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder={t('shifts.surge_resolve_notes_label')}
                />
                <div className="d-flex justify-content-end gap-2">
                  <Button
                    variant="light"
                    size="sm"
                    className="border text-secondary fw-medium"
                    style={{ borderRadius: '8px' }}
                    onClick={() => setIsResolving(false)}
                    disabled={resolveMutation.isPending}
                  >
                    {t('common.cancel')}
                  </Button>
                  <Button
                    variant="success"
                    size="sm"
                    className="fw-medium px-3"
                    style={{ borderRadius: '8px' }}
                    onClick={handleConfirmResolve}
                    disabled={resolveMutation.isPending}
                  >
                    {t('shifts.surge_resolve_confirm')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ======================= PRE-DISPATCH CONFIGURATION ======================= */
          <div className="bg-white rounded-3 border overflow-hidden">
            {/* Clean Underline Segmented Tabs */}
            <div className="d-flex align-items-center gap-1 px-3 pt-2 border-bottom" style={{ backgroundColor: '#ffffff' }}>
              {[
                { key: 'DISPATCH', label: t('surge.modal.tab_dispatch'), icon: Radio },
                { key: 'TEAM', label: t('surge.modal.tab_team'), icon: Users },
                { key: 'ANALYTICS', label: t('surge.modal.tab_analytics'), icon: BarChart3 },
                { key: 'HISTORY', label: t('surge.modal.tab_history'), icon: History }
              ].map((tb) => {
                const Icon = tb.icon;
                const active = modalTab === tb.key;
                return (
                  <button
                    key={tb.key}
                    type="button"
                    onClick={() => setModalTab(tb.key as 'DISPATCH' | 'TEAM' | 'ANALYTICS' | 'HISTORY')}
                    className="btn btn-link text-decoration-none d-inline-flex align-items-center gap-1.5 px-3 py-2 border-0 rounded-0"
                    style={{
                      fontSize: '13px',
                      fontWeight: active ? 600 : 500,
                      color: active ? '#dc2626' : '#64748b',
                      borderBottom: active ? '2px solid #dc2626' : '2px solid transparent',
                      marginBottom: '-1px'
                    }}
                  >
                    <Icon size={14} strokeWidth={1.75} />
                    <span>{tb.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-3.5">
              {/* -------------------- TAB 3: SLA ANALYTICS & BENCHMARK -------------------- */}
              {modalTab === 'ANALYTICS' && (
                <div className="d-flex flex-column gap-3">
                  <div className="row g-2.5">
                    <div className="col-12 col-md-4">
                      <div className="p-3 rounded-2 border h-100" style={{ backgroundColor: '#f8fafc' }}>
                        <div className="text-muted" style={{ fontSize: '12px' }}>{t('surge.modal.kpi_total_sessions')}</div>
                        <div className="fw-semibold font-mono text-dark mt-1" style={{ fontSize: '20px' }}>
                          {analyticsData?.total_sessions ?? 0}
                        </div>
                        <div className="text-muted font-mono mt-0.5" style={{ fontSize: '11px' }}>
                          {t('surge.modal.kpi_running')} {analyticsData?.active_count ?? 0} | {t('surge.modal.kpi_closed')} {analyticsData?.resolved_count ?? 0}
                        </div>
                      </div>
                    </div>
                    <div className="col-12 col-md-4">
                      <div className="p-3 rounded-2 border h-100" style={{ backgroundColor: '#f8fafc' }}>
                        <div className="text-muted" style={{ fontSize: '12px' }}>{t('surge.modal.kpi_sla_pass')}</div>
                        <div className="fw-semibold font-mono text-success mt-1" style={{ fontSize: '20px' }}>
                          {analyticsData?.sla_compliance_pct ?? 100}%
                        </div>
                        <div className="text-muted font-mono mt-0.5" style={{ fontSize: '11px' }}>
                          {t('surge.modal.kpi_avg_prefix')} {analyticsData?.avg_response_minutes ?? 0} {t('surge.modal.minutes_unit')}
                        </div>
                      </div>
                    </div>
                    <div className="col-12 col-md-4">
                      <div className="p-3 rounded-2 border h-100" style={{ backgroundColor: '#f8fafc' }}>
                        <div className="text-muted" style={{ fontSize: '12px' }}>{t('surge.modal.kpi_cross_esc')}</div>
                        <div className="fw-semibold font-mono text-dark mt-1" style={{ fontSize: '20px' }}>
                          {analyticsData?.cross_dept_escalations ?? 0}
                        </div>
                        <div className="text-muted mt-0.5" style={{ fontSize: '11px' }}>
                          {t('surge.modal.kpi_l2_codered')}
                        </div>
                      </div>
                    </div>
                  </div>

                  {surgeBenchmark && (
                    <div className="border rounded-2 overflow-hidden">
                      <div
                        className="px-3 py-2 border-bottom fw-medium text-dark d-flex justify-content-between align-items-center"
                        style={{ fontSize: '12.5px', backgroundColor: '#f8fafc' }}
                      >
                        <span>{t('surge.modal.bench_title_prefix')} {surgeBenchmark.sample_size})</span>
                        {surgeBenchmark.improvements.unsafe_calls_prevented > 0 && (
                          <span className="font-mono text-success" style={{ fontSize: '11.5px' }}>
                            {t('surge.modal.bench_blocked_prefix')} {surgeBenchmark.improvements.unsafe_calls_prevented} {t('surge.modal.bench_blocked_suffix')}
                          </span>
                        )}
                      </div>
                      <table className="table table-sm align-middle mb-0" style={{ fontSize: '12.5px' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#ffffff', color: '#64748b', fontSize: '11.5px' }}>
                            <th className="py-2 px-3 fw-medium">{t('surge.modal.bench_col_metric')}</th>
                            <th className="py-2 px-3 text-center fw-medium">{t('surge.modal.bench_col_manual')}</th>
                            <th className="py-2 px-3 text-center fw-semibold text-primary">
                              Lexicographic Dispatch Engine
                            </th>
                          </tr>
                        </thead>
                        <tbody className="font-mono">
                          <tr>
                            <td className="font-sans px-3">{t('surge.modal.bench_row_cchn')}</td>
                            <td className="text-center text-danger">{surgeBenchmark.naive_phone_tree.cchn_violations}</td>
                            <td className="text-center text-success fw-semibold">{surgeBenchmark.clinical_priority_engine.cchn_violations}</td>
                          </tr>
                          <tr>
                            <td className="font-sans px-3">{t('surge.modal.bench_row_leave')}</td>
                            <td className="text-center text-danger">{surgeBenchmark.naive_phone_tree.leave_violations}</td>
                            <td className="text-center text-success fw-semibold">{surgeBenchmark.clinical_priority_engine.leave_violations}</td>
                          </tr>
                          <tr>
                            <td className="font-sans px-3">{t('surge.modal.bench_row_onshift')}</td>
                            <td className="text-center text-danger">{surgeBenchmark.naive_phone_tree.on_shift_collisions}</td>
                            <td className="text-center text-success fw-semibold">{surgeBenchmark.clinical_priority_engine.on_shift_collisions}</td>
                          </tr>
                          <tr>
                            <td className="font-sans px-3">{t('surge.modal.bench_row_rest24')}</td>
                            <td className="text-center text-danger">{surgeBenchmark.naive_phone_tree.rest_24h_violations}</td>
                            <td className="text-center text-success fw-semibold">{surgeBenchmark.clinical_priority_engine.rest_24h_violations}</td>
                          </tr>
                          <tr style={{ backgroundColor: '#f8fafc' }}>
                            <td className="font-sans px-3 fw-medium text-dark">{t('surge.modal.bench_row_total')}</td>
                            <td className="text-center text-danger fw-semibold">{surgeBenchmark.naive_phone_tree.total_unsafe_calls}</td>
                            <td className="text-center text-success fw-semibold">{t('surge.modal.bench_safe_100')}</td>
                          </tr>
                          <tr>
                            <td className="font-sans px-3">{t('surge.modal.bench_row_hours')}</td>
                            <td className="text-center text-secondary">
                              {surgeBenchmark.naive_phone_tree.avg_month_hours ?? 0}h
                            </td>
                            <td className="text-center text-primary fw-semibold">
                              {surgeBenchmark.clinical_priority_engine.avg_month_hours ?? 0}h
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* -------------------- TAB 2: MULTI-ROLE TEAM BUILDER -------------------- */}
              {modalTab === 'TEAM' && (
                <div className="d-flex flex-column gap-3">
                  <div className="p-3 rounded-2 border" style={{ backgroundColor: '#f8fafc' }}>
                    <div className="row g-2.5 align-items-end">
                      <div className="col-4">
                        <Form.Label className="text-secondary fw-medium mb-1" style={{ fontSize: '12px' }}>
                          {t('surge.modal.bucket_doctor')}
                        </Form.Label>
                        <Form.Control
                          type="number"
                          min={0}
                          max={5}
                          size="sm"
                          className="font-mono"
                          value={teamSpec.DOCTOR}
                          onChange={(e) =>
                            setTeamSpec({ ...teamSpec, DOCTOR: Math.max(0, Number(e.target.value) || 0) })
                          }
                        />
                      </div>
                      <div className="col-4">
                        <Form.Label className="text-secondary fw-medium mb-1" style={{ fontSize: '12px' }}>
                          {t('surge.modal.bucket_nurse')}
                        </Form.Label>
                        <Form.Control
                          type="number"
                          min={0}
                          max={5}
                          size="sm"
                          className="font-mono"
                          value={teamSpec.NURSE}
                          onChange={(e) =>
                            setTeamSpec({ ...teamSpec, NURSE: Math.max(0, Number(e.target.value) || 0) })
                          }
                        />
                      </div>
                      <div className="col-4">
                        <Form.Label className="text-secondary fw-medium mb-1" style={{ fontSize: '12px' }}>
                          {t('surge.modal.bucket_tech')}
                        </Form.Label>
                        <Form.Control
                          type="number"
                          min={0}
                          max={5}
                          size="sm"
                          className="font-mono"
                          value={teamSpec.TECHNICIAN}
                          onChange={(e) =>
                            setTeamSpec({
                              ...teamSpec,
                              TECHNICIAN: Math.max(0, Number(e.target.value) || 0)
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {rapidResponseTeam && (
                    <div className="border rounded-2 overflow-hidden">
                      <div
                        className="px-3 py-2.5 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2"
                        style={{ backgroundColor: '#f8fafc' }}
                      >
                        <span className="fw-semibold text-dark" style={{ fontSize: '13px' }}>
                          {t('surge.modal.team_comp_prefix')} {rapidResponseTeam.assembled_count}/{rapidResponseTeam.requested_total} {t('surge.modal.team_comp_suffix')}
                        </span>
                        <div className="d-flex align-items-center gap-2 flex-wrap font-mono" style={{ fontSize: '11.5px' }}>
                          <span
                            className="px-2 py-0.5 rounded-2 fw-medium font-sans"
                            style={{
                              backgroundColor: rapidResponseTeam.is_complete ? '#ecfdf5' : '#fef2f2',
                              color: rapidResponseTeam.is_complete ? '#047857' : '#b91c1c'
                            }}
                          >
                            {rapidResponseTeam.is_complete ? t('surge.modal.team_complete') : t('surge.modal.team_shortage')}
                          </span>
                          <span className="text-secondary">
                            ETA ~{rapidResponseTeam.team_readiness_eta_minutes}{lang === 'en' ? 'm' : 'p'}
                          </span>
                        </div>
                      </div>

                      {rapidResponseTeam.members.length > 0 ? (
                        <div className="table-responsive">
                          <table className="table table-sm align-middle mb-0" style={{ fontSize: '12.5px' }}>
                            <thead>
                              <tr style={{ color: '#64748b', fontSize: '11.5px' }}>
                                <th className="py-2 px-3 fw-medium text-nowrap">{t('surge.modal.team_col_role')}</th>
                                <th className="py-2 px-3 fw-medium text-nowrap">{t('surge.modal.team_col_staff')}</th>
                                <th className="py-2 px-3 fw-medium text-nowrap">{t('surge.modal.team_col_home')}</th>
                                <th className="py-2 px-3 fw-medium text-nowrap">{t('surge.modal.team_col_tier')}</th>
                                <th className="py-2 px-3 text-end fw-medium text-nowrap">{t('surge.modal.team_col_load')}</th>
                                <th className="py-2 px-3 text-center fw-medium text-nowrap">{t('surge.modal.team_col_eta')}</th>
                                <th className="py-2 px-3 text-end fw-medium text-nowrap">{t('surge.modal.team_col_actions')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {rapidResponseTeam.members.map((m) => (
                                <tr key={m.staff_id}>
                                  <td className="px-3 text-nowrap">
                                    <span
                                      className="px-2 py-0.5 rounded-1 fw-medium"
                                      style={{ fontSize: '11px', backgroundColor: '#f1f5f9', color: '#334155' }}
                                    >
                                      {getRoleBucketLabel(m.assigned_role_bucket)}
                                    </span>
                                  </td>
                                  <td className="px-3">
                                    <div className="d-flex align-items-center gap-1.5 flex-wrap">
                                      {renderNameWithClinicalPrefix(m.full_name, m.clinical_title_prefix, m.role)}
                                      {renderOvertimeCapTag(m.is_overtime_cap, m.month_hours)}
                                    </div>
                                    <div
                                      className="text-muted font-mono"
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: '94px 100px',
                                        columnGap: '8px',
                                        fontSize: '11px'
                                      }}
                                    >
                                      <span className="text-nowrap">{m.staff_id}</span>
                                      <span className="text-nowrap">{m.phone_contact}</span>
                                    </div>
                                  </td>
                                  <td className="px-3 text-nowrap">
                                    <div className="d-flex align-items-center gap-1.5">
                                      <span>{m.department_name || m.department_code}</span>
                                      {renderDonorPill(m.donor_impact?.risk_level, m.donor_impact?.summary)}
                                    </div>
                                  </td>
                                  <td className="px-3 text-nowrap">
                                    {renderTierPill(m.priority_tier, m.tier_label)}
                                  </td>
                                  <td className="px-3 text-end font-mono text-secondary text-nowrap">
                                    {m.month_hours ?? 0}h
                                  </td>
                                  <td className="px-3 text-center font-mono text-secondary text-nowrap">~{m.eta_minutes}{lang === 'en' ? 'm' : 'p'}</td>
                                  <td className="px-3 text-end text-nowrap">
                                    <div className="d-inline-flex align-items-center gap-1.5">
                                      <a
                                        href={`tel:${m.phone_contact || '0908123456'}`}
                                        className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1 px-2 py-0.5 text-decoration-none fw-medium"
                                        style={{ fontSize: '11px', borderRadius: '6px' }}
                                      >
                                        <PhoneCall size={11} />
                                        <span>{t('surge.modal.team_call_btn')}</span>
                                      </a>
                                      <Button
                                        variant="danger"
                                        size="sm"
                                        className="px-2 py-0.5 fw-medium"
                                        style={{ fontSize: '11px', borderRadius: '6px' }}
                                        disabled={createDispatchMutation.isPending}
                                        onClick={() => handleDispatchSingleFromTeam(m.staff_id)}
                                      >
                                        {t('surge.modal.team_dispatch_single')}
                                      </Button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="p-3 text-center text-muted" style={{ fontSize: '12.5px' }}>
                          {t('surge.modal.team_empty')}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* -------------------- TAB 1: DISPATCH & CANDIDATES -------------------- */}
              {modalTab === 'DISPATCH' && (
                <div className="d-flex flex-column gap-3">
                  {/* Compact 1-Row Quick Playbooks */}
                  {playbooks.length > 0 && (
                    <div className="d-flex flex-wrap align-items-center gap-2">
                      <span className="text-muted fw-medium text-nowrap" style={{ fontSize: '12px' }}>
                        {t('surge.modal.playbooks_label')}
                      </span>
                      {playbooks.map((pb) => {
                        const disabledCross = !isHospitalCoordinator && pb.alert_level !== 'LEVEL_1_SURGE';
                        const isSelectedPb = activePlaybookId === pb.id;
                        return (
                          <button
                            key={pb.id}
                            type="button"
                            disabled={disabledCross}
                            onClick={() => {
                              setActivePlaybookId(pb.id);
                              setAlertLevel(pb.alert_level);
                              setReason(pb.default_reason);
                              setTeamSpec(pb.team_spec);
                            }}
                            className="btn btn-sm px-2.5 py-1 d-inline-flex align-items-center gap-1.5 text-nowrap"
                            style={{
                              fontSize: '12px',
                              borderRadius: '8px',
                              backgroundColor: isSelectedPb ? '#fef2f2' : '#ffffff',
                              color: isSelectedPb ? '#b91c1c' : '#334155',
                              border: isSelectedPb ? '1px solid #fca5a5' : '1px solid #cbd5e1',
                              fontWeight: isSelectedPb ? 600 : 500
                            }}
                          >
                            <span>{pb.name}</span>
                            <span className="font-mono text-muted" style={{ fontSize: '11px' }}>
                              {pb.sla_minutes}{lang === 'en' ? 'm' : 'p'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Clean Config Form (3 Cols + Compact 1-Line Reason) */}
                  <div className="row g-2.5">
                    <div className="col-md-4">
                      <Form.Label className="text-secondary fw-medium mb-1" style={{ fontSize: '12px' }}>
                        {t('surge.modal.target_dept_label')}
                      </Form.Label>
                      <Form.Select
                        size="sm"
                        value={targetDeptCode}
                        disabled={!isHospitalCoordinator}
                        onChange={(e) => {
                          setTargetDeptCode(e.target.value);
                          setSelectedCandidateId('');
                        }}
                      >
                        {departmentsList.length > 0 ? (
                          departmentsList.map((dept: any) => (
                            <option key={dept.department_code} value={dept.department_code}>
                              {dept.name} ({dept.department_code})
                            </option>
                          ))
                        ) : (
                          <option value={targetDeptCode}>{displayDeptName}</option>
                        )}
                      </Form.Select>
                    </div>

                    <div className="col-md-4">
                      <Form.Label className="text-secondary fw-medium mb-1" style={{ fontSize: '12px' }}>
                        {t('surge.modal.alert_level_label')}
                      </Form.Label>
                      <Form.Select
                        size="sm"
                        value={alertLevel}
                        onChange={(e) => {
                          setAlertLevel(e.target.value as AlertLevel);
                          setActivePlaybookId(null);
                          setSelectedCandidateId('');
                        }}
                      >
                        <option value="LEVEL_1_SURGE">{t('shifts.surge_level_level_1')}</option>
                        {isHospitalCoordinator && (
                          <>
                            <option value="LEVEL_2_DISASTER">{t('shifts.surge_level_level_2')}</option>
                            <option value="CODE_RED">{t('shifts.surge_level_code_red')}</option>
                          </>
                        )}
                      </Form.Select>
                    </div>

                    <div className="col-md-4">
                      <Form.Label className="text-secondary fw-medium mb-1" style={{ fontSize: '12px' }}>
                        {t('shifts.surge_staff_type_label')}
                      </Form.Label>
                      <Form.Select
                        size="sm"
                        value={staffType}
                        onChange={(e) => {
                          setStaffType(e.target.value as 'ANY' | 'DOCTOR' | 'NURSE');
                          setSelectedCandidateId('');
                        }}
                      >
                        <option value="ANY">{t('shifts.surge_staff_type_all')}</option>
                        <option value="DOCTOR">{t('shifts.surge_staff_type_doctor')}</option>
                        <option value="NURSE">{t('shifts.surge_staff_type_nurse')}</option>
                      </Form.Select>
                    </div>

                    <div className="col-12">
                      <Form.Label className="text-secondary fw-medium mb-1" style={{ fontSize: '12px' }}>
                        {t('shifts.surge_reason_label')}
                      </Form.Label>
                      <Form.Control
                        type="text"
                        size="sm"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder={t('shifts.surge_reason_placeholder')}
                      />
                    </div>
                  </div>

                  {/* Single-Row Search & Filter Bar */}
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-1">
                    <div className="position-relative" style={{ flex: '1 1 240px', maxWidth: '340px' }}>
                      <Search
                        size={14}
                        className="position-absolute text-muted"
                        style={{ left: '10px', top: '50%', transform: 'translateY(-50%)' }}
                      />
                      <Form.Control
                        type="text"
                        size="sm"
                        placeholder={t('shifts.surge_search_placeholder')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{ paddingLeft: '30px', fontSize: '12.5px' }}
                      />
                    </div>

                    <div className="d-flex flex-wrap align-items-center gap-1.5">
                      <Filter size={13} className="text-muted me-0.5" />
                      {[
                        { id: 'ALL', label: t('shifts.surge_filter_all'), count: candidateList.length },
                        {
                          id: 'ON_CALL',
                          label: t('shifts.surge_filter_on_call'),
                          count: candidateList.filter((c) => c.has_on_call_today).length
                        },
                        {
                          id: 'INTERNAL',
                          label: t('shifts.surge_filter_internal'),
                          count: candidateList.filter((c) => !c.is_cross_department).length
                        },
                        {
                          id: 'CROSS',
                          label: t('shifts.surge_filter_cross'),
                          count: candidateList.filter((c) => c.is_cross_department).length
                        }
                      ].map((f) => {
                        const active = filterMode === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setFilterMode(f.id as any)}
                            className="btn btn-sm px-2.5 py-1 text-nowrap"
                            style={{
                              fontSize: '12px',
                              borderRadius: '8px',
                              backgroundColor: active ? '#0f172a' : '#f8fafc',
                              color: active ? '#ffffff' : '#475569',
                              border: active ? '1px solid #0f172a' : '1px solid #e2e8f0',
                              fontWeight: active ? 600 : 500
                            }}
                          >
                            {f.label}{' '}
                            <span className="font-mono" style={{ opacity: 0.78 }}>
                              {f.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Clean Objective Candidate Table (Zero 100-Point Scores) */}
                  {isCandidatesLoading ? (
                    <div className="text-center py-4 text-muted" style={{ fontSize: '13px' }}>
                      {t('surge.modal.loading_candidates')}
                    </div>
                  ) : filteredCandidates.length > 0 ? (
                    <div>
                      <div className="table-responsive border rounded-2">
                        <table className="table table-hover table-sm align-middle mb-0" style={{ fontSize: '12.5px' }}>
                          <thead>
                            <tr style={{ backgroundColor: '#f8fafc', color: '#64748b', fontSize: '11.5px' }}>
                              <th style={{ width: '36px' }} className="py-2 text-center fw-medium text-nowrap" />
                              <th style={{ width: '40px' }} className="py-2 text-center fw-medium text-nowrap">
                                {t('shifts.surge_candidate_rank')}
                              </th>
                              <th className="py-2 fw-medium text-nowrap">{t('shifts.surge_candidate_staff')}</th>
                              <th className="py-2 fw-medium text-nowrap">{t('shifts.surge_candidate_score')}</th>
                              <th className="py-2 fw-medium text-nowrap">{t('surge.modal.col_load_rotation')}</th>
                              <th className="py-2 fw-medium text-nowrap">{t('shifts.surge_candidate_phone')}</th>
                              <th className="py-2 text-center pe-3 fw-medium text-nowrap">{t('shifts.surge_candidate_eta')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {paginatedCandidates.map((cand, idx) => {
                              const displayName = cand.full_name || cand.staff_name || cand.staff_id;
                              const eta = cand.eta_minutes ?? cand.estimated_arrival_minutes ?? 15;
                              const monthHours = Number(cand.month_hours ?? 0);
                              const recent30d = Number(cand.recent_surge_count_30d ?? 0);
                              const expYears = Number(cand.experience_years ?? 0);
                              const isSelected = isMultiSelectMode
                                ? selectedCandidateIds.includes(cand.staff_id)
                                : selectedCandidateId === cand.staff_id;
                              const globalRank =
                                cand.rank || cand.rank_order || (currentPage - 1) * pageSize + idx + 1;

                              return (
                                <tr
                                  key={cand.staff_id}
                                  style={{
                                    cursor: 'pointer',
                                    backgroundColor: isSelected ? '#f0f9ff' : undefined
                                  }}
                                  onClick={() => toggleCandidateSelection(cand.staff_id)}
                                >
                                  <td className="text-center" onClick={(e) => e.stopPropagation()}>
                                    <Form.Check
                                      type={isMultiSelectMode ? 'checkbox' : 'radio'}
                                      name={isMultiSelectMode ? undefined : 'surgeCandidateRadio'}
                                      checked={isSelected}
                                      onChange={() => toggleCandidateSelection(cand.staff_id)}
                                    />
                                  </td>
                                  <td className="text-center font-mono text-muted fw-medium text-nowrap">
                                    #{globalRank}
                                  </td>
                                  <td className="py-2">
                                    <div className="d-flex align-items-center flex-wrap gap-1.5">
                                      {renderNameWithClinicalPrefix(displayName, cand.clinical_title_prefix, cand.role)}
                                      {cand.is_cross_department ? (
                                        <span
                                          className="px-1.5 rounded-1 text-nowrap"
                                          style={{
                                            fontSize: '10px',
                                            lineHeight: '16px',
                                            backgroundColor: '#f1f5f9',
                                            color: '#475569'
                                          }}
                                        >
                                          {cand.department_name || cand.department_code}
                                        </span>
                                      ) : null}
                                      {cand.donor_impact?.is_cross_dept &&
                                        renderDonorPill(
                                          cand.donor_impact.risk_level,
                                          cand.donor_impact.summary
                                        )}
                                      {renderOvertimeCapTag(cand.is_overtime_cap, monthHours)}
                                    </div>
                                    {/* Aligned tabular metadata grid under staff name */}
                                    <div
                                      className="text-muted mt-0.5"
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: '94px minmax(140px, 1fr) 64px 138px',
                                        columnGap: '8px',
                                        alignItems: 'center',
                                        fontSize: '11px'
                                      }}
                                    >
                                      <span className="font-mono text-nowrap text-truncate" title={cand.staff_id}>
                                        {cand.staff_id}
                                      </span>
                                      <span className="font-sans text-truncate" title={cand.specialty || t('surge.modal.specialty_fallback')}>
                                        {cand.specialty || t('surge.modal.specialty_fallback')}
                                      </span>
                                      <span className="font-mono text-nowrap">
                                        {expYears > 0 ? `${expYears} ${t('surge.modal.exp_years_suffix')}` : '-'}
                                      </span>
                                      <span
                                        className="font-mono text-nowrap text-truncate"
                                        title={`CCHN: ${cand.license_number || t('surge.modal.license_valid_word')}`}
                                      >
                                        {cand.license_number || t('surge.modal.license_valid_fallback')}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="py-2 text-nowrap">
                                    {renderTierPill(cand.priority_tier, cand.tier_label)}
                                  </td>
                                  <td className="py-2 text-nowrap">
                                    <div
                                      className="font-mono fw-medium text-nowrap"
                                      style={{
                                        fontSize: '12px',
                                        color: monthHours > 200 ? '#c2410c' : monthHours > 160 ? '#b45309' : '#0f172a'
                                      }}
                                    >
                                      {monthHours}{t('surge.modal.hours_per_month')}
                                    </div>
                                    <div className="text-muted font-mono text-nowrap" style={{ fontSize: '11px' }}>
                                      {recent30d} {t('surge.modal.times_per_30d')}
                                    </div>
                                  </td>
                                  <td className="font-mono text-dark text-nowrap">{cand.phone_contact}</td>
                                  <td className="text-center pe-3 font-mono text-secondary text-nowrap">~{eta}{lang === 'en' ? 'm' : 'p'}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Quiet Pagination Bar */}
                      {filteredCandidates.length > pageSize && (
                        <div className="d-flex justify-content-between align-items-center mt-2 px-1">
                          <span className="text-muted font-mono" style={{ fontSize: '11.5px' }}>
                            {(currentPage - 1) * pageSize + 1}-
                            {Math.min(currentPage * pageSize, filteredCandidates.length)} /{' '}
                            {filteredCandidates.length} {t('shifts.surge_showing_candidates')}
                          </span>
                          <div className="d-flex align-items-center gap-1">
                            <Button
                              variant="light"
                              size="sm"
                              className="border py-0.5 px-2"
                              style={{ fontSize: '11.5px' }}
                              disabled={currentPage === 1}
                              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                            >
                              {t('shifts.surge_page_prev')}
                            </Button>
                            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                              <Button
                                key={page}
                                variant={page === currentPage ? 'dark' : 'light'}
                                size="sm"
                                className={page === currentPage ? 'py-0.5 px-2 font-mono' : 'border py-0.5 px-2 font-mono'}
                                style={{ fontSize: '11.5px' }}
                                onClick={() => setCurrentPage(page)}
                              >
                                {page}
                              </Button>
                            ))}
                            <Button
                              variant="light"
                              size="sm"
                              className="border py-0.5 px-2"
                              style={{ fontSize: '11.5px' }}
                              disabled={currentPage === totalPages}
                              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                            >
                              {t('shifts.surge_page_next')}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      className="p-3 text-center rounded-2 border text-muted"
                      style={{ fontSize: '12.5px', backgroundColor: '#f8fafc' }}
                    >
                      {t('shifts.surge_no_candidates')}
                    </div>
                  )}

                  {/* 1-Line Collapsible Objective Ranking Rationale Strip (Zero 100-Point Math) */}
                  {selectedCandidate && (
                    <div className="rounded-2 border" style={{ backgroundColor: '#f8fafc' }}>
                      <div className="px-3 py-2 d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <div className="d-flex flex-wrap align-items-center gap-2" style={{ fontSize: '12px' }}>
                          <span className="text-muted text-nowrap">{t('surge.modal.selected_prefix')}</span>
                          {renderNameWithClinicalPrefix(
                            selectedCandidate.full_name || selectedCandidate.staff_name || selectedCandidate.staff_id,
                            selectedCandidate.clinical_title_prefix,
                            selectedCandidate.role
                          )}
                          {renderTierPill(selectedCandidate.priority_tier, selectedCandidate.tier_label)}
                          <span className="font-mono text-secondary text-nowrap" style={{ fontSize: '11.5px' }}>
                            {selectedCandidate.recent_surge_count_30d ?? 0} {t('surge.modal.times_30d_compact')}
                            {' | '}{selectedCandidate.month_hours ?? 0}{t('surge.modal.hours_per_month')}
                            {selectedCandidate.experience_years
                              ? ` | ${selectedCandidate.experience_years} ${t('surge.modal.exp_years_suffix')}`
                              : ''}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowRankBasis((prev) => !prev)}
                          className="btn btn-link btn-sm p-0 text-decoration-none d-inline-flex align-items-center gap-1 fw-medium text-nowrap"
                          style={{ fontSize: '12px', color: '#2563eb' }}
                        >
                          <span>{t('surge.modal.rank_basis_btn')}</span>
                          {showRankBasis ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      </div>

                      {showRankBasis && (
                        <div className="px-3 py-2 border-top bg-white rounded-bottom-2">
                          <div className="d-flex flex-column gap-1.5" style={{ fontSize: '12px' }}>
                            <div className="d-flex flex-wrap align-items-baseline gap-2">
                              <span className="fw-medium text-dark" style={{ minWidth: '130px' }}>
                                {t('surge.modal.basis_1_title')}
                              </span>
                              <span className="text-secondary">
                                {t('surge.modal.basis_1_desc')}
                              </span>
                            </div>
                            <div className="d-flex flex-wrap align-items-baseline gap-2">
                              <span className="fw-medium text-dark" style={{ minWidth: '130px' }}>
                                {t('surge.modal.basis_2_title')}
                              </span>
                              <span className="text-secondary">
                                {selectedCandidate.tier_label || t('surge.modal.tier_2')}
                                {' | '}
                                {selectedCandidate.dept_affinity_label ||
                                  (selectedCandidate.is_cross_department ? t('surge.modal.basis_2_cross') : t('surge.modal.basis_2_internal'))}
                                {selectedCandidate.is_overtime_cap ? ` ${t('surge.modal.basis_2_ot_note')}` : ''}
                              </span>
                            </div>
                            <div className="d-flex flex-wrap align-items-baseline gap-2">
                              <span className="fw-medium text-dark" style={{ minWidth: '130px' }}>
                                {t('surge.modal.basis_3_title')}
                              </span>
                              <span className="text-secondary font-mono">
                                {selectedCandidate.recent_surge_count_30d ?? 0} {t('surge.modal.basis_3_surge_suffix')}
                                {' | '}
                                {selectedCandidate.month_hours ?? 0}{t('surge.modal.basis_3_hours_suffix')}
                              </span>
                            </div>
                            <div className="d-flex flex-wrap align-items-baseline gap-2">
                              <span className="fw-medium text-dark" style={{ minWidth: '130px' }}>
                                {t('surge.modal.basis_4_title')}
                              </span>
                              <span className="text-secondary">
                                {selectedCandidate.experience_years ?? 0} {t('surge.modal.basis_4_years_suffix')}
                                {selectedCandidate.donor_impact?.summary
                                  ? ` | ${selectedCandidate.donor_impact.summary}`
                                  : ''}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 1-Line Collapsible Excluded Candidates Strip */}
                  {excludedList.length > 0 && (
                    <div className="rounded-2 border bg-white">
                      <div className="px-3 py-2 d-flex align-items-center justify-content-between gap-2">
                        <span className="text-secondary" style={{ fontSize: '12px' }}>
                          {t('surge.modal.excluded_prefix')}{' '}
                          <strong className="font-mono text-dark">{excludedList.length}</strong>{' '}
                          {t('surge.modal.excluded_suffix')}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowExcluded((prev) => !prev)}
                          className="btn btn-link btn-sm p-0 text-decoration-none d-inline-flex align-items-center gap-1 text-secondary fw-medium"
                          style={{ fontSize: '12px' }}
                        >
                          <span>{showExcluded ? t('surge.modal.collapse') : t('surge.modal.expand')}</span>
                          {showExcluded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      </div>
                      {showExcluded && (
                        <div className="px-3 py-2 border-top d-flex flex-column gap-1" style={{ fontSize: '11.5px', backgroundColor: '#f8fafc' }}>
                          {excludedList.map((ex) => (
                            <div key={ex.staff_id} className="text-secondary">
                              <span className="fw-medium text-dark">{ex.staff_name}</span>{' '}
                              <span className="font-mono text-muted">({ex.staff_id})</span>:{' '}
                              {ex.exclusion_reason}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              {/* -------------------- TAB 4: DISPATCH HISTORY & MONTHLY REPORT -------------------- */}
              {modalTab === 'HISTORY' && renderHistoryContent()}
            </div>

            {/* Clean Modal Footer */}
            <div
              className="px-3.5 py-2.5 border-top d-flex justify-content-between align-items-center"
              style={{ backgroundColor: '#f8fafc' }}
            >
              <span className="text-muted" style={{ fontSize: '12px' }}>
                {modalTab === 'DISPATCH' && isMultiSelectMode
                  ? `${t('surge.modal.multi_selected_prefix')} ${selectedCandidateIds.length} ${t('surge.modal.multi_selected_suffix')}`
                  : modalTab === 'DISPATCH' && selectedCandidate
                  ? `${t('surge.modal.first_priority_prefix')} ${selectedCandidate.full_name || selectedCandidate.staff_name}`
                  : ''}
              </span>
              <div className="d-flex gap-2">
                <Button
                  variant="light"
                  size="sm"
                  onClick={onHide}
                  className="border text-secondary fw-medium px-3"
                  style={{ fontSize: '12.5px', borderRadius: '8px' }}
                >
                  {t('common.close')}
                </Button>
                {modalTab === 'DISPATCH' && (
                  <Button
                    variant="danger"
                    size="sm"
                    className="fw-medium px-3.5 py-1.5 d-inline-flex align-items-center gap-1.5"
                    style={{ fontSize: '12.5px', borderRadius: '8px' }}
                    disabled={
                      createDispatchMutation.isPending ||
                      (isMultiSelectMode ? selectedCandidateIds.length === 0 : !selectedCandidateId)
                    }
                    onClick={handleStartDispatch}
                  >
                    <ShieldCheck size={14} />
                    <span>{t('shifts.surge_dispatch_confirm_btn')}</span>
                  </Button>
                )}
                {modalTab === 'TEAM' && rapidResponseTeam && rapidResponseTeam.members.length > 0 && (
                  <Button
                    variant="danger"
                    size="sm"
                    className="fw-medium px-3.5 py-1.5 d-inline-flex align-items-center gap-1.5"
                    style={{ fontSize: '12.5px', borderRadius: '8px' }}
                    disabled={createDispatchMutation.isPending}
                    onClick={handleDispatchTeam}
                  >
                    <PhoneCall size={14} />
                    <span>
                      {t('surge.modal.team_dispatch_all_prefix')} ({rapidResponseTeam.members.length})
                    </span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal.Body>
    </Modal>

    {/* Detail Session Modal */}
    {selectedDetailSession && (
      <Modal
        show={true}
        onHide={() => setSelectedDetailSession(null)}
        size="lg"
        centered
        backdrop="static"
        keyboard={false}
      >
        <Modal.Header closeButton className="border-bottom py-2.5 px-3">
          <Modal.Title className="fw-semibold fs-6 text-dark d-flex align-items-center gap-2">
            <FileText size={16} className="text-primary" />
            <span>
              {t('surge.modal.detail_title')} #{selectedDetailSession.dispatch_id || selectedDetailSession.id}
            </span>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3.5" style={{ fontSize: '12.5px' }}>
          <div className="d-flex flex-column gap-3">
            {/* Overview grid */}
            <div className="p-3 rounded-2 border bg-light">
              <div className="row g-2">
                <div className="col-6 col-md-3">
                  <div className="text-muted" style={{ fontSize: '11px' }}>{lang === 'vi' ? 'Khoa Kích Hoạt' : 'Department'}</div>
                  <div className="fw-semibold text-dark mt-0.5">
                    {selectedDetailSession.department_name || selectedDetailSession.department_code}
                  </div>
                </div>
                <div className="col-6 col-md-3">
                  <div className="text-muted" style={{ fontSize: '11px' }}>{lang === 'vi' ? 'Mức Báo Động' : 'Alert Level'}</div>
                  <div className="mt-0.5">{renderLevelPill(selectedDetailSession.alert_level)}</div>
                </div>
                <div className="col-6 col-md-3">
                  <div className="text-muted" style={{ fontSize: '11px' }}>{lang === 'vi' ? 'Trạng Thái Phiên' : 'Status'}</div>
                  <div className="fw-semibold text-dark mt-0.5">
                    {selectedDetailSession.status === 'RESOLVED' ? (lang === 'vi' ? 'Đã Giải Quyết' : 'Resolved') : selectedDetailSession.status === 'CANCELLED' ? (lang === 'vi' ? 'Đã Hủy' : 'Cancelled') : (lang === 'vi' ? 'Đang Xử Lý' : 'In Progress')}
                  </div>
                </div>
                <div className="col-6 col-md-3">
                  <div className="text-muted" style={{ fontSize: '11px' }}>{lang === 'vi' ? 'Thời Gian Phát Lệnh' : 'Initiated At'}</div>
                  <div className="fw-semibold text-dark mt-0.5 font-mono">
                    {selectedDetailSession.created_at ? new Date(selectedDetailSession.created_at).toLocaleString('vi-VN') : '-'}
                  </div>
                </div>
              </div>
            </div>

            {/* Clinical reason */}
            <div className="p-3 rounded-2 border">
              <div className="text-muted fw-medium mb-1" style={{ fontSize: '11.5px' }}>
                {lang === 'vi' ? 'LÝ DO ĐIỀU ĐỘNG & BỐI CẢNH LÂM SÀNG' : 'DISPATCH REASON & CLINICAL CONTEXT'}
              </div>
              <div className="fw-semibold text-dark mb-1">{selectedDetailSession.reason}</div>
              {selectedDetailSession.clinical_notes && (
                <div className="text-secondary bg-light p-2 rounded border" style={{ fontSize: '12px' }}>
                  {selectedDetailSession.clinical_notes}
                </div>
              )}
            </div>

            {/* Staff and response */}
            <div className="row g-2.5">
              <div className="col-md-6">
                <div className="p-3 rounded-2 border h-100">
                  <div className="text-muted fw-medium mb-2" style={{ fontSize: '11.5px' }}>
                    {lang === 'vi' ? 'NHÂN SỰ ĐIỀU ĐỘNG' : 'DISPATCHED RESPONDER'}
                  </div>
                  <div className="fw-bold text-dark fs-6">
                    {selectedDetailSession.responder_name || selectedDetailSession.selected_staff_id || '-'}
                  </div>
                  <div className="text-muted mt-1">
                    {lang === 'vi' ? 'Mã NV:' : 'ID:'} <span className="font-mono text-dark">{selectedDetailSession.selected_staff_id || '-'}</span>
                  </div>
                  <div className="text-muted mt-0.5">
                    {lang === 'vi' ? 'Liên hệ:' : 'Contact:'} <span className="font-mono text-dark">{selectedDetailSession.phone_contact || '-'}</span>
                  </div>
                  <div className="text-muted mt-0.5">
                    {lang === 'vi' ? 'Thời gian đến dự kiến (ETA):' : 'Estimated Arrival:'}{' '}
                    <span className="fw-semibold text-dark">
                      {selectedDetailSession.estimated_arrival_minutes ? `${selectedDetailSession.estimated_arrival_minutes} phút` : '15 phút'}
                    </span>
                  </div>
                  <div className="mt-2">
                    <span className="badge bg-light text-secondary border">
                      {selectedDetailSession.response_status === 'ACCEPTED' ? (lang === 'vi' ? 'Đã Nhận Lệnh' : 'Accepted') : selectedDetailSession.response_status === 'REJECTED' ? (lang === 'vi' ? 'Từ Chối' : 'Rejected') : selectedDetailSession.response_status === 'UNREACHABLE' ? (lang === 'vi' ? 'Không Liên Lạc' : 'Unreachable') : (lang === 'vi' ? 'Đang Chờ' : 'Pending')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="p-3 rounded-2 border h-100">
                  <div className="text-muted fw-medium mb-2" style={{ fontSize: '11.5px' }}>
                    {lang === 'vi' ? 'NGƯỜI ĐIỀU PHỐI & KẾT THÚC' : 'COORDINATION & RESOLUTION'}
                  </div>
                  <div className="text-muted">
                    {lang === 'vi' ? 'Người phát lệnh:' : 'Initiated by:'}{' '}
                    <span className="fw-semibold text-dark">{selectedDetailSession.initiator_name || selectedDetailSession.initiated_by || '-'}</span>
                  </div>
                  <div className="text-muted mt-1">
                    {lang === 'vi' ? 'Thời gian giải quyết:' : 'Resolved at:'}{' '}
                    <span className="font-mono text-dark">
                      {selectedDetailSession.resolved_at ? new Date(selectedDetailSession.resolved_at).toLocaleString('vi-VN') : (lang === 'vi' ? 'Chưa giải quyết' : 'Unresolved')}
                    </span>
                  </div>
                  {selectedDetailSession.resolver_name && (
                    <div className="text-muted mt-1">
                      {lang === 'vi' ? 'Người đóng phiên:' : 'Resolved by:'}{' '}
                      <span className="fw-semibold text-dark">{selectedDetailSession.resolver_name}</span>
                    </div>
                  )}
                  {selectedDetailSession.resolution_notes && (
                    <div className="mt-2 text-dark bg-light p-2 rounded border" style={{ fontSize: '11.5px' }}>
                      <span className="fw-semibold">{lang === 'vi' ? 'Ghi chú kết thúc:' : 'Resolution Notes:'}</span>{' '}
                      {selectedDetailSession.resolution_notes}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Call timeline if available */}
            {Array.isArray(selectedDetailSession.call_timeline) && selectedDetailSession.call_timeline.length > 0 && (
              <div className="p-3 rounded-2 border">
                <div className="text-muted fw-medium mb-2" style={{ fontSize: '11.5px' }}>
                  {t('surge.modal.call_timeline')}
                </div>
                <div className="d-flex flex-column gap-1.5">
                  {selectedDetailSession.call_timeline.map((call: any, idx: number) => (
                    <div key={idx} className="d-flex align-items-center justify-content-between p-2 rounded bg-light border" style={{ fontSize: '11.5px' }}>
                      <div>
                        <span className="fw-semibold text-dark">{call.staff_name}</span>{' '}
                        <span className="text-muted font-mono">({call.staff_id})</span>
                        {call.note && <span className="text-secondary ms-2">- {call.note}</span>}
                      </div>
                      <div className="d-flex align-items-center gap-2">
                        <span className="badge bg-white text-secondary border font-mono">{call.call_status}</span>
                        <span className="text-muted font-mono" style={{ fontSize: '11px' }}>
                          {call.timestamp ? new Date(call.timestamp).toLocaleTimeString('vi-VN') : ''}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Modal.Body>
        <Modal.Footer className="border-top py-2 px-3">
          <Button variant="light" size="sm" className="border text-secondary" onClick={() => setSelectedDetailSession(null)}>
            {t('common.close')}
          </Button>
        </Modal.Footer>
      </Modal>
    )}
    </>
  );
};

export default SurgeDispatchModal;
