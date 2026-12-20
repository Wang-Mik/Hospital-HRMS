import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Container,
  Row,
  Col,
  Modal,
  Form,
  Alert,
  Badge,
  Button
} from 'react-bootstrap';
import {
  Users,
  Building2,
  CreditCard,
  Calendar,
  CalendarDays,
  Clock,
  Award,
  Plus,
  Edit2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Briefcase,
  ShieldCheck,
  Star,
  FileCheck,
  Search,
  DollarSign,
  Eye,
  EyeOff
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminApi, AdminPayRate, AdminOverviewData } from '../api/adminApi';
import { departmentApi } from '../api/departmentApi';
import { leaveApi } from '../api/leaveApi';
import { payrollApi } from '../api/payrollApi';
import { shiftApi } from '../api/shiftApi';
import { handoverApi } from '../api/handoverApi';
import { employeeApi } from '../api/employeeApi';
import { hrApi, EmploymentContract, SocialInsurance, CommendationDiscipline } from '../api/hrApi';
import { kpiApi, MonthlyKpiRecord, IncidentCauseType } from '../api/kpiApi';
import { useTranslation } from '../i18n/useTranslation';
import { formatClinicalName } from '../utils/clinicalTitle';
import { ConfirmModal, ConfirmDetailItem } from '../components/common/ConfirmModal';
import { RosterStudioWorkspace } from '../components/RosterStudioWorkspace';
import { KpiDynamicConfigPanel, UniversalReportsHubPanel } from '../components/hr/KpiConfigAndReportsWorkspace';
import { ModuleAuditLogPanel } from '../components/common/ModuleAuditLogPanel';
import { ReportExportToolbar } from '../components/common/ReportExportToolbar';
import { useAuthStore } from '../store/authStore';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles';
import { useTableControls } from '../hooks/useTableControls';
import { SortableTh, TablePaginationBar } from '../components/common/DataTableControls';

export const HRManagement: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const canApprovePayroll = hasAnyRole(user, ROLE_GROUPS.PAYROLL_APPROVERS);
  const { t, lang, locale } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabsContainerRef = useRef<HTMLDivElement>(null);

  const validTabs: Array<
    | 'contracts'
    | 'insurances'
    | 'licensing'
    | 'roster_studio'
    | 'shifts_handover'
    | 'leaves'
    | 'monthly_kpis'
    | 'kpi_config'
    | 'rewards_disciplines'
    | 'compensation'
    | 'reports'
    | 'hr_audit'
  > = [
    'contracts',
    'insurances',
    'licensing',
    'roster_studio',
    'shifts_handover',
    'leaves',
    'monthly_kpis',
    'kpi_config',
    'rewards_disciplines',
    'compensation',
    'reports',
    'hr_audit'
  ];

  type HRTab = typeof validTabs[number];

  const initialTab = searchParams.get('tab') as any;
  const [activeTab, setActiveTab] = useState<HRTab>(
    validTabs.includes(initialTab) ? initialTab : 'contracts'
  );

  // Sync tab with search params
  useEffect(() => {
    const tabParam = searchParams.get('tab') as any;
    if (tabParam && validTabs.includes(tabParam) && tabParam !== activeTab) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  const handleTabChange = (newTab: HRTab) => {
    setActiveTab(newTab);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('tab', newTab);
      return next;
    }, { replace: true });
  };

  // Auto-scroll active tab into view
  useEffect(() => {
    if (tabsContainerRef.current) {
      const activeEl = tabsContainerRef.current.querySelector('.wd-tab-btn.active') as HTMLElement;
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    }
  }, [activeTab]);

  const scrollTabs = (direction: 'left' | 'right') => {
    if (tabsContainerRef.current) {
      const offset = direction === 'left' ? -220 : 220;
      tabsContainerRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastVariant, setToastVariant] = useState<'success' | 'danger'>('success');

  const showToast = (msg: string, variant: 'success' | 'danger' = 'success') => {
    setToastMessage(msg);
    setToastVariant(variant);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Centralized Confirmation Dialog State
  const [confirmDialog, setConfirmDialog] = useState<{
    show: boolean;
    title: string;
    message: React.ReactNode;
    confirmText?: string;
    cancelText?: string;
    variant?: 'danger' | 'warning' | 'primary' | 'success';
    iconType?: 'alert' | 'lock' | 'unlock' | 'shield' | 'broadcast' | 'check';
    isLoading?: boolean;
    details?: ConfirmDetailItem[];
    onConfirm: () => void;
  }>({
    show: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });

  const closeConfirmDialog = () => {
    setConfirmDialog(prev => ({ ...prev, show: false }));
  };

  // Queries
  const { data: overviewData, refetch: refetchOverview } = useQuery<AdminOverviewData>({
    queryKey: ['admin-overview'],
    queryFn: adminApi.getOverview
  });

  const { data: departments = [], refetch: refetchDepartments } = useQuery({
    queryKey: ['admin-departments'],
    queryFn: departmentApi.getAll
  });

  const { data: payRates = [] as AdminPayRate[], refetch: refetchPayRates } = useQuery<AdminPayRate[]>({
    queryKey: ['admin-pay-rates'],
    queryFn: adminApi.getAllPayRates
  });

  const { data: payrollRuns = [] as any[], refetch: refetchPayrollRuns } = useQuery<any[]>({
    queryKey: ['payroll-runs'],
    queryFn: () => payrollApi.getRuns()
  });

  const { data: leaveRequests = [] as any[], refetch: refetchLeaves } = useQuery<any[]>({
    queryKey: ['leave-requests'],
    queryFn: () => leaveApi.getAllRequests()
  });

  const { data: shifts = [], refetch: refetchShifts } = useQuery({
    queryKey: ['shifts'],
    queryFn: () => shiftApi.getAll()
  });

  const { data: handovers = [], refetch: refetchHandovers } = useQuery({
    queryKey: ['handovers'],
    queryFn: () => handoverApi.getAll()
  });

  const { data: licenses = [], refetch: refetchLicenses } = useQuery({
    queryKey: ['licenses'],
    queryFn: () => employeeApi.getAllLicenses()
  });

  // 5. Contracts Queries & State
  const [contractExpiryFilter, setContractExpiryFilter] = useState<number | undefined>(undefined);
  const [contractTypeFilter, setContractTypeFilter] = useState<string>('');
  const [contractSearch, setContractSearch] = useState<string>('');
  const { data: contracts = [], refetch: refetchContracts } = useQuery<EmploymentContract[]>({
    queryKey: ['hr-contracts', contractExpiryFilter, contractTypeFilter, contractSearch],
    queryFn: () => hrApi.getContracts({
      expiring_within_days: contractExpiryFilter,
      contract_type: contractTypeFilter || undefined,
      search: contractSearch || undefined
    })
  });

  // 6. Insurances Queries & State
  const [insuranceSearch, setInsuranceSearch] = useState<string>('');
  const { data: insurances = [], refetch: refetchInsurances } = useQuery<SocialInsurance[]>({
    queryKey: ['hr-insurances', insuranceSearch],
    queryFn: () => hrApi.getInsurances({ search: insuranceSearch || undefined })
  });

  // 7. Commendations & Disciplines Queries & State
  const [recordTypeFilter, setRecordTypeFilter] = useState<'COMMENDATION' | 'DISCIPLINE' | undefined>(undefined);
  const { data: commendationsDisciplines = [], refetch: refetchRewards } = useQuery<CommendationDiscipline[]>({
    queryKey: ['hr-rewards-disciplines', recordTypeFilter],
    queryFn: () => hrApi.getCommendationsDisciplines({ record_type: recordTypeFilter })
  });

  // 8. Monthly KPIs Queries & State
  const [kpiMonthFilter, setKpiMonthFilter] = useState<string>(new Date().toISOString().slice(0, 7));
  const [kpiDeptFilter, setKpiDeptFilter] = useState<string>('ALL');
  const { data: monthlyKpis = [], refetch: refetchKpis } = useQuery<MonthlyKpiRecord[]>({
    queryKey: ['hr-monthly-kpis', kpiMonthFilter, kpiDeptFilter],
    queryFn: () => kpiApi.getMonthlyKpis({
      month: kpiMonthFilter,
      department_code: kpiDeptFilter === 'ALL' ? undefined : kpiDeptFilter
    })
  });

  // Query all employees for dropdown selections
  const { data: allEmployees = [] } = useQuery({
    queryKey: ['hr-all-employees'],
    queryFn: () => employeeApi.getAll()
  });

  // New Modals State
  const [showContractModal, setShowContractModal] = useState(false);
  const [contractFormData, setContractFormData] = useState<Partial<EmploymentContract>>({
    staff_id: '',
    contract_number: '',
    contract_type: 'DEFINITE_1YR',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: '',
    job_title: '',
    base_salary: 15000000,
    status: 'ACTIVE',
    notes: ''
  });

  const [showInsuranceModal, setShowInsuranceModal] = useState(false);
  const [selectedInsuranceStaff, setSelectedInsuranceStaff] = useState<string>('');
  const [insuranceFormData, setInsuranceFormData] = useState<Partial<SocialInsurance>>({
    bhxh_book_number: '',
    bhyt_card_number: '',
    primary_hospital_name: t('hr.default_hospital'),
    has_bhxh: true,
    has_bhyt: true,
    has_bhtn: true,
    has_occupational_accident: true,
    insurance_salary: 12000000
  });

  const [showRewardModal, setShowRewardModal] = useState(false);
  const [rewardFormData, setRewardFormData] = useState<Partial<CommendationDiscipline>>({
    staff_id: '',
    record_type: 'COMMENDATION',
    decision_number: '',
    decision_date: new Date().toISOString().slice(0, 10),
    signatory_authority: t('hr.default_signatory'),
    title: '',
    reason: '',
    reward_or_fine_amount: 1000000
  });

  const [showKpiEvalModal, setShowKpiEvalModal] = useState(false);
  const [selectedKpiRecord, setSelectedKpiRecord] = useState<MonthlyKpiRecord | null>(null);
  const [manualKpiStaffId, setManualKpiStaffId] = useState('');
  const [kpiEvalFormData, setKpiEvalFormData] = useState({
    score_discipline: 100,
    score_task_completion: 90,
    score_work_quality: 90,
    score_communication: 95,
    score_competence: 90,
    score_innovation: 80,
    incident_cause: 'NONE' as IncidentCauseType,
    incident_penalty_points: 0,
    incident_notes: '',
    evaluation_notes: '',
    actual_shifts: 20,
    actual_hours: 160
  });

  const getRoleWeights = (role?: string) => {
    const r = (role || '').toUpperCase();
    if (r.includes('DOC') || r === 'DEPARTMENT_HEAD' || r === 'HOSPITAL_DIRECTOR' || r === 'VICE_DIRECTOR') {
      return { discipline: 0.15, task_completion: 0.20, work_quality: 0.25, communication: 0.15, competence: 0.15, innovation: 0.10, title: t('hr.role_doctor') };
    }
    if (r.includes('NUR') || r === 'CHIEF_NURSE') {
      return { discipline: 0.20, task_completion: 0.15, work_quality: 0.20, communication: 0.25, competence: 0.10, innovation: 0.10, title: t('hr.role_nurse') };
    }
    if (r.includes('TECH') || r.includes('PHAR')) {
      return { discipline: 0.20, task_completion: 0.25, work_quality: 0.25, communication: 0.10, competence: 0.15, innovation: 0.05, title: t('hr.role_tech_pharm') };
    }
    return { discipline: 0.25, task_completion: 0.30, work_quality: 0.15, communication: 0.15, competence: 0.10, innovation: 0.05, title: t('hr.role_admin') };
  };

  const calculatePreviewScore = (data: typeof kpiEvalFormData, role?: string) => {
    const w = getRoleWeights(role);
    const raw =
      Number(data.score_discipline || 0) * w.discipline +
      Number(data.score_task_completion || 0) * w.task_completion +
      Number(data.score_work_quality || 0) * w.work_quality +
      Number(data.score_communication || 0) * w.communication +
      Number(data.score_competence || 0) * w.competence +
      Number(data.score_innovation || 0) * w.innovation;
    const penalty = data.incident_cause === 'INDIVIDUAL_ERROR' ? Number(data.incident_penalty_points || 0) : 0;
    return Math.max(0, Math.min(100, Math.round((raw - penalty) * 10) / 10));
  };

  // Filter states
  const initialLeaveStatus = searchParams.get('status') as any;
  const [leaveFilter, setLeaveFilter] = useState<'ALL' | 'PENDING' | 'DEPT_APPROVED' | 'APPROVED' | 'REJECTED'>(
    initialLeaveStatus && ['ALL', 'PENDING', 'DEPT_APPROVED', 'APPROVED', 'REJECTED'].includes(initialLeaveStatus)
      ? initialLeaveStatus
      : 'ALL'
  );

  // Sync leave filter if query param changes
  useEffect(() => {
    const statusParam = searchParams.get('status') as any;
    if (statusParam && ['ALL', 'PENDING', 'DEPT_APPROVED', 'APPROVED', 'REJECTED'].includes(statusParam) && statusParam !== leaveFilter) {
      setLeaveFilter(statusParam);
    }
  }, [searchParams]);

  // Modals state
  const [showPayRateModal, setShowPayRateModal] = useState(false);
  const [selectedPayRate, setSelectedPayRate] = useState<AdminPayRate | null>(null);
  const [newHourlyRate, setNewHourlyRate] = useState('');
  const [newTaxTier, setNewTaxTier] = useState('');
  const [newIncrementDate, setNewIncrementDate] = useState('');
  const [newIncrementHidden, setNewIncrementHidden] = useState(false);

  const [showNewRunModal, setShowNewRunModal] = useState(false);
  const [newRunStartDate, setNewRunStartDate] = useState(new Date().toISOString().slice(0, 7) + '-01');
  const [newRunEndDate, setNewRunEndDate] = useState(new Date().toISOString().slice(0, 7) + '-30');

  const [showAddShiftModal, setShowAddShiftModal] = useState(false);
  const [newShiftData, setNewShiftData] = useState({
    staff_id: '',
    department_code: 'DEP-KHB',
    start_time: new Date().toISOString().slice(0, 10) + 'T07:00',
    end_time: new Date().toISOString().slice(0, 10) + 'T15:00',
    shift_type: 'MORNING'
  });

  // Mutations
  const updatePayRateMutation = useMutation({
    mutationFn: async ({ staffId, base_hourly_rate, tax_tier, last_salary_increment_date, is_salary_increment_hidden }: any) => {
      await adminApi.updatePayRate(staffId, { base_hourly_rate: Number(base_hourly_rate), tax_tier });
      await hrApi.updateSalaryIncrement(staffId, {
        last_salary_increment_date: last_salary_increment_date || null,
        is_salary_increment_hidden: Boolean(is_salary_increment_hidden)
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-pay-rates'] });
      setShowPayRateModal(false);
      showToast(t('admin.toast_rate_success', 'Đã cập nhật định mức lương thành công!'));
    },
    onError: (err: any) => {
      showToast(`${t('admin.toast_rate_failed', 'Lỗi cập nhật lương')}: ${err.message || ''}`, 'danger');
    }
  });

  const generateRunMutation = useMutation({
    mutationFn: ({ start_date, end_date }: any) =>
      adminApi.generatePayrollRun(start_date, end_date),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
      queryClient.invalidateQueries({ queryKey: ['payrollRuns'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      setShowNewRunModal(false);
      showToast(t('admin.modal_create_run_title', 'Khởi Tạo Kỳ Lương Mới Bệnh Viện'));
    },
    onError: (err: any) => {
      showToast(`${t('admin.toast_run_failed', 'Lỗi khởi tạo kỳ lương')}: ${err.message || ''}`, 'danger');
    }
  });

  const updateRunStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      adminApi.updatePayrollRunStatus(id, status),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
      queryClient.invalidateQueries({ queryKey: ['payrollRuns'] });
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      showToast(`${t('admin.toast_run_status_changed', 'Trạng thái kỳ lương đã chuyển sang')} ${vars.status}`);
    }
  });

  const updateLeaveStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) =>
      adminApi.updateLeaveRequestStatus(id, status),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      showToast(vars.status === 'APPROVED' ? t('admin.toast_leave_status_approved', 'Đã Phê Duyệt') : t('admin.toast_leave_status_rejected', 'Từ Chối'));
    },
    onError: (err: any) => {
      showToast(`${t('admin.toast_leave_failed', 'Lỗi duyệt phép')}: ${err.message || ''}`, 'danger');
    }
  });

  const updateLicenseStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number | string; status: any }) =>
      adminApi.updateLicenseStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['licenses'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      showToast(t('admin.cchn_title', 'Giám Sát Chứng Chỉ Hành Nghề Y Tế'));
    },
    onError: (err: any) => {
      showToast(`${t('admin.toast_update_failed', 'Lỗi')}: ${err.message || ''}`, 'danger');
    }
  });

  const createShiftMutation = useMutation({
    mutationFn: (data: any) => shiftApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
      setShowAddShiftModal(false);
      showToast(t('admin.toast_shift_created', 'Đã phân ca trực thành công cho cán bộ!'));
    },
    onError: (err: any) => {
      showToast(`${t('admin.toast_shift_failed', 'Lỗi phân ca')}: ${err.message || ''}`, 'danger');
    }
  });

  // 5. Contracts Mutation
  const saveContractMutation = useMutation({
    mutationFn: (payload: Partial<EmploymentContract>) => hrApi.saveContract(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-contracts'] });
      setShowContractModal(false);
      showToast(t('hr.toast_contract_ok'));
    },
    onError: (err: any) => {
      showToast(`${t('hr.toast_contract_err')} ${err.message || ''}`, 'danger');
    }
  });

  // 6. Insurance Mutation
  const updateInsuranceMutation = useMutation({
    mutationFn: ({ staffId, data }: { staffId: string; data: Partial<SocialInsurance> }) =>
      hrApi.updateInsurance(staffId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-insurances'] });
      setShowInsuranceModal(false);
      showToast(t('hr.toast_ins_ok'));
    },
    onError: (err: any) => {
      showToast(`${t('hr.toast_ins_err')} ${err.message || ''}`, 'danger');
    }
  });

  // 7. Commendation & Discipline Mutation
  const saveRewardMutation = useMutation({
    mutationFn: (payload: Partial<CommendationDiscipline>) => hrApi.createCommendationDiscipline(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-rewards-disciplines'] });
      setShowRewardModal(false);
      showToast(t('hr.toast_reward_ok'));
    },
    onError: (err: any) => {
      showToast(`${t('hr.toast_reward_err')} ${err.message || ''}`, 'danger');
    }
  });

  // 8. Auto Compute Monthly KPI Mutation
  const autoComputeKpiMutation = useMutation({
    mutationFn: ({ month, dept }: { month: string; dept?: string }) =>
      kpiApi.autoComputeMonthlyKpi(month, dept === 'ALL' ? undefined : dept),
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['hr-monthly-kpis'] });
      showToast(res.message || t('hr.toast_kpi_auto_ok'));
    },
    onError: (err: any) => {
      showToast(`${t('hr.toast_kpi_auto_err')} ${err.response?.data?.message || err.message || t('hr.err_unknown')}`, 'danger');
    }
  });

  // 9. Save KPI Evaluation Mutation
  const saveKpiEvaluationMutation = useMutation({
    mutationFn: (payload: any) => kpiApi.saveKpiEvaluation(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-monthly-kpis'] });
      setShowKpiEvalModal(false);
      showToast(t('hr.toast_kpi_eval_ok'));
    },
    onError: (err: any) => {
      showToast(`${t('hr.toast_kpi_eval_err')} ${err.response?.data?.message || err.message || t('hr.err_unknown')}`, 'danger');
    }
  });

  const handleOpenPayRateEdit = (pr: AdminPayRate) => {
    setSelectedPayRate(pr);
    setNewHourlyRate(String(pr.base_hourly_rate));
    setNewTaxTier(pr.tax_tier || 'Tier 1');
    setNewIncrementDate(pr.last_salary_increment_date ? String(pr.last_salary_increment_date).slice(0, 10) : '');
    setNewIncrementHidden(Boolean(pr.is_salary_increment_hidden));
    setShowPayRateModal(true);
  };

  const handleRefreshAll = () => {
    refetchOverview();
    refetchDepartments();
    refetchPayRates();
    refetchPayrollRuns();
    refetchLeaves();
    refetchShifts();
    refetchHandovers();
    refetchLicenses();
    refetchContracts();
    refetchInsurances();
    refetchRewards();
    refetchKpis();
  };

  const kpis = overviewData?.kpis || {
    total_employees: 0,
    total_departments: 0,
    pending_leaves: 0,
    expiring_licenses_30d: 0,
    total_disbursed_vnd: 0
  };

  // Filter leaves
  const filteredLeaves = leaveRequests.filter((l: any) => {
    if (leaveFilter === 'ALL') return true;
    return l.status === leaveFilter;
  });

  const leavesTable = useTableControls(filteredLeaves, {
    initialSortKey: 'start_date',
    initialSortDir: 'desc',
    initialPageSize: 100,
    accessors: {
      staff: (lr: any) => lr.staff_name || lr.staff_id || '',
      department: (lr: any) => lr.department_name || lr.department_code || '',
      leave_type: (lr: any) => lr.leave_type || '',
      start_date: (lr: any) => lr.start_date || '',
      days: (lr: any) => Number(lr.days_requested || (lr.day_part !== 'FULL' ? 0.5 : 1.0)),
      status: (lr: any) => lr.status || ''
    }
  });

  const payRatesTable = useTableControls(payRates, {
    initialPageSize: 100,
    accessors: {
      staff: (pr: AdminPayRate) => pr.staff_name || pr.employee_code || '',
      department: (pr: AdminPayRate) => pr.department_name || pr.department_code || '',
      role: (pr: AdminPayRate) => pr.role || '',
      rate: (pr: AdminPayRate) => Number(pr.base_hourly_rate || 0),
      tax_tier: (pr: AdminPayRate) => pr.tax_tier || '',
      increment: (pr: AdminPayRate) => String(pr.last_salary_increment_date || '')
    }
  });

  const runsTable = useTableControls(payrollRuns, {
    initialSortKey: 'start_date',
    initialSortDir: 'desc',
    initialPageSize: 100,
    accessors: {
      id: (r: any) => r.id || '',
      start_date: (r: any) => r.start_date || '',
      total_disbursed: (r: any) => Number(r.total_disbursed || 0),
      status: (r: any) => r.status || ''
    }
  });

  const shiftsTable = useTableControls(shifts, {
    initialSortKey: 'start_time',
    initialSortDir: 'desc',
    initialPageSize: 100,
    accessors: {
      staff: (s: any) => s.staff_name || s.staff_id || '',
      department: (s: any) => s.department_name || s.department_code || '',
      start_time: (s: any) => s.start_time || '',
      shift_type: (s: any) => s.shift_type || '',
      status: (s: any) => s.status || ''
    }
  });

  const handoversTable = useTableControls(handovers, {
    initialSortKey: 'id',
    initialSortDir: 'desc',
    initialPageSize: 100,
    accessors: {
      id: (h: any) => h.id || '',
      department: (h: any) => h.department_code || '',
      giver: (h: any) => h.giver_name || h.logged_by || h.giving_staff_id || '',
      receiver: (h: any) => h.receiver_name || h.acknowledged_by || h.receiving_staff_id || '',
      status: (h: any) => h.status || ''
    }
  });

  const licensesTable = useTableControls(licenses, {
    initialSortKey: 'days_left',
    initialSortDir: 'asc',
    initialPageSize: 100,
    accessors: {
      staff: (l: any) => l.staff_name || l.staff_id || '',
      license_number: (l: any) => l.license_number || '',
      issued_by: (l: any) => l.issued_by || l.issuing_authority || '',
      expiry_date: (l: any) => l.expiry_date || l.expiration_date || '',
      days_left: (l: any) => Number(l.days_left ?? 9999)
    }
  });

  const contractsTable = useTableControls(contracts, {
    initialSortKey: 'start_date',
    initialSortDir: 'desc',
    initialPageSize: 100,
    accessors: {
      staff: (c) => c.staff_name || c.staff_id || '',
      contract_number: (c) => c.contract_number || '',
      contract_type: (c) => c.contract_type || '',
      start_date: (c) => c.start_date || '',
      base_salary: (c) => Number(c.base_salary || 0),
      status: (c) => c.status || ''
    }
  });

  const insurancesTable = useTableControls(insurances, {
    initialPageSize: 100,
    accessors: {
      staff: (ins) => ins.staff_name || ins.staff_id || '',
      bhxh: (ins) => ins.bhxh_book_number || '',
      bhyt: (ins) => ins.bhyt_card_number || '',
      insurance_salary: (ins) => Number(ins.insurance_salary || 0)
    }
  });

  const rewardsTable = useTableControls(commendationsDisciplines, {
    initialSortKey: 'decision_date',
    initialSortDir: 'desc',
    initialPageSize: 100,
    accessors: {
      staff: (i) => i.staff_name || i.staff_id || '',
      record_type: (i) => i.record_type || '',
      decision_number: (i) => i.decision_number || '',
      title: (i) => i.title || '',
      amount: (i) => Number(i.reward_or_fine_amount || 0),
      decision_date: (i) => i.decision_date || ''
    }
  });

  const hrKpisTable = useTableControls(monthlyKpis, {
    initialSortKey: 'final_score',
    initialSortDir: 'desc',
    initialPageSize: 100,
    accessors: {
      staff: (k) => k.staff_name || (k.last_name ? `${k.last_name} ${k.first_name}` : k.staff_id),
      shifts: (k) => Number(k.actual_shifts ?? k.total_shifts ?? 0),
      ontime: (k) => Number(k.on_time_attendance_rate ?? 100),
      handover: (k) => Number(k.handover_compliance_rate ?? 100),
      final_score: (k) => Number(k.total_kpi_score ?? k.final_score ?? 0)
    }
  });

  // Confirm leave decision handler
  const handleConfirmLeaveDecision = (leave: any, decision: 'APPROVED' | 'REJECTED') => {
    const isApprove = decision === 'APPROVED';
    setConfirmDialog({
      show: true,
      title: isApprove
        ? t('admin.confirm_leave_approve_title', 'Xác Nhận Phê Duyệt Đơn Nghỉ Phép')
        : t('admin.confirm_leave_reject_title', 'Xác Nhận Từ Chối Đơn Nghỉ Phép'),
      message: isApprove
        ? t('admin.confirm_leave_approve_body', 'Bạn có chắc chắn muốn phê duyệt đơn nghỉ phép này? Hệ thống sẽ tự động trừ ngày phép vào quỹ nghỉ thường niên của cán bộ.')
        : t('admin.confirm_leave_reject_body', 'Bạn có chắc chắn muốn từ chối đơn nghỉ phép này?'),
      confirmText: isApprove
        ? t('admin.btn_approve', 'Duyệt')
        : t('admin.btn_reject', 'Từ Chối'),
      variant: isApprove ? 'success' : 'danger',
      iconType: isApprove ? 'check' : 'alert',
      details: [
        { label: t('admin.label_staff_name', 'Cán bộ'), value: leave.staff_name || leave.staff_id },
        { label: t('admin.label_leave_type', 'Loại phép'), value: leave.leave_type },
        { label: t('admin.label_days', 'Số ngày nghỉ'), value: `${leave.days_requested || (leave.day_part !== 'FULL' ? '0.5' : '1.0')} ${t('admin.days_unit', 'ngày')}` }
      ],
      onConfirm: () => {
        updateLeaveStatusMutation.mutate(
          { id: leave.id, status: decision },
          {
            onSettled: () => closeConfirmDialog()
          }
        );
      }
    });
  };

  // Confirm complete payout handler
  const handleConfirmCompletePayout = (runId: string | number) => {
    setConfirmDialog({
      show: true,
      title: t('admin.confirm_payout_title', 'Xác Nhận Hoàn Tất Chi Lương'),
      message: t('admin.confirm_payout_body', 'Bạn có chắc chắn muốn hoàn tất chi lương cho chu kỳ này? Trạng thái sẽ được chuyển sang Hoàn thành và không thể hoàn tác.'),
      confirmText: t('admin.btn_complete_payout', 'Hoàn Tất Chi Lương'),
      variant: 'success',
      iconType: 'check',
      onConfirm: () => {
        updateRunStatusMutation.mutate(
          { id: String(runId), status: 'COMPLETED' },
          {
            onSettled: () => closeConfirmDialog()
          }
        );
      }
    });
  };

  return (
    <Container fluid className="px-0">
      {/* Page Header */}
      <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-4">
        <div className="d-flex align-items-center gap-3">
          <div
            className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
            style={{ backgroundColor: '#eff6ff', color: 'var(--wd-blue)', width: '48px', height: '48px' }}
          >
            <Users size={28} />
          </div>
          <div>
            <h1 className="h4 fw-bold text-dark mb-1">
              {t('hr_portal.page_title', 'Cổng Quản Trị & Vận Hành Nhân Sự Bệnh Viện')}
            </h1>
            <p className="text-muted small mb-0">
              {t('hr_portal.page_subtitle', 'Trung tâm chỉ huy HR: Phê duyệt nghỉ phép, định mức lương VND, ca trực lâm sàng và giám sát tuân thủ CCHN')}
            </p>
          </div>
        </div>

        <div className="d-flex align-items-center flex-wrap gap-2">
          <button
            type="button"
            className="wd-pill-btn d-flex align-items-center gap-2 px-3 py-1.5"
            onClick={handleRefreshAll}
            title={t('admin.sync_tooltip', 'Đồng bộ dữ liệu mới nhất')}
          >
            <RefreshCw size={15} />
            <span>{t('admin.refresh', 'Làm Mới')}</span>
          </button>

          {activeTab === 'shifts_handover' && (
            <button
              type="button"
              className="wd-pill-btn-primary d-flex align-items-center gap-2 px-3 py-1.5"
              onClick={() => setShowAddShiftModal(true)}
            >
              <Clock size={15} />
              <span>{t('admin.btn_assign_shift', 'Phân Ca Trực')}</span>
            </button>
          )}

          {activeTab === 'compensation' && (
            <button
              type="button"
              className="wd-pill-btn-primary d-flex align-items-center gap-2 px-3 py-1.5"
              onClick={() => setShowNewRunModal(true)}
            >
              <Plus size={16} />
              <span>{t('admin.btn_create_run', 'Tạo Kỳ Lương')}</span>
            </button>
          )}
        </div>
      </div>

      {toastMessage && (
        <Alert
          variant={toastVariant}
          dismissible
          onClose={() => setToastMessage(null)}
          className="d-flex align-items-center gap-2 py-2.5 px-3 mb-4 small rounded-2"
        >
          {toastVariant === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{toastMessage}</span>
        </Alert>
      )}

      {/* Operational Tabs */}
      <div className="wd-tabs-container mb-4">
        <button
          type="button"
          className="wd-tab-scroll-btn d-none d-md-flex"
          onClick={() => scrollTabs('left')}
          title={t('admin.tab_scroll_prev', 'Cuộn sang trái')}
          aria-label={t('admin.tab_scroll_prev', 'Cuộn sang trái')}
        >
          <ChevronLeft size={16} />
        </button>

        <div className="wd-tabs" ref={tabsContainerRef}>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'contracts' ? 'active' : ''}`}
            onClick={() => handleTabChange('contracts')}
          >
            <Briefcase size={15} className="me-2" />
            <span>{t('hr.tab_contracts')}</span> <span className="badge rounded-pill bg-light text-dark ms-1.5">{contracts.length}</span>
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'insurances' ? 'active' : ''}`}
            onClick={() => handleTabChange('insurances')}
          >
            <ShieldCheck size={15} className="me-2" />
            <span>{t('hr.tab_insurances')}</span> <span className="badge rounded-pill bg-light text-dark ms-1.5">{insurances.length}</span>
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'licensing' ? 'active' : ''}`}
            onClick={() => handleTabChange('licensing')}
          >
            <Award size={15} className="me-2" />
            {t('hr_portal.tab_licensing')} <span className="badge rounded-pill bg-light text-dark ms-1.5">{licenses.length}</span>
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'roster_studio' ? 'active' : ''}`}
            onClick={() => handleTabChange('roster_studio')}
          >
            <CalendarDays size={15} className="me-2" />
            <span>{t('hr_portal.tab_roster_studio')}</span>
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'shifts_handover' ? 'active' : ''}`}
            onClick={() => handleTabChange('shifts_handover')}
          >
            <Clock size={15} className="me-2" />
            {t('hr_portal.tab_shifts_handover')} <span className="badge rounded-pill bg-light text-dark ms-1.5">{shifts.length}</span>
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'leaves' ? 'active' : ''}`}
            onClick={() => handleTabChange('leaves')}
          >
            <Calendar size={15} className="me-2" />
            {t('hr_portal.tab_leaves')} <span className="badge rounded-pill bg-light text-dark ms-1.5">{leaveRequests.length}</span>
            {kpis.pending_leaves > 0 && (
              <Badge bg="warning" text="dark" pill className="ms-2">
                {kpis.pending_leaves}
              </Badge>
            )}
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'monthly_kpis' ? 'active' : ''}`}
            onClick={() => handleTabChange('monthly_kpis')}
          >
            <FileCheck size={15} className="me-2" />
            <span>{t('hr.tab_kpis')}</span> <span className="badge rounded-pill bg-light text-dark ms-1.5">{monthlyKpis.length}</span>
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'rewards_disciplines' ? 'active' : ''}`}
            onClick={() => handleTabChange('rewards_disciplines')}
          >
            <Star size={15} className="me-2" />
            <span>{t('hr.tab_rewards')}</span> <span className="badge rounded-pill bg-light text-dark ms-1.5">{commendationsDisciplines.length}</span>
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'compensation' ? 'active' : ''}`}
            onClick={() => handleTabChange('compensation')}
          >
            <CreditCard size={15} className="me-2" />
            {t('hr_portal.tab_compensation')} <span className="badge rounded-pill bg-light text-dark ms-1.5">{payRates.length}</span>
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'kpi_config' ? 'active' : ''}`}
            onClick={() => handleTabChange('kpi_config')}
          >
            <Award size={15} className="me-2" />
            {lang === 'vi' ? 'Cấu Hình % KPI' : 'KPI % Config'}
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'reports' ? 'active' : ''}`}
            onClick={() => handleTabChange('reports')}
          >
            <ClipboardList size={15} className="me-2" />
            {lang === 'vi' ? 'Báo Cáo Tổng Hợp' : 'Reports Hub'}
          </button>

          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'hr_audit' ? 'active' : ''}`}
            onClick={() => handleTabChange('hr_audit')}
          >
            <ShieldCheck size={15} className="me-2" />
            {lang === 'vi' ? 'Nhật Ký Thay Đổi' : 'Audit Logs'}
          </button>
        </div>

        <button
          type="button"
          className="wd-tab-scroll-btn d-none d-md-flex"
          onClick={() => scrollTabs('right')}
          title={t('admin.tab_scroll_next', 'Cuộn sang phải')}
          aria-label={t('admin.tab_scroll_next', 'Cuộn sang phải')}
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* TAB 1: LEAVE APPROVALS */}
      {activeTab === 'leaves' && (
        <div className="wd-card p-3 mb-4">
          <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
            <div>
              <h2 className="h5 fw-bold mb-1">{t('admin.leave_approvals_title', 'Xét Duyệt Đơn Nghỉ Phép & Hạn Mức Thường Niên')}</h2>
              <p className="text-muted small mb-0">
                {t('admin.leave_approvals_subtitle', '1-click phê duyệt hoặc từ chối đơn nghỉ phép. Hệ thống tự động trừ hạn mức trong cơ sở dữ liệu.')}
              </p>
            </div>

            <div className="d-flex align-items-center flex-wrap gap-1.5">
              {(['ALL', 'PENDING', 'DEPT_APPROVED', 'APPROVED', 'REJECTED'] as const).map((st) => {
                let label = t('admin.filter_all', 'Tất Cả');
                if (st === 'PENDING') label = t('admin.filter_pending', 'Chờ Trưởng Khoa');
                else if (st === 'DEPT_APPROVED') label = t('admin.filter_dept_approved', 'Chờ HR Xác Nhận');
                else if (st === 'APPROVED') label = t('admin.filter_approved', 'Đã Duyệt');
                else if (st === 'REJECTED') label = t('admin.filter_rejected', 'Từ Chối');

                return (
                  <button
                    key={st}
                    type="button"
                    className={`btn btn-sm ${leaveFilter === st ? 'btn-primary' : 'btn-outline-secondary'} py-1 px-2.5`}
                    onClick={() => setLeaveFilter(st)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="table-responsive">
            <table className="wd-table w-100">
              <thead>
                <tr>
                  <SortableTh label={t('admin.col_medical_staff', 'Cán Bộ Y Tế')} sortKey="staff" activeSortKey={leavesTable.sortKey} sortDir={leavesTable.sortDir} onSort={leavesTable.toggleSort} />
                  <SortableTh label={t('admin.col_department', 'Khoa Phòng')} sortKey="department" activeSortKey={leavesTable.sortKey} sortDir={leavesTable.sortDir} onSort={leavesTable.toggleSort} />
                  <SortableTh label={t('admin.col_leave_type', 'Loại Phép')} sortKey="leave_type" activeSortKey={leavesTable.sortKey} sortDir={leavesTable.sortDir} onSort={leavesTable.toggleSort} />
                  <SortableTh label={t('admin.col_leave_time', 'Thời Gian Nghỉ')} sortKey="start_date" activeSortKey={leavesTable.sortKey} sortDir={leavesTable.sortDir} onSort={leavesTable.toggleSort} />
                  <SortableTh label={t('admin.col_leave_days', 'Số Ngày')} sortKey="days" activeSortKey={leavesTable.sortKey} sortDir={leavesTable.sortDir} onSort={leavesTable.toggleSort} />
                  <th>{t('admin.col_leave_reason', 'Lý Do')}</th>
                  <SortableTh label={t('common.status', 'Trạng Thái')} sortKey="status" activeSortKey={leavesTable.sortKey} sortDir={leavesTable.sortDir} onSort={leavesTable.toggleSort} />
                  <th className="text-end">{t('admin.btn_approve', 'Phê Duyệt')}</th>
                </tr>
              </thead>
              <tbody>
                {leavesTable.pagedRows.map((lr: any) => (
                  <tr key={lr.id}>
                    <td>
                      <div className="fw-semibold text-dark">{lr.staff_name || lr.staff_id}</div>
                      <div className="text-muted small">{lr.staff_id}</div>
                    </td>
                    <td>{lr.department_name || lr.department_code || t('admin.col_department', 'Khoa Lâm Sàng')}</td>
                    <td>
                      <span className="badge bg-light text-dark border">{lr.leave_type}</span>
                    </td>
                    <td>
                      {lr.start_date?.slice(0, 10)}
                      {lr.end_date && lr.end_date !== lr.start_date && ` - ${lr.end_date?.slice(0, 10)}`}
                    </td>
                    <td>
                      <strong className="text-dark">
                        {lr.days_requested || (lr.day_part !== 'FULL' ? '0.5' : '1.0')} {t('admin.days_unit', 'ngày')}
                      </strong>
                      {lr.day_part === 'FIRST_HALF' && <span className="text-muted small d-block">{t('admin.morning_half', 'Buổi sáng')}</span>}
                      {lr.day_part === 'SECOND_HALF' && <span className="text-muted small d-block">{t('admin.afternoon_half', 'Buổi chiều')}</span>}
                    </td>
                    <td style={{ maxWidth: '200px' }} className="text-truncate" title={lr.reason}>
                      {lr.reason || t('admin.no_reason', 'Không có lý do')}
                    </td>
                    <td>
                      {(() => {
                        switch (lr.status) {
                          case 'DEPT_APPROVED':
                            return (
                              <Badge bg="info" text="white" className="fw-normal px-2 py-1">
                                {t('admin.status_dept_approved', 'Trưởng khoa đã duyệt - Chờ HR xác nhận')}
                              </Badge>
                            );
                          case 'PENDING':
                            return (
                              <Badge bg="warning" text="dark" className="fw-normal px-2 py-1">
                                {t('admin.status_submitted_pending', 'Đã nộp đơn - Chờ Trưởng khoa duyệt')}
                              </Badge>
                            );
                          case 'APPROVED':
                            return (
                              <Badge bg="success" text="white" className="fw-normal px-2 py-1">
                                {t('admin.status_hr_approved', 'Đã duyệt')}
                              </Badge>
                            );
                          case 'REJECTED':
                            return (
                              <Badge bg="danger" text="white" className="fw-normal px-2 py-1">
                                {t('admin.filter_rejected', 'Từ Chối')}
                              </Badge>
                            );
                          default:
                            return <Badge bg="secondary">{lr.status}</Badge>;
                        }
                      })()}
                    </td>
                    <td className="text-end">
                      {lr.status === 'DEPT_APPROVED' ? (
                        <div className="d-flex align-items-center justify-content-end gap-1.5">
                          <button
                            type="button"
                            className="btn btn-sm btn-success py-1 px-2.5 fw-semibold d-inline-flex align-items-center gap-1 shadow-sm"
                            onClick={() => handleConfirmLeaveDecision(lr, 'APPROVED')}
                          >
                            <span>{t('admin.btn_hr_confirm', 'Xác Nhận Hồ Sơ Viện')}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger py-1 px-2"
                            onClick={() => handleConfirmLeaveDecision(lr, 'REJECTED')}
                          >
                            {t('admin.btn_reject', 'Từ Chối')}
                          </button>
                        </div>
                      ) : lr.status === 'PENDING' ? (
                        <div className="d-flex align-items-center justify-content-end gap-1.5">
                          <span className="text-muted small fst-italic">
                            {t('hr.leave_wait_head')}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger py-0.5 px-2"
                            style={{ fontSize: '11px' }}
                            onClick={() => handleConfirmLeaveDecision(lr, 'REJECTED')}
                            title={t('hr.leave_urgent_reject_title')}
                          >
                            {t('admin.btn_reject', 'Từ Chối')}
                          </button>
                        </div>
                      ) : (
                        <span className="text-muted small">{t('admin.status_processed', 'Đã xử lý')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePaginationBar
            page={leavesTable.page}
            totalPages={leavesTable.totalPages}
            totalItems={leavesTable.totalItems}
            startIdx={leavesTable.startIdx}
            endIdx={leavesTable.endIdx}
            pageSize={leavesTable.pageSize}
            onPageChange={leavesTable.setPage}
            onPageSizeChange={leavesTable.setPageSize}
          />
        </div>
      )}

      {/* TAB 2: COMPENSATION & PAY RATES */}
      {activeTab === 'compensation' && (
        <div className="d-flex flex-column gap-4">
          <div className="wd-card p-3">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <div>
                <h2 className="h5 fw-bold mb-1">{t('admin.comp_catalog_title', 'Bảng Định Mức Lương Y Tế Theo Ngạch Bậc')}</h2>
                <p className="text-muted small mb-0">
                  {t('admin.comp_catalog_desc', 'Cấu hình mức thù lao theo giờ, bậc thuế TNCN và phụ cấp chuyên môn viện.')}
                </p>
              </div>
            </div>

            <div className="table-responsive">
              <table className="wd-table w-100">
                <thead>
                  <tr>
                    <SortableTh label={t('admin.col_medical_staff', 'Cán Bộ Y Tế')} sortKey="staff" activeSortKey={payRatesTable.sortKey} sortDir={payRatesTable.sortDir} onSort={payRatesTable.toggleSort} />
                    <SortableTh label={t('admin.col_department', 'Khoa / Phòng')} sortKey="department" activeSortKey={payRatesTable.sortKey} sortDir={payRatesTable.sortDir} onSort={payRatesTable.toggleSort} />
                    <SortableTh label={t('admin.col_role', 'Chức Danh')} sortKey="role" activeSortKey={payRatesTable.sortKey} sortDir={payRatesTable.sortDir} onSort={payRatesTable.toggleSort} />
                    <SortableTh label={t('admin.col_base_hourly', 'Mức Lương Cơ Bản / Giờ')} sortKey="rate" activeSortKey={payRatesTable.sortKey} sortDir={payRatesTable.sortDir} onSort={payRatesTable.toggleSort} />
                    <SortableTh label={t('admin.col_monthly_est', 'Ước Tính Tháng')} sortKey="rate" activeSortKey={payRatesTable.sortKey} sortDir={payRatesTable.sortDir} onSort={payRatesTable.toggleSort} />
                    <SortableTh label={t('admin.col_tax_tier', 'Bậc Thuế / Chế Độ')} sortKey="tax_tier" activeSortKey={payRatesTable.sortKey} sortDir={payRatesTable.sortDir} onSort={payRatesTable.toggleSort} />
                    <SortableTh label={t('admin.last_increment_date', 'Ngày Tăng Lương Cuối')} sortKey="increment" activeSortKey={payRatesTable.sortKey} sortDir={payRatesTable.sortDir} onSort={payRatesTable.toggleSort} />
                    <th className="text-end">{t('common.actions', 'Hành Động')}</th>
                  </tr>
                </thead>
                <tbody>
                  {payRatesTable.pagedRows.map((pr: AdminPayRate) => {
                    const hourly = Number(pr.base_hourly_rate) || 0;
                    const monthly = hourly * 176;
                    return (
                      <tr key={pr.employee_code}>
                        <td>
                          <div className="fw-semibold text-dark">{pr.staff_name}</div>
                          <div className="text-muted small">{pr.employee_code}</div>
                        </td>
                        <td>{pr.department_name || pr.department_code || 'N/A'}</td>
                        <td>
                          <Badge bg="secondary" className="fw-normal">
                            {pr.role}
                          </Badge>
                        </td>
                        <td>
                          <strong className="text-dark font-mono">
                            {new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(hourly)} / {t('admin.per_hour')}
                          </strong>
                        </td>
                        <td>
                          <span className="text-muted small font-mono">
                            {new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(monthly)}
                          </span>
                        </td>
                        <td>
                          <span className="badge bg-light text-secondary border">{pr.tax_tier || 'Tier 1'}</span>
                        </td>
                        <td>
                          {pr.last_salary_increment_date ? (
                            <div>
                              <div className="font-mono small text-dark">{String(pr.last_salary_increment_date).slice(0, 10)}</div>
                              {pr.is_salary_increment_hidden ? (
                                <Badge bg="secondary" className="small fw-normal">{t('hr.inc_hidden_badge')}</Badge>
                              ) : (
                                <Badge bg="success" bg-opacity="10" className="small text-success fw-normal border border-success">{t('hr.inc_visible_badge')}</Badge>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted small">{t('hr.not_recorded')}</span>
                          )}
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="wd-action-btn wd-action-btn-edit"
                            onClick={() => handleOpenPayRateEdit(pr)}
                          >
                            <Edit2 size={13} />
                            <span>{t('admin.btn_edit_rate', 'Cập Nhật')}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TablePaginationBar
              page={payRatesTable.page}
              totalPages={payRatesTable.totalPages}
              totalItems={payRatesTable.totalItems}
              startIdx={payRatesTable.startIdx}
              endIdx={payRatesTable.endIdx}
              pageSize={payRatesTable.pageSize}
              onPageChange={payRatesTable.setPage}
              onPageSizeChange={payRatesTable.setPageSize}
            />
          </div>

          {/* Payroll Runs Section */}
          <div className="wd-card p-3">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
              <div>
                <h3 className="h5 fw-bold mb-1">{t('admin.payroll_cycles_title', 'Danh Sách Chu Kỳ Lương Bệnh Viện')}</h3>
                <p className="text-muted small mb-0">
                  {t('admin.payroll_cycles_desc', 'Theo dõi trạng thái chốt bảng lương, phê duyệt và thanh toán chuyển khoản.')}
                </p>
              </div>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <Link
                  to="/payroll?tab=runs"
                  className="wd-pill-btn-outline text-decoration-none d-inline-flex align-items-center gap-1.5"
                >
                  <Eye size={15} />
                  <span>{t('admin.btn_open_payroll_workspace', 'Đối Soát & Nhập/Xuất Lương')}</span>
                </Link>
                <button
                  type="button"
                  className="wd-pill-btn-primary d-flex align-items-center gap-1.5"
                  onClick={() => setShowNewRunModal(true)}
                >
                  <Plus size={15} />
                  <span>{t('admin.btn_create_run', 'Tạo Kỳ Lương')}</span>
                </button>
              </div>
            </div>

            <div className="table-responsive">
              <table className="wd-table w-100">
                <thead>
                  <tr>
                    <SortableTh label={t('admin.col_cycle_code', 'Mã Kỳ')} sortKey="id" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <SortableTh label={t('admin.col_cycle_period', 'Thời Gian')} sortKey="start_date" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <SortableTh label={t('admin.col_cycle_fund', 'Tổng Quỹ Lương')} sortKey="total_disbursed" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <SortableTh label={t('common.status', 'Trạng Thái')} sortKey="status" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <th className="text-end">{t('admin.col_admin_actions', 'Thao Tác')}</th>
                  </tr>
                </thead>
                <tbody>
                  {runsTable.pagedRows.map((run: any) => (
                    <tr key={run.id}>
                      <td className="fw-bold font-mono">#{run.id}</td>
                      <td>
                        {run.start_date?.slice(0, 10)} - {run.end_date?.slice(0, 10)}
                      </td>
                      <td className="fw-bold text-success font-mono">
                        {new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(Number(run.total_disbursed || 0))}
                      </td>
                      <td>
                        <Badge
                          bg={
                            run.status === 'COMPLETED'
                              ? 'success'
                              : run.status === 'APPROVED'
                              ? 'primary'
                              : run.status === 'PROCESSING'
                              ? 'info'
                              : 'warning'
                          }
                          text={run.status === 'DRAFT' || run.status === 'PROCESSING' ? 'dark' : 'white'}
                          className="fw-normal px-2.5 py-1"
                        >
                          {run.status === 'COMPLETED'
                            ? t('payroll.status_paid', 'Đã Chi Trả')
                            : run.status === 'APPROVED'
                            ? t('payroll.status_approved', 'Đã Duyệt')
                            : run.status === 'PROCESSING'
                            ? t('payroll.status_processing', 'Chờ HR / GĐ Duyệt')
                            : t('payroll.status_draft', 'Bản Nháp')}
                        </Badge>
                      </td>
                      <td className="text-end">
                        <div className="d-flex align-items-center justify-content-end gap-1.5">
                          <Link
                            to="/payroll?tab=runs"
                            className="btn btn-sm btn-outline-secondary py-1 px-2 text-decoration-none"
                          >
                            {t('common.details', 'Chi tiết')}
                          </Link>
                          {canApprovePayroll && (run.status === 'DRAFT' || run.status === 'PROCESSING') && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-primary py-1 px-2"
                              onClick={() => updateRunStatusMutation.mutate({ id: run.id, status: 'APPROVED' })}
                            >
                              {t('admin.btn_approve_run', 'Phê Duyệt')}
                            </button>
                          )}
                          {canApprovePayroll && (run.status === 'APPROVED' || run.status === 'PROCESSING') && (
                            <button
                              type="button"
                              className="btn btn-sm btn-success py-1 px-2"
                              onClick={() => handleConfirmCompletePayout(run.id)}
                            >
                              {t('admin.btn_complete_payout', 'Hoàn Tất Chi Lương')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePaginationBar
              page={runsTable.page}
              totalPages={runsTable.totalPages}
              totalItems={runsTable.totalItems}
              startIdx={runsTable.startIdx}
              endIdx={runsTable.endIdx}
              pageSize={runsTable.pageSize}
              onPageChange={runsTable.setPage}
              onPageSizeChange={runsTable.setPageSize}
            />
          </div>
        </div>
      )}

      {/* TAB: ROSTER STUDIO (FULL-PAGE SHIFT CREATION & 24/7 AUTO-ROTATE) */}
      {activeTab === 'roster_studio' && (
        <div className="mb-4">
          <RosterStudioWorkspace />
        </div>
      )}

      {/* TAB 3: SHIFTS & HANDOVERS */}
      {activeTab === 'shifts_handover' && (
        <div className="d-flex flex-column gap-4">
          <div className="wd-card p-3">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
              <div>
                <h2 className="h5 fw-bold mb-1">{t('admin.shifts_schedule_title', 'Lịch Phân Ca Trực Khám Chữa Bệnh')}</h2>
                <p className="text-muted small mb-0">
                  {t('admin.shifts_schedule_desc', 'Lập lịch trực y bác sĩ, phân bổ kíp trực khoa Cấp cứu, Hồi sức và các khoa phòng.')}
                </p>
              </div>
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleTabChange('roster_studio')}
                  className="btn btn-sm btn-primary text-white d-inline-flex align-items-center gap-1.5"
                >
                  <Plus size={15} />
                  <span>{t('hr_portal.tab_roster_studio')}</span>
                </button>
                <Link
                  to="/shifts"
                  className="wd-pill-btn-primary d-flex align-items-center gap-1.5 text-decoration-none"
                >
                  <Calendar size={15} />
                  <span>{t('admin.btn_assign_shift', 'Mở Lịch Phân Ca & Trực')} -&gt;</span>
                </Link>
              </div>
            </div>

            <div className="table-responsive">
              <table className="wd-table w-100">
                <thead>
                  <tr>
                    <SortableTh label={t('admin.col_medical_staff', 'Cán Bộ Y Tế')} sortKey="staff" activeSortKey={shiftsTable.sortKey} sortDir={shiftsTable.sortDir} onSort={shiftsTable.toggleSort} />
                    <SortableTh label={t('admin.col_department', 'Khoa Phòng')} sortKey="department" activeSortKey={shiftsTable.sortKey} sortDir={shiftsTable.sortDir} onSort={shiftsTable.toggleSort} />
                    <SortableTh label={t('admin.col_shift_time', 'Khung Giờ Trực')} sortKey="start_time" activeSortKey={shiftsTable.sortKey} sortDir={shiftsTable.sortDir} onSort={shiftsTable.toggleSort} />
                    <SortableTh label={t('admin.col_shift_type', 'Phân Loại Ca')} sortKey="shift_type" activeSortKey={shiftsTable.sortKey} sortDir={shiftsTable.sortDir} onSort={shiftsTable.toggleSort} />
                    <SortableTh label={t('common.status', 'Trạng Thái')} sortKey="status" activeSortKey={shiftsTable.sortKey} sortDir={shiftsTable.sortDir} onSort={shiftsTable.toggleSort} />
                  </tr>
                </thead>
                <tbody>
                  {shiftsTable.pagedRows.map((s: any) => (
                    <tr key={s.id}>
                      <td className="fw-semibold text-dark">{s.staff_name || s.staff_id}</td>
                      <td>{s.department_name || s.department_code}</td>
                      <td>
                        {s.start_time?.slice(11, 16)} - {s.end_time?.slice(11, 16)} ({s.start_time?.slice(0, 10)})
                      </td>
                      <td>
                        <span className="badge bg-light text-dark border">{s.shift_type}</span>
                      </td>
                      <td>
                        <Badge bg="success" className="fw-normal px-2 py-1">
                          {s.status || t('admin.shift_active', 'Đang Hoạt Động')}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePaginationBar
              page={shiftsTable.page}
              totalPages={shiftsTable.totalPages}
              totalItems={shiftsTable.totalItems}
              startIdx={shiftsTable.startIdx}
              endIdx={shiftsTable.endIdx}
              pageSize={shiftsTable.pageSize}
              onPageChange={shiftsTable.setPage}
              onPageSizeChange={shiftsTable.setPageSize}
            />
          </div>

          {/* Clinical Handovers */}
          <div className="wd-card p-3">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <div>
                <h3 className="h5 fw-bold mb-1">{t('admin.handovers_log_title', 'Nhật Ký Bàn Giao Ca Trực Lâm Sàng')}</h3>
                <p className="text-muted small mb-0">
                  {t('admin.handovers_log_desc', 'Giám sát biên bản bàn giao bệnh nhân nặng, diễn biến ca trực và ký nhận 2 bên.')}
                </p>
              </div>
            </div>

            <div className="table-responsive">
              <table className="wd-table w-100">
                <thead>
                  <tr>
                    <SortableTh label={t('admin.col_handover_id', 'Mã Bàn Giao')} sortKey="id" activeSortKey={handoversTable.sortKey} sortDir={handoversTable.sortDir} onSort={handoversTable.toggleSort} />
                    <SortableTh label={t('admin.col_department', 'Khoa Phòng')} sortKey="department" activeSortKey={handoversTable.sortKey} sortDir={handoversTable.sortDir} onSort={handoversTable.toggleSort} />
                    <SortableTh label={t('admin.col_giving_staff', 'Người Giao Ca')} sortKey="giver" activeSortKey={handoversTable.sortKey} sortDir={handoversTable.sortDir} onSort={handoversTable.toggleSort} />
                    <SortableTh label={t('admin.col_receiving_staff', 'Người Nhận Ca')} sortKey="receiver" activeSortKey={handoversTable.sortKey} sortDir={handoversTable.sortDir} onSort={handoversTable.toggleSort} />
                    <th>{t('admin.col_patients_status', 'Tình Trạng Bệnh Nhân')}</th>
                    <SortableTh label={t('common.status', 'Trạng Thái')} sortKey="status" activeSortKey={handoversTable.sortKey} sortDir={handoversTable.sortDir} onSort={handoversTable.toggleSort} />
                  </tr>
                </thead>
                <tbody>
                  {handoversTable.pagedRows.map((h: any) => (
                    <tr key={h.id}>
                      <td className="fw-bold font-mono">#{h.id}</td>
                      <td>{h.department_code}</td>
                      <td>{h.giver_name || h.giving_staff_id}</td>
                      <td>{h.receiver_name || h.receiving_staff_id || t('admin.not_signed_yet', 'Chưa ký nhận')}</td>
                      <td style={{ maxWidth: '280px' }} className="text-truncate">
                        {h.notes || t('admin.handover_normal', 'Diễn biến bình thường, bàn giao đầy đủ')}
                      </td>
                      <td>
                        <Badge
                          bg={h.status === 'CONFIRMED' || h.status === 'COMPLETED' ? 'success' : 'warning'}
                          text={h.status === 'CONFIRMED' || h.status === 'COMPLETED' ? 'white' : 'dark'}
                          className="fw-normal px-2 py-1"
                        >
                          {h.status === 'CONFIRMED' || h.status === 'COMPLETED' ? t('admin.status_confirmed', 'Đã Ký Nhận') : t('admin.status_pending_signature', 'Chờ Ký')}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePaginationBar
              page={handoversTable.page}
              totalPages={handoversTable.totalPages}
              totalItems={handoversTable.totalItems}
              startIdx={handoversTable.startIdx}
              endIdx={handoversTable.endIdx}
              pageSize={handoversTable.pageSize}
              onPageChange={handoversTable.setPage}
              onPageSizeChange={handoversTable.setPageSize}
            />
          </div>
        </div>
      )}

      {/* TAB 4: LICENSING COMPLIANCE */}
      {activeTab === 'licensing' && (
        <div className="wd-card p-3 mb-4">
          <div className="d-flex align-items-center justify-content-between mb-3 pb-3 border-bottom">
            <div>
              <h2 className="h5 fw-bold mb-1">{t('admin.cchn_title', 'Giám Sát Chứng Chỉ Hành Nghề Y Tế')}</h2>
              <p className="text-muted small mb-0">
                {t('admin.cchn_desc', 'Theo dõi pháp lý hành nghề khám chữa bệnh theo Luật Khám bệnh, chữa bệnh.')}
              </p>
            </div>
          </div>

          {kpis.expiring_licenses_30d > 0 && (
            <Alert variant="danger" className="d-flex align-items-center gap-2 py-2 px-3 mb-3 small">
              <AlertTriangle size={16} />
              <span>
                {t('admin.alert_cchn_warning', 'Cảnh báo: Có')} <strong>{kpis.expiring_licenses_30d}</strong> {t('admin.alert_cchn_expiry_days', 'chứng chỉ hành nghề y tế sắp hết hạn trong 30 ngày tới. Yêu cầu cập nhật hồ sơ khẩn!')}
              </span>
            </Alert>
          )}

          <div className="table-responsive">
            <table className="wd-table w-100">
              <thead>
                <tr>
                  <SortableTh label={t('admin.col_medical_staff', 'Cán Bộ Y Tế')} sortKey="staff" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                  <SortableTh label={t('admin.col_cchn_number', 'Số CCHN & Phạm Vi')} sortKey="license_number" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                  <SortableTh label={t('admin.col_issued_by', 'Cơ Quan Cấp')} sortKey="issued_by" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                  <SortableTh label={t('admin.col_expiry_date', 'Ngày Cấp & Hết Hạn')} sortKey="expiry_date" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                  <SortableTh label={t('admin.col_legal_status', 'Tình Trạng Pháp Lý')} sortKey="days_left" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                  <th className="text-end">{t('admin.col_admin_actions', 'Thao Tác')}</th>
                </tr>
              </thead>
              <tbody>
                {licensesTable.pagedRows.map((lic: any) => {
                  const isExpiring = lic.days_left !== undefined && lic.days_left <= 30 && lic.days_left >= 0;
                  const isExpired = lic.days_left !== undefined && lic.days_left < 0;

                  return (
                    <tr key={lic.id}>
                      <td>
                        <div className="fw-semibold text-dark">{lic.staff_name || lic.staff_id}</div>
                        <div className="text-muted small">{lic.department_name || lic.specialty}</div>
                      </td>
                      <td>
                        <div className="fw-bold font-mono text-dark">{lic.license_number}</div>
                        <div className="text-muted small">{lic.scope_of_practice || t('admin.general_medicine', 'Đa khoa')}</div>
                      </td>
                      <td>{lic.issued_by || t('admin.ministry_of_health', 'Sở Y Tế')}</td>
                      <td>
                        <div>{lic.issue_date?.slice(0, 10)}</div>
                        <div className="small font-mono text-muted">
                          {t('admin.expires_on', 'Hết hạn')}: {lic.expiry_date?.slice(0, 10)}
                        </div>
                      </td>
                      <td>
                        {isExpired ? (
                          <Badge bg="danger" className="px-2 py-1 fw-normal">
                            {t('admin.badge_expired', 'Đã Hết Hạn')}
                          </Badge>
                        ) : isExpiring ? (
                          <Badge bg="warning" text="dark" className="px-2 py-1 fw-normal">
                            {t('admin.badge_expiring_soon', 'Sắp Hết Hạn')}
                          </Badge>
                        ) : (
                          <Badge bg="success" className="px-2 py-1 fw-normal">
                            {t('admin.badge_valid', 'Hợp Lệ')}
                          </Badge>
                        )}
                      </td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary py-1 px-2.5"
                          onClick={() =>
                            updateLicenseStatusMutation.mutate({
                              id: lic.id,
                              status: 'RENEWED'
                            })
                          }
                        >
                          {t('admin.btn_renew_license', 'Gia Hạn CCHN')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePaginationBar
            page={licensesTable.page}
            totalPages={licensesTable.totalPages}
            totalItems={licensesTable.totalItems}
            startIdx={licensesTable.startIdx}
            endIdx={licensesTable.endIdx}
            pageSize={licensesTable.pageSize}
            onPageChange={licensesTable.setPage}
            onPageSizeChange={licensesTable.setPageSize}
          />
        </div>
      )}

      {/* TAB 5: EMPLOYMENT CONTRACTS */}
      {activeTab === 'contracts' && (
        <div className="wd-card p-3 mb-4">
          <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
            <div>
              <h2 className="h5 fw-bold mb-1">{t('hr.con_title')}</h2>
              <p className="text-muted small mb-0">
                {t('hr.con_desc')}
              </p>
            </div>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <ReportExportToolbar
                compact
                csvOnly
                filename="hop_dong_lao_dong"
                title={t('hr.con_title')}
                columns={[
                  { key: 'contract_number', label: lang === 'vi' ? 'Số HĐ' : 'Contract No' },
                  { key: 'staff_id', label: lang === 'vi' ? 'Mã NV' : 'Staff ID' },
                  { key: 'staff_name', label: lang === 'vi' ? 'Họ tên' : 'Name' },
                  { key: 'contract_type', label: lang === 'vi' ? 'Loại HĐ' : 'Type' },
                  { key: 'start_date', label: lang === 'vi' ? 'Từ ngày' : 'Start' },
                  { key: 'end_date', label: lang === 'vi' ? 'Đến ngày' : 'End' },
                  { key: 'base_salary', label: lang === 'vi' ? 'Lương HĐ' : 'Salary' },
                  { key: 'status', label: lang === 'vi' ? 'Trạng thái' : 'Status' }
                ]}
                rows={contracts}
              />
              <button
                type="button"
                className="wd-pill-btn-primary d-flex align-items-center gap-1.5"
                onClick={() => {
                  setContractFormData({
                    staff_id: allEmployees[0]?.employee_code || '',
                    contract_number: `HDLD-${new Date().getFullYear()}-${String(contracts.length + 1).padStart(3, '0')}`,
                    contract_type: 'DEFINITE_1YR',
                    start_date: new Date().toISOString().slice(0, 10),
                    end_date: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
                    job_title: t('hr.default_job_title'),
                    base_salary: 18000000,
                    status: 'ACTIVE',
                    notes: ''
                  });
                  setShowContractModal(true);
                }}
              >
                <Plus size={15} />
                <span>{t('hr.con_add_btn')}</span>
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="row g-2 mb-3 align-items-center">
            <div className="col-12 col-md-5">
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-light border-end-0">
                  <Search size={14} className="text-muted" />
                </span>
                <input
                  type="text"
                  className="form-control border-start-0"
                  placeholder={t('hr.con_search_ph')}
                  value={contractSearch}
                  onChange={(e) => setContractSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="col-6 col-md-3">
              <select
                aria-label={t('hr.con_type_filter_aria')}
                className="form-select form-select-sm"
                value={contractTypeFilter}
                onChange={(e) => setContractTypeFilter(e.target.value)}
              >
                <option value="">{t('hr.con_all_types')}</option>
                <option value="PROBATION">{t('hr.con_opt_probation')}</option>
                <option value="APPRENTICE">{t('hr.con_opt_apprentice')}</option>
                <option value="DEFINITE_1YR">{t('hr.con_opt_1yr')}</option>
                <option value="DEFINITE_3YR">{t('hr.con_opt_3yr')}</option>
                <option value="INDEFINITE">{t('hr.con_opt_indefinite')}</option>
              </select>
            </div>
            <div className="col-6 col-md-4 d-flex justify-content-md-end gap-1.5">
              <button
                type="button"
                className={`btn btn-sm ${contractExpiryFilter === undefined ? 'btn-primary' : 'btn-outline-secondary'}`}
                onClick={() => setContractExpiryFilter(undefined)}
              >
                {t('hr.con_filter_all')}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${contractExpiryFilter === 30 ? 'btn-danger' : 'btn-outline-danger'}`}
                onClick={() => setContractExpiryFilter(contractExpiryFilter === 30 ? undefined : 30)}
              >
                {t('hr.con_expiring_30')}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${contractExpiryFilter === 60 ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'}`}
                onClick={() => setContractExpiryFilter(contractExpiryFilter === 60 ? undefined : 60)}
              >
                {t('hr.con_expiring_60')}
              </button>
            </div>
          </div>

          {/* Contracts Table */}
          <div className="table-responsive">
            <table className="wd-table w-100">
              <thead>
                <tr>
                  <SortableTh label={t('hr.col_staff')} sortKey="staff" activeSortKey={contractsTable.sortKey} sortDir={contractsTable.sortDir} onSort={contractsTable.toggleSort} />
                  <SortableTh label={t('hr.con_col_no_pos')} sortKey="contract_number" activeSortKey={contractsTable.sortKey} sortDir={contractsTable.sortDir} onSort={contractsTable.toggleSort} />
                  <SortableTh label={t('hr.con_col_type')} sortKey="contract_type" activeSortKey={contractsTable.sortKey} sortDir={contractsTable.sortDir} onSort={contractsTable.toggleSort} />
                  <SortableTh label={t('hr.con_col_term_alert')} sortKey="start_date" activeSortKey={contractsTable.sortKey} sortDir={contractsTable.sortDir} onSort={contractsTable.toggleSort} />
                  <SortableTh label={t('hr.con_col_salary')} sortKey="base_salary" activeSortKey={contractsTable.sortKey} sortDir={contractsTable.sortDir} onSort={contractsTable.toggleSort} />
                  <SortableTh label={t('hr.col_status')} sortKey="status" activeSortKey={contractsTable.sortKey} sortDir={contractsTable.sortDir} onSort={contractsTable.toggleSort} />
                  <th className="text-end">{t('hr.col_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {contractsTable.pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-4 text-muted">
                      {t('hr.con_empty')}
                    </td>
                  </tr>
                ) : (
                  contractsTable.pagedRows.map((c) => {
                    const daysLeft = c.days_until_expiry;
                    const isExpiringSoon = daysLeft !== null && daysLeft !== undefined && daysLeft <= 30 && daysLeft >= 0;
                    const isExpired = daysLeft !== null && daysLeft !== undefined && daysLeft < 0;

                    const getContractTypeBadge = (type: string) => {
                      switch (type) {
                        case 'PROBATION':
                          return <Badge bg="warning" text="dark">{t('hr.con_badge_probation')}</Badge>;
                        case 'APPRENTICE':
                          return <Badge bg="info">{t('hr.con_badge_apprentice')}</Badge>;
                        case 'DEFINITE_1YR':
                          return <Badge bg="primary">{t('hr.con_badge_1yr')}</Badge>;
                        case 'DEFINITE_3YR':
                          return <Badge bg="indigo" style={{ backgroundColor: '#6366f1' }}>{t('hr.con_badge_3yr')}</Badge>;
                        case 'INDEFINITE':
                          return <Badge bg="success">{t('hr.con_badge_indefinite')}</Badge>;
                        default:
                          return <Badge bg="secondary">{type}</Badge>;
                      }
                    };

                    return (
                      <tr key={c.id}>
                        <td>
                          <div className="fw-semibold text-dark">{c.staff_name || c.staff_id}</div>
                          <div className="text-muted small">{c.staff_id} | {c.department_name || c.role}</div>
                        </td>
                        <td>
                          <div className="fw-bold font-mono text-dark">{c.contract_number}</div>
                          <div className="text-muted small">{c.job_title || 'N/A'}</div>
                        </td>
                        <td>{getContractTypeBadge(c.contract_type)}</td>
                        <td>
                          <div className="small font-mono">
                            {c.start_date?.slice(0, 10)} - {c.end_date ? c.end_date.slice(0, 10) : t('hr.con_indefinite_end')}
                          </div>
                          {isExpired ? (
                            <span className="badge bg-danger bg-opacity-10 text-danger mt-1 small">
                              {t('hr.con_expired')}
                            </span>
                          ) : isExpiringSoon ? (
                            <span className="badge bg-danger text-white mt-1 small">
                              {t('hr.con_days_left_prefix')} {daysLeft} {t('hr.days_unit')}
                            </span>
                          ) : daysLeft !== null && daysLeft !== undefined && daysLeft <= 60 ? (
                            <span className="badge bg-warning bg-opacity-20 text-dark mt-1 small">
                              {t('hr.con_days_left_prefix')} {daysLeft} {t('hr.days_unit')}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <span className="fw-bold font-mono text-dark">
                            {new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(Number(c.base_salary || 0))}
                          </span>
                        </td>
                        <td>
                          <Badge bg={c.status === 'ACTIVE' ? 'success' : c.status === 'EXPIRED' ? 'danger' : 'secondary'} className="fw-normal">
                            {c.status === 'ACTIVE' ? t('hr.con_status_active') : c.status === 'EXPIRED' ? t('hr.con_status_expired') : t('hr.con_status_terminated')}
                          </Badge>
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="wd-action-btn wd-action-btn-edit"
                            onClick={() => {
                              setContractFormData({
                                id: c.id,
                                staff_id: c.staff_id,
                                contract_number: c.contract_number,
                                contract_type: c.contract_type,
                                start_date: c.start_date?.slice(0, 10),
                                end_date: c.end_date ? c.end_date.slice(0, 10) : '',
                                job_title: c.job_title,
                                base_salary: Number(c.base_salary),
                                status: c.status,
                                notes: c.notes || ''
                              });
                              setShowContractModal(true);
                            }}
                          >
                            <Edit2 size={13} />
                            <span>{t('hr.btn_edit')}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <TablePaginationBar
            page={contractsTable.page}
            totalPages={contractsTable.totalPages}
            totalItems={contractsTable.totalItems}
            startIdx={contractsTable.startIdx}
            endIdx={contractsTable.endIdx}
            pageSize={contractsTable.pageSize}
            onPageChange={contractsTable.setPage}
            onPageSizeChange={contractsTable.setPageSize}
          />
        </div>
      )}

      {/* TAB 6: SOCIAL & HEALTH INSURANCE */}
      {activeTab === 'insurances' && (
        <div className="wd-card p-3 mb-4">
          <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
            <div>
              <h2 className="h5 fw-bold mb-1">{t('hr.ins_title')}</h2>
              <p className="text-muted small mb-0">
                {t('hr.ins_desc')}
              </p>
            </div>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <ReportExportToolbar
                compact
                csvOnly
                filename="bao_hiem_xa_hoi_y_te"
                title={t('hr.ins_title')}
                columns={[
                  { key: 'staff_id', label: lang === 'vi' ? 'Mã NV' : 'Staff ID' },
                  { key: 'staff_name', label: lang === 'vi' ? 'Họ tên' : 'Name' },
                  { key: 'social_insurance_number', label: lang === 'vi' ? 'Số sổ BHXH' : 'SI Number' },
                  { key: 'health_insurance_number', label: lang === 'vi' ? 'Số thẻ BHYT' : 'HI Number' },
                  { key: 'registered_hospital', label: lang === 'vi' ? 'Nơi ĐK KCB' : 'Hospital' },
                  { key: 'status', label: lang === 'vi' ? 'Trạng thái' : 'Status' }
                ]}
                rows={insurances}
              />
              <div className="w-100 w-md-auto" style={{ maxWidth: '260px' }}>
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-light border-end-0">
                  <Search size={14} className="text-muted" />
                </span>
                <input
                  type="text"
                  className="form-control border-start-0"
                  placeholder={t('hr.ins_search_ph')}
                  value={insuranceSearch}
                  onChange={(e) => setInsuranceSearch(e.target.value)}
                />
              </div>
              </div>
            </div>
          </div>

          <div className="table-responsive">
            <table className="wd-table w-100">
              <thead>
                <tr>
                  <SortableTh label={t('hr.col_staff')} sortKey="staff" activeSortKey={insurancesTable.sortKey} sortDir={insurancesTable.sortDir} onSort={insurancesTable.toggleSort} />
                  <SortableTh label={t('hr.ins_col_bhxh')} sortKey="bhxh" activeSortKey={insurancesTable.sortKey} sortDir={insurancesTable.sortDir} onSort={insurancesTable.toggleSort} />
                  <SortableTh label={t('hr.ins_col_bhyt')} sortKey="bhyt" activeSortKey={insurancesTable.sortKey} sortDir={insurancesTable.sortDir} onSort={insurancesTable.toggleSort} />
                  <th>{t('hr.ins_col_plans')}</th>
                  <SortableTh label={t('hr.ins_col_salary')} sortKey="insurance_salary" activeSortKey={insurancesTable.sortKey} sortDir={insurancesTable.sortDir} onSort={insurancesTable.toggleSort} />
                  <th className="text-end">{t('hr.col_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {insurancesTable.pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-4 text-muted">
                      {t('hr.ins_empty')}
                    </td>
                  </tr>
                ) : (
                  insurancesTable.pagedRows.map((ins) => (
                    <tr key={ins.id}>
                      <td>
                        <div className="fw-semibold text-dark">{ins.staff_name || ins.staff_id}</div>
                        <div className="text-muted small">{ins.staff_id} | {ins.department_name}</div>
                      </td>
                      <td>
                        <div className="font-mono fw-bold text-dark">{ins.bhxh_book_number || t('hr.ins_unissued')}</div>
                        <div className="text-muted small">{t('hr.ins_vn_book')}</div>
                      </td>
                      <td>
                        <div className="font-mono text-dark">{ins.bhyt_card_number || t('hr.ins_unissued')}</div>
                        <div className="text-muted small">{ins.primary_hospital_name || t('hr.default_hospital_short')}</div>
                      </td>
                      <td>
                        <div className="d-flex flex-wrap gap-1">
                          <span className={`badge ${ins.has_bhxh ? 'bg-success' : 'bg-light text-muted border'}`}>BHXH</span>
                          <span className={`badge ${ins.has_bhyt ? 'bg-info' : 'bg-light text-muted border'}`}>BHYT</span>
                          <span className={`badge ${ins.has_bhtn ? 'bg-primary' : 'bg-light text-muted border'}`}>BHTN</span>
                          <span className={`badge ${ins.has_occupational_accident ? 'bg-warning text-dark' : 'bg-light text-muted border'}`}>{t('hr.ins_badge_tnld')}</span>
                        </div>
                      </td>
                      <td>
                        <span className="fw-bold font-mono text-dark">
                          {new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(Number(ins.insurance_salary || 0))}
                        </span>
                      </td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="wd-action-btn wd-action-btn-edit"
                          onClick={() => {
                            setSelectedInsuranceStaff(ins.staff_id);
                            setInsuranceFormData({
                              bhxh_book_number: ins.bhxh_book_number || '',
                              bhyt_card_number: ins.bhyt_card_number || '',
                              primary_hospital_name: ins.primary_hospital_name || '',
                              has_bhxh: Boolean(ins.has_bhxh),
                              has_bhyt: Boolean(ins.has_bhyt),
                              has_bhtn: Boolean(ins.has_bhtn),
                              has_occupational_accident: Boolean(ins.has_occupational_accident),
                              insurance_salary: Number(ins.insurance_salary || 0),
                              notes: ins.notes || ''
                            });
                            setShowInsuranceModal(true);
                          }}
                        >
                          <Edit2 size={13} />
                          <span>{t('hr.ins_btn_update')}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <TablePaginationBar
            page={insurancesTable.page}
            totalPages={insurancesTable.totalPages}
            totalItems={insurancesTable.totalItems}
            startIdx={insurancesTable.startIdx}
            endIdx={insurancesTable.endIdx}
            pageSize={insurancesTable.pageSize}
            onPageChange={insurancesTable.setPage}
            onPageSizeChange={insurancesTable.setPageSize}
          />
        </div>
      )}

      {/* TAB 7: COMMENDATIONS & DISCIPLINES */}
      {activeTab === 'rewards_disciplines' && (
        <div className="wd-card p-3 mb-4">
          <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
            <div>
              <h2 className="h5 fw-bold mb-1">{t('hr.rd_title')}</h2>
              <p className="text-muted small mb-0">
                {t('hr.rd_desc')}
              </p>
            </div>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <ReportExportToolbar
                compact
                filename="khen_thuong_ky_luat_hr"
                title={t('hr.rd_title')}
                columns={[
                  { key: 'decision_number', label: lang === 'vi' ? 'Số QĐ' : 'Decision No' },
                  { key: 'decision_date', label: lang === 'vi' ? 'Ngày QĐ' : 'Date' },
                  { key: 'staff_id', label: lang === 'vi' ? 'Mã NV' : 'Staff ID' },
                  { key: 'record_type', label: lang === 'vi' ? 'Loại' : 'Type', formatter: (v) => v === 'COMMENDATION' ? 'Khen thưởng' : 'Kỷ luật' },
                  { key: 'title', label: lang === 'vi' ? 'Tiêu đề' : 'Title' },
                  { key: 'reason', label: lang === 'vi' ? 'Lý do' : 'Reason', formatter: (v: any) => v || '-' },
                  { key: 'signatory_authority', label: lang === 'vi' ? 'Cấp ký' : 'Signatory', formatter: (v: any) => v || '-' },
                  { key: 'reward_or_fine_amount', label: lang === 'vi' ? 'Số tiền (VND)' : 'Amount', formatter: (v) => `${Number(v || 0).toLocaleString('vi-VN')} VND` }
                ]}
                rows={commendationsDisciplines}
                monthlyReport={{
                  dateKeys: ['decision_date'],
                  buildReport: (filtered, month) => {
                    const comm = filtered.filter((r: any) => r.record_type === 'COMMENDATION');
                    const disc = filtered.filter((r: any) => r.record_type === 'DISCIPLINE');
                    const totalReward = comm.reduce((s: number, r: any) => s + Number(r.reward_or_fine_amount || 0), 0);
                    const totalFine = disc.reduce((s: number, r: any) => s + Number(r.reward_or_fine_amount || 0), 0);
                    const topReward = [...comm].sort((a: any, b: any) => Number(b.reward_or_fine_amount || 0) - Number(a.reward_or_fine_amount || 0))[0];
                    const fmt = (n: number) => `${Math.round(Number(n || 0)).toLocaleString('vi-VN')} VND`;
                    return {
                      title: `Báo Cáo Khen Thưởng & Kỷ Luật Tháng ${month}`,
                      subtitle: 'Tổng hợp quyết định khen thưởng và kỷ luật trong tháng',
                      filename: `report_khen_thuong_ky_luat_${month}`,
                      summaryItems: [
                        { label: 'Số quyết định khen thưởng', value: comm.length },
                        { label: 'Số quyết định kỷ luật', value: disc.length },
                        { label: 'Tổng tiền thưởng', value: fmt(totalReward) },
                        { label: 'Tổng tiền phạt/khấu trừ', value: fmt(totalFine) },
                        { label: 'Khen thưởng cao nhất', value: topReward ? `${topReward.staff_id} (${fmt(topReward.reward_or_fine_amount)})` : '-' }
                      ],
                      columns: [
                        { key: 'decision_date', label: 'Ngày QĐ' },
                        { key: 'decision_number', label: 'Số QĐ' },
                        { key: 'staff_id', label: 'Mã NV' },
                        { key: 'record_type', label: 'Loại', formatter: (v) => v === 'COMMENDATION' ? 'Khen thưởng' : 'Kỷ luật' },
                        { key: 'title', label: 'Nội dung' },
                        { key: 'reason', label: 'Lý do & Căn cứ', formatter: (v: any) => v || '-' },
                        { key: 'signatory_authority', label: 'Cấp ký', formatter: (v: any) => v || '-' },
                        { key: 'reward_or_fine_amount', label: 'Số tiền (VND)', formatter: (v) => fmt(Number(v)) }
                      ],
                      rows: filtered
                    };
                  }
                }}
              />
              <button
                type="button"
                className="wd-pill-btn-primary d-flex align-items-center gap-1.5"
                onClick={() => {
                  setRewardFormData({
                    staff_id: allEmployees[0]?.employee_code || '',
                    record_type: 'COMMENDATION',
                    decision_number: `QD-KT-${new Date().getFullYear()}/${String(commendationsDisciplines.length + 1).padStart(3, '0')}`,
                    decision_date: new Date().toISOString().slice(0, 10),
                    signatory_authority: t('hr.default_board_signatory'),
                    title: t('hr.default_reward_title'),
                    reason: t('hr.default_reward_reason'),
                    reward_or_fine_amount: 2000000
                  });
                  setShowRewardModal(true);
                }}
              >
                <Plus size={15} />
                <span>{t('hr.rd_add_btn')}</span>
              </button>
            </div>
          </div>

          <div className="d-flex align-items-center gap-2 mb-3">
            <span className="small text-muted fw-semibold">{t('hr.rd_filter_lbl')}</span>
            <button
              type="button"
              className={`btn btn-sm ${recordTypeFilter === undefined ? 'btn-primary' : 'btn-outline-secondary'}`}
              onClick={() => setRecordTypeFilter(undefined)}
            >
              {t('hr.con_filter_all')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${recordTypeFilter === 'COMMENDATION' ? 'btn-success' : 'btn-outline-success'}`}
              onClick={() => setRecordTypeFilter(recordTypeFilter === 'COMMENDATION' ? undefined : 'COMMENDATION')}
            >
              {t('hr.rd_commendation')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${recordTypeFilter === 'DISCIPLINE' ? 'btn-danger' : 'btn-outline-danger'}`}
              onClick={() => setRecordTypeFilter(recordTypeFilter === 'DISCIPLINE' ? undefined : 'DISCIPLINE')}
            >
              {t('hr.rd_discipline')}
            </button>
          </div>

          <div className="table-responsive">
            <table className="wd-table w-100">
              <thead>
                <tr>
                  <SortableTh label={t('hr.col_staff')} sortKey="staff" activeSortKey={rewardsTable.sortKey} sortDir={rewardsTable.sortDir} onSort={rewardsTable.toggleSort} />
                  <SortableTh label={t('hr.rd_col_type')} sortKey="record_type" activeSortKey={rewardsTable.sortKey} sortDir={rewardsTable.sortDir} onSort={rewardsTable.toggleSort} />
                  <SortableTh label={t('hr.rd_col_dec_auth')} sortKey="decision_number" activeSortKey={rewardsTable.sortKey} sortDir={rewardsTable.sortDir} onSort={rewardsTable.toggleSort} />
                  <SortableTh label={t('hr.rd_col_content')} sortKey="title" activeSortKey={rewardsTable.sortKey} sortDir={rewardsTable.sortDir} onSort={rewardsTable.toggleSort} />
                  <SortableTh label={t('hr.rd_col_amount')} sortKey="amount" activeSortKey={rewardsTable.sortKey} sortDir={rewardsTable.sortDir} onSort={rewardsTable.toggleSort} />
                  <SortableTh label={t('hr.rd_col_date')} sortKey="decision_date" activeSortKey={rewardsTable.sortKey} sortDir={rewardsTable.sortDir} onSort={rewardsTable.toggleSort} />
                </tr>
              </thead>
              <tbody>
                {rewardsTable.pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-4 text-muted">
                      {t('hr.rd_empty')}
                    </td>
                  </tr>
                ) : (
                  rewardsTable.pagedRows.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="fw-semibold text-dark">{item.staff_name || item.staff_id}</div>
                        <div className="text-muted small">{item.staff_id} | {item.department_name}</div>
                      </td>
                      <td>
                        {item.record_type === 'COMMENDATION' ? (
                          <Badge bg="success" className="fw-normal">{t('hr.rd_commendation')}</Badge>
                        ) : (
                          <Badge bg="danger" className="fw-normal">{t('hr.rd_discipline')}</Badge>
                        )}
                      </td>
                      <td>
                        <div className="fw-bold font-mono text-dark">{item.decision_number}</div>
                        <div className="text-muted small">{item.signatory_authority}</div>
                      </td>
                      <td>
                        <div className="fw-medium text-dark">{item.title}</div>
                        <div className="text-muted small">{item.reason}</div>
                      </td>
                      <td>
                        <span className={`fw-bold font-mono ${item.record_type === 'COMMENDATION' ? 'text-success' : 'text-danger'}`}>
                          {item.record_type === 'COMMENDATION' ? '+' : '-'}
                          {new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(Number(item.reward_or_fine_amount || 0))}
                        </span>
                      </td>
                      <td>
                        <span className="font-mono text-muted small">{item.decision_date?.slice(0, 10)}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <TablePaginationBar
            page={rewardsTable.page}
            totalPages={rewardsTable.totalPages}
            totalItems={rewardsTable.totalItems}
            startIdx={rewardsTable.startIdx}
            endIdx={rewardsTable.endIdx}
            pageSize={rewardsTable.pageSize}
            onPageChange={rewardsTable.setPage}
            onPageSizeChange={rewardsTable.setPageSize}
          />
        </div>
      )}

      {/* TAB 8: MONTHLY KPIS */}
      {activeTab === 'monthly_kpis' && (
        <div className="wd-card p-3 mb-4">
          <div className="d-flex flex-column flex-xl-row align-items-xl-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
            <div>
              <h2 className="h5 fw-bold mb-1">{t('hr.kpi_title')}</h2>
              <p className="text-muted small mb-0">
                {t('hr.kpi_desc')}
              </p>
            </div>
            <div className="d-flex align-items-center flex-wrap flex-xl-nowrap flex-shrink-0 gap-2">
              <input
                type="month"
                className="form-control form-control-sm font-mono"
                style={{ width: '160px' }}
                value={kpiMonthFilter}
                onChange={(e) => setKpiMonthFilter(e.target.value)}
              />
              <select
                aria-label={t('directory.kpi_dept_aria')}
                className="form-select form-select-sm"
                style={{ width: '180px' }}
                value={kpiDeptFilter}
                onChange={(e) => setKpiDeptFilter(e.target.value)}
              >
                <option value="ALL">{t('directory.kpi_all_depts')}</option>
                {departments.map((d: any) => (
                  <option key={d.department_code} value={d.department_code}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm btn-outline-primary d-flex align-items-center gap-1.5"
                disabled={autoComputeKpiMutation.isPending}
                onClick={() => autoComputeKpiMutation.mutate({ month: kpiMonthFilter, dept: kpiDeptFilter })}
              >
                <RefreshCw size={13} className={autoComputeKpiMutation.isPending ? 'spin' : ''} />
                <span>{autoComputeKpiMutation.isPending ? t('hr.kpi_calculating') : t('hr.kpi_auto_btn')}</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary d-flex align-items-center gap-1.5"
                onClick={() => {
                  setSelectedKpiRecord(null);
                  const candidateEmployees = kpiDeptFilter !== 'ALL'
                    ? allEmployees.filter((e: any) => e.department_code === kpiDeptFilter)
                    : allEmployees;
                  setManualKpiStaffId(candidateEmployees[0]?.employee_code || (allEmployees[0]?.employee_code || ''));
                  setKpiEvalFormData({
                    score_discipline: 100,
                    score_task_completion: 90,
                    score_work_quality: 90,
                    score_communication: 95,
                    score_competence: 90,
                    score_innovation: 80,
                    incident_cause: 'NONE',
                    incident_penalty_points: 0,
                    incident_notes: '',
                    evaluation_notes: '',
                    actual_shifts: 20,
                    actual_hours: 160
                  });
                  setShowKpiEvalModal(true);
                }}
              >
                <Plus size={13} />
                <span>{t('hr.kpi_manual_btn')}</span>
              </button>
            </div>
          </div>

          <div className="table-responsive">
            <table className="wd-table w-100">
              <thead>
                <tr>
                  <SortableTh label={t('hr.col_staff')} sortKey="staff" activeSortKey={hrKpisTable.sortKey} sortDir={hrKpisTable.sortDir} onSort={hrKpisTable.toggleSort} />
                  <SortableTh label={t('hr.kpi_col_workload')} sortKey="shifts" activeSortKey={hrKpisTable.sortKey} sortDir={hrKpisTable.sortDir} onSort={hrKpisTable.toggleSort} />
                  <SortableTh label={t('hr.kpi_col_discipline')} sortKey="ontime" activeSortKey={hrKpisTable.sortKey} sortDir={hrKpisTable.sortDir} onSort={hrKpisTable.toggleSort} />
                  <SortableTh label={t('hr.kpi_col_handover')} sortKey="handover" activeSortKey={hrKpisTable.sortKey} sortDir={hrKpisTable.sortDir} onSort={hrKpisTable.toggleSort} />
                  <th>{t('hr.kpi_col_6g')}</th>
                  <SortableTh label={t('hr.kpi_col_total_grade')} sortKey="final_score" activeSortKey={hrKpisTable.sortKey} sortDir={hrKpisTable.sortDir} onSort={hrKpisTable.toggleSort} />
                  <th className="text-end">{t('hr.col_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {hrKpisTable.pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-4 text-muted">
                      {t('hr.kpi_empty_p1')} {kpiMonthFilter}{t('hr.kpi_empty_p2')}
                    </td>
                  </tr>
                ) : (
                  hrKpisTable.pagedRows.map((kpi) => {
                    const shiftsCount = Number(kpi.actual_shifts ?? kpi.total_shifts ?? 0);
                    const hoursCount = Number(kpi.actual_hours ?? kpi.total_hours ?? 0);
                    const onTimeRate = Number(kpi.on_time_attendance_rate ?? 100);
                    const handoverRate = Number(kpi.handover_compliance_rate ?? 100);
                    const finalScore = Number(kpi.total_kpi_score ?? kpi.final_score ?? 0);
                    const cleanGrade = (kpi.kpi_grade || 'GRADE_B').replace('GRADE_', '');
                    const displayName = kpi.staff_name || (kpi.last_name ? `${kpi.last_name} ${kpi.first_name}` : kpi.staff_id);

                    const getGradeBadge = (g: string) => {
                      switch (g) {
                        case 'A':
                          return <Badge bg="success" className="px-2 py-1">{t('directory.kpi_grade_a')}</Badge>;
                        case 'B':
                          return <Badge bg="primary" className="px-2 py-1">{t('directory.kpi_grade_b')}</Badge>;
                        case 'C':
                          return <Badge bg="warning" text="dark" className="px-2 py-1">{t('directory.kpi_grade_c')}</Badge>;
                        case 'D':
                          return <Badge bg="danger" className="px-2 py-1">{t('directory.kpi_grade_d')}</Badge>;
                        default:
                          return <Badge bg="secondary">{g}</Badge>;
                      }
                    };

                    return (
                      <tr key={kpi.id}>
                        <td>
                          <div className="fw-semibold text-dark text-nowrap">{displayName}</div>
                          <div className="text-muted small text-nowrap">{kpi.staff_id} | {kpi.department_name}</div>
                        </td>
                        <td className="text-nowrap">
                          <div className="fw-bold font-mono text-dark">{shiftsCount} {t('directory.kpi_shifts_unit')}</div>
                          <div className="text-muted small">{hoursCount} {t('directory.kpi_hours_unit')}</div>
                        </td>
                        <td className="text-nowrap">
                          <div className="font-mono">{onTimeRate}{t('directory.kpi_ontime_suffix')}</div>
                          {onTimeRate < 90 && (
                            <div className="text-warning small">{t('directory.kpi_late_flag')}</div>
                          )}
                        </td>
                        <td className="text-nowrap">
                          <div className="fw-medium text-dark">{handoverRate}{t('directory.kpi_handover_suffix')}</div>
                          <div className="text-muted small">{t('directory.kpi_safety_log')}</div>
                        </td>
                        <td>
                          <div className="small font-mono">
                            {t('directory.kpi_s1')} <strong>{Number(kpi.score_discipline ?? kpi.on_time_attendance_rate ?? 100)}</strong> | {t('directory.kpi_s2')} <strong>{Number(kpi.score_task_completion ?? 90)}</strong>
                          </div>
                          <div className="small font-mono text-muted">
                            {t('directory.kpi_s3')} <strong>{Number(kpi.score_work_quality ?? kpi.clinical_performance_score ?? 90)}</strong> | {t('directory.kpi_s4')} <strong>{Number(kpi.score_communication ?? kpi.patient_satisfaction_score ?? 95)}</strong>
                          </div>
                          <div className="small font-mono text-muted">
                            {t('directory.kpi_s5')} <strong>{Number(kpi.score_competence ?? 90)}</strong> | {t('directory.kpi_s6')} <strong>{Number(kpi.score_innovation ?? 80)}</strong>
                          </div>
                          {kpi.incident_cause && kpi.incident_cause !== 'NONE' && (
                            <div className={`badge mt-1 ${kpi.incident_cause === 'INDIVIDUAL_ERROR' ? 'bg-danger-subtle text-danger border border-danger' : 'bg-info-subtle text-info border border-info'}`} style={{ fontSize: '10px' }}>
                              {kpi.incident_cause === 'INDIVIDUAL_ERROR' ? `${t('directory.kpi_err_individual')}${kpi.incident_penalty_points || 0}${lang === 'en' ? ' pts)' : '\u0111)'}` :
                               kpi.incident_cause === 'SYSTEM_PROCESS' ? t('directory.kpi_err_system') :
                               kpi.incident_cause === 'FACILITY_EQUIPMENT' ? t('directory.kpi_err_equip') : t('directory.kpi_err_nearmiss')}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="h6 fw-bold font-mono mb-1 text-dark">{finalScore} / 100</div>
                          {getGradeBadge(cleanGrade)}
                          {(kpi.is_stale || kpi.status === 'REVIEW_STALE') && (
                            <div className="mt-1">
                              <Badge bg="warning" text="dark" className="px-2 py-1">
                                {t('hr.kpi_stale')}
                              </Badge>
                            </div>
                          )}
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="wd-action-btn wd-action-btn-edit"
                            onClick={() => {
                              setSelectedKpiRecord(kpi);
                              setManualKpiStaffId(kpi.staff_id);
                              setKpiEvalFormData({
                                score_discipline: Number(kpi.score_discipline ?? kpi.on_time_attendance_rate ?? 100),
                                score_task_completion: Number(kpi.score_task_completion ?? 90),
                                score_work_quality: Number(kpi.score_work_quality ?? kpi.clinical_performance_score ?? 90),
                                score_communication: Number(kpi.score_communication ?? kpi.patient_satisfaction_score ?? 95),
                                score_competence: Number(kpi.score_competence ?? 90),
                                score_innovation: Number(kpi.score_innovation ?? 80),
                                incident_cause: kpi.incident_cause || 'NONE',
                                incident_penalty_points: Number(kpi.incident_penalty_points ?? kpi.disciplinary_penalty_points ?? 0),
                                incident_notes: kpi.incident_notes || '',
                                evaluation_notes: kpi.evaluation_notes || '',
                                actual_shifts: Number(kpi.actual_shifts ?? 20),
                                actual_hours: Number(kpi.actual_hours ?? 160)
                              });
                              setShowKpiEvalModal(true);
                            }}
                          >
                            <Edit2 size={13} />
                            <span>{t('hr.kpi_btn_score')}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <TablePaginationBar
            page={hrKpisTable.page}
            totalPages={hrKpisTable.totalPages}
            totalItems={hrKpisTable.totalItems}
            startIdx={hrKpisTable.startIdx}
            endIdx={hrKpisTable.endIdx}
            pageSize={hrKpisTable.pageSize}
            onPageChange={hrKpisTable.setPage}
            onPageSizeChange={hrKpisTable.setPageSize}
          />
          <div className="mt-3 pt-3 border-top d-flex justify-content-end">
            <ReportExportToolbar
              compact
              filename={`danh_gia_kpi_${kpiMonthFilter || 'all'}`}
              title={`${t('hr.kpi_title')} (${kpiMonthFilter})`}
              columns={[
                { key: 'staff_id', label: lang === 'vi' ? 'Mã NV' : 'Staff ID' },
                { key: 'staff_name', label: lang === 'vi' ? 'Họ tên' : 'Staff Name' },
                { key: 'department_code', label: lang === 'vi' ? 'Khoa' : 'Dept' },
                { key: 'total_kpi_score', label: lang === 'vi' ? 'Tổng điểm KPI' : 'Total KPI' },
                { key: 'kpi_grade', label: lang === 'vi' ? 'Xếp hạng' : 'Grade' },
                { key: 'actual_shifts', label: lang === 'vi' ? 'Số ca' : 'Shifts' },
                { key: 'actual_hours', label: lang === 'vi' ? 'Số giờ' : 'Hours' },
                { key: 'evaluation_notes', label: lang === 'vi' ? 'Nhận xét' : 'Notes' }
              ]}
              rows={monthlyKpis}
              monthlyReport={{
                initialMonth: kpiMonthFilter || undefined,
                dateKeys: ['kpi_month'],
                buildReport: (filtered, month) => {
                  const sorted = [...filtered].sort((a: any, b: any) => Number(b.total_kpi_score || 0) - Number(a.total_kpi_score || 0));
                  const avg = sorted.length > 0 ? sorted.reduce((s: number, x: any) => s + Number(x.total_kpi_score || 0), 0) / sorted.length : 0;
                  const top = sorted[0];
                  const low = sorted[sorted.length - 1];
                  const countGrade = (g: string) => sorted.filter((x: any) => String(x.kpi_grade || '').includes(g)).length;
                  return {
                    title: `Báo Cáo Đánh Giá KPI Tháng ${month}`,
                    subtitle: 'Xếp hạng điểm KPI, trung bình, cao nhất / thấp nhất và phân bố hạng',
                    filename: `report_kpi_${month}`,
                    summaryItems: [
                      { label: 'Số nhân sự đánh giá', value: sorted.length },
                      { label: 'Điểm KPI trung bình', value: avg.toFixed(1) },
                      { label: 'Cao nhất', value: top ? `${top.staff_name || top.staff_id} (${top.total_kpi_score})` : '-' },
                      { label: 'Thấp nhất', value: low ? `${low.staff_name || low.staff_id} (${low.total_kpi_score})` : '-' },
                      { label: 'Hạng A / B / C / D', value: `${countGrade('A')} / ${countGrade('B')} / ${countGrade('C')} / ${countGrade('D')}` }
                    ],
                    columns: [
                      { key: 'staff_id', label: 'Mã NV' },
                      { key: 'staff_name', label: 'Họ tên' },
                      { key: 'department_code', label: 'Khoa' },
                      { key: 'total_kpi_score', label: 'Điểm KPI' },
                      { key: 'kpi_grade', label: 'Xếp hạng' },
                      { key: 'actual_shifts', label: 'Số ca' },
                      { key: 'actual_hours', label: 'Số giờ' }
                    ],
                    rows: sorted
                  };
                }
              }}
            />
          </div>
        </div>
      )}

      {activeTab === 'kpi_config' && <KpiDynamicConfigPanel />}

      {activeTab === 'reports' && <UniversalReportsHubPanel />}

      {activeTab === 'hr_audit' && (
        <ModuleAuditLogPanel
          showModuleFilter
          title={lang === 'vi' ? 'Nhật Ký Thay Đổi Toàn Bộ Phân Hệ Nhân Sự' : 'HR & Operations Audit Logs'}
        />
      )}

      {/* MODAL 1: EDIT PAY RATE */}
      <Modal show={showPayRateModal} onHide={() => setShowPayRateModal(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title className="h6 fw-bold text-dark d-flex align-items-center gap-2">
            <CreditCard size={18} className="text-success" />
            {t('admin.modal_edit_payrate_title', 'Cập Nhật Định Mức Lương Ngạch Bậc')}
          </Modal.Title>
        </Modal.Header>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (selectedPayRate) {
              updatePayRateMutation.mutate({
                staffId: selectedPayRate.employee_code,
                base_hourly_rate: Number(newHourlyRate),
                tax_tier: newTaxTier,
                last_salary_increment_date: newIncrementDate,
                is_salary_increment_hidden: newIncrementHidden
              });
            }
          }}
        >
          <Modal.Body>
            <div className="mb-3">
              <span className="text-muted small d-block mb-1">{t('admin.col_medical_staff', 'Cán bộ')}:</span>
              <strong>{selectedPayRate?.staff_name}</strong>{' '}
              <span className="badge bg-light text-dark border ms-1 font-mono">{selectedPayRate?.employee_code} | {selectedPayRate?.role}</span>
            </div>

            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold">{t('admin.field_hourly_rate', 'Mức Lương Cơ Bản VND / Giờ')}</Form.Label>
              <Form.Control
                type="number"
                required
                value={newHourlyRate}
                onChange={(e) => setNewHourlyRate(e.target.value)}
                className="wd-input font-monospace"
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold">{t('admin.field_tax_tier', 'Bậc Thuế TNCN')}</Form.Label>
              <Form.Select
                aria-label={t('admin.field_tax_tier', 'Bậc Thuế TNCN')}
                value={newTaxTier}
                onChange={(e) => setNewTaxTier(e.target.value)}
                className="wd-input"
              >
                <option value="Tier 1">{t('admin.tier_1_label', 'Tier 1 - Khấu trừ 5%')}</option>
                <option value="Tier 2">{t('admin.tier_2_label', 'Tier 2 - Khấu trừ 10%')}</option>
                <option value="Tier 3">{t('admin.tier_3_label', 'Tier 3 - Khấu trừ 15%')}</option>
                <option value="Tier 4">{t('admin.tier_4_label', 'Tier 4 - Khấu trừ 20%')}</option>
              </Form.Select>
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold">{t('admin.last_increment_date', 'Ngày Tăng Lương Gần Nhất')}</Form.Label>
              <Form.Control
                type="date"
                value={newIncrementDate}
                onChange={(e) => setNewIncrementDate(e.target.value)}
                className="wd-input font-monospace"
              />
            </Form.Group>

            <Form.Group className="mb-2">
              <Form.Check
                type="switch"
                id="is-salary-increment-hidden-switch"
                label={t('admin.hide_increment_label', 'Ẩn thông tin ngày tăng lương trên phiếu lương cán bộ')}
                checked={newIncrementHidden}
                onChange={(e) => setNewIncrementHidden(e.target.checked)}
                className="small"
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowPayRateModal(false)}>
              {t('common.cancel', 'Hủy')}
            </Button>
            <Button type="submit" variant="success" disabled={updatePayRateMutation.isPending}>
              {updatePayRateMutation.isPending ? t('admin.btn_saving', 'Đang lưu...') : t('admin.btn_save_rate', 'Lưu Định Mức')}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* MODAL 2: CREATE PAYROLL RUN */}
      <Modal show={showNewRunModal} onHide={() => setShowNewRunModal(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title className="h6 fw-bold text-dark d-flex align-items-center gap-2">
            <CreditCard size={18} className="text-primary" />
            {t('admin.modal_create_run_title', 'Khởi Tạo Kỳ Lương Mới Bệnh Viện')}
          </Modal.Title>
        </Modal.Header>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            generateRunMutation.mutate({
              start_date: newRunStartDate,
              end_date: newRunEndDate
            });
          }}
        >
          <Modal.Body>
            <p className="small text-muted mb-3">
              {t('admin.modal_create_run_desc', 'Hệ thống sẽ tổng hợp số giờ công, phụ cấp ca trực và trừ thuế TNCN của toàn bộ cán bộ y tế trong giai đoạn này.')}
            </p>

            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('admin.field_start_date', 'Từ Ngày')}</Form.Label>
                  <Form.Control
                    type="date"
                    required
                    value={newRunStartDate}
                    onChange={(e) => setNewRunStartDate(e.target.value)}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('admin.field_end_date', 'Đến Ngày')}</Form.Label>
                  <Form.Control
                    type="date"
                    required
                    value={newRunEndDate}
                    onChange={(e) => setNewRunEndDate(e.target.value)}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowNewRunModal(false)}>
              {t('common.cancel', 'Hủy')}
            </Button>
            <Button type="submit" variant="primary" disabled={generateRunMutation.isPending}>
              {generateRunMutation.isPending ? t('admin.btn_calculating', 'Đang tính toán...') : t('admin.btn_start_run', 'Khởi Chạy Kỳ Lương')}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* MODAL 3: ASSIGN SHIFT */}
      <Modal show={showAddShiftModal} onHide={() => setShowAddShiftModal(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title className="h6 fw-bold text-dark d-flex align-items-center gap-2">
            <Clock size={18} className="text-primary" />
            {t('admin.modal_assign_shift_title', 'Phân Ca Trực Y Bác Sĩ')}
          </Modal.Title>
        </Modal.Header>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            createShiftMutation.mutate(newShiftData);
          }}
        >
          <Modal.Body>
            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold">{t('admin.field_staff_code_id', 'Mã Cán Bộ Y Tế *')}</Form.Label>
              <Form.Control
                type="text"
                required
                placeholder="EMP-DOC-001..."
                value={newShiftData.staff_id}
                onChange={(e) => setNewShiftData({ ...newShiftData, staff_id: e.target.value })}
                className="wd-input font-monospace"
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold">{t('admin.field_shift_dept', 'Khoa Phòng Trực')}</Form.Label>
              <Form.Select
                aria-label={t('admin.field_shift_dept', 'Khoa Phòng Trực')}
                value={newShiftData.department_code}
                onChange={(e) => setNewShiftData({ ...newShiftData, department_code: e.target.value })}
                className="wd-input"
              >
                {departments.map((d: any) => (
                  <option key={d.department_code} value={d.department_code}>
                    {d.name}
                  </option>
                ))}
              </Form.Select>
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold">{t('admin.field_shift_type', 'Phân Loại Ca Trực')}</Form.Label>
              <Form.Select
                aria-label={t('admin.field_shift_type', 'Phân Loại Ca Trực')}
                value={newShiftData.shift_type}
                onChange={(e) => setNewShiftData({ ...newShiftData, shift_type: e.target.value })}
                className="wd-input"
              >
                <option value="MORNING">{t('shifts.morning_desc', 'Ca Sáng 07:00 - 15:00')}</option>
                <option value="AFTERNOON">{t('shifts.afternoon_desc', 'Ca Chiều 15:00 - 23:00')}</option>
                <option value="NIGHT">{t('shifts.night_desc', 'Ca Đêm Khẩn Cấp 23:00 - 07:00')}</option>
                <option value="24H">{t('shifts.duty_24h_desc', 'Trực Toàn Viện 24h')}</option>
              </Form.Select>
            </Form.Group>

            <Row className="g-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('admin.field_start_time', 'Bắt Đầu')}</Form.Label>
                  <Form.Control
                    type="datetime-local"
                    required
                    value={newShiftData.start_time}
                    onChange={(e) => setNewShiftData({ ...newShiftData, start_time: e.target.value })}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('admin.field_end_time', 'Kết Thúc')}</Form.Label>
                  <Form.Control
                    type="datetime-local"
                    required
                    value={newShiftData.end_time}
                    onChange={(e) => setNewShiftData({ ...newShiftData, end_time: e.target.value })}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowAddShiftModal(false)}>
              {t('common.cancel', 'Hủy')}
            </Button>
            <Button type="submit" variant="primary" disabled={createShiftMutation.isPending}>
              {createShiftMutation.isPending ? t('admin.btn_assigning', 'Đang phân ca...') : t('admin.btn_confirm_shift', 'Xác Nhận Phân Ca')}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* MODAL 4: EMPLOYMENT CONTRACT */}
      <Modal show={showContractModal} onHide={() => setShowContractModal(false)} size="lg" centered>
        <Modal.Header closeButton>
          <Modal.Title className="h6 fw-bold text-dark d-flex align-items-center gap-2">
            <Briefcase size={18} className="text-primary" />
            {contractFormData.id ? t('hr.con_modal_edit') : t('hr.con_modal_add')}
          </Modal.Title>
        </Modal.Header>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            saveContractMutation.mutate(contractFormData);
          }}
        >
          <Modal.Body>
            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.modal_staff_req')}</Form.Label>
                  <Form.Select
                    aria-label={t('hr.col_staff')}
                    required
                    disabled={Boolean(contractFormData.id)}
                    value={contractFormData.staff_id}
                    onChange={(e) => setContractFormData({ ...contractFormData, staff_id: e.target.value })}
                    className="wd-input"
                  >
                    <option value="">{t('hr.modal_select_staff_ph')}</option>
                    {allEmployees.map((emp: any) => (
                      <option key={emp.employee_code} value={emp.employee_code}>
                        {emp.employee_code} - {formatClinicalName(lang === 'vi' ? `${emp.last_name} ${emp.first_name}` : `${emp.first_name} ${emp.last_name}`, { prefix: (emp as any).clinical_title_prefix, role: emp.role, degreeLevel: (emp as any).highest_degree_level, lang })} ({emp.department_name || emp.role})
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.con_field_no')}</Form.Label>
                  <Form.Control
                    type="text"
                    required
                    value={contractFormData.contract_number}
                    onChange={(e) => setContractFormData({ ...contractFormData, contract_number: e.target.value })}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
            </Row>

            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.con_field_type')}</Form.Label>
                  <Form.Select
                    aria-label={t('hr.con_col_type')}
                    required
                    value={contractFormData.contract_type}
                    onChange={(e) => setContractFormData({ ...contractFormData, contract_type: e.target.value as any })}
                    className="wd-input"
                  >
                    <option value="PROBATION">{t('hr.con_opt_probation')}</option>
                    <option value="APPRENTICE">{t('hr.con_opt_apprentice')}</option>
                    <option value="DEFINITE_1YR">{t('hr.con_opt_1yr')}</option>
                    <option value="DEFINITE_3YR">{t('hr.con_opt_3yr')}</option>
                    <option value="INDEFINITE">{t('hr.con_opt_indefinite')}</option>
                  </Form.Select>
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.con_field_job')}</Form.Label>
                  <Form.Control
                    type="text"
                    value={contractFormData.job_title || ''}
                    onChange={(e) => setContractFormData({ ...contractFormData, job_title: e.target.value })}
                    placeholder={t('hr.con_field_job_ph')}
                    className="wd-input"
                  />
                </Form.Group>
              </Col>
            </Row>

            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.con_field_start')}</Form.Label>
                  <Form.Control
                    type="date"
                    required
                    value={contractFormData.start_date || ''}
                    onChange={(e) => setContractFormData({ ...contractFormData, start_date: e.target.value })}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.con_field_end')}</Form.Label>
                  <Form.Control
                    type="date"
                    value={contractFormData.end_date || ''}
                    onChange={(e) => setContractFormData({ ...contractFormData, end_date: e.target.value })}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
            </Row>

            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.con_field_salary')}</Form.Label>
                  <Form.Control
                    type="number"
                    required
                    value={contractFormData.base_salary || 0}
                    onChange={(e) => setContractFormData({ ...contractFormData, base_salary: Number(e.target.value) })}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.con_field_status')}</Form.Label>
                  <Form.Select
                    aria-label={t('hr.col_status')}
                    required
                    value={contractFormData.status}
                    onChange={(e) => setContractFormData({ ...contractFormData, status: e.target.value as any })}
                    className="wd-input"
                  >
                    <option value="ACTIVE">{t('hr.con_status_active')}</option>
                    <option value="EXPIRED">{t('hr.con_status_expired')}</option>
                    <option value="TERMINATED">{t('hr.con_status_terminated_full')}</option>
                  </Form.Select>
                </Form.Group>
              </Col>
            </Row>

            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">{t('hr.con_field_notes')}</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                value={contractFormData.notes || ''}
                onChange={(e) => setContractFormData({ ...contractFormData, notes: e.target.value })}
                className="wd-input"
                placeholder={t('hr.con_field_notes_ph')}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowContractModal(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={saveContractMutation.isPending}>
              {saveContractMutation.isPending ? t('common.saving') : t('hr.con_save_btn')}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* MODAL 5: SOCIAL & HEALTH INSURANCE */}
      <Modal show={showInsuranceModal} onHide={() => setShowInsuranceModal(false)} size="lg" centered>
        <Modal.Header closeButton>
          <Modal.Title className="h6 fw-bold text-dark d-flex align-items-center gap-2">
            <ShieldCheck size={18} className="text-info" />
            {t('hr.ins_modal_title')} ({selectedInsuranceStaff})
          </Modal.Title>
        </Modal.Header>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            updateInsuranceMutation.mutate({
              staffId: selectedInsuranceStaff,
              data: insuranceFormData
            });
          }}
        >
          <Modal.Body>
            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.ins_field_bhxh')}</Form.Label>
                  <Form.Control
                    type="text"
                    value={insuranceFormData.bhxh_book_number || ''}
                    onChange={(e) => setInsuranceFormData({ ...insuranceFormData, bhxh_book_number: e.target.value })}
                    placeholder={t('hr.ins_field_bhxh_ph')}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.ins_field_bhyt')}</Form.Label>
                  <Form.Control
                    type="text"
                    value={insuranceFormData.bhyt_card_number || ''}
                    onChange={(e) => setInsuranceFormData({ ...insuranceFormData, bhyt_card_number: e.target.value })}
                    placeholder={t('hr.ins_field_bhyt_ph')}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
            </Row>

            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.ins_field_hospital')}</Form.Label>
                  <Form.Control
                    type="text"
                    value={insuranceFormData.primary_hospital_name || ''}
                    onChange={(e) => setInsuranceFormData({ ...insuranceFormData, primary_hospital_name: e.target.value })}
                    placeholder={t('hr.ins_field_hospital_ph')}
                    className="wd-input"
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.ins_field_salary')}</Form.Label>
                  <Form.Control
                    type="number"
                    value={insuranceFormData.insurance_salary || 0}
                    onChange={(e) => setInsuranceFormData({ ...insuranceFormData, insurance_salary: Number(e.target.value) })}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
            </Row>

            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold d-block mb-2">{t('hr.ins_field_plans')}</Form.Label>
              <Row className="g-2">
                <Col xs={6} md={3}>
                  <Form.Check
                    type="checkbox"
                    id="has_bhxh"
                    label={t('hr.ins_chk_bhxh')}
                    checked={Boolean(insuranceFormData.has_bhxh)}
                    onChange={(e) => setInsuranceFormData({ ...insuranceFormData, has_bhxh: e.target.checked })}
                  />
                </Col>
                <Col xs={6} md={3}>
                  <Form.Check
                    type="checkbox"
                    id="has_bhyt"
                    label={t('hr.ins_chk_bhyt')}
                    checked={Boolean(insuranceFormData.has_bhyt)}
                    onChange={(e) => setInsuranceFormData({ ...insuranceFormData, has_bhyt: e.target.checked })}
                  />
                </Col>
                <Col xs={6} md={3}>
                  <Form.Check
                    type="checkbox"
                    id="has_bhtn"
                    label={t('hr.ins_chk_bhtn')}
                    checked={Boolean(insuranceFormData.has_bhtn)}
                    onChange={(e) => setInsuranceFormData({ ...insuranceFormData, has_bhtn: e.target.checked })}
                  />
                </Col>
                <Col xs={6} md={3}>
                  <Form.Check
                    type="checkbox"
                    id="has_occupational_accident"
                    label={t('hr.ins_chk_tnld')}
                    checked={Boolean(insuranceFormData.has_occupational_accident)}
                    onChange={(e) => setInsuranceFormData({ ...insuranceFormData, has_occupational_accident: e.target.checked })}
                  />
                </Col>
              </Row>
            </Form.Group>

            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">{t('hr.ins_field_notes')}</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                value={insuranceFormData.notes || ''}
                onChange={(e) => setInsuranceFormData({ ...insuranceFormData, notes: e.target.value })}
                className="wd-input"
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowInsuranceModal(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="info" className="text-white" disabled={updateInsuranceMutation.isPending}>
              {updateInsuranceMutation.isPending ? t('common.saving') : t('hr.ins_save_btn')}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* MODAL 6: COMMENDATION & DISCIPLINE */}
      <Modal show={showRewardModal} onHide={() => setShowRewardModal(false)} size="lg" centered>
        <Modal.Header closeButton>
          <Modal.Title className="h6 fw-bold text-dark d-flex align-items-center gap-2">
            <Star size={18} className="text-warning" />
            {t('hr.rd_modal_title')}
          </Modal.Title>
        </Modal.Header>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            saveRewardMutation.mutate(rewardFormData);
          }}
        >
          <Modal.Body>
            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.modal_staff_req')}</Form.Label>
                  <Form.Select
                    aria-label={t('hr.col_staff')}
                    required
                    value={rewardFormData.staff_id}
                    onChange={(e) => setRewardFormData({ ...rewardFormData, staff_id: e.target.value })}
                    className="wd-input"
                  >
                    <option value="">{t('hr.modal_select_staff_ph')}</option>
                    {allEmployees.map((emp: any) => (
                      <option key={emp.employee_code} value={emp.employee_code}>
                        {emp.employee_code} - {formatClinicalName(lang === 'vi' ? `${emp.last_name} ${emp.first_name}` : `${emp.first_name} ${emp.last_name}`, { prefix: (emp as any).clinical_title_prefix, role: emp.role, degreeLevel: (emp as any).highest_degree_level, lang })} ({emp.department_name || emp.role})
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.rd_field_type')}</Form.Label>
                  <Form.Select
                    aria-label={t('hr.rd_col_type')}
                    required
                    value={rewardFormData.record_type}
                    onChange={(e) => setRewardFormData({ ...rewardFormData, record_type: e.target.value as any })}
                    className="wd-input"
                  >
                    <option value="COMMENDATION">{t('hr.rd_opt_comm')}</option>
                    <option value="DISCIPLINE">{t('hr.rd_opt_disc')}</option>
                  </Form.Select>
                </Form.Group>
              </Col>
            </Row>

            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.rd_field_dec_no')}</Form.Label>
                  <Form.Control
                    type="text"
                    required
                    value={rewardFormData.decision_number}
                    onChange={(e) => setRewardFormData({ ...rewardFormData, decision_number: e.target.value })}
                    placeholder={t('hr.rd_field_dec_no_ph')}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.rd_field_auth')}</Form.Label>
                  <Form.Control
                    type="text"
                    required
                    value={rewardFormData.signatory_authority}
                    onChange={(e) => setRewardFormData({ ...rewardFormData, signatory_authority: e.target.value })}
                    placeholder={t('hr.rd_field_auth_ph')}
                    className="wd-input"
                  />
                </Form.Group>
              </Col>
            </Row>

            <Row className="g-3 mb-3">
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.rd_field_date')}</Form.Label>
                  <Form.Control
                    type="date"
                    required
                    value={rewardFormData.decision_date}
                    onChange={(e) => setRewardFormData({ ...rewardFormData, decision_date: e.target.value })}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">{t('hr.rd_field_amount')}</Form.Label>
                  <Form.Control
                    type="number"
                    value={rewardFormData.reward_or_fine_amount || 0}
                    onChange={(e) => setRewardFormData({ ...rewardFormData, reward_or_fine_amount: Number(e.target.value) })}
                    className="wd-input font-monospace"
                  />
                </Form.Group>
              </Col>
            </Row>

            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold">{t('hr.rd_field_title')}</Form.Label>
              <Form.Control
                type="text"
                required
                value={rewardFormData.title}
                onChange={(e) => setRewardFormData({ ...rewardFormData, title: e.target.value })}
                placeholder={t('hr.rd_field_title_ph')}
                className="wd-input"
              />
            </Form.Group>

            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">{t('hr.rd_field_reason')}</Form.Label>
              <Form.Control
                as="textarea"
                rows={3}
                required
                value={rewardFormData.reason}
                onChange={(e) => setRewardFormData({ ...rewardFormData, reason: e.target.value })}
                placeholder={t('hr.rd_field_reason_ph')}
                className="wd-input"
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowRewardModal(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={saveRewardMutation.isPending}>
              {saveRewardMutation.isPending ? t('common.saving') : t('hr.rd_save_btn')}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* MODAL 7: KPI EVALUATION */}
      <Modal show={showKpiEvalModal} onHide={() => setShowKpiEvalModal(false)} size="lg" centered>
        <Modal.Header closeButton className="border-bottom py-3">
          <Modal.Title className="h6 fw-bold text-dark d-flex align-items-center gap-2">
            <FileCheck size={18} className="text-primary" />
            {selectedKpiRecord
              ? t('hr.kpi_modal_edit')
              : t('hr.kpi_modal_add')}
          </Modal.Title>
        </Modal.Header>
        {(() => {
          const candidateEmployees = kpiDeptFilter !== 'ALL'
            ? allEmployees.filter((e: any) => e.department_code === kpiDeptFilter)
            : allEmployees;

          const activeStaff = selectedKpiRecord
            ? {
                code: selectedKpiRecord.staff_id,
                name: selectedKpiRecord.staff_name || (selectedKpiRecord.last_name ? `${selectedKpiRecord.last_name} ${selectedKpiRecord.first_name}` : selectedKpiRecord.staff_id),
                role: selectedKpiRecord.role || 'DOCTOR'
              }
            : (() => {
                const found = candidateEmployees.find((e: any) => e.employee_code === manualKpiStaffId) || candidateEmployees[0] || allEmployees[0];
                return {
                  code: found?.employee_code || manualKpiStaffId,
                  name: found ? `${found.last_name} ${found.first_name}` : manualKpiStaffId,
                  role: found?.role || 'DOCTOR'
                };
              })();

          const activeRoleWeights = getRoleWeights(activeStaff.role);
          const previewScore = calculatePreviewScore(kpiEvalFormData, activeStaff.role);
          const previewGrade = previewScore >= 90 ? t('directory.kpi_prev_a') : previewScore >= 80 ? t('directory.kpi_prev_b') : previewScore >= 70 ? t('directory.kpi_prev_c') : t('directory.kpi_prev_d');
          const previewVariant = previewScore >= 90 ? 'success' : previewScore >= 80 ? 'primary' : previewScore >= 70 ? 'warning' : 'danger';

          return (
            <Form
              onSubmit={(e) => {
                e.preventDefault();
                const targetStaffId = selectedKpiRecord ? selectedKpiRecord.staff_id : activeStaff.code;
                const targetMonth = selectedKpiRecord ? (selectedKpiRecord.kpi_month || selectedKpiRecord.month || kpiMonthFilter) : kpiMonthFilter;
                saveKpiEvaluationMutation.mutate({
                  kpi_id: selectedKpiRecord?.id,
                  staff_id: targetStaffId,
                  kpi_month: targetMonth,
                  role: activeStaff.role,
                  ...kpiEvalFormData
                });
              }}
            >
              <Modal.Body className="p-3.5">
                {selectedKpiRecord ? (
                  <div className="mb-3 p-3 bg-light rounded-2 border">
                    <div className="d-flex justify-content-between align-items-center">
                      <div className="fw-bold text-dark fs-6">{activeStaff.name}</div>
                      <Badge bg="secondary" className="px-2 py-1 font-mono">{activeStaff.code}</Badge>
                    </div>
                    <div className="text-muted small mt-0.5">
                      {t('directory.kpi_month_word')} {selectedKpiRecord?.kpi_month || selectedKpiRecord?.month || kpiMonthFilter} | {t('directory.kpi_role_word')} <strong>{activeRoleWeights.title}</strong>
                    </div>
                    <div className="text-muted small mt-1 font-mono">
                      {t('directory.kpi_actual_shifts')} {selectedKpiRecord?.actual_shifts ?? 20} | {t('directory.kpi_actual_hours')} {selectedKpiRecord?.actual_hours ?? 160}h | {t('directory.kpi_actual_ontime')} {selectedKpiRecord?.on_time_attendance_rate ?? 100}% | {t('directory.kpi_actual_handover')} {selectedKpiRecord?.handover_compliance_rate ?? 100}%
                    </div>
                  </div>
                ) : (
                  <div className="mb-3 p-3 bg-light rounded-2 border">
                    <Row className="g-2">
                      <Col md={8}>
                        <Form.Label className="small fw-semibold text-dark">{t('hr.kpi_select_staff_eval')}</Form.Label>
                        <Form.Select
                          value={manualKpiStaffId || activeStaff.code}
                          onChange={(e) => setManualKpiStaffId(e.target.value)}
                          className="form-select form-select-sm"
                          required
                        >
                          {candidateEmployees.map((emp: any) => (
                            <option key={emp.employee_code} value={emp.employee_code}>
                              {emp.last_name} {emp.first_name} ({emp.employee_code}) - {emp.role} - {emp.department_name}
                            </option>
                          ))}
                        </Form.Select>
                      </Col>
                      <Col md={4}>
                        <Form.Label className="small fw-semibold text-dark">{t('directory.kpi_eval_month')}</Form.Label>
                        <Form.Control
                          type="month"
                          value={kpiMonthFilter}
                          onChange={(e) => setKpiMonthFilter(e.target.value)}
                          className="form-control form-control-sm font-mono"
                          required
                        />
                      </Col>
                    </Row>
                    <div className="text-muted small mt-2">
                      {t('directory.kpi_weights_applied')} <strong className="text-primary">{activeRoleWeights.title}</strong>
                    </div>
                  </div>
                )}

                <div className="fw-bold text-dark small text-uppercase tracking-wider mb-2">
                  {t('directory.kpi_sec1')}
                </div>

                <Row className="g-3 mb-3">
                  <Col md={6}>
                    <Form.Group>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <Form.Label className="small fw-semibold mb-0">
                          {t('hr.kpi_g1_title')}
                        </Form.Label>
                        <span className="badge bg-light text-primary border font-mono">
                          {activeRoleWeights.discipline * 100}{t('directory.kpi_weight_suffix')}
                        </span>
                      </div>
                      <Form.Control
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={kpiEvalFormData.score_discipline}
                        onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, score_discipline: Number(e.target.value) })}
                        className="wd-input font-monospace"
                      />
                      <Form.Text className="text-muted small" style={{ fontSize: '11px' }}>
                        {t('directory.kpi_g1_hint')}
                      </Form.Text>
                    </Form.Group>
                  </Col>

                  <Col md={6}>
                    <Form.Group>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <Form.Label className="small fw-semibold mb-0">
                          {t('hr.kpi_g2_title')}
                        </Form.Label>
                        <span className="badge bg-light text-primary border font-mono">
                          {activeRoleWeights.task_completion * 100}{t('directory.kpi_weight_suffix')}
                        </span>
                      </div>
                      <Form.Control
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={kpiEvalFormData.score_task_completion}
                        onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, score_task_completion: Number(e.target.value) })}
                        className="wd-input font-monospace"
                      />
                      <Form.Text className="text-muted small" style={{ fontSize: '11px' }}>
                        {t('directory.kpi_g2_hint')}
                      </Form.Text>
                    </Form.Group>
                  </Col>

                  <Col md={6}>
                    <Form.Group>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <Form.Label className="small fw-semibold mb-0">
                          {t('hr.kpi_g3_title')}
                        </Form.Label>
                        <span className="badge bg-light text-primary border font-mono">
                          {activeRoleWeights.work_quality * 100}{t('directory.kpi_weight_suffix')}
                        </span>
                      </div>
                      <Form.Control
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={kpiEvalFormData.score_work_quality}
                        onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, score_work_quality: Number(e.target.value) })}
                        className="wd-input font-monospace"
                      />
                      <Form.Text className="text-muted small" style={{ fontSize: '11px' }}>
                        {t('directory.kpi_g3_hint')}
                      </Form.Text>
                    </Form.Group>
                  </Col>

                  <Col md={6}>
                    <Form.Group>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <Form.Label className="small fw-semibold mb-0">
                          {t('hr.kpi_g4_title')}
                        </Form.Label>
                        <span className="badge bg-light text-primary border font-mono">
                          {activeRoleWeights.communication * 100}{t('directory.kpi_weight_suffix')}
                        </span>
                      </div>
                      <Form.Control
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={kpiEvalFormData.score_communication}
                        onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, score_communication: Number(e.target.value) })}
                        className="wd-input font-monospace"
                      />
                      <Form.Text className="text-muted small" style={{ fontSize: '11px' }}>
                        {t('directory.kpi_g4_hint')}
                      </Form.Text>
                    </Form.Group>
                  </Col>

                  <Col md={6}>
                    <Form.Group>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <Form.Label className="small fw-semibold mb-0">
                          {t('hr.kpi_g5_title')}
                        </Form.Label>
                        <span className="badge bg-light text-primary border font-mono">
                          {activeRoleWeights.competence * 100}{t('directory.kpi_weight_suffix')}
                        </span>
                      </div>
                      <Form.Control
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={kpiEvalFormData.score_competence}
                        onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, score_competence: Number(e.target.value) })}
                        className="wd-input font-monospace"
                      />
                      <Form.Text className="text-muted small" style={{ fontSize: '11px' }}>
                        {t('directory.kpi_g5_hint')}
                      </Form.Text>
                    </Form.Group>
                  </Col>

                  <Col md={6}>
                    <Form.Group>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <Form.Label className="small fw-semibold mb-0">
                          {t('hr.kpi_g6_title')}
                        </Form.Label>
                        <span className="badge bg-light text-primary border font-mono">
                          {activeRoleWeights.innovation * 100}{t('directory.kpi_weight_suffix')}
                        </span>
                      </div>
                      <Form.Control
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={kpiEvalFormData.score_innovation}
                        onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, score_innovation: Number(e.target.value) })}
                        className="wd-input font-monospace"
                      />
                      <Form.Text className="text-muted small" style={{ fontSize: '11px' }}>
                        {t('directory.kpi_g6_hint')}
                      </Form.Text>
                    </Form.Group>
                  </Col>
                </Row>

                <div className="fw-bold text-dark small text-uppercase tracking-wider mb-2 pt-2 border-top">
                  {t('hr.kpi_sec2')}
                </div>

                <Row className="g-2 mb-3">
                  <Col md={7}>
                    <Form.Label className="small fw-semibold">{t('directory.kpi_cause_conclusion')}</Form.Label>
                    <Form.Select
                      value={kpiEvalFormData.incident_cause}
                      onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, incident_cause: e.target.value as IncidentCauseType })}
                      className="form-select form-select-sm"
                    >
                      <option value="NONE">{t('hr.kpi_opt_none')}</option>
                      <option value="INDIVIDUAL_ERROR">{t('hr.kpi_opt_ind')}</option>
                      <option value="SYSTEM_PROCESS">{t('hr.kpi_opt_sys')}</option>
                      <option value="FACILITY_EQUIPMENT">{t('hr.kpi_opt_eq')}</option>
                      <option value="NEAR_MISS_PREVENTED">{t('hr.kpi_opt_nm')}</option>
                    </Form.Select>
                  </Col>

                  <Col md={5}>
                    <Form.Label className="small fw-semibold">
                      {kpiEvalFormData.incident_cause === 'INDIVIDUAL_ERROR' ? (
                        <span className="text-danger fw-bold">{t('hr.kpi_penalty_lbl')}</span>
                      ) : (
                        <span className="text-muted">{t('directory.kpi_zero_penalty')}</span>
                      )}
                    </Form.Label>
                    <Form.Control
                      type="number"
                      min={0}
                      max={50}
                      disabled={kpiEvalFormData.incident_cause !== 'INDIVIDUAL_ERROR'}
                      value={kpiEvalFormData.incident_penalty_points}
                      onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, incident_penalty_points: Number(e.target.value) })}
                      className="wd-input font-monospace"
                    />
                  </Col>

                  {kpiEvalFormData.incident_cause !== 'NONE' && (
                    <Col xs={12}>
                      <Form.Control
                        type="text"
                        placeholder={t('directory.kpi_incident_ph')}
                        value={kpiEvalFormData.incident_notes}
                        onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, incident_notes: e.target.value })}
                        className="wd-input form-control-sm"
                      />
                    </Col>
                  )}
                </Row>

                <Form.Group className="mb-2">
                  <Form.Label className="small fw-semibold">{t('hr.kpi_notes_hr_lbl')}</Form.Label>
                  <Form.Control
                    as="textarea"
                    rows={2}
                    value={kpiEvalFormData.evaluation_notes}
                    onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, evaluation_notes: e.target.value })}
                    placeholder={t('directory.kpi_notes_ph')}
                    className="wd-input"
                  />
                </Form.Group>
              </Modal.Body>
              <Modal.Footer className="d-flex justify-content-between align-items-center py-2.5 bg-light border-top">
                <div className="d-flex align-items-center gap-2">
                  <span className="small text-muted">{t('directory.kpi_preview_total')}</span>
                  <span className="fw-bold font-mono text-dark fs-6">{previewScore} / 100</span>
                  <Badge bg={previewVariant} className="px-2 py-1">{previewGrade}</Badge>
                </div>
                <div className="d-flex gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setShowKpiEvalModal(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" variant="primary" size="sm" disabled={saveKpiEvaluationMutation.isPending}>
                    {saveKpiEvaluationMutation.isPending ? t('common.saving') : t('directory.kpi_save_btn')}
                  </Button>
                </div>
              </Modal.Footer>
            </Form>
          );
        })()}
      </Modal>

      {/* GLOBAL CONFIRMATION MODAL */}
      <ConfirmModal
        show={confirmDialog.show}
        onClose={closeConfirmDialog}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        cancelText={confirmDialog.cancelText}
        variant={confirmDialog.variant}
        iconType={confirmDialog.iconType}
        isLoading={
          updateLeaveStatusMutation.isPending ||
          updateRunStatusMutation.isPending ||
          updateLicenseStatusMutation.isPending
        }
        details={confirmDialog.details}
      />
    </Container>
  );
};

export default HRManagement;
