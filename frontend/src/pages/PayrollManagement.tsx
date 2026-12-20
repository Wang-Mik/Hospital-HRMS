import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Container,
  Row,
  Col,
  Modal,
  Form,
  Alert
} from 'react-bootstrap';
import {
  CreditCard,
  Building2,
  CheckCircle2,
  FileText,
  Plus,
  Upload,
  Download,
  AlertTriangle
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { payrollApi } from '../api/payrollApi';
import { departmentApi } from '../api/departmentApi';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/useTranslation';
import { TheoryOfNextLoader } from '../components/common/TheoryOfNextLoader';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles';
import { AccountingImportModal } from '../components/payroll/AccountingImportModal';
import { RunInspectionModal } from '../components/payroll/RunInspectionModal';
import { PayrollConfigWorkspace } from '../components/payroll/PayrollConfigWorkspace';
import { PayrollDisputesPanel } from '../components/payroll/PayrollDisputesPanel';
import { ModuleAuditLogPanel } from '../components/common/ModuleAuditLogPanel';
import { ReportExportToolbar } from '../components/common/ReportExportToolbar';
import { exportTimesheetsToCsv } from '../utils/payrollCsv';
import { useTableControls } from '../hooks/useTableControls';
import { SortableTh, TablePaginationBar } from '../components/common/DataTableControls';

export interface PaySlipItem {
  id: string;
  run_id: string;
  period_label: string;
  staff_id: string;
  staff_name: string;
  department_name: string;
  base_hourly_rate: number;
  base_hours: number;
  base_pay: number;
  night_hours: number;
  night_differential: number;
  overtime_hours: number;
  overtime_pay: number;
  on_call_allowance: number;
  surgery_allowance: number;
  kpi_bonus: number;
  gross_pay: number;
  tax_deductions: number;
  social_insurance: number;
  other_deductions: number;
  net_pay: number;
  payment_date: string;
  status: 'PAID' | 'PENDING' | 'PROCESSING' | 'CALCULATED' | 'DRAFT' | 'CANCELLED';
  import_source?: 'SYSTEM_AUTO' | 'ACCOUNTING_IMPORT' | 'MANUAL';
  notes?: string | null;
}

export interface PayrollRunItem {
  id: string;
  period_label: string;
  start_date: string;
  end_date: string;
  attendance_cutoff_at?: string | null;
  employee_count: number;
  total_disbursed: number;
  status: 'COMPLETED' | 'APPROVED' | 'PROCESSING' | 'DRAFT' | 'CANCELLED';
  executed_at: string;
}

export interface BankElection {
  id: string;
  bank_name: string;
  account_number: string;
  account_holder: string;
  routing_number: string;
  is_primary: boolean;
}

export const PayrollManagement: React.FC = () => {
  const { t, lang } = useTranslation();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const currentStaffId = user?.employee_code || 'EMP-DOC-001';
  const currentStaffName =
    user?.full_name ||
    user?.name ||
    [user?.last_name, user?.first_name].filter(Boolean).join(' ').trim() ||
    currentStaffId;
  const isHR = hasAnyRole(user, ROLE_GROUPS.PAYROLL_OPERATORS);
  const canApprovePayroll = hasAnyRole(user, ROLE_GROUPS.PAYROLL_APPROVERS);

  const [searchParams, setSearchParams] = useSearchParams();
  type PayrollTab = 'slips' | 'runs' | 'elections' | 'config' | 'disputes' | 'audit';
  const validTabs: PayrollTab[] = ['slips', 'runs', 'elections', 'config', 'disputes', 'audit'];
  const queryTab = searchParams.get('tab') as PayrollTab | null;

  const [activeTab, setActiveTab] = useState<PayrollTab>(() => {
    if (queryTab && validTabs.includes(queryTab)) return queryTab;
    return isHR ? 'runs' : 'slips';
  });

  // Keep state synced with query param
  useEffect(() => {
    if (queryTab && validTabs.includes(queryTab) && queryTab !== activeTab) {
      setActiveTab(queryTab);
    }
  }, [queryTab]);

  // Reactive switch for HR when auth state finishes hydrating if no queryTab was provided
  useEffect(() => {
    if (isHR && !queryTab && activeTab === 'slips') {
      setActiveTab('runs');
    }
  }, [isHR, queryTab]);

  // Prevent regular employees from landing on hospital-wide management tabs
  useEffect(() => {
    if (!isHR && ['runs', 'config', 'disputes', 'audit'].includes(activeTab)) {
      setActiveTab('slips');
    }
  }, [isHR, activeTab]);

  const handleTabChange = (newTab: PayrollTab) => {
    setActiveTab(newTab);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', newTab);
        return next;
      },
      { replace: true }
    );
  };

  // Modals
  const [selectedSlip, setSelectedSlip] = useState<PaySlipItem | null>(null);
  const [showRunModal, setShowRunModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importTargetRunId, setImportTargetRunId] = useState<string | undefined>(undefined);
  const [inspectRunId, setInspectRunId] = useState<string | null>(null);
  const [showElectionModal, setShowElectionModal] = useState(false);
  const [actionAlert, setActionAlert] = useState<string | null>(null);

  // New Run state
  const [runCreationMode, setRunCreationMode] = useState<'DRAFT' | 'SYSTEM_AUTO'>('DRAFT');
  const [newRunStart, setNewRunStart] = useState('2026-11-01');
  const [newRunEnd, setNewRunEnd] = useState('2026-11-30');
  const [newRunCutoff, setNewRunCutoff] = useState('2026-11-30T23:59');

  // Payslip discrepancy reporting state
  const [showIssueForm, setShowIssueForm] = useState(false);
  const [issueMessage, setIssueMessage] = useState('');
  const [issueFeedback, setIssueFeedback] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  // New Election state
  const [bankName, setBankName] = useState('Vietcombank');
  const [accNum, setAccNum] = useState('');
  const [routing, setRouting] = useState('VCB-VN-001');

  // TanStack Queries: Fetch live records from MySQL hrm_db
  const { data: serverRuns, isLoading: isRunsLoading } = useQuery({
    queryKey: ['payrollRuns'],
    queryFn: () => payrollApi.getRuns(),
    enabled: isHR,
    staleTime: 15000
  });

  const { data: serverSlips, isLoading: isSlipsLoading } = useQuery({
    queryKey: ['payslips', currentStaffId],
    queryFn: () => payrollApi.getPaySlips(currentStaffId),
    staleTime: 15000
  });

  const { data: serverElections } = useQuery({
    queryKey: ['elections', currentStaffId],
    queryFn: () => payrollApi.getElections(currentStaffId),
    staleTime: 15000
  });

  const { data: serverPayRate } = useQuery({
    queryKey: ['payRate', currentStaffId],
    queryFn: () => payrollApi.getRate(currentStaffId),
    staleTime: 30000
  });

  const { data: serverDepartments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll(),
    staleTime: 60000
  });

  const currentDept =
    user?.department ||
    serverDepartments.find((d: any) => d.department_code === user?.department_code)?.name ||
    user?.department_code ||
    t('payroll.default_dept', 'Khoa / Phòng chuyên môn');

  // Mutations
  const createRunMutation = useMutation({
    mutationFn: (payload: {
      start_date: string;
      end_date: string;
      attendance_cutoff_at?: string;
      mode: 'DRAFT' | 'SYSTEM_AUTO';
    }) =>
      payload.mode === 'SYSTEM_AUTO'
        ? payrollApi.generateRun({
            start_date: payload.start_date,
            end_date: payload.end_date,
            attendance_cutoff_at: payload.attendance_cutoff_at
          })
        : payrollApi.createRun({
            start_date: payload.start_date,
            end_date: payload.end_date,
            attendance_cutoff_at: payload.attendance_cutoff_at
          }),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['payrollRuns'] });
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
      setShowRunModal(false);
      setActionAlert(
        vars.mode === 'SYSTEM_AUTO'
          ? t('payroll.cycle_generated_success', 'Đã khởi tạo và tự động tính lương dự kiến cho toàn bộ nhân sự!')
          : t('payroll.cycle_created_success', 'Chu kỳ quyết toán lương nháp đã được tạo. Bạn có thể xuất bảng công cho Kế toán!')
      );
      setTimeout(() => setActionAlert(null), 5000);
    },
    onError: (err: any) => {
      setActionAlert(`${t('common.error', 'Lỗi')}: ${err.response?.data?.message || err.message}`);
    }
  });

  const reportIssueMutation = useMutation({
    mutationFn: ({ slipId, message }: { slipId: string; message: string }) =>
      payrollApi.reportPaySlipIssue(slipId, message),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['payrollDisputes'] });
      setShowIssueForm(false);
      setIssueMessage('');
      setIssueFeedback({
        type: 'success',
        text: `${t('payroll.issue_sent_prefix')} ${res?.notified_count || 1} ${t('payroll.issue_sent_suffix')}`
      });
    },
    onError: (err: any) => {
      setIssueFeedback({
        type: 'danger',
        text: err.response?.data?.message || err.message || t('payroll.issue_err')
      });
    }
  });

  const confirmSlipMutation = useMutation({
    mutationFn: (slipId: string) => payrollApi.confirmPaySlip(slipId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payslips', currentStaffId] });
      setIssueFeedback({
        type: 'success',
        text: lang === 'vi' ? 'Đã xác nhận phiếu lương chính xác!' : 'Confirmed pay slip accuracy!'
      });
    },
    onError: (err: any) => {
      setIssueFeedback({
        type: 'danger',
        text: err.response?.data?.message || err.message || 'Confirm failed'
      });
    }
  });

  const createElectionMutation = useMutation({
    mutationFn: (payload: any) => payrollApi.addElection(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['elections', currentStaffId] });
      setShowElectionModal(false);
      setAccNum('');
      setActionAlert(t('payroll.link_bank_success', 'Tài khoản ngân hàng đã được liên kết nhận lương thành công!'));
      setTimeout(() => setActionAlert(null), 4000);
    },
    onError: (err: any) => {
      setActionAlert(`${t('common.error', 'Lỗi')}: ${err.response?.data?.message || err.message}`);
    }
  });

  // Map server slips preserving real DB accounting figures
  const slips: PaySlipItem[] = (serverSlips && serverSlips.length > 0)
    ? serverSlips.map((s: any) => {
        const basePay = Number(s.base_pay) || 0;
        const nightDiff = Number(s.night_differential) || 0;
        const otPay = Number(s.overtime_pay) || 0;
        const onCallAllowance = Number(s.on_call_allowance) || 0;
        const surgeryAllowance = Number(s.surgery_allowance) || 0;
        const kpiBonus = Number(s.kpi_bonus) || 0;
        const grossPay = basePay + nightDiff + otPay + onCallAllowance + surgeryAllowance + kpiBonus;

        const dbSi = Number(s.social_insurance) || 0;
        const dbTax = Number(s.tax_deductions) || 0;
        const dbOther = Number(s.other_deductions) || 0;
        const dbNetPay = Number(s.net_pay) || 0;
        const isAccountingImport = s.import_source === 'ACCOUNTING_IMPORT';
        const hasDbDeductions = dbSi > 0 || dbTax > 0 || dbOther > 0;

        // Chỉ ước lượng dự phòng cho các phiếu lương seed cũ chưa lưu cột khấu trừ trong DB
        let si = dbSi;
        let tax = dbTax;
        if (!isAccountingImport && !hasDbDeductions && dbNetPay > 0 && dbNetPay < grossPay) {
          si = Math.round(basePay * 0.105);
          const taxable = Math.max(0, grossPay - si - 11000000);
          tax = Math.round(taxable * 0.10);
        }

        const netPay = dbNetPay > 0 ? dbNetPay : Math.max(0, grossPay - tax - si - dbOther);
        const periodLabel = s.run_start_date && s.run_end_date
          ? `${s.run_start_date} - ${s.run_end_date}`
          : (s.run_id || t('payroll.kpi_default_period', 'Kỳ Quyết Toán'));

        const rateFromDb = Number(s.base_hourly_rate) || (serverPayRate?.base_hourly_rate ? Number(serverPayRate.base_hourly_rate) : 0);
        const baseHourlyRate = rateFromDb > 0 ? rateFromDb : (basePay > 0 ? Math.round(basePay / 176) : 125000);
        const baseHours = baseHourlyRate > 0 ? Math.round(basePay / baseHourlyRate) : 176;
        const nightHours = baseHourlyRate > 0 ? Math.round(nightDiff / (baseHourlyRate * 0.3)) : (nightDiff > 0 ? 16 : 0);
        const otHours = baseHourlyRate > 0 ? Math.round(otPay / (baseHourlyRate * 1.5)) : (otPay > 0 ? 12 : 0);

        return {
          id: s.id,
          run_id: s.run_id || 'run-2026-09',
          period_label: periodLabel,
          staff_id: s.staff_id,
          staff_name: (s.staff_name || '').trim() || currentStaffName,
          department_name: s.department_name || s.department_code || currentDept,
          base_hourly_rate: baseHourlyRate,
          base_hours: baseHours,
          base_pay: basePay,
          night_hours: nightHours,
          night_differential: nightDiff,
          overtime_hours: otHours,
          overtime_pay: otPay,
          on_call_allowance: onCallAllowance,
          surgery_allowance: surgeryAllowance,
          kpi_bonus: kpiBonus,
          gross_pay: grossPay,
          tax_deductions: tax,
          social_insurance: si,
          other_deductions: dbOther,
          net_pay: netPay,
          payment_date: s.payment_date || (s.created_at ? s.created_at.split('T')[0] : ''),
          status: s.status || 'PAID',
          import_source: s.import_source || 'SYSTEM_AUTO',
          notes: s.notes || null
        };
      })
    : [];

  // Map server runs
  const runs: PayrollRunItem[] = (serverRuns && serverRuns.length > 0)
    ? serverRuns.map((r: any) => ({
        id: r.id,
        period_label: `${r.start_date} - ${r.end_date}`,
        start_date: r.start_date,
        end_date: r.end_date,
        employee_count: Number(r.employee_count) || 0,
        total_disbursed: Number(r.total_disbursed) || 0,
        status: r.status || 'COMPLETED',
        executed_at: r.created_at ? r.created_at.split('T')[0] : r.start_date
      }))
    : [];

  // Map server elections
  const elections: BankElection[] = (serverElections && serverElections.length > 0)
    ? serverElections.map((e: any) => ({
        id: e.id,
        bank_name: e.bank_name,
        account_number: `**** **** **** ${e.account_number?.slice(-4) || '****'}`,
        account_holder: (e.account_holder || currentStaffName).toUpperCase(),
        routing_number: e.routing_number || '',
        is_primary: Boolean(e.is_primary)
      }))
    : [];

  const slipsTable = useTableControls(slips, {
    initialSortKey: 'payment_date',
    initialSortDir: 'desc',
    initialPageSize: 100
  });

  const runsTable = useTableControls(runs, {
    initialSortKey: 'executed_at',
    initialSortDir: 'desc',
    initialPageSize: 100
  });

  const handleInitiateRun = (e: React.FormEvent) => {
    e.preventDefault();
    const formattedCutoff = newRunCutoff
      ? `${newRunCutoff.replace('T', ' ')}:00`.slice(0, 19)
      : `${newRunEnd} 23:59:59`;
    createRunMutation.mutate({
      start_date: newRunStart,
      end_date: newRunEnd,
      attendance_cutoff_at: formattedCutoff,
      mode: runCreationMode
    });
  };

  const handleAddElection = (e: React.FormEvent) => {
    e.preventDefault();
    createElectionMutation.mutate({
      staff_id: currentStaffId,
      bank_name: bankName,
      account_number: accNum || '0011004128912',
      routing_number: routing,
      is_primary: elections.length === 0
    });
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
      style: 'currency',
      currency: 'VND'
    }).format(val || 0);
  };

  const handlePrintPaySlip = () => {
    document.body.classList.add('wd-printing-payslip');
    const cleanup = () => {
      document.body.classList.remove('wd-printing-payslip');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1000);
  };

  const currentNet = slips[0]?.net_pay || 0;
  const currentBasePay = slips[0]?.base_pay || (serverPayRate?.base_hourly_rate ? Number(serverPayRate.base_hourly_rate) * 176 : 0);
  const currentBaseRate = slips[0]?.base_hourly_rate || (serverPayRate?.base_hourly_rate ? Number(serverPayRate.base_hourly_rate) : 0);
  const currentNightDiff = slips[0]?.night_differential || 0;
  const currentOT = slips[0]?.overtime_pay || 0;

  return (
    <Container fluid className="px-0">
      {/* Page Header */}
      <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="wd-page-title">{t('payroll.page_heading', 'Thu Nhập & Đãi Ngộ')}</h1>
          <p className="wd-page-subtitle">
            {t('payroll.page_desc', 'Bảng lương điện tử, phụ cấp ca trực cấp cứu, tài khoản ngân hàng nhận chuyển khoản lương')}
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          {activeTab === 'runs' && isHR && (
            <>
              <button
                type="button"
                className="wd-pill-btn-outline"
                onClick={() => {
                  setImportTargetRunId(undefined);
                  setShowImportModal(true);
                }}
              >
                <Upload size={15} />
                <span>{t('payroll.import_accounting_btn', 'Nhập Bảng Lương Kế Toán')}</span>
              </button>
              <button
                type="button"
                className="wd-pill-btn-primary"
                onClick={() => setShowRunModal(true)}
              >
                <Plus size={15} />
                <span>{t('payroll.initiate_cycle_btn', 'Khởi Tạo Chu Kỳ Quyết Toán')}</span>
              </button>
            </>
          )}
          {activeTab === 'elections' && (
            <button
              type="button"
              className="wd-pill-btn-primary"
              onClick={() => setShowElectionModal(true)}
            >
              <CreditCard size={15} />
              <span>{t('payroll.link_bank_btn', 'Liên Kết Tài Khoản Ngân Hàng')}</span>
            </button>
          )}
        </div>
      </div>

      {actionAlert && (
        <Alert
          variant={actionAlert.startsWith(t('common.error', 'Lỗi')) || actionAlert.toLowerCase().startsWith('error') ? 'danger' : 'success'}
          dismissible
          onClose={() => setActionAlert(null)}
          className="d-flex align-items-center gap-2 py-2.5 mb-4 small rounded-2"
        >
          <CheckCircle2 size={16} />
          <span>{actionAlert}</span>
        </Alert>
      )}

      {/* Navigation Tabs */}
      <div className="wd-tabs">
        {isHR && (
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'runs' ? 'active' : ''}`}
            onClick={() => handleTabChange('runs')}
          >
            {t('payroll.tab_hospital_runs', 'Chu Kỳ Quyết Toán Bệnh Viện')} ({runs.length})
          </button>
        )}
        <button
          type="button"
          className={`wd-tab-btn ${activeTab === 'slips' ? 'active' : ''}`}
          onClick={() => handleTabChange('slips')}
        >
          {t('payroll.tab_my_slips', 'Phiếu Lương Của Tôi')} ({slips.length})
        </button>
        <button
          type="button"
          className={`wd-tab-btn ${activeTab === 'elections' ? 'active' : ''}`}
          onClick={() => handleTabChange('elections')}
        >
          {t('payroll.tab_bank_elections', 'Tài Khoản Nhận Lương')} ({elections.length})
        </button>
        {isHR && (
          <>
            <button
              type="button"
              className={`wd-tab-btn ${activeTab === 'config' ? 'active' : ''}`}
              onClick={() => handleTabChange('config')}
            >
              {lang === 'vi' ? 'Cấu Hình Lương & Thâm Niên' : 'Formula & Compensation Config'}
            </button>
            <button
              type="button"
              className={`wd-tab-btn ${activeTab === 'disputes' ? 'active' : ''}`}
              onClick={() => handleTabChange('disputes')}
            >
              {lang === 'vi' ? 'Phản Hồi & Đối Soát Lương' : 'Disputes & Feedback'}
            </button>
            <button
              type="button"
              className={`wd-tab-btn ${activeTab === 'audit' ? 'active' : ''}`}
              onClick={() => handleTabChange('audit')}
            >
              {lang === 'vi' ? 'Nhật Ký Thay Đổi Lương' : 'Payroll Audit Logs'}
            </button>
          </>
        )}
      </div>

      {/* Tab 1: My Pay Slips */}
      {activeTab === 'slips' && (
        <div>
          {/* Income Summary KPI Cards - shown only when staff has payslips */}
          {slips.length > 0 && (
            <Row className="g-3 mb-4">
              <Col xs={12} sm={6} lg={3}>
                <div className="wd-card mb-0 p-3">
                  <div className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>
                    {t('payroll.kpi_recent_net', 'Thực Lĩnh Kỳ Gần Nhất')}
                  </div>
                  <div className="fw-bold text-dark mt-1 font-mono" style={{ fontSize: '22px' }}>
                    {formatCurrency(currentNet)}
                  </div>
                  <div className="text-muted mt-1" style={{ fontSize: '11px' }}>
                    {t('payroll.kpi_period_prefix', 'Kỳ:')} {slips[0]?.period_label || t('payroll.kpi_default_period', 'Kỳ quyết toán')}
                  </div>
                </div>
              </Col>
              <Col xs={12} sm={6} lg={3}>
                <div className="wd-card mb-0 p-3">
                  <div className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>
                    {t('payroll.kpi_base_monthly', 'Lương Cơ Bản Tháng')}
                  </div>
                  <div className="fw-bold text-dark mt-1 font-mono" style={{ fontSize: '22px' }}>
                    {formatCurrency(currentBasePay)}
                  </div>
                  <div className="text-muted mt-1" style={{ fontSize: '11px' }}>
                    {currentBaseRate > 0 ? `${formatCurrency(currentBaseRate)} ${t('payroll.kpi_rate_suffix', '/ giờ | ')}` : ''}{serverPayRate?.tax_tier || user?.role || t('payroll.kpi_hospital_quota', 'Định mức bệnh viện')}
                  </div>
                  {!serverPayRate?.is_salary_increment_hidden && serverPayRate?.last_salary_increment_date && (
                    <div className="text-success mt-1 d-flex align-items-center gap-1" style={{ fontSize: '11px' }}>
                      <CheckCircle2 size={12} />
                      <span>{t('admin.last_increment_date', 'Ngày tăng lương cuối')}: {String(serverPayRate.last_salary_increment_date).slice(0, 10)}</span>
                    </div>
                  )}
                </div>
              </Col>
              <Col xs={12} sm={6} lg={3}>
                <div className="wd-card mb-0 p-3">
                  <div className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>
                    {t('payroll.kpi_night_diff', 'Phụ Cấp Trực Đêm')}
                  </div>
                  <div className="fw-bold text-dark mt-1 font-mono" style={{ fontSize: '22px', color: 'var(--wd-blue)' }}>
                    +{formatCurrency(currentNightDiff)}
                  </div>
                  <div className="text-muted mt-1" style={{ fontSize: '11px' }}>
                    {slips[0]?.night_hours ? `${slips[0].night_hours} ${t('payroll.kpi_night_sub_hours', 'giờ trực ca đêm / hồi sức')}` : t('payroll.kpi_night_sub_default', 'Phụ cấp trực cấp cứu ca đêm')}
                  </div>
                </div>
              </Col>
              <Col xs={12} sm={6} lg={3}>
                <div className="wd-card mb-0 p-3">
                  <div className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>
                    {t('payroll.kpi_ot_title', 'Thù Lao Tăng Ca Lâm Sàng')}
                  </div>
                  <div className="fw-bold text-dark mt-1 font-mono" style={{ fontSize: '22px', color: 'var(--wd-amber)' }}>
                    +{formatCurrency(currentOT)}
                  </div>
                  <div className="text-muted mt-1" style={{ fontSize: '11px' }}>
                    {slips[0]?.overtime_hours ? `${slips[0].overtime_hours} ${t('payroll.kpi_ot_sub_hours', 'giờ hỗ trợ ngoài giờ')}` : t('payroll.kpi_ot_sub_default', 'Thù lao hỗ trợ ca mổ khẩn')}
                  </div>
                </div>
              </Col>
            </Row>
          )}

          {/* Pay Slips History Table */}
          <div className="wd-card">
            <div className="wd-card-header">
              <span className="wd-card-title">
                {t('payroll.slips_history_title', 'Lịch Sử Chi Trả Thu Nhập')}
              </span>
              <span className="wd-badge-neutral">{slips.length} {t('payroll.badge_slips', 'Phiếu')}</span>
            </div>
            <div className="table-responsive">
              <table className="wd-table">
                <thead>
                  <tr>
                    <SortableTh label={t('payroll.th_period', 'KỲ QUYẾT TOÁN')} sortKey="payment_date" activeSortKey={slipsTable.sortKey} sortDir={slipsTable.sortDir} onSort={slipsTable.toggleSort} />
                    <SortableTh label={t('payroll.th_base', 'LƯƠNG CƠ BẢN')} sortKey="base_pay" activeSortKey={slipsTable.sortKey} sortDir={slipsTable.sortDir} onSort={slipsTable.toggleSort} />
                    <SortableTh label={t('payroll.th_night', 'PHỤ CẤP ĐÊM')} sortKey="night_differential" activeSortKey={slipsTable.sortKey} sortDir={slipsTable.sortDir} onSort={slipsTable.toggleSort} />
                    <SortableTh label={t('payroll.th_ot', 'TĂNG CA')} sortKey="overtime_pay" activeSortKey={slipsTable.sortKey} sortDir={slipsTable.sortDir} onSort={slipsTable.toggleSort} />
                    <SortableTh label={t('payroll.th_gross', 'TỔNG THU NHẬP')} sortKey="gross_pay" activeSortKey={slipsTable.sortKey} sortDir={slipsTable.sortDir} onSort={slipsTable.toggleSort} />
                    <th>{t('payroll.th_deductions', 'KHẤU TRỪ')}</th>
                    <SortableTh label={t('payroll.th_net', 'THỰC LĨNH')} sortKey="net_pay" activeSortKey={slipsTable.sortKey} sortDir={slipsTable.sortDir} onSort={slipsTable.toggleSort} />
                    <SortableTh label={t('common.status', 'TRẠNG THÁI').toUpperCase()} sortKey="status" activeSortKey={slipsTable.sortKey} sortDir={slipsTable.sortDir} onSort={slipsTable.toggleSort} />
                    <th className="text-end">{t('common.actions', 'THAO TÁC').toUpperCase()}</th>
                  </tr>
                </thead>
                <tbody>
                  {isSlipsLoading ? (
                    <TheoryOfNextLoader isTableBody columns={9} rows={4} />
                  ) : slipsTable.pagedRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-5 text-muted">
                        {t('payroll.no_slips', 'Chưa có dữ liệu phiếu lương nào cho nhân viên này trong hệ thống.')}
                      </td>
                    </tr>
                  ) : (
                    slipsTable.pagedRows.map((slip) => (
                      <tr key={slip.id}>
                        <td>
                          <div className="fw-semibold text-dark">{slip.period_label}</div>
                          <div className="text-muted" style={{ fontSize: '11px' }}>{t('payroll.paid_date_prefix', 'Chi trả ngày')} {slip.payment_date}</div>
                        </td>
                        <td>
                          <div className="font-mono text-dark">{formatCurrency(slip.base_pay)}</div>
                          <div className="text-muted" style={{ fontSize: '11px' }}>{slip.base_hours} {t('payroll.hours_unit', 'giờ')}</div>
                        </td>
                        <td>
                          <div className="font-mono" style={{ color: 'var(--wd-blue)' }}>+{formatCurrency(slip.night_differential)}</div>
                          <div className="text-muted" style={{ fontSize: '11px' }}>{slip.night_hours} {t('payroll.night_hours_unit', 'giờ đêm')}</div>
                        </td>
                        <td>
                          <div className="font-mono" style={{ color: 'var(--wd-amber)' }}>+{formatCurrency(slip.overtime_pay)}</div>
                          <div className="text-muted" style={{ fontSize: '11px' }}>{slip.overtime_hours} {t('payroll.hours_unit', 'giờ')}</div>
                        </td>
                        <td>
                          <span className="fw-semibold font-mono text-dark">{formatCurrency(slip.gross_pay)}</span>
                        </td>
                        <td>
                          <span className="font-mono" style={{ color: 'var(--wd-red)' }}>
                            -{formatCurrency(slip.tax_deductions + slip.social_insurance + slip.other_deductions)}
                          </span>
                        </td>
                        <td>
                          <span className="fw-bold font-mono" style={{ color: 'var(--wd-green)' }}>
                            {formatCurrency(slip.net_pay)}
                          </span>
                        </td>
                        <td>
                          <span
                            className={
                              slip.status === 'PAID'
                                ? 'wd-badge-success'
                                : slip.status === 'CANCELLED'
                                ? 'wd-badge-danger'
                                : slip.status === 'DRAFT'
                                ? 'wd-badge-neutral'
                                : 'wd-badge-warning'
                            }
                          >
                            {slip.status === 'PAID'
                              ? t('payroll.status_paid', 'Đã Chi Trả')
                              : slip.status === 'CANCELLED'
                              ? t('payroll.status_cancelled', 'Đã Hủy')
                              : slip.status === 'DRAFT'
                              ? t('payroll.status_draft', 'Bản Nháp')
                              : t('payroll.status_calculated', 'Đã Tính Lương')}
                          </span>
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="wd-pill-btn-outline"
                            onClick={() => setSelectedSlip(slip)}
                          >
                            <FileText size={13} />
                            <span>{t('payroll.view_slip_btn', 'Xem Bảng Lương')}</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <TablePaginationBar
              page={slipsTable.page}
              totalPages={slipsTable.totalPages}
              totalItems={slipsTable.totalItems}
              startIdx={slipsTable.startIdx}
              endIdx={slipsTable.endIdx}
              pageSize={slipsTable.pageSize}
              onPageChange={slipsTable.setPage}
              onPageSizeChange={slipsTable.setPageSize}
            />
          </div>
        </div>
      )}

      {/* Tab 2: Direct Deposit Bank Elections (Exact match to WD.pdf Page 4) */}
      {activeTab === 'elections' && (
        <div className="wd-card">
          <div className="wd-card-header">
            <div>
              <div className="wd-card-title">{t('payroll.elections_title', 'Tài Khoản Nhận Chuyển Khoản Trực Tiếp')}</div>
              <div className="text-muted" style={{ fontSize: '12px' }}>
                {t('payroll.elections_desc', 'Danh sách tài khoản ngân hàng nhận lương tự động và phân bổ tài chính')}
              </div>
            </div>
            <button
              type="button"
              className="wd-pill-btn-primary"
              onClick={() => setShowElectionModal(true)}
            >
              <Plus size={14} />
              <span>{t('payroll.add_election_btn', 'Thêm Tài Khoản Mới')}</span>
            </button>
          </div>
          <div className="table-responsive">
            <table className="wd-table">
              <thead>
                <tr>
                  <th>{t('payroll.th_acc_name', 'TÊN GỌI TÀI KHOẢN')}</th>
                  <th>{t('payroll.th_bank', 'NGÂN HÀNG')}</th>
                  <th>{t('payroll.th_acc_num', 'SỐ TÀI KHOẢN')}</th>
                  <th>{t('payroll.th_routing', 'MÃ ROUTING / SWIFT')}</th>
                  <th>{t('payroll.th_holder', 'CHỦ TÀI KHOẢN')}</th>
                  <th>{t('payroll.th_allocation', 'PHÂN BỔ')}</th>
                  <th className="text-end">{t('common.actions', 'THAO TÁC').toUpperCase()}</th>
                </tr>
              </thead>
              <tbody>
                {elections.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-5 text-muted">
                      {t('payroll.no_elections')}
                    </td>
                  </tr>
                ) : (
                  elections.map((elec) => (
                    <tr key={elec.id}>
                      <td>
                        <div className="fw-semibold text-dark">{t('payroll.official_salary', 'Lương Chính Thức')}</div>
                        {elec.is_primary && (
                          <span className="wd-badge-success mt-1" style={{ fontSize: '10px' }}>
                            {t('payroll.default_100', 'Mặc Định 100%')}
                          </span>
                        )}
                      </td>
                      <td className="fw-medium text-dark">{elec.bank_name}</td>
                      <td className="font-mono text-dark">{elec.account_number}</td>
                      <td className="font-mono text-muted">{elec.routing_number || '-'}</td>
                      <td className="text-dark fw-semibold">{elec.account_holder}</td>
                      <td>
                        <span className="wd-badge-neutral">
                          {t('payroll.all_income', 'Toàn Bộ Thu Nhập')}
                        </span>
                      </td>
                      <td className="text-end">
                        <div className="d-inline-flex gap-1.5">
                          <button
                            type="button"
                            className="wd-pill-btn font-mono"
                            style={{ fontSize: '11px', padding: '3px 10px' }}
                            onClick={() => setActionAlert(t('payroll.edit_ready', 'Chế độ chỉnh sửa tài khoản đã sẵn sàng.'))}
                          >
                            {t('payroll.edit_btn', 'Sửa')}
                          </button>
                          <button
                            type="button"
                            className="wd-pill-btn font-mono"
                            style={{ fontSize: '11px', padding: '3px 10px' }}
                            onClick={() => setActionAlert(t('payroll.cannot_delete_primary', 'Không thể xóa tài khoản nhận lương mặc định duy nhất.'))}
                          >
                            {t('payroll.delete_btn', 'Xóa')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Payroll Run Cycles */}
      {activeTab === 'runs' && (
        <div>
          <div className="wd-card">
            <div className="wd-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span className="wd-card-title">{t('payroll.runs_title', 'Các Đợt Quyết Toán Lương Bán Nguyệt')}</span>
              <div className="d-flex align-items-center gap-2">
                <ReportExportToolbar
                  compact
                  filename="danh_sach_dot_quyet_toan_luong"
                  title={lang === 'vi' ? 'Danh Sách Các Đợt Quyết Toán Lương' : 'Payroll Runs Report'}
                  columns={[
                    { key: 'id', label: 'Mã đợt' },
                    { key: 'period_label', label: lang === 'vi' ? 'Kỳ lương' : 'Period' },
                    { key: 'start_date', label: lang === 'vi' ? 'Từ ngày' : 'Start' },
                    { key: 'end_date', label: lang === 'vi' ? 'Đến ngày' : 'End' },
                    { key: 'employee_count', label: lang === 'vi' ? 'Số NV' : 'Staff Count' },
                    { key: 'total_disbursed', label: lang === 'vi' ? 'Tổng chi (VND)' : 'Total Disbursed', formatter: (v) => `${Number(v || 0).toLocaleString('vi-VN')} VND` },
                    { key: 'executed_at', label: lang === 'vi' ? 'Ngày duyệt chi' : 'Executed At', formatter: (v) => v || '-' },
                    { key: 'status', label: lang === 'vi' ? 'Trạng thái' : 'Status', formatter: (v) => v === 'COMPLETED' || v === 'APPROVED' ? 'Đã duyệt chi' : v === 'CANCELLED' ? 'Đã hủy' : 'Bản nháp' }
                  ]}
                  rows={runs}
                  monthlyReport={{
                    dateKeys: ['end_date', 'start_date'],
                    buildReport: (filtered, month) => {
                      const totalFund = filtered.reduce((s, r) => s + Number(r.total_disbursed || 0), 0);
                      const totalEmps = filtered.reduce((s, r) => s + Number(r.employee_count || 0), 0);
                      const avgOverall = totalEmps > 0 ? Math.round(totalFund / totalEmps) : 0;
                      const maxRun = [...filtered].sort((a, b) => Number(b.total_disbursed || 0) - Number(a.total_disbursed || 0))[0];
                      const minRun = [...filtered].sort((a, b) => Number(a.total_disbursed || 0) - Number(b.total_disbursed || 0))[0];
                      const fmt = (n: number) => `${Number(n || 0).toLocaleString('vi-VN')} VND`;

                      const enrichedRows = filtered.map((r) => {
                        const count = Number(r.employee_count || 0);
                        const fund = Number(r.total_disbursed || 0);
                        return {
                          ...r,
                          avg_per_emp: count > 0 ? fmt(Math.round(fund / count)) : '0 VND'
                        };
                      });

                      return {
                        title: lang === 'vi' ? `Báo Cáo Tổng Hợp Quỹ Lương Tháng ${month}` : `Payroll Fund Report (${month})`,
                        subtitle: lang === 'vi' ? 'Tổng hợp kinh phí chi trả lương y bác sĩ và cán bộ y tế theo các chu kỳ quyết toán' : 'Summary of medical staff payroll disbursements in selected month',
                        filename: `report_quy_luong_${month}`,
                        summaryItems: [
                          { label: lang === 'vi' ? 'Tổng quỹ lương chi trả' : 'Total Fund', value: fmt(totalFund) },
                          { label: lang === 'vi' ? 'Tổng lượt nhân sự' : 'Total Headcount', value: totalEmps },
                          { label: lang === 'vi' ? 'Bình quân chi trả / người' : 'Avg / Staff', value: fmt(avgOverall) },
                          { label: lang === 'vi' ? 'Số đợt quyết toán' : 'Runs Count', value: filtered.length },
                          { label: lang === 'vi' ? 'Đợt chi cao nhất' : 'Highest Run', value: maxRun ? `${maxRun.period_label} (${fmt(maxRun.total_disbursed)})` : '-' }
                        ],
                        columns: [
                          { key: 'id', label: 'Mã đợt' },
                          { key: 'period_label', label: lang === 'vi' ? 'Kỳ lương' : 'Period' },
                          { key: 'start_date', label: lang === 'vi' ? 'Từ ngày' : 'Start' },
                          { key: 'end_date', label: lang === 'vi' ? 'Đến ngày' : 'End' },
                          { key: 'employee_count', label: lang === 'vi' ? 'Số NV' : 'Staff' },
                          { key: 'total_disbursed', label: lang === 'vi' ? 'Tổng chi (VND)' : 'Total Disbursed', formatter: (v) => fmt(Number(v)) },
                          { key: 'avg_per_emp', label: lang === 'vi' ? 'Bình quân / người' : 'Avg / Staff' },
                          { key: 'executed_at', label: lang === 'vi' ? 'Ngày duyệt chi' : 'Executed At', formatter: (v) => v || '-' },
                          { key: 'status', label: lang === 'vi' ? 'Trạng thái' : 'Status', formatter: (v) => v === 'COMPLETED' || v === 'APPROVED' ? 'Đã duyệt' : v === 'CANCELLED' ? 'Đã hủy' : 'Bản nháp' }
                        ],
                        rows: enrichedRows
                      };
                    }
                  }}
                />
                <span className="wd-badge-neutral">{runs.length} {t('payroll.badge_runs', 'Đợt')}</span>
              </div>
            </div>
            <div className="table-responsive">
              <table className="wd-table">
                <thead>
                  <tr>
                    <SortableTh label={t('payroll.th_run_code', 'MÃ ĐỢT QUYẾT TOÁN')} sortKey="id" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <SortableTh label={t('payroll.th_cycle', 'CHU KỲ')} sortKey="start_date" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <SortableTh label={t('payroll.th_headcount', 'SỐ LƯỢNG NHÂN SỰ')} sortKey="employee_count" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <SortableTh label={t('payroll.th_total_fund', 'TỔNG KINH PHÍ CHI TRẢ')} sortKey="total_disbursed" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <SortableTh label={t('payroll.th_exec_date', 'NGÀY THỰC HIỆN')} sortKey="executed_at" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <SortableTh label={t('common.status', 'TRẠNG THÁI').toUpperCase()} sortKey="status" activeSortKey={runsTable.sortKey} sortDir={runsTable.sortDir} onSort={runsTable.toggleSort} />
                    <th className="text-end">{t('common.actions', 'THAO TÁC').toUpperCase()}</th>
                  </tr>
                </thead>
                <tbody>
                  {isRunsLoading ? (
                    <TheoryOfNextLoader isTableBody columns={7} rows={4} />
                  ) : runsTable.pagedRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-5 text-muted">
                        {t('payroll.no_runs', 'Chưa có đợt quyết toán lương nào được khởi tạo trong hệ thống.')}
                      </td>
                    </tr>
                  ) : (
                    runsTable.pagedRows.map((run) => (
                      <tr key={run.id}>
                        <td className="font-mono fw-semibold text-dark">{run.id}</td>
                        <td>
                          <div className="fw-semibold text-dark">{run.period_label}</div>
                          <div className="text-muted" style={{ fontSize: '11px' }}>{run.start_date} {t('payroll.to', 'đến')} {run.end_date}</div>
                        </td>
                        <td className="fw-medium text-dark">{run.employee_count} {t('payroll.employees_suffix', 'nhân viên')}</td>
                        <td className="fw-bold font-mono text-dark">{formatCurrency(run.total_disbursed)}</td>
                        <td className="text-secondary">{run.executed_at}</td>
                        <td>
                          <span
                            className={
                              run.status === 'COMPLETED' || run.status === 'APPROVED'
                                ? 'wd-badge-success'
                                : run.status === 'CANCELLED'
                                ? 'wd-badge-danger'
                                : run.status === 'DRAFT'
                                ? 'wd-badge-neutral'
                                : 'wd-badge-warning'
                            }
                          >
                            {run.status === 'COMPLETED'
                              ? t('payroll.status_completed', 'Hoàn Tất')
                              : run.status === 'APPROVED'
                              ? t('payroll.status_approved', 'Đã Duyệt')
                              : run.status === 'CANCELLED'
                              ? t('payroll.status_cancelled', 'Đã Hủy')
                              : run.status === 'DRAFT'
                              ? t('payroll.status_draft', 'Bản Nháp')
                              : t('payroll.status_processing', 'Đang Xử Lý')}
                          </span>
                        </td>
                        <td className="text-end">
                          <div className="d-inline-flex gap-1.5">
                            <button
                              type="button"
                              className="wd-pill-btn-outline"
                              title={t('payroll.export_ts_title')}
                              onClick={async () => {
                                try {
                                  const exportData = await payrollApi.exportTimesheets(run.id);
                                  exportTimesheetsToCsv(exportData);
                                  setActionAlert(`${t('payroll.export_ts_ok_prefix')} ${run.period_label} ${t('payroll.export_ts_ok_suffix')}`);
                                } catch (err: any) {
                                  setActionAlert(`${t('common.error', 'Lỗi')}: ${err.response?.data?.message || err.message}`);
                                }
                              }}
                            >
                              <Download size={13} />
                              <span>{t('payroll.export_ts_btn', 'Xuất Công')}</span>
                            </button>
                            <button
                              type="button"
                              className="wd-pill-btn-outline"
                              onClick={() => setInspectRunId(run.id)}
                            >
                              {t('payroll.inspect_btn', 'Kiểm Tra')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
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

      {activeTab === 'config' && isHR && (
        <PayrollConfigWorkspace
          onSuccess={(msg) => {
            setActionAlert(msg);
            setTimeout(() => setActionAlert(null), 5000);
          }}
        />
      )}

      {activeTab === 'disputes' && isHR && (
        <PayrollDisputesPanel
          onSuccess={(msg) => {
            setActionAlert(msg);
            setTimeout(() => setActionAlert(null), 5000);
          }}
        />
      )}

      {activeTab === 'audit' && isHR && (
        <ModuleAuditLogPanel
          moduleCode="PAYROLL"
          title={lang === 'vi' ? 'Nhật Ký Thay Đổi Phân Hệ Lương & Định Mức' : 'Payroll & Compensation Audit Logs'}
        />
      )}

      {/* Itemized Pay Slip Modal */}
      {selectedSlip && (
        <Modal
          show={true}
          className="wd-payslip-print-modal"
          onHide={() => {
            setSelectedSlip(null);
            setShowIssueForm(false);
            setIssueMessage('');
            setIssueFeedback(null);
          }}
          size="lg"
          centered
        >
          <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
            <div className="d-flex align-items-center gap-2">
              <Building2 size={20} style={{ color: 'var(--wd-blue)' }} />
              <div>
                <Modal.Title className="fw-bold fs-6 text-dark mb-0">
                  {t('payroll.modal_slip_title', 'Bệnh Viện Đa Khoa | Bảng Kê Thu Nhập & Chi Tiết Lương Điện Tử')}
                </Modal.Title>
                <div className="text-muted" style={{ fontSize: '11px' }}>
                  {t('payroll.modal_slip_subtitle', 'Phiếu Lương Điện Tử Chuẩn Y Tế | Kỳ:')} {selectedSlip.period_label}
                </div>
              </div>
            </div>
          </Modal.Header>
          <Modal.Body className="p-4">
            {/* Header info */}
            <div className="p-3 rounded-2 border mb-4" style={{ backgroundColor: '#f9fafb', borderColor: 'var(--wd-border)' }}>
              <Row className="g-3">
                <Col xs={6}>
                  <div className="text-muted text-uppercase fw-semibold" style={{ fontSize: '10px' }}>{t('payroll.lbl_staff_name', 'Họ Tên Bác Sĩ / Nhân Viên')}</div>
                  <div className="fw-bold text-dark mt-0.5">{selectedSlip.staff_name}</div>
                  <span className="font-mono text-muted" style={{ fontSize: '11px' }}>{selectedSlip.staff_id}</span>
                </Col>
                <Col xs={6}>
                  <div className="text-muted text-uppercase fw-semibold" style={{ fontSize: '10px' }}>{t('payroll.lbl_center_dept', 'Khoa / Trung Tâm Lâm Sàng')}</div>
                  <div className="fw-bold text-dark mt-0.5">{selectedSlip.department_name}</div>
                  <div className="text-muted" style={{ fontSize: '11px' }}>{t('payroll.lbl_payment_date', 'Ngày chi trả:')} {selectedSlip.payment_date}</div>
                </Col>
                {!serverPayRate?.is_salary_increment_hidden && serverPayRate?.last_salary_increment_date && (
                  <Col xs={12} className="border-top pt-2 mt-1">
                    <div className="d-flex align-items-center gap-1.5 text-muted" style={{ fontSize: '11px' }}>
                      <span className="fw-semibold text-uppercase">{t('admin.last_increment_date', 'Ngày tăng lương cuối')}:</span>
                      <span className="font-mono text-dark fw-bold">{String(serverPayRate.last_salary_increment_date).slice(0, 10)}</span>
                    </div>
                  </Col>
                )}
              </Row>
            </div>

            {/* Earnings Breakdown */}
            <div className="fw-bold text-dark mb-2" style={{ fontSize: '13px' }}>{t('payroll.section_earnings', '1. Chi Tiết Thu Nhập & Phụ Cấp Lâm Sàng')}</div>
            <table className="wd-table mb-4 border rounded-2 overflow-hidden">
              <thead>
                <tr>
                  <th>{t('payroll.th_earning_item', 'Khoản Thu Nhập')}</th>
                  <th className="text-center">{t('payroll.th_hours', 'Số Giờ')}</th>
                  <th className="text-end">{t('payroll.th_rate', 'Đơn Giá / Giờ')}</th>
                  <th className="text-end">{t('payroll.th_amount', 'Thành Tiền')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{t('payroll.item_base_pay', 'Lương Trực Ca Cơ Bản')}</td>
                  <td className="text-center font-mono">{selectedSlip.base_hours} {t('payroll.hours_unit', 'giờ')}</td>
                  <td className="text-end font-mono">{formatCurrency(selectedSlip.base_hourly_rate)}</td>
                  <td className="text-end fw-semibold font-mono">{formatCurrency(selectedSlip.base_pay)}</td>
                </tr>
                <tr>
                  <td>{t('payroll.item_night_diff', 'Phụ Cấp Trực Đêm Cấp Cứu')}</td>
                  <td className="text-center font-mono">{selectedSlip.night_hours} {t('payroll.hours_unit', 'giờ')}</td>
                  <td className="text-end font-mono">{formatCurrency(selectedSlip.base_hourly_rate * 0.3)}</td>
                  <td className="text-end fw-semibold font-mono" style={{ color: 'var(--wd-blue)' }}>+{formatCurrency(selectedSlip.night_differential)}</td>
                </tr>
                <tr>
                  <td>{t('payroll.item_overtime', 'Thù Lao Tăng Ca Lâm Sàng')}</td>
                  <td className="text-center font-mono">{selectedSlip.overtime_hours} {t('payroll.hours_unit', 'giờ')}</td>
                  <td className="text-end font-mono">{formatCurrency(selectedSlip.base_hourly_rate * 1.5)}</td>
                  <td className="text-end fw-semibold font-mono" style={{ color: 'var(--wd-amber)' }}>+{formatCurrency(selectedSlip.overtime_pay)}</td>
                </tr>
                <tr>
                  <td>{t('payroll.item_on_call', 'Phụ Cấp Thường Trực 24/24')}</td>
                  <td className="text-center font-mono">-</td>
                  <td className="text-end font-mono">-</td>
                  <td className="text-end fw-semibold font-mono" style={{ color: 'var(--wd-blue)' }}>+{formatCurrency(selectedSlip.on_call_allowance)}</td>
                </tr>
                <tr>
                  <td>{t('payroll.item_surgery', 'Phụ Cấp Phẫu Thuật / Thủ Thuật')}</td>
                  <td className="text-center font-mono">-</td>
                  <td className="text-end font-mono">-</td>
                  <td className="text-end fw-semibold font-mono" style={{ color: 'var(--wd-blue)' }}>+{formatCurrency(selectedSlip.surgery_allowance)}</td>
                </tr>
                <tr>
                  <td>{t('payroll.item_kpi_bonus', 'Thu Nhập Tăng Thêm & Thưởng KPI')}</td>
                  <td className="text-center font-mono">-</td>
                  <td className="text-end font-mono">-</td>
                  <td className="text-end fw-semibold font-mono" style={{ color: 'var(--wd-green)' }}>+{formatCurrency(selectedSlip.kpi_bonus)}</td>
                </tr>
                <tr style={{ backgroundColor: '#f8fafc', fontWeight: 'bold' }}>
                  <td colSpan={3}>{t('payroll.item_gross_income', 'Tổng Thu Nhập Trước Khấu Trừ')}</td>
                  <td className="text-end font-mono">{formatCurrency(selectedSlip.gross_pay)}</td>
                </tr>
              </tbody>
            </table>

            {/* Deductions Breakdown */}
            <div className="fw-bold text-dark mb-2" style={{ fontSize: '13px' }}>{t('payroll.section_deductions', '2. Các Khoản Khấu Trừ Theo Quy Định Pháp Luật')}</div>
            <table className="wd-table mb-4 border rounded-2 overflow-hidden">
              <thead>
                <tr>
                  <th>{t('payroll.th_deduction_item', 'Khoản Khấu Trừ')}</th>
                  <th className="text-end">{t('payroll.th_deduction_amount', 'Số Tiền Trừ')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{t('payroll.item_pit', 'Thuế Thu Nhập Cá Nhân')}</td>
                  <td className="text-end font-mono" style={{ color: 'var(--wd-red)' }}>-{formatCurrency(selectedSlip.tax_deductions)}</td>
                </tr>
                <tr>
                  <td>{t('payroll.item_insurance', 'Bảo Hiểm Bắt Buộc')}</td>
                  <td className="text-end font-mono" style={{ color: 'var(--wd-red)' }}>-{formatCurrency(selectedSlip.social_insurance)}</td>
                </tr>
                {selectedSlip.other_deductions > 0 && (
                  <tr>
                    <td>{t('payroll.item_other_deductions', 'Khấu Trừ Khác')}</td>
                    <td className="text-end font-mono" style={{ color: 'var(--wd-red)' }}>-{formatCurrency(selectedSlip.other_deductions)}</td>
                  </tr>
                )}
                <tr style={{ backgroundColor: '#f8fafc', fontWeight: 'bold' }}>
                  <td>{t('payroll.item_total_deductions', 'Tổng Khấu Trừ Nghĩa Vụ')}</td>
                  <td className="text-end font-mono" style={{ color: 'var(--wd-red)' }}>
                    -{formatCurrency(selectedSlip.tax_deductions + selectedSlip.social_insurance + selectedSlip.other_deductions)}
                  </td>
                </tr>
              </tbody>
            </table>

            {selectedSlip.notes && (
              <div className="p-2.5 rounded-2 border mb-3 small text-muted" style={{ backgroundColor: '#f8fafc', borderColor: 'var(--wd-border)' }}>
                <strong>{t('payroll.notes_heading')}</strong> {selectedSlip.notes}
              </div>
            )}

            {/* Net Pay Final Box */}
            <div className="p-3 rounded-2 border d-flex align-items-center justify-content-between wd-payslip-net-box" style={{ backgroundColor: 'var(--wd-green-bg)', borderColor: 'var(--wd-green-border)' }}>
              <div>
                <div className="fw-bold" style={{ color: 'var(--wd-green)', fontSize: '12px' }}>
                  {t('payroll.box_net_deposit', 'Thực Lĩnh Chuyển Khoản Trực Tiếp')}
                </div>
                <div className="text-muted" style={{ fontSize: '11px' }}>
                  {t('payroll.box_transferred_desc', 'Đã chuyển vào tài khoản ngân hàng mặc định')}
                </div>
              </div>
              <div className="fw-bold font-mono" style={{ fontSize: '24px', color: 'var(--wd-green)' }}>
                {formatCurrency(selectedSlip.net_pay)}
              </div>
            </div>

            {issueFeedback && (
              <Alert variant={issueFeedback.type} className="small py-2 mt-3 mb-0 no-print">
                {issueFeedback.text}
              </Alert>
            )}

            {showIssueForm && (
              <div className="mt-3 p-3 rounded-2 border no-print" style={{ backgroundColor: '#fffbeb', borderColor: '#fde68a' }}>
                <label className="wd-label mb-1">{t('payroll.issue_desc_label')}</label>
                <textarea
                  rows={3}
                  className="wd-input w-100 mb-2"
                  value={issueMessage}
                  onChange={(e) => setIssueMessage(e.target.value)}
                  placeholder={t('payroll.issue_placeholder')}
                />
                <div className="d-flex justify-content-end gap-2">
                  <button
                    type="button"
                    className="wd-pill-btn-outline"
                    onClick={() => {
                      setShowIssueForm(false);
                      setIssueMessage('');
                    }}
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    className="wd-pill-btn-primary"
                    disabled={reportIssueMutation.isPending || issueMessage.trim().length < 5}
                    onClick={() => {
                      setIssueFeedback(null);
                      reportIssueMutation.mutate({
                        slipId: selectedSlip.id,
                        message: issueMessage.trim()
                      });
                    }}
                  >
                    {reportIssueMutation.isPending ? t('payroll.sending_btn') : t('payroll.send_issue_btn')}
                  </button>
                </div>
              </div>
            )}
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5 d-flex flex-wrap justify-content-between gap-2 no-print" style={{ borderColor: 'var(--wd-border)' }}>
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="wd-pill-btn-outline"
                onClick={handlePrintPaySlip}
              >
                <FileText size={14} />
                <span>{t('payroll.btn_print_slip', 'In Bảng Kê Lương')}</span>
              </button>
              <button
                type="button"
                className="wd-pill-btn-primary"
                disabled={confirmSlipMutation.isPending}
                onClick={() => confirmSlipMutation.mutate(selectedSlip.id)}
              >
                <CheckCircle2 size={14} />
                <span>{lang === 'vi' ? 'Xác Nhận Phiếu Đúng' : 'Confirm PaySlip'}</span>
              </button>
              <button
                type="button"
                className="wd-pill-btn-outline"
                onClick={() => {
                  setIssueFeedback(null);
                  setShowIssueForm((prev) => !prev);
                }}
              >
                <AlertTriangle size={14} />
                <span>{t('payroll.btn_report_issue', 'Báo Sai Sót / Đối Soát')}</span>
              </button>
            </div>
            <button
              type="button"
              className="wd-pill-btn"
              onClick={() => {
                setSelectedSlip(null);
                setShowIssueForm(false);
                setIssueMessage('');
                setIssueFeedback(null);
              }}
            >
              {t('payroll.btn_close', 'Đóng')}
            </button>
          </Modal.Footer>
        </Modal>
      )}

      {/* Initiate Payroll Run Modal */}
      <Modal show={showRunModal} onHide={() => setShowRunModal(false)} centered>
        <Form onSubmit={handleInitiateRun}>
          <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
            <Modal.Title className="fw-bold fs-6 text-dark">
              {t('payroll.modal_run_title', 'Khởi Tạo Chu Kỳ Quyết Toán Lương')}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <Form.Group className="mb-3">
              <label className="wd-label">{t('payroll.lbl_run_mode', 'Phương Thức Khởi Tạo')}</label>
              <div className="d-flex flex-column gap-2">
                <label className="p-2.5 rounded-2 border d-flex align-items-start gap-2 cursor-pointer" style={{ borderColor: runCreationMode === 'DRAFT' ? 'var(--wd-blue)' : 'var(--wd-border)', backgroundColor: runCreationMode === 'DRAFT' ? '#eff6ff' : '#fff' }}>
                  <input
                    type="radio"
                    name="runCreationMode"
                    checked={runCreationMode === 'DRAFT'}
                    onChange={() => setRunCreationMode('DRAFT')}
                    className="mt-1"
                  />
                  <div>
                    <div className="fw-semibold text-dark small">{t('payroll.mode_draft_title')}</div>
                    <div className="text-muted" style={{ fontSize: '12px' }}>
                      {t('payroll.mode_draft_desc')}
                    </div>
                  </div>
                </label>
                <label className="p-2.5 rounded-2 border d-flex align-items-start gap-2 cursor-pointer" style={{ borderColor: runCreationMode === 'SYSTEM_AUTO' ? 'var(--wd-blue)' : 'var(--wd-border)', backgroundColor: runCreationMode === 'SYSTEM_AUTO' ? '#eff6ff' : '#fff' }}>
                  <input
                    type="radio"
                    name="runCreationMode"
                    checked={runCreationMode === 'SYSTEM_AUTO'}
                    onChange={() => setRunCreationMode('SYSTEM_AUTO')}
                    className="mt-1"
                  />
                  <div>
                    <div className="fw-semibold text-dark small">{t('payroll.mode_auto_title')}</div>
                    <div className="text-muted" style={{ fontSize: '12px' }}>
                      {t('payroll.mode_auto_desc')}
                    </div>
                  </div>
                </label>
              </div>
            </Form.Group>

            <Row className="g-3 mb-3">
              <Col xs={6}>
                <label className="wd-label">{t('payroll.lbl_start_date', 'Ngày Bắt Đầu')}</label>
                <input
                  type="date"
                  required
                  value={newRunStart}
                  onChange={(e) => setNewRunStart(e.target.value)}
                  className="wd-input w-100"
                />
              </Col>
              <Col xs={6}>
                <label className="wd-label">{t('payroll.lbl_end_date', 'Ngày Kết Thúc')}</label>
                <input
                  type="date"
                  required
                  value={newRunEnd}
                  onChange={(e) => {
                    setNewRunEnd(e.target.value);
                    if (e.target.value) setNewRunCutoff(`${e.target.value}T23:59`);
                  }}
                  className="wd-input w-100"
                />
              </Col>
              <Col xs={12}>
                <label className="wd-label">
                  {t('payroll.cutoff_label')}
                </label>
                <input
                  type="datetime-local"
                  value={newRunCutoff}
                  onChange={(e) => setNewRunCutoff(e.target.value)}
                  className="wd-input w-100 font-mono"
                />
                <div className="text-muted mt-1" style={{ fontSize: '11px' }}>
                  {t('payroll.cutoff_hint')}
                </div>
              </Col>
            </Row>

            <div className="p-3 rounded-2 small text-muted border" style={{ backgroundColor: '#f9fafb', borderColor: 'var(--wd-border)' }}>
              {runCreationMode === 'DRAFT'
                ? t('payroll.draft_footer_note')
                : t('payroll.run_calculation_note', 'Hệ thống sẽ tự động tổng hợp toàn bộ dữ liệu chấm công, ca trực đêm, giờ vượt trực và KPI cho toàn bộ cán bộ y tế.')}
            </div>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5" style={{ borderColor: 'var(--wd-border)' }}>
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setShowRunModal(false)}
            >
              {t('payroll.btn_cancel', 'Hủy')}
            </button>
            <button
              type="submit"
              disabled={createRunMutation.isPending}
              className="wd-pill-btn-primary"
            >
              {createRunMutation.isPending ? t('payroll.btn_calculating', 'Đang tính toán...') : t('payroll.btn_confirm_run', 'Xác Nhận & Khởi Chạy')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* Link Bank Account Modal */}
      <Modal show={showElectionModal} onHide={() => setShowElectionModal(false)} centered>
        <Form onSubmit={handleAddElection}>
          <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
            <Modal.Title className="fw-bold fs-6 text-dark">
              {t('payroll.modal_election_title', 'Liên Kết Tài Khoản Ngân Hàng Nhận Lương')}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <Form.Group className="mb-3">
              <label className="wd-label">{t('payroll.lbl_beneficiary_bank', 'Ngân Hàng Thụ Hưởng')}</label>
              <select
                aria-label={t('payroll.lbl_beneficiary_bank', 'Ngân Hàng Thụ Hưởng')}
                value={bankName}
                onChange={(e) => {
                  setBankName(e.target.value);
                  if (e.target.value.includes('Vietcombank')) setRouting('VCB-VN-001');
                  else if (e.target.value.includes('Techcombank')) setRouting('TCB-VN-042');
                  else if (e.target.value.includes('VietinBank')) setRouting('CTG-VN-012');
                  else if (e.target.value.includes('Agribank')) setRouting('VBA-VN-005');
                  else if (e.target.value.includes('MBBank')) setRouting('MB-VN-023');
                  else setRouting('BIDV-VN-018');
                }}
                className="wd-select w-100"
              >
                <option value="Vietcombank">Vietcombank</option>
                <option value="BIDV">BIDV</option>
                <option value="VietinBank">VietinBank</option>
                <option value="Agribank">Agribank</option>
                <option value="MBBank">MBBank</option>
                <option value="Techcombank">Techcombank</option>
              </select>
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('payroll.lbl_acc_num', 'Số Tài Khoản')}</label>
              <input
                required
                placeholder={t('payroll.lbl_acc_placeholder', 'VD: 0011004128912')}
                value={accNum}
                onChange={(e) => setAccNum(e.target.value)}
                className="wd-input w-100 font-mono"
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('payroll.lbl_routing_code', 'Mã Routing / Chi Nhánh')}</label>
              <input
                required
                value={routing}
                onChange={(e) => setRouting(e.target.value)}
                className="wd-input w-100 font-mono"
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5" style={{ borderColor: 'var(--wd-border)' }}>
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setShowElectionModal(false)}
            >
              {t('payroll.btn_cancel', 'Hủy')}
            </button>
            <button
              type="submit"
              disabled={createElectionMutation.isPending}
              className="wd-pill-btn-primary"
            >
              {createElectionMutation.isPending ? t('payroll.btn_saving', 'Đang lưu...') : t('payroll.btn_save_account', 'Lưu Tài Khoản')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* Accounting Payroll Batch Import Modal */}
      <AccountingImportModal
        show={showImportModal}
        onHide={() => setShowImportModal(false)}
        runs={runs}
        initialRunId={importTargetRunId}
        onSuccess={(msg) => {
          setActionAlert(msg);
          setTimeout(() => setActionAlert(null), 5000);
        }}
      />

      {/* Run Detail Inspection & Approval Modal */}
      <RunInspectionModal
        runId={inspectRunId}
        onHide={() => setInspectRunId(null)}
        canApprove={canApprovePayroll}
        onOpenImport={(runId) => {
          setImportTargetRunId(runId);
          setShowImportModal(true);
        }}
        onStatusUpdated={(msg) => {
          setActionAlert(msg);
          setTimeout(() => setActionAlert(null), 5000);
        }}
      />
    </Container>
  );
};

export default PayrollManagement;
