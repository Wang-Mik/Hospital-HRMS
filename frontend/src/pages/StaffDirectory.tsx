import React, { useState } from 'react';
import {
  Container,
  Row,
  Col,
  Modal,
  Form,
  Alert,
  ButtonGroup,
  Badge,
  Button
} from 'react-bootstrap';
import {
  Users,
  Award,
  Search,
  Plus,
  Mail,
  Phone,
  Building2,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Clock,
  LayoutGrid,
  List,
  RefreshCw,
  Edit2
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { employeeApi } from '../api/employeeApi';
import { departmentApi, Department } from '../api/departmentApi';
import { kpiApi, MonthlyKpiRecord, IncidentCauseType } from '../api/kpiApi';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/useTranslation';
import { ReportExportToolbar } from '../components/common/ReportExportToolbar';
import { TheoryOfNextLoader } from '../components/common/TheoryOfNextLoader';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles';
import { formatClinicalName, getClinicalTitlePrefix } from '../utils/clinicalTitle';
import { useTableControls } from '../hooks/useTableControls';
import { SortableTh, TablePaginationBar } from '../components/common/DataTableControls';

export interface EmployeeItem {
  id: number;
  employee_code: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  avatar_url?: string | null;
  clinical_title_prefix?: string;
  highest_degree_level?: string | null;
  department_code?: string;
  department_id?: number;
  department_name: string;
  role: string;
  specialty: string | null;
  hire_date: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'ON_LEAVE';
}

export interface LicenseItem {
  id: number;
  employee_id: number;
  staff_code: string;
  staff_name: string;
  department_name: string;
  license_type: string;
  license_number: string;
  issuing_authority: string;
  issue_date: string;
  expiration_date: string;
  days_until_expiry: number;
  verification_status: 'VERIFIED' | 'PENDING' | 'EXPIRED' | 'REVOKED';
  document_url?: string;
}

export interface StaffDirectoryProps {
  defaultTab?: 'staff' | 'licenses' | 'kpi';
}

export const StaffDirectory: React.FC<StaffDirectoryProps> = ({ defaultTab = 'staff' }) => {
  const queryClient = useQueryClient();
  const { t, lang } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const isDeptLeader = hasAnyRole(user, ROLE_GROUPS.DEPARTMENT_LEADERS);
  const isHrOrAdmin = hasAnyRole(user, ROLE_GROUPS.HR_OPERATIONS);
  const isClinicalQa = hasAnyRole(user, ROLE_GROUPS.CLINICAL_QA);
  const canEvaluateKpi = isDeptLeader || isHrOrAdmin || isClinicalQa;

  const defaultKpiDept = isDeptLeader ? (user?.department_code || 'DEP-CC-HSTC') : 'ALL';
  const [activeTab, setActiveTab] = useState<'staff' | 'licenses' | 'kpi'>(defaultTab);

  // TanStack Query: Fetch employees live from MySQL hrm_db
  const { data: serverEmployees, isLoading: isEmployeesLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: () => employeeApi.getAll(),
    staleTime: 10000
  });

  // TanStack Query: Fetch departments dynamically from MySQL hrm_db
  const { data: serverDepartments = [] } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll(),
    staleTime: 60000
  });

  // TanStack Query: Fetch licenses dynamically from MySQL hrm_db
  const { data: serverLicenses, isLoading: isLicensesLoading } = useQuery<any[]>({
    queryKey: ['licenses'],
    queryFn: () => employeeApi.getAllLicenses(),
    staleTime: 10000
  });

  // Department KPI States
  const [kpiMonthFilter, setKpiMonthFilter] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [kpiDeptFilter, setKpiDeptFilter] = useState<string>(defaultKpiDept);
  const [selectedKpiRecord, setSelectedKpiRecord] = useState<MonthlyKpiRecord | null>(null);
  const [manualKpiStaffId, setManualKpiStaffId] = useState<string>('');
  const [showKpiEvalModal, setShowKpiEvalModal] = useState<boolean>(false);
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
      return { discipline: 0.15, task_completion: 0.20, work_quality: 0.25, communication: 0.15, competence: 0.15, innovation: 0.10, title: t('directory.role_group_doc') };
    }
    if (r.includes('NUR') || r === 'CHIEF_NURSE') {
      return { discipline: 0.20, task_completion: 0.15, work_quality: 0.20, communication: 0.25, competence: 0.10, innovation: 0.10, title: t('directory.role_group_nur') };
    }
    if (r.includes('TECH') || r.includes('PHAR')) {
      return { discipline: 0.20, task_completion: 0.25, work_quality: 0.25, communication: 0.10, competence: 0.15, innovation: 0.05, title: t('directory.role_group_tech') };
    }
    return { discipline: 0.25, task_completion: 0.30, work_quality: 0.15, communication: 0.15, competence: 0.10, innovation: 0.05, title: t('directory.role_group_admin') };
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

  // TanStack Query: Department KPI Records
  const { data: deptMonthlyKpis = [], isLoading: isKpiLoading } = useQuery<MonthlyKpiRecord[]>({
    queryKey: ['deptMonthlyKpis', kpiMonthFilter, kpiDeptFilter],
    queryFn: () => kpiApi.getMonthlyKpis({
      month: kpiMonthFilter,
      department_code: kpiDeptFilter === 'ALL' ? undefined : kpiDeptFilter
    }),
    enabled: canEvaluateKpi,
    staleTime: 10000
  });

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [selectedRole, setSelectedRole] = useState('ALL');
  const [selectedDegree, setSelectedDegree] = useState('ALL');
  const [viewFormat, setViewFormat] = useState<'grid' | 'table'>('grid');

  // Modals
  const [showAddEmpModal, setShowAddEmpModal] = useState(false);
  const [showAddLicenseModal, setShowAddLicenseModal] = useState(false);
  const [renewLicenseItem, setRenewLicenseItem] = useState<LicenseItem | null>(null);
  const [renewExpiryDate, setRenewExpiryDate] = useState<string>('');
  const [renewNotes, setRenewNotes] = useState<string>('');
  const [selectedProfile, setSelectedProfile] = useState<EmployeeItem | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const renderStaffAvatar = (emp: EmployeeItem, sizePx: number, fontSizePx: number) => {
    const initials = `${emp.last_name?.[0] || ''}${emp.first_name?.[0] || ''}`.toUpperCase() || 'CB';
    const showImg = Boolean(emp.avatar_url) && !failedAvatars[emp.employee_code];
    if (showImg) {
      return (
        <img
          src={emp.avatar_url!}
          alt={`${emp.last_name} ${emp.first_name}`}
          onError={() => setFailedAvatars((prev) => ({ ...prev, [emp.employee_code]: true }))}
          className="rounded-circle flex-shrink-0 border"
          style={{
            width: `${sizePx}px`,
            height: `${sizePx}px`,
            objectFit: 'cover',
            borderColor: 'var(--wd-border)'
          }}
        />
      );
    }
    return (
      <div
        className={sizePx <= 36 ? 'wd-avatar-sm flex-shrink-0' : 'wd-avatar flex-shrink-0'}
        style={{ width: `${sizePx}px`, height: `${sizePx}px`, fontSize: `${fontSizePx}px` }}
      >
        {initials}
      </div>
    );
  };

  const renderClinicalFullName = (emp: EmployeeItem) => {
    const baseName =
      lang === 'vi'
        ? `${emp.last_name || ''} ${emp.first_name || ''}`.trim()
        : `${emp.first_name || ''} ${emp.last_name || ''}`.trim();
    const prefix = getClinicalTitlePrefix(emp.role, emp.highest_degree_level, emp.clinical_title_prefix, lang);
    const displayName = formatClinicalName(baseName, {
      prefix,
      role: emp.role,
      degreeLevel: emp.highest_degree_level,
      lang
    });
    if (!prefix) {
      return <span>{displayName}</span>;
    }
    const core = displayName.startsWith(prefix) ? displayName.slice(prefix.length).trim() : baseName;
    return (
      <span>
        <span style={{ color: '#1e40af' }}>{prefix}</span> {core}
      </span>
    );
  };

  // Form states
  const [newCode, setNewCode] = useState('EMP-DOC-005');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+84-90-');
  const [newDept, setNewDept] = useState('DEP-CAPCUU');
  const [newRole, setNewRole] = useState<EmployeeItem['role']>('DOCTOR');
  const [newSpecialty, setNewSpecialty] = useState('');

  // New License form
  const [licStaff, setLicStaff] = useState('EMP-DOC-002');
  const [licType, setLicType] = useState(t('directory.default_acls', 'Chứng chỉ Hồi sức Tim mạch Nâng cao ACLS'));
  const [licNumber, setLicNumber] = useState('');
  const [licAuthority, setLicAuthority] = useState(t('directory.default_authority', 'Bộ Y tế Việt Nam'));
  const [licExpiry, setLicExpiry] = useState('2028-12-31');

  // Mutation: Enroll staff live in backend
  const createEmployeeMutation = useMutation({
    mutationFn: (payload: any) => employeeApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setShowAddEmpModal(false);
      setToastMessage(t('directory.onboard_success', 'Cán bộ y tế đã được tiếp nhận và lưu vào cơ sở dữ liệu bệnh viện!'));
      setTimeout(() => setToastMessage(null), 4000);
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || err.message || t('directory.create_staff_error', 'Không thể tạo hồ sơ nhân viên');
      setToastMessage(`${t('common.error', 'Lỗi')}: ${msg}`);
    }
  });

  // Mutation: Create license live in backend
  const createLicenseMutation = useMutation({
    mutationFn: (payload: any) => employeeApi.createLicense(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['licenses'] });
      setShowAddLicenseModal(false);
      setToastMessage(t('directory.license_saved', 'Chứng chỉ hành nghề đã được lưu thành công vào cơ sở dữ liệu bệnh viện!'));
      setTimeout(() => setToastMessage(null), 4000);
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || err.message || t('directory.create_license_error', 'Không thể đăng ký chứng chỉ hành nghề');
      setToastMessage(`${t('common.error', 'Lỗi')}: ${msg}`);
    }
  });

  // Mutation: Renew Medical License
  const renewLicenseMutation = useMutation({
    mutationFn: (vars: { id: number | string; expiration_date: string; notes?: string }) =>
      employeeApi.renewLicense(vars.id, { expiration_date: vars.expiration_date, notes: vars.notes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['licenses'] });
      setRenewLicenseItem(null);
      setToastMessage(lang === 'vi' ? 'Gia hạn chứng chỉ hành nghề thành công!' : 'Medical license renewed successfully!');
      setTimeout(() => setToastMessage(null), 4000);
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || err.message || 'Lỗi khi gia hạn chứng chỉ';
      setToastMessage(`${t('common.error', 'Lỗi')}: ${msg}`);
    }
  });

  const handleOpenRenewModal = (lic: LicenseItem) => {
    setRenewLicenseItem(lic);
    const baseDate = lic.expiration_date && !isNaN(new Date(lic.expiration_date).getTime())
      ? new Date(lic.expiration_date)
      : new Date();
    baseDate.setFullYear(baseDate.getFullYear() + 5);
    setRenewExpiryDate(baseDate.toISOString().slice(0, 10));
    setRenewNotes('');
  };

  // Mutation: Auto-compute Department Monthly KPI
  const autoComputeKpiMutation = useMutation({
    mutationFn: ({ month, dept }: { month: string; dept: string }) =>
      kpiApi.autoComputeMonthlyKpi(month, dept === 'ALL' ? undefined : dept),
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['deptMonthlyKpis'] });
      setToastMessage(data?.message || t('directory.kpi_auto_success', 'Đã tính toán tự động KPI tháng thành công!'));
      setTimeout(() => setToastMessage(null), 5000);
    },
    onError: (err: any) => {
      setToastMessage(`${t('common.error', 'Lỗi')}: ${err.response?.data?.message || err.message}`);
    }
  });

  // Mutation: Save Department KPI Evaluation
  const saveKpiEvaluationMutation = useMutation({
    mutationFn: (payload: any) => kpiApi.saveKpiEvaluation(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deptMonthlyKpis'] });
      setShowKpiEvalModal(false);
      setToastMessage(t('directory.kpi_eval_success', 'Đã lưu đánh giá và xếp loại KPI cho cán bộ thành công!'));
      setTimeout(() => setToastMessage(null), 5000);
    },
    onError: (err: any) => {
      setToastMessage(`${t('common.error', 'Lỗi')}: ${err.response?.data?.message || err.message}`);
    }
  });

  // Map server employees
  const employees: EmployeeItem[] = (serverEmployees && serverEmployees.length > 0)
    ? serverEmployees.map((e: any) => ({
        id: e.id,
        employee_code: e.employee_code,
        first_name: e.first_name,
        last_name: e.last_name,
        email: e.email,
        phone: e.phone || '',
        avatar_url: e.avatar_url || null,
        clinical_title_prefix: e.clinical_title_prefix || getClinicalTitlePrefix(e.role, e.highest_degree_level, undefined, lang),
        highest_degree_level: e.highest_degree_level || null,
        department_code: e.department_code,
        department_id: e.department_id,
        department_name: e.department_name || (e.department_code ? `${t('directory.department', 'Khoa')} ${e.department_code}` : `${t('directory.department', 'Khoa')} #${e.department_id}`),
        role: e.role,
        specialty: e.specialty,
        hire_date: e.hire_date ? e.hire_date.slice(0, 10) : '2026-01-01',
        status: e.status
      }))
    : [];

  // Map server licenses from MySQL
  const licenses: LicenseItem[] = (serverLicenses && serverLicenses.length > 0)
    ? serverLicenses.map((l: any) => ({
        id: l.id,
        employee_id: l.employee_id,
        staff_code: l.staff_code,
        staff_name: l.staff_name,
        department_name: l.department_name || t('directory.default_clinical_dept', 'Khoa Lâm Sàng'),
        license_type: l.license_type,
        license_number: l.license_number,
        issuing_authority: l.issuing_authority || t('directory.default_authority', 'Bộ Y tế Việt Nam'),
        issue_date: l.issue_date ? l.issue_date.slice(0, 10) : '2026-01-01',
        expiration_date: l.expiration_date ? l.expiration_date.slice(0, 10) : '',
        days_until_expiry: l.expiration_date
          ? Math.ceil((new Date(l.expiration_date).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
          : -999,
        verification_status: l.verification_status || 'VERIFIED',
        document_url: l.document_url
      }))
    : [];

  const normalizeDegreeCode = (deg?: string | null): string => {
    const raw = String(deg || '').trim().toUpperCase();
    if (!raw) return 'OTHER';
    if (raw.includes('PROF') && !raw.includes('ASSOC') && !raw.includes('PGS')) return 'GS';
    if (raw === 'GS' || raw.includes('GIAO SU') || raw.includes('GIÁO SƯ')) return 'GS';
    if (raw === 'PGS' || raw.includes('ASSOC') || raw.includes('PHÓ GIÁO SƯ')) return 'PGS';
    if (raw.includes('CKII') || raw.includes('CK2') || raw.includes('CK II') || raw.includes('CK 2')) return 'BSCKII';
    if (raw.includes('CKI') || raw.includes('CK1') || raw.includes('CK I') || raw.includes('CK 1')) return 'BSCKI';
    if (raw === 'PHD' || raw === 'TS' || raw.includes('TIẾN SĨ') || raw.includes('DOCTORATE')) return 'TS';
    if (raw === 'MASTER' || raw === 'THS' || raw.includes('THẠC SĨ')) return 'ThS';
    if (raw === 'BACHELOR' || raw === 'CN' || raw === 'ĐH' || raw.includes('CỬ NHÂN') || raw.includes('ĐẠI HỌC')) return 'BACHELOR';
    if (raw === 'COLLEGE' || raw === 'CĐ' || raw.includes('CAO ĐẲNG') || raw.includes('TRUNG CẤP')) return 'COLLEGE';
    return raw;
  };

  const getDegreeRank = (deg?: string | null): number => {
    const code = normalizeDegreeCode(deg);
    const ranks: Record<string, number> = {
      GS: 8,
      PGS: 7,
      TS: 6,
      BSCKII: 5,
      ThS: 4,
      BSCKI: 3,
      BACHELOR: 2,
      COLLEGE: 1,
      OTHER: 0
    };
    return ranks[code] ?? 0;
  };

  const filteredEmployees = employees.filter((e) => {
    const matchesDept =
      selectedDept === 'ALL' ||
      e.department_code === selectedDept ||
      (e.department_name && e.department_name.toLowerCase().includes(selectedDept.toLowerCase()));
    const matchesRole = selectedRole === 'ALL' || e.role === selectedRole;
    const matchesDegree = selectedDegree === 'ALL' || normalizeDegreeCode(e.highest_degree_level) === selectedDegree;
    const fullName = `${e.first_name} ${e.last_name}`.toLowerCase();
    const matchesSearch =
      fullName.includes(searchQuery.toLowerCase()) ||
      e.employee_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (e.specialty && e.specialty.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesDept && matchesRole && matchesDegree && matchesSearch;
  });

  const filteredLicenses = licenses.filter((l) => {
    return (
      l.staff_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.license_type.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.license_number.toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  const employeesTable = useTableControls(filteredEmployees, {
    initialPageSize: 100,
    accessors: {
      name: (e) => `${e.last_name || ''} ${e.first_name || ''}`.trim(),
      department: (e) => e.department_name || e.department_code || '',
      role: (e) => e.role || '',
      degree: (e) => getDegreeRank(e.highest_degree_level),
      email: (e) => e.email || '',
      hire_date: (e) => e.hire_date || '',
      status: (e) => e.status || ''
    }
  });

  const licensesTable = useTableControls(filteredLicenses, {
    initialSortKey: 'days_until_expiry',
    initialSortDir: 'asc',
    initialPageSize: 100,
    accessors: {
      staff: (l) => l.staff_name || l.staff_code || '',
      license_type: (l) => l.license_type || '',
      license_number: (l) => l.license_number || '',
      issuing_authority: (l) => l.issuing_authority || '',
      expiration_date: (l) => l.expiration_date || '',
      days_until_expiry: (l) => Number(l.days_until_expiry ?? 0),
      status: (l) => l.verification_status || ''
    }
  });

  const kpisTable = useTableControls(deptMonthlyKpis, {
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

  const handleAddEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    createEmployeeMutation.mutate({
      employee_code: newCode,
      first_name: newFirstName,
      last_name: newLastName,
      email: newEmail,
      phone: newPhone,
      department_code: newDept,
      role: newRole,
      specialty: newSpecialty
    });
  };

  const handleAddLicense = (e: React.FormEvent) => {
    e.preventDefault();
    createLicenseMutation.mutate({
      staff_code: licStaff,
      license_type: licType,
      license_number: licNumber || `CCHN-${Date.now().toString().slice(-5)}-VN`,
      issuing_authority: licAuthority,
      expiration_date: licExpiry,
      verification_status: 'VERIFIED'
    });
  };

  const getRoleBadge = (role: EmployeeItem['role']) => {
    switch (role) {
      case 'DEPARTMENT_HEAD':
        return <span className="wd-badge-blue">{t('directory.role_dept_head', 'Trưởng Khoa')}</span>;
      case 'DOCTOR':
        return <span className="wd-badge-neutral">{t('directory.role_doctor', 'Bác Sĩ')}</span>;
      case 'NURSE':
        return <span className="wd-badge-success">{t('directory.role_nurse', 'Điều Dưỡng')}</span>;
      case 'HR_MANAGER':
        return <span className="wd-badge-neutral">{t('directory.role_hr_manager', 'Quản Trị HR')}</span>;
      case 'HEAD_OF_HR':
        return <span className="wd-badge-neutral">{t('directory.role_head_of_hr', 'Trưởng Phòng TCCB')}</span>;
      case 'HR_STAFF':
        return <span className="wd-badge-neutral">{t('directory.role_hr_staff', 'Chuyên Viên TCCB')}</span>;
      case 'ACCOUNTANT':
        return <span className="wd-badge-blue">{t('directory.role_accountant', 'Kế Toán TCKT')}</span>;
      case 'HOSPITAL_DIRECTOR':
        return <span className="wd-badge-blue">{t('directory.role_director', 'Giám Đốc Viện')}</span>;
      case 'VICE_DIRECTOR':
        return <span className="wd-badge-blue">{t('directory.role_vice_director', 'Phó Giám Đốc')}</span>;
      case 'CHIEF_NURSE':
        return <span className="wd-badge-success">{t('directory.role_chief_nurse', 'Điều Dưỡng Trưởng')}</span>;
      default:
        return <span className="wd-badge-neutral">{role}</span>;
    }
  };

  return (
    <Container fluid className="px-0">
      {/* Header Banner */}
      <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="wd-page-title">{t('directory.title', 'Danh Bạ Cán Bộ Y Tế')}</h1>
          <p className="wd-page-subtitle">
            {t('directory.subtitle', 'Tra cứu thông tin liên lạc, chứng chỉ hành nghề và phân khoa')}
          </p>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <ReportExportToolbar
            compact
            csvOnly
            filename={activeTab === 'licenses' ? 'danh_sach_cchn' : 'danh_ba_can_bo_y_te'}
            title={activeTab === 'licenses' ? 'Danh Sách Chứng Chỉ Hành Nghề' : 'Danh Bạ Cán Bộ Y Tế'}
            columns={
              (activeTab === 'licenses'
                ? [
                    { key: 'employee_code', label: 'Mã NV' },
                    { key: 'staff_name', label: 'Họ tên' },
                    { key: 'license_number', label: 'Số CCHN' },
                    { key: 'license_type', label: 'Loại chứng chỉ' },
                    { key: 'issuing_authority', label: 'Cơ quan cấp', formatter: (v: any) => v || '-' },
                    { key: 'scope_of_practice', label: 'Phạm vi chuyên môn', formatter: (v: any) => v || '-' },
                    { key: 'issue_date', label: 'Ngày cấp', formatter: (v: any) => v || '-' },
                    { key: 'expiration_date', label: 'Ngày hết hạn', formatter: (v: any) => v || '-' },
                    { key: 'status', label: 'Trạng thái' }
                  ]
                : [
                    { key: 'employee_code', label: 'Mã NV' },
                    { key: 'academic_degree', label: 'Học vị', formatter: (v: any) => v || '-' },
                    { key: 'last_name', label: 'Họ đệm' },
                    { key: 'first_name', label: 'Tên' },
                    { key: 'department_code', label: 'Khoa' },
                    { key: 'role', label: 'Chức danh' },
                    { key: 'specialty', label: 'Chuyên khoa', formatter: (v: any) => v || '-' },
                    { key: 'hire_date', label: 'Ngày vào làm', formatter: (v: any) => v || '-' },
                    { key: 'email', label: 'Email' },
                    { key: 'phone', label: 'SĐT' },
                    { key: 'status', label: 'Trạng thái' }
                  ]) as any
            }
            rows={(activeTab === 'licenses' ? filteredLicenses : filteredEmployees) as Record<string, any>[]}
          />
          {activeTab === 'staff' ? (
            <button
              type="button"
              className="wd-pill-btn-primary"
              onClick={() => setShowAddEmpModal(true)}
            >
              <Plus size={15} />
              <span>{t('directory.btn_onboard', 'Tiếp Nhận Cán Bộ Y Tế')}</span>
            </button>
          ) : activeTab === 'licenses' ? (
            <button
              type="button"
              className="wd-pill-btn-primary"
              onClick={() => setShowAddLicenseModal(true)}
            >
              <Award size={15} />
              <span>{t('directory.btn_register_license', 'Đăng Ký Chứng Chỉ Y Tế')}</span>
            </button>
          ) : null}
        </div>
      </div>

      {toastMessage && (
        <Alert
          variant={toastMessage.startsWith(t('common.error', 'Lỗi')) || toastMessage.toLowerCase().startsWith('error') ? 'danger' : 'success'}
          dismissible
          onClose={() => setToastMessage(null)}
          className="d-flex align-items-center gap-2 py-2.5 mb-4 small rounded-2"
        >
          <CheckCircle2 size={16} />
          <span>{toastMessage}</span>
        </Alert>
      )}

      {/* Navigation Tabs */}
      <div className="wd-tabs">
        <button
          type="button"
          className={`wd-tab-btn ${activeTab === 'staff' ? 'active' : ''}`}
          onClick={() => setActiveTab('staff')}
        >
          <span>{t('directory.tab_colleagues', 'Danh Bạ Đồng Nghiệp')} ({employees.length})</span>
        </button>
        <button
          type="button"
          className={`wd-tab-btn ${activeTab === 'licenses' ? 'active' : ''}`}
          onClick={() => setActiveTab('licenses')}
        >
          <span>{t('directory.tab_compliance', 'Chứng Chỉ Hành Nghề & Giám Sát Tuân Thủ')} ({licenses.length})</span>
        </button>
        {canEvaluateKpi && (
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'kpi' ? 'active' : ''}`}
            onClick={() => setActiveTab('kpi')}
          >
            <span>{t('directory.tab_dept_kpi', 'Đánh Giá KPI Khoa')} ({deptMonthlyKpis.length})</span>
          </button>
        )}
      </div>

      {/* Filter Row (For staff and licenses tabs) */}
      {(activeTab === 'staff' || activeTab === 'licenses') && (
        <div className="wd-card mb-4 p-3.5">
          <Row className="g-3 align-items-center">
            <Col xs={12} md={activeTab === 'staff' ? 5 : 8}>
              <div className="position-relative">
                <Search size={15} aria-hidden="true" className="position-absolute text-muted" style={{ left: '12px', top: '11px' }} />
                <input
                  type="text"
                  placeholder={
                    activeTab === 'staff'
                      ? t('directory.search_staff_placeholder', 'Tìm kiếm họ tên bác sĩ, mã nhân viên, chuyên khoa lâm sàng...')
                      : t('directory.search_license_placeholder', 'Tìm theo tên bác sĩ, loại chứng chỉ hành nghề, số hiệu CCHN...')
                  }
                  aria-label={
                    activeTab === 'staff'
                      ? t('directory.search_staff_placeholder', 'Tìm kiếm họ tên bác sĩ, mã nhân viên, chuyên khoa lâm sàng...')
                      : t('directory.search_license_placeholder', 'Tìm theo tên bác sĩ, loại chứng chỉ hành nghề, số hiệu CCHN...')
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="wd-input w-100 ps-5"
                />
              </div>
            </Col>
            {activeTab === 'staff' && (
              <>
                <Col xs={6} md={3}>
                  <select
                    aria-label={t('directory.all_departments', 'Tất Cả Khoa Phòng')}
                    value={selectedDept}
                    onChange={(e) => setSelectedDept(e.target.value)}
                    className="wd-select w-100"
                  >
                    <option value="ALL">{t('directory.all_departments', 'Tất Cả Khoa Phòng')}</option>
                    {serverDepartments.map((dept) => (
                      <option key={dept.department_code} value={dept.department_code}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </Col>
                <Col xs={6} md={2}>
                  <select
                    aria-label={t('directory.all_roles', 'Tất Cả Chức Danh')}
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value)}
                    className="wd-select w-100"
                  >
                    <option value="ALL">{t('directory.all_roles', 'Tất Cả Chức Danh')}</option>
                    <option value="DEPARTMENT_HEAD">{t('directory.role_dept_head', 'Trưởng Khoa')}</option>
                    <option value="DOCTOR">{t('directory.doctor_attending', 'Bác Sĩ Điều Trị')}</option>
                    <option value="NURSE">{t('directory.role_nurse', 'Điều Dưỡng')}</option>
                  </select>
                </Col>
                <Col xs={6} md={2}>
                  <select
                    aria-label={lang === 'vi' ? 'Lọc theo học vị' : 'Filter by degree'}
                    value={selectedDegree}
                    onChange={(e) => setSelectedDegree(e.target.value)}
                    className="wd-select w-100"
                  >
                    <option value="ALL">{lang === 'vi' ? 'Tất Cả Học Vị' : 'All Degrees'}</option>
                    <option value="GS">GS</option>
                    <option value="PGS">PGS</option>
                    <option value="TS">TS (Tiến sĩ)</option>
                    <option value="BSCKII">BSCKII</option>
                    <option value="ThS">ThS (Thạc sĩ)</option>
                    <option value="BSCKI">BSCKI</option>
                    <option value="BACHELOR">{lang === 'vi' ? 'Đại học / Cử nhân' : 'Bachelor'}</option>
                    <option value="COLLEGE">{lang === 'vi' ? 'Cao đẳng / Trung cấp' : 'College'}</option>
                  </select>
                </Col>
                <Col xs={12} md={12} className="text-md-end pt-0">
                  <ButtonGroup size="sm">
                    <button
                      type="button"
                      aria-label={t('directory.view_grid', 'Xem dạng lưới')}
                      className={`btn btn-sm ${viewFormat === 'grid' ? 'btn-primary text-white' : 'btn-outline-secondary'}`}
                      onClick={() => setViewFormat('grid')}
                    >
                      <LayoutGrid size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('directory.view_table', 'Xem dạng bảng')}
                      className={`btn btn-sm ${viewFormat === 'table' ? 'btn-primary text-white' : 'btn-outline-secondary'}`}
                      onClick={() => setViewFormat('table')}
                    >
                      <List size={14} aria-hidden="true" />
                    </button>
                  </ButtonGroup>
                </Col>
              </>
            )}
          </Row>
        </div>
      )}

      {/* Tab 1: Staff Directory View */}
      {activeTab === 'staff' && (
        <>
          {viewFormat === 'grid' ? (
            <>
            <Row className="g-3">
              {isEmployeesLoading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <Col xs={12} sm={6} lg={4} key={idx}>
                    <TheoryOfNextLoader variant="card" />
                  </Col>
                ))
              ) : employeesTable.pagedRows.length === 0 ? (
                <Col xs={12}>
                  <div className="wd-card text-center py-5 text-muted">
                    {t('directory.no_records', 'Không tìm thấy cán bộ y tế nào phù hợp với bộ lọc.')}
                  </div>
                </Col>
              ) : (
                employeesTable.pagedRows.map((emp) => (
                  <Col xs={12} sm={6} lg={4} key={emp.id}>
                  <div className="wd-card h-100 p-4 d-flex flex-column justify-content-between">
                    <div>
                      <div className="d-flex align-items-start justify-content-between mb-3">
                        {renderStaffAvatar(emp, 42, 14)}
                        <div className="d-flex align-items-center gap-2">
                          {getRoleBadge(emp.role)}
                          <span className={emp.status === 'ACTIVE' ? 'wd-badge-success' : 'wd-badge-warning'}>
                            {emp.status === 'ACTIVE' ? t('directory.status_active', 'Đang Công Tác') : emp.status}
                          </span>
                        </div>
                      </div>

                      <div className="fw-bold text-dark mb-1" style={{ fontSize: '15.5px' }}>
                        {renderClinicalFullName(emp)}
                      </div>
                      <div className="font-mono text-muted mb-2.5" style={{ fontSize: '11px' }}>
                        {emp.employee_code}
                      </div>

                      <div className="text-secondary small mb-2 d-flex align-items-center gap-2" style={{ fontSize: '12.5px' }}>
                        <Building2 size={14} className="text-muted flex-shrink-0" />
                        <span>{emp.department_name}</span>
                      </div>

                      {emp.specialty && (
                        <div className="mb-3.5">
                          <span className="wd-badge-neutral" style={{ fontSize: '11.5px', padding: '3px 10px' }}>
                            {emp.specialty}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="border-top pt-3 mt-3" style={{ borderColor: 'var(--wd-border-light)' }}>
                      <div className="text-muted small mb-1.5 d-flex align-items-center gap-2" style={{ fontSize: '11.5px' }}>
                        <Mail size={13} className="text-muted flex-shrink-0" />
                        <span>{emp.email}</span>
                      </div>
                      <div className="text-muted small mb-3 d-flex align-items-center justify-content-between" style={{ fontSize: '11.5px' }}>
                        <span className="d-flex align-items-center gap-2">
                          <Phone size={13} className="text-muted flex-shrink-0" />
                          <span>{emp.phone}</span>
                        </span>
                        <span className="font-mono text-muted">{t('directory.hire_date_prefix', 'Nhận việc:')} {emp.hire_date}</span>
                      </div>

                      <button
                        type="button"
                        className="wd-pill-btn-outline w-100 py-2 justify-content-center mt-2"
                        onClick={() => setSelectedProfile(emp)}
                      >
                        {t('directory.view_profile_btn', 'Xem Hồ Sơ Chi Tiết')}
                      </button>
                    </div>
                  </div>
                </Col>
              ))
            )}
          </Row>
            <div className="wd-card mt-3 overflow-hidden">
              <TablePaginationBar
                page={employeesTable.page}
                totalPages={employeesTable.totalPages}
                totalItems={employeesTable.totalItems}
                startIdx={employeesTable.startIdx}
                endIdx={employeesTable.endIdx}
                pageSize={employeesTable.pageSize}
                onPageChange={employeesTable.setPage}
                onPageSizeChange={employeesTable.setPageSize}
              />
            </div>
          </>
          ) : (
            <div className="wd-card">
              <div className="table-responsive">
                <table className="wd-table">
                  <thead>
                    <tr>
                      <SortableTh label={t('directory.th_staff', 'CÁN BỘ Y TẾ')} sortKey="name" activeSortKey={employeesTable.sortKey} sortDir={employeesTable.sortDir} onSort={employeesTable.toggleSort} />
                      <SortableTh label={t('directory.th_department', 'KHOA PHÒNG')} sortKey="department" activeSortKey={employeesTable.sortKey} sortDir={employeesTable.sortDir} onSort={employeesTable.toggleSort} />
                      <SortableTh label={t('directory.th_role_specialty', 'CHỨC DANH & CHUYÊN MÔN')} sortKey="role" activeSortKey={employeesTable.sortKey} sortDir={employeesTable.sortDir} onSort={employeesTable.toggleSort} />
                      <SortableTh label={lang === 'vi' ? 'HỌC VỊ' : 'DEGREE'} sortKey="degree" activeSortKey={employeesTable.sortKey} sortDir={employeesTable.sortDir} onSort={employeesTable.toggleSort} />
                      <SortableTh label={t('directory.th_contact', 'LIÊN HỆ')} sortKey="email" activeSortKey={employeesTable.sortKey} sortDir={employeesTable.sortDir} onSort={employeesTable.toggleSort} />
                      <SortableTh label={t('directory.th_hire_date', 'NGÀY TIẾP NHẬN')} sortKey="hire_date" activeSortKey={employeesTable.sortKey} sortDir={employeesTable.sortDir} onSort={employeesTable.toggleSort} />
                      <SortableTh label={t('directory.th_status', 'TRẠNG THÁI')} sortKey="status" activeSortKey={employeesTable.sortKey} sortDir={employeesTable.sortDir} onSort={employeesTable.toggleSort} />
                      <th className="text-end">{t('directory.th_actions', 'THAO TÁC')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isEmployeesLoading ? (
                      <TheoryOfNextLoader isTableBody columns={8} rows={5} />
                    ) : employeesTable.pagedRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="text-center py-5 text-muted">
                          {t('directory.no_records', 'Không tìm thấy cán bộ y tế nào phù hợp với bộ lọc.')}
                        </td>
                      </tr>
                    ) : (
                      employeesTable.pagedRows.map((e) => (
                      <tr key={e.id}>
                        <td>
                          <div className="d-flex align-items-center gap-2">
                            {renderStaffAvatar(e, 34, 12)}
                            <div>
                              <div className="fw-semibold text-dark">
                                {renderClinicalFullName(e)}
                              </div>
                              <span className="font-mono text-muted" style={{ fontSize: '11px' }}>{e.employee_code}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="text-dark" style={{ fontSize: '12px' }}>{e.department_name}</span>
                        </td>
                        <td>
                          <div>{getRoleBadge(e.role)}</div>
                          <small className="text-muted">{e.specialty || t('directory.default_specialty', 'Đa khoa lâm sàng')}</small>
                        </td>
                        <td>
                          <span className="wd-badge-neutral" style={{ fontSize: '11px' }}>
                            {e.highest_degree_level || (lang === 'vi' ? 'Chưa cập nhật' : 'N/A')}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontSize: '12px' }}>{e.email}</div>
                          <small className="text-muted">{e.phone}</small>
                        </td>
                        <td>
                          <small className="text-secondary font-mono">{e.hire_date}</small>
                        </td>
                        <td>
                          <span className={e.status === 'ACTIVE' ? 'wd-badge-success' : 'wd-badge-warning'}>
                            {e.status === 'ACTIVE' ? t('directory.status_active', 'Đang Công Tác') : e.status}
                          </span>
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="wd-pill-btn-outline"
                            onClick={() => setSelectedProfile(e)}
                          >
                            {t('directory.profile_short_btn', 'Hồ Sơ')}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                </table>
              </div>
              <TablePaginationBar
                page={employeesTable.page}
                totalPages={employeesTable.totalPages}
                totalItems={employeesTable.totalItems}
                startIdx={employeesTable.startIdx}
                endIdx={employeesTable.endIdx}
                pageSize={employeesTable.pageSize}
                onPageChange={employeesTable.setPage}
                onPageSizeChange={employeesTable.setPageSize}
              />
            </div>
          )}
        </>
      )}

      {/* Tab 2: Medical Licenses & Compliance View */}
      {activeTab === 'licenses' && (
        <div>
          {/* Licenses KPI banner */}
          <Row className="g-3 mb-4">
            <Col xs={12} sm={6} lg={3}>
              <div className="wd-card mb-0 p-4">
                <div className="text-muted fw-semibold" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                  {t('directory.kpi_total_licenses', 'Tổng Chứng Chỉ Giám Sát')}
                </div>
                <div className="fw-bold text-dark my-2 font-mono" style={{ fontSize: '24px' }}>
                  {licenses.length}
                </div>
                <div className="text-muted" style={{ fontSize: '12px' }}>
                  {t('directory.kpi_total_sub', 'Bác sĩ, dược sĩ & điều dưỡng')}
                </div>
              </div>
            </Col>
            <Col xs={12} sm={6} lg={3}>
              <div className="wd-card mb-0 p-4">
                <div className="text-muted fw-semibold" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                  {t('directory.kpi_valid', 'Hiệu Lực Pháp Lý Hợp Lệ')}
                </div>
                <div className="fw-bold my-2 font-mono" style={{ fontSize: '24px', color: 'var(--wd-green)' }}>
                  {licenses.filter((l) => l.verification_status === 'VERIFIED').length}
                </div>
                <div className="text-muted" style={{ fontSize: '12px' }}>
                  {t('directory.kpi_valid_sub', 'Đã xác thực với Bộ Y tế')}
                </div>
              </div>
            </Col>
            <Col xs={12} sm={6} lg={3}>
              <div className="wd-card mb-0 p-4">
                <div className="text-muted fw-semibold" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                  {t('directory.kpi_expiring', 'Hết Hạn Trong < 60 Ngày')}
                </div>
                <div className="fw-bold my-2 font-mono" style={{ fontSize: '24px', color: 'var(--wd-amber)' }}>
                  {licenses.filter((l) => l.days_until_expiry > 0 && l.days_until_expiry <= 60).length}
                </div>
                <div className="text-muted" style={{ fontSize: '12px' }}>
                  {t('directory.kpi_expiring_sub', 'Cần liên hệ gia hạn kịp thời')}
                </div>
              </div>
            </Col>
            <Col xs={12} sm={6} lg={3}>
              <div className="wd-card mb-0 p-4">
                <div className="text-muted fw-semibold" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                  {t('directory.kpi_expired', 'Hết Hiệu Lực / Quá Hạn')}
                </div>
                <div className="fw-bold my-2 font-mono" style={{ fontSize: '24px', color: 'var(--wd-red)' }}>
                  {licenses.filter((l) => l.days_until_expiry <= 0).length}
                </div>
                <div className="text-muted" style={{ fontSize: '12px' }}>
                  {t('directory.kpi_expired_sub', 'Đình chỉ công tác lâm sàng')}
                </div>
              </div>
            </Col>
          </Row>

          {/* Licenses Compliance Table */}
          <div className="wd-card">
            <div className="wd-card-header">
              <span className="wd-card-title">{t('personal.practicing_license', 'Chứng Chỉ Hành Nghề Khám Chữa Bệnh')}</span>
            </div>
            <div className="table-responsive">
              <table className="wd-table">
                <thead>
                  <tr>
                    <SortableTh label={t('directory.th_clinician', 'BÁC SĨ / ĐIỀU DƯỠNG')} sortKey="staff" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                    <SortableTh label={t('directory.th_license_type', 'LOẠI CHỨNG CHỈ HÀNH NGHỀ')} sortKey="license_type" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                    <SortableTh label={t('directory.th_license_num', 'SỐ HIỆU CHỨNG CHỈ')} sortKey="license_number" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                    <SortableTh label={t('directory.th_issuing_auth', 'CƠ QUAN CẤP PHÉP')} sortKey="issuing_authority" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                    <SortableTh label={t('directory.th_expiry_date', 'NGÀY HẾT HẠN')} sortKey="expiration_date" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                    <SortableTh label={t('directory.th_expiry_monitor', 'GIÁM SÁT HẠN DÙNG')} sortKey="days_until_expiry" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                    <SortableTh label={t('directory.th_lic_status', 'TRẠNG THÁI')} sortKey="status" activeSortKey={licensesTable.sortKey} sortDir={licensesTable.sortDir} onSort={licensesTable.toggleSort} />
                    <th className="text-end">{t('common.actions', 'THAO TÁC')}</th>
                  </tr>
                </thead>
                <tbody>
                  {isLicensesLoading ? (
                    <TheoryOfNextLoader isTableBody columns={8} rows={5} />
                  ) : licensesTable.pagedRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-5 text-muted">
                        {t('directory.no_licenses', 'Chưa có dữ liệu chứng chỉ hành nghề nào trong danh sách.')}
                      </td>
                    </tr>
                  ) : (
                    licensesTable.pagedRows.map((lic) => (
                    <tr key={lic.id}>
                      <td>
                        <div className="fw-semibold text-dark">{lic.staff_name}</div>
                        <div className="text-muted" style={{ fontSize: '11px' }}>
                          <span className="font-mono">{lic.staff_code}</span> | {lic.department_name}
                        </div>
                      </td>
                      <td>
                        <span className="fw-medium text-dark">{lic.license_type}</span>
                      </td>
                      <td>
                        <span className="font-mono fw-semibold" style={{ color: 'var(--wd-blue)' }}>{lic.license_number}</span>
                      </td>
                      <td>
                        <span className="text-secondary">{lic.issuing_authority}</span>
                      </td>
                      <td>
                        <span className="font-mono text-dark">
                          {lic.expiration_date || (
                            <span className="text-danger fw-semibold">{lang === 'vi' ? 'Chưa có hạn' : 'No Expiry'}</span>
                          )}
                        </span>
                      </td>
                      <td>
                        {!lic.expiration_date || lic.days_until_expiry === -999 ? (
                          <span className="wd-badge-urgent">
                            <AlertTriangle size={11} />
                            {lang === 'vi' ? 'Chưa có hạn - Cần gia hạn' : 'No expiry date'}
                          </span>
                        ) : lic.days_until_expiry <= 0 ? (
                          <span className="wd-badge-urgent">
                            <AlertTriangle size={11} />
                            {t('directory.status_expired_prefix', 'Hết hạn')} ({Math.abs(lic.days_until_expiry)} {t('directory.days_ago', 'ngày trước')})
                          </span>
                        ) : lic.days_until_expiry <= 60 ? (
                          <span className="wd-badge-warning">
                            <Clock size={11} />
                            {t('directory.remaining_prefix', 'Còn')} {lic.days_until_expiry} {t('directory.days', 'ngày')}
                          </span>
                        ) : (
                          <span className="wd-badge-success">
                            <CheckCircle2 size={11} />
                            {t('directory.valid_prefix', 'Hợp lệ')} ({lic.days_until_expiry} {t('directory.days', 'ngày')})
                          </span>
                        )}
                      </td>
                      <td>
                        <span className={lic.verification_status === 'VERIFIED' ? 'wd-badge-success' : 'wd-badge-warning'}>
                          {lic.verification_status === 'VERIFIED' ? t('directory.status_verified', 'Đã Xác Thực') : t('directory.status_pending_verify', 'Chờ Đối Chiếu')}
                        </span>
                      </td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="wd-pill-btn-outline d-inline-flex align-items-center gap-1 py-1 px-2.5"
                          onClick={() => handleOpenRenewModal(lic)}
                          title={lang === 'vi' ? 'Gia hạn chứng chỉ hành nghề' : 'Renew License'}
                        >
                          <RefreshCw size={11} />
                          <span>{lang === 'vi' ? 'Gia Hạn' : 'Renew'}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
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
        </div>
      )}

      {/* Tab 3: Department KPI Evaluation */}
      {activeTab === 'kpi' && canEvaluateKpi && (
        <div className="wd-card p-3.5 mb-4">
          <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
            <div>
              <h2 className="h5 fw-bold mb-1 text-dark">{t('directory.tab_dept_kpi', 'Đánh Giá & Xếp Loại KPI Khoa Hàng Tháng')}</h2>
              <p className="text-muted small mb-0">
                {t('directory.kpi_desc_full')}
              </p>
            </div>
            <div className="d-flex align-items-center flex-wrap gap-2">
              <input
                type="month"
                className="form-control form-control-sm font-mono"
                style={{ width: '160px' }}
                value={kpiMonthFilter}
                onChange={(e) => setKpiMonthFilter(e.target.value)}
              />
              {isDeptLeader ? (
                <span className="badge bg-primary-subtle text-primary border border-primary px-2.5 py-1.5 fw-medium small">
                  {t('directory.kpi_dept_prefix')} {serverDepartments.find(d => d.department_code === kpiDeptFilter)?.name || kpiDeptFilter}
                </span>
              ) : (
                <select
                  aria-label={t('directory.kpi_dept_aria')}
                  className="form-select form-select-sm"
                  style={{ width: '180px' }}
                  value={kpiDeptFilter}
                  onChange={(e) => setKpiDeptFilter(e.target.value)}
                >
                  <option value="ALL">{t('directory.kpi_all_depts')}</option>
                  {serverDepartments.map((d) => (
                    <option key={d.department_code} value={d.department_code}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="btn btn-sm btn-outline-primary d-flex align-items-center gap-1.5"
                disabled={autoComputeKpiMutation.isPending}
                onClick={() => autoComputeKpiMutation.mutate({ month: kpiMonthFilter, dept: kpiDeptFilter })}
              >
                <RefreshCw size={13} className={autoComputeKpiMutation.isPending ? 'spin' : ''} />
                <span>{autoComputeKpiMutation.isPending ? t('common.loading', 'Đang tính toán...') : t('directory.kpi_auto_btn', 'Tính Toán Tự Động KPI')}</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary d-flex align-items-center gap-1.5"
                onClick={() => {
                  setSelectedKpiRecord(null);
                  const candidateEmployees = isDeptLeader
                    ? employees.filter(e => e.department_code === (user?.department_code || 'DEP-HSTC'))
                    : employees;
                  setManualKpiStaffId(candidateEmployees[0]?.employee_code || (employees[0]?.employee_code || ''));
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
                <span>{t('directory.kpi_manual_btn', 'Đánh Giá Thủ Công')}</span>
              </button>
            </div>
          </div>

          <div className="table-responsive">
            <table className="wd-table w-100">
              <thead>
                <tr>
                  <SortableTh label={t('directory.th_staff', 'CÁN BỘ Y TẾ')} sortKey="staff" activeSortKey={kpisTable.sortKey} sortDir={kpisTable.sortDir} onSort={kpisTable.toggleSort} />
                  <SortableTh label={t('directory.kpi_col_workload')} sortKey="shifts" activeSortKey={kpisTable.sortKey} sortDir={kpisTable.sortDir} onSort={kpisTable.toggleSort} />
                  <SortableTh label={t('directory.kpi_col_discipline')} sortKey="ontime" activeSortKey={kpisTable.sortKey} sortDir={kpisTable.sortDir} onSort={kpisTable.toggleSort} />
                  <SortableTh label={t('directory.kpi_col_handover')} sortKey="handover" activeSortKey={kpisTable.sortKey} sortDir={kpisTable.sortDir} onSort={kpisTable.toggleSort} />
                  <th>{t('directory.kpi_col_6criteria')}</th>
                  <SortableTh label={t('directory.kpi_grade_col', 'TỔNG ĐIỂM & XẾP LOẠI')} sortKey="final_score" activeSortKey={kpisTable.sortKey} sortDir={kpisTable.sortDir} onSort={kpisTable.toggleSort} />
                  <th className="text-end">{t('common.actions', 'THAO TÁC')}</th>
                </tr>
              </thead>
              <tbody>
                {isKpiLoading ? (
                  <TheoryOfNextLoader isTableBody columns={7} rows={4} />
                ) : kpisTable.pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-4 text-muted">
                      {t('directory.kpi_empty_prefix')} {kpiMonthFilter}{t('directory.kpi_empty_suffix')}
                    </td>
                  </tr>
                ) : (
                  kpisTable.pagedRows.map((kpi) => {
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
                          <div className="fw-semibold text-dark">{displayName}</div>
                          <div className="text-muted small">{kpi.staff_id} | {kpi.department_name}</div>
                        </td>
                        <td>
                          <div className="fw-bold font-mono text-dark">{shiftsCount} {t('directory.kpi_shifts_unit')}</div>
                          <div className="text-muted small">{hoursCount} {t('directory.kpi_hours_unit')}</div>
                        </td>
                        <td>
                          <div className="font-mono">{onTimeRate}{t('directory.kpi_ontime_suffix')}</div>
                          {onTimeRate < 90 && (
                            <div className="text-warning small">{t('directory.kpi_late_flag')}</div>
                          )}
                        </td>
                        <td>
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
                              {kpi.incident_cause === 'INDIVIDUAL_ERROR' ? `${t('directory.kpi_err_individual')}${kpi.incident_penalty_points || 0}${lang === 'en' ? ' pts)' : 'đ)'}` :
                               kpi.incident_cause === 'SYSTEM_PROCESS' ? t('directory.kpi_err_system') :
                               kpi.incident_cause === 'FACILITY_EQUIPMENT' ? t('directory.kpi_err_equip') : t('directory.kpi_err_nearmiss')}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="h6 fw-bold font-mono mb-1 text-dark">{finalScore} / 100</div>
                          {getGradeBadge(cleanGrade)}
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
                            <span>{t('directory.kpi_score_action', 'Chấm Điểm')}</span>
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
            page={kpisTable.page}
            totalPages={kpisTable.totalPages}
            totalItems={kpisTable.totalItems}
            startIdx={kpisTable.startIdx}
            endIdx={kpisTable.endIdx}
            pageSize={kpisTable.pageSize}
            onPageChange={kpisTable.setPage}
            onPageSizeChange={kpisTable.setPageSize}
          />
        </div>
      )}

      {/* Staff Profile Modal */}
      {selectedProfile && (
        <Modal show={true} onHide={() => setSelectedProfile(null)} size="lg" centered>
          <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
            <Modal.Title className="fw-bold fs-6 text-dark">
              {t('directory.modal_profile_title', 'Hồ Sơ Cán Bộ Y Tế')}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <div className="d-flex align-items-center gap-3 mb-4 pb-3 border-bottom" style={{ borderColor: 'var(--wd-border-light)' }}>
              {renderStaffAvatar(selectedProfile, 52, 18)}
              <div>
                <h5 className="fw-bold text-dark mb-0.5">
                  {renderClinicalFullName(selectedProfile)}
                </h5>
                <div className="text-muted" style={{ fontSize: '12px' }}>
                  <span className="font-mono">{selectedProfile.employee_code}</span> | {selectedProfile.role} | {selectedProfile.department_name}
                </div>
              </div>
            </div>

            <Row className="g-3 mb-3">
              <Col xs={6}>
                <div className="text-muted text-uppercase fw-semibold" style={{ fontSize: '10px' }}>{t('directory.lbl_internal_mail', 'Hòm Thư Nội Bộ')}</div>
                <div className="fw-medium text-dark">{selectedProfile.email}</div>
              </Col>
              <Col xs={6}>
                <div className="text-muted text-uppercase fw-semibold" style={{ fontSize: '10px' }}>{t('directory.lbl_shift_phone', 'Điện Thoại Trực Ca')}</div>
                <div className="fw-medium text-dark">{selectedProfile.phone}</div>
              </Col>
              <Col xs={6}>
                <div className="text-muted text-uppercase fw-semibold" style={{ fontSize: '10px' }}>{t('directory.lbl_clinical_spec', 'Chuyên Khoa Lâm Sàng')}</div>
                <div className="fw-medium text-dark">{selectedProfile.specialty || t('directory.default_general_spec', 'Khám bệnh đa khoa')}</div>
              </Col>
              <Col xs={6}>
                <div className="text-muted text-uppercase fw-semibold" style={{ fontSize: '10px' }}>{t('directory.lbl_hire_date', 'Ngày Tiếp Nhận Nhân Sự')}</div>
                <div className="fw-medium font-mono text-dark">{selectedProfile.hire_date}</div>
              </Col>
            </Row>

            <div className="p-3 rounded-2 small text-muted border" style={{ backgroundColor: '#f9fafb', borderColor: 'var(--wd-border)' }}>
              {t('directory.compliance_disclaimer', 'Nhân viên y tế được bảo trợ pháp lý bởi Bệnh viện Đa khoa Quốc tế và đăng ký hành nghề với Sở Y tế.')}
            </div>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5" style={{ borderColor: 'var(--wd-border)' }}>
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setSelectedProfile(null)}
            >
              {t('directory.btn_close', 'Đóng')}
            </button>
          </Modal.Footer>
        </Modal>
      )}

      {/* Add Employee Modal */}
      <Modal show={showAddEmpModal} onHide={() => setShowAddEmpModal(false)} centered>
        <Form onSubmit={handleAddEmployee}>
          <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
            <Modal.Title className="fw-bold fs-6 text-dark">
              {t('directory.modal_new_emp_title', 'Tiếp Nhận Nhân Viên Y Tế Mới')}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <Form.Group className="mb-3">
              <label className="wd-label">{t('directory.lbl_emp_code', 'Mã Cán Bộ Y Tế')}</label>
              <input
                required
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                className="wd-input w-100 font-mono"
              />
            </Form.Group>

            <Row className="g-3 mb-3">
              <Col xs={6}>
                <label className="wd-label">{t('directory.lbl_first_name', 'Họ & Tên Đệm')}</label>
                <input
                  required
                  placeholder={t('directory.placeholder_first_name', 'VD: Nguyễn Văn')}
                  value={newFirstName}
                  onChange={(e) => setNewFirstName(e.target.value)}
                  className="wd-input w-100"
                />
              </Col>
              <Col xs={6}>
                <label className="wd-label">{t('directory.lbl_last_name', 'Tên')}</label>
                <input
                  required
                  placeholder={t('directory.placeholder_last_name', 'VD: An')}
                  value={newLastName}
                  onChange={(e) => setNewLastName(e.target.value)}
                  className="wd-input w-100"
                />
              </Col>
            </Row>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('directory.lbl_internal_email', 'Email Nội Bộ')}</label>
              <input
                type="email"
                required
                placeholder="bacsi.an@hospital.vn"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="wd-input w-100"
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('directory.lbl_assign_dept', 'Khoa Phòng Phân Công')}</label>
              <select
                aria-label={t('directory.lbl_assign_dept', 'Khoa Phòng Phân Công')}
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                className="wd-select w-100"
              >
                {serverDepartments.map((dept) => (
                  <option key={dept.department_code} value={dept.department_code}>
                    {dept.name} ({dept.department_code})
                  </option>
                ))}
              </select>
            </Form.Group>

            <Row className="g-3 mb-3">
              <Col xs={6}>
                <label className="wd-label">{t('directory.lbl_role_title', 'Chức Vụ Chuyên Môn')}</label>
                <select
                  aria-label={t('directory.lbl_role_title', 'Chức Vụ Chuyên Môn')}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as any)}
                  className="wd-select w-100"
                >
                  <option value="DOCTOR">{t('directory.role_doctor', 'Bác Sĩ')}</option>
                  <option value="NURSE">{t('directory.role_nurse', 'Điều Dưỡng')}</option>
                  <option value="CHIEF_NURSE">{t('directory.role_chief_nurse', 'Điều Dưỡng Trưởng')}</option>
                  <option value="DEPARTMENT_HEAD">{t('directory.role_dept_head', 'Trưởng Khoa')}</option>
                  <option value="TECHNICIAN">{t('directory.role_technician', 'Kỹ Thuật Viên')}</option>
                  <option value="HR_MANAGER">{t('directory.role_hr_manager', 'Nhân Sự HR')}</option>
                  <option value="HR_STAFF">{t('directory.role_hr_staff', 'Chuyên Viên TCCB')}</option>
                  <option value="ACCOUNTANT">{t('directory.role_accountant', 'Kế Toán TCKT')}</option>
                  <option value="STAFF">{t('directory.role_staff', 'Nhân Viên Hành Chính')}</option>
                </select>
              </Col>
              <Col xs={6}>
                <label className="wd-label">{t('directory.lbl_specific_spec', 'Chuyên Khoa Cụ Thể')}</label>
                <input
                  aria-label={t('directory.lbl_specific_spec', 'Chuyên Khoa Cụ Thể')}
                  placeholder={t('directory.placeholder_spec', 'VD: Hồi Sức Cấp Cứu')}
                  value={newSpecialty}
                  onChange={(e) => setNewSpecialty(e.target.value)}
                  className="wd-input w-100"
                />
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5" style={{ borderColor: 'var(--wd-border)' }}>
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setShowAddEmpModal(false)}
            >
              {t('directory.btn_cancel', 'Hủy')}
            </button>
            <button
              type="submit"
              disabled={createEmployeeMutation.isPending}
              className="wd-pill-btn-primary"
            >
              {createEmployeeMutation.isPending ? t('directory.btn_saving', 'Đang lưu...') : t('directory.btn_save_emp', 'Lưu Hồ Sơ Nhân Viên')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* Add License Modal */}
      <Modal show={showAddLicenseModal} onHide={() => setShowAddLicenseModal(false)} centered>
        <Form onSubmit={handleAddLicense}>
          <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
            <Modal.Title className="fw-bold fs-6 text-dark">
              {t('directory.modal_new_lic_title', 'Đăng Ký Chứng Chỉ Hành Nghề Y Tế Mới')}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <Form.Group className="mb-3">
              <label className="wd-label">{t('directory.lbl_lic_staff', 'Cán Bộ Y Tế Đăng Ký')}</label>
              <select
                aria-label={t('directory.lbl_lic_staff', 'Cán Bộ Y Tế Đăng Ký')}
                value={licStaff}
                onChange={(e) => setLicStaff(e.target.value)}
                className="wd-select w-100"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.employee_code}>
                    {formatClinicalName(
                      lang === 'vi' ? `${e.last_name || ''} ${e.first_name || ''}`.trim() : `${e.first_name || ''} ${e.last_name || ''}`.trim(),
                      { prefix: e.clinical_title_prefix, role: e.role, degreeLevel: e.highest_degree_level }
                    )} ({e.employee_code}) - {e.department_name}
                  </option>
                ))}
              </select>
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('directory.lbl_lic_type', 'Tên Loại Chứng Chỉ')}</label>
              <input
                required
                value={licType}
                onChange={(e) => setLicType(e.target.value)}
                className="wd-input w-100"
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('personal.license_number', 'Số Hiệu Chứng Chỉ')}</label>
              <input
                required
                placeholder="VD: CCHN-00892-BYT"
                value={licNumber}
                onChange={(e) => setLicNumber(e.target.value)}
                className="wd-input w-100 font-mono"
              />
            </Form.Group>

            <Row className="g-3 mb-3">
              <Col xs={6}>
                <label className="wd-label">{t('directory.lbl_authority', 'Cơ Quan Cấp')}</label>
                <input
                  required
                  value={licAuthority}
                  onChange={(e) => setLicAuthority(e.target.value)}
                  className="wd-input w-100"
                />
              </Col>
              <Col xs={6}>
                <label className="wd-label">{t('directory.lbl_expiry', 'Ngày Hết Hạn')}</label>
                <input
                  type="date"
                  required
                  value={licExpiry}
                  onChange={(e) => setLicExpiry(e.target.value)}
                  className="wd-input w-100"
                />
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5" style={{ borderColor: 'var(--wd-border)' }}>
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setShowAddLicenseModal(false)}
            >
              {t('directory.btn_cancel', 'Hủy')}
            </button>
            <button
              type="submit"
              className="wd-pill-btn-primary"
            >
              {t('directory.btn_register_lic', 'Đăng Ký Chứng Chỉ')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* Renew License Modal */}
      <Modal show={Boolean(renewLicenseItem)} onHide={() => setRenewLicenseItem(null)} centered>
        <Form onSubmit={(e) => {
          e.preventDefault();
          if (!renewLicenseItem) return;
          renewLicenseMutation.mutate({
            id: renewLicenseItem.id,
            expiration_date: renewExpiryDate,
            notes: renewNotes
          });
        }}>
          <Modal.Header closeButton className="border-bottom py-3">
            <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
              <RefreshCw size={16} className="text-primary" />
              <span>{lang === 'vi' ? 'Gia Hạn Chứng Chỉ Hành Nghề' : 'Renew Medical License'}</span>
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            {renewLicenseItem && (
              <div className="p-3 bg-light rounded-2 border mb-3 small">
                <div className="fw-bold text-dark">{renewLicenseItem.staff_name} ({renewLicenseItem.staff_code})</div>
                <div className="text-muted mt-1">
                  Số CCHN: <span className="font-mono fw-semibold text-primary">{renewLicenseItem.license_number}</span> | {renewLicenseItem.license_type}
                </div>
                <div className="text-muted mt-0.5">
                  Hạn hiện tại: <span className="font-mono">{renewLicenseItem.expiration_date || (lang === 'vi' ? 'Chưa có' : 'None')}</span>
                </div>
              </div>
            )}

            <Form.Group className="mb-3">
              <label className="wd-label">{lang === 'vi' ? 'Ngày Hết Hạn Mới (Bắt buộc)' : 'New Expiration Date'}</label>
              <input
                type="date"
                required
                value={renewExpiryDate}
                onChange={(e) => setRenewExpiryDate(e.target.value)}
                className="wd-input w-100 font-mono"
              />
              <div className="form-text small text-muted">
                {lang === 'vi' ? 'Mặc định gợi ý gia hạn thêm 5 năm theo quy định Bộ Y Tế.' : 'Default is 5 years extension as per regulations.'}
              </div>
            </Form.Group>

            <Form.Group className="mb-2">
              <label className="wd-label">{lang === 'vi' ? 'Ghi Chú / Số Quyết Định Gia Hạn' : 'Renewal Notes / Reference No'}</label>
              <textarea
                rows={2}
                value={renewNotes}
                onChange={(e) => setRenewNotes(e.target.value)}
                placeholder={lang === 'vi' ? 'VD: Quyết định gia hạn số 128/QĐ-BYT hoặc gia hạn định kỳ 5 năm' : 'e.g. Renewal Decision No...'}
                className="wd-input w-100"
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5">
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setRenewLicenseItem(null)}
            >
              {lang === 'vi' ? 'Hủy' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={renewLicenseMutation.isPending || !renewExpiryDate}
              className="wd-pill-btn-primary d-inline-flex align-items-center gap-1.5"
            >
              <RefreshCw size={13} className={renewLicenseMutation.isPending ? 'spin' : ''} />
              <span>{renewLicenseMutation.isPending ? (lang === 'vi' ? 'Đang lưu...' : 'Saving...') : (lang === 'vi' ? 'Xác Nhận Gia Hạn' : 'Confirm Renewal')}</span>
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* KPI Evaluation Modal */}
      <Modal show={showKpiEvalModal} onHide={() => setShowKpiEvalModal(false)} size="lg" centered>
        <Modal.Header closeButton className="border-bottom py-3">
          <Modal.Title className="fs-6 fw-bold text-dark">
            {selectedKpiRecord
              ? t('directory.kpi_modal_title', 'Chấm Điểm & Đánh Giá KPI Cán Bộ Y Tế')
              : t('directory.kpi_manual_modal_title', 'Tạo & Chấm Điểm KPI Thủ Công')}
          </Modal.Title>
        </Modal.Header>
        {(() => {
          const candidateEmployees = isDeptLeader
            ? employees.filter(e => e.department_code === (user?.department_code || 'DEP-HSTC'))
            : employees;

          const activeStaff = selectedKpiRecord
            ? {
                code: selectedKpiRecord.staff_id,
                name: selectedKpiRecord.staff_name || (selectedKpiRecord.last_name ? `${selectedKpiRecord.last_name} ${selectedKpiRecord.first_name}` : selectedKpiRecord.staff_id),
                role: selectedKpiRecord.role || 'DOCTOR'
              }
            : (() => {
                const found = candidateEmployees.find(e => e.employee_code === manualKpiStaffId) || candidateEmployees[0] || employees[0];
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
                        <Form.Label className="small fw-semibold text-dark">{t('directory.kpi_select_staff_label', 'Chọn Cán Bộ Y Tế Cần Đánh Giá')}</Form.Label>
                        <Form.Select
                          value={manualKpiStaffId || activeStaff.code}
                          onChange={(e) => setManualKpiStaffId(e.target.value)}
                          className="form-select form-select-sm"
                          required
                        >
                          {candidateEmployees.map((emp) => (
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
                          {t('kpi.g1_discipline', 'Nhóm 1: Chấp hành kỷ luật lao động')}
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
                          {t('kpi.g2_task_completion', 'Nhóm 2: Hoàn thành nhiệm vụ')}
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
                          {t('kpi.g3_work_quality', 'Nhóm 3: Chất lượng & Chuyên môn')}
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
                          {t('kpi.g4_communication', 'Nhóm 4: Giao tiếp & Ứng xử')}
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
                          {t('kpi.g5_competence', 'Nhóm 5: Năng lực & Trách nhiệm')}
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
                          {t('kpi.g6_innovation', 'Nhóm 6: Đóng góp & Cải tiến')}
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
                  2. {t('kpi.incident_cause', 'Phân Loại Sai Sót & Sự Cố Y Khoa')}
                </div>

                <Row className="g-2 mb-3">
                  <Col md={7}>
                    <Form.Label className="small fw-semibold">{t('directory.kpi_cause_conclusion')}</Form.Label>
                    <Form.Select
                      value={kpiEvalFormData.incident_cause}
                      onChange={(e) => setKpiEvalFormData({ ...kpiEvalFormData, incident_cause: e.target.value as IncidentCauseType })}
                      className="form-select form-select-sm"
                    >
                      <option value="NONE">{t('kpi.cause_none', 'Không có sự cố / sai sót')}</option>
                      <option value="INDIVIDUAL_ERROR">{t('kpi.cause_individual', 'Lỗi cá nhân thiếu trách nhiệm / vi phạm quy trình - Tính trừ điểm')}</option>
                      <option value="SYSTEM_PROCESS">{t('kpi.cause_system', 'Do quy trình quản lý chưa phù hợp - Không trừ điểm cá nhân')}</option>
                      <option value="FACILITY_EQUIPMENT">{t('kpi.cause_facility', 'Do thiếu nhân lực / trang thiết bị y tế - Không trừ điểm cá nhân')}</option>
                      <option value="NEAR_MISS_PREVENTED">{t('kpi.cause_near_miss', 'Sự cố được phát hiện & ngăn chặn kịp thời - Không trừ điểm')}</option>
                    </Form.Select>
                  </Col>

                  <Col md={5}>
                    <Form.Label className="small fw-semibold">
                      {kpiEvalFormData.incident_cause === 'INDIVIDUAL_ERROR' ? (
                        <span className="text-danger fw-bold">{t('kpi.incident_penalty', 'Điểm Trừ Lỗi Cá Nhân')}</span>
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
                  <Form.Label className="small fw-semibold">{t('directory.kpi_notes_lbl')}</Form.Label>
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
                    {t('common.cancel', 'Hủy')}
                  </Button>
                  <Button type="submit" variant="primary" size="sm" disabled={saveKpiEvaluationMutation.isPending}>
                    {saveKpiEvaluationMutation.isPending ? t('common.saving', 'Đang lưu...') : t('directory.kpi_save_btn')}
                  </Button>
                </div>
              </Modal.Footer>
            </Form>
          );
        })()}
      </Modal>
    </Container>
  );
};

export default StaffDirectory;
