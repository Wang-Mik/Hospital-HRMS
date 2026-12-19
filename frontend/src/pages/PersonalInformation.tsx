import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Container,
  Row,
  Col,
  Modal,
  Form,
  Alert,
  Badge
} from 'react-bootstrap';
import {
  User,
  Phone,
  Mail,
  MapPin,
  Building2,
  Lock,
  Edit2,
  Camera,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Trash2,
  FileText,
  Award,
  CheckCircle2,
  AlertTriangle,
  Info,
  BookOpen,
  GraduationCap,
  ShieldCheck,
  Eye,
  EyeOff,
  Calendar,
  DollarSign,
  Star,
  Clock,
  Briefcase
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../store/authStore';
import { employeeApi } from '../api/employeeApi';
import { hrApi } from '../api/hrApi';
import { kpiApi } from '../api/kpiApi';
import { useTranslation } from '../i18n/useTranslation';
import { formatClinicalName } from '../utils/clinicalTitle';

type DossierTab = 'profile' | 'degrees' | 'licenses' | 'certs' | 'contracts_salary' | 'insurances' | 'kpi_rewards';

export const PersonalInformation: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const currentStaffId = user?.employee_code || 'EMP-DOC-001';
  const { t, lang } = useTranslation();
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';
  const isHR = user?.role === 'HR_MANAGER' || user?.role === 'HEAD_OF_HR';

  // Active Tab & Deep-link State
  const validDossierTabs: DossierTab[] = [
    'profile',
    'degrees',
    'licenses',
    'certs',
    'kpi_rewards',
    'contracts_salary',
    'insurances'
  ];

  const [searchParams, setSearchParams] = useSearchParams();
  const queryTab = searchParams.get('tab') as DossierTab | null;

  const [activeTab, setActiveTab] = useState<DossierTab>(() => {
    if (queryTab && validDossierTabs.includes(queryTab)) return queryTab;
    return 'profile';
  });

  // Sync tab with search params
  useEffect(() => {
    if (queryTab && validDossierTabs.includes(queryTab) && queryTab !== activeTab) {
      setActiveTab(queryTab);
    }
  }, [queryTab]);

  const handleTabChange = (newTab: DossierTab) => {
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

  // Scroll Container Ref & Overflow Tracking
  const tabsContainerRef = useRef<HTMLDivElement>(null);
  const [hasOverflow, setHasOverflow] = useState(false);

  const checkOverflow = () => {
    if (tabsContainerRef.current) {
      const { scrollWidth, clientWidth } = tabsContainerRef.current;
      setHasOverflow(scrollWidth > clientWidth + 2);
    }
  };

  useEffect(() => {
    checkOverflow();
    window.addEventListener('resize', checkOverflow);
    return () => window.removeEventListener('resize', checkOverflow);
  }, []);

  const scrollTabs = (direction: 'left' | 'right') => {
    if (tabsContainerRef.current) {
      const offset = direction === 'left' ? -220 : 220;
      tabsContainerRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  // Notification and Modals
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [showAddEmergencyModal, setShowAddEmergencyModal] = useState(false);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showAddDegreeModal, setShowAddDegreeModal] = useState(false);
  const [showAddCertModal, setShowAddCertModal] = useState(false);
  const todayYmd = new Date().toISOString().slice(0, 10);
  const currentMonthStart = `${todayYmd.slice(0, 7)}-01`;
  const [kpiProgressStart, setKpiProgressStart] = useState(currentMonthStart);
  const [kpiProgressEnd, setKpiProgressEnd] = useState(todayYmd);
  const [kpiProgressGroup, setKpiProgressGroup] = useState<'DAY' | 'WEEK'>('DAY');
  const [kpiReviewTargetId, setKpiReviewTargetId] = useState('');
  const [kpiReviewStatement, setKpiReviewStatement] = useState('');

  // Avatar Upload State
  const [selectedAvatarFile, setSelectedAvatarFile] = useState<string | null>(null);

  // Editable Form States (Contact Info)
  const [personalEmail, setPersonalEmail] = useState('');
  const [personalPhone, setPersonalPhone] = useState('');
  const [homePhone, setHomePhone] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [district, setDistrict] = useState('');
  const [cityProvince, setCityProvince] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [maritalStatus, setMaritalStatus] = useState<'SINGLE' | 'MARRIED' | 'DIVORCED' | 'WIDOWED'>('MARRIED');

  // Form States (Emergency Contact)
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyRelation, setEmergencyRelation] = useState('SPOUSE');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [emergencyPriority, setEmergencyPriority] = useState('Primary');

  // Form States (Degree)
  const [degLevel, setDegLevel] = useState('BACHELOR');
  const [degName, setDegName] = useState('');
  const [degInstitution, setDegInstitution] = useState('');
  const [degYear, setDegYear] = useState<number>(new Date().getFullYear());
  const [degClass, setDegClass] = useState('Giỏi');
  const [degNumber, setDegNumber] = useState('');

  // Form States (Specialized Cert / CME)
  const [certName, setCertName] = useState('');
  const [certOrg, setCertOrg] = useState('');
  const [certIssueDate, setCertIssueDate] = useState(new Date().toISOString().split('T')[0]);
  const [certExpDate, setCertExpDate] = useState('');
  const [certCode, setCertCode] = useState('');
  const [certHours, setCertHours] = useState<number>(24);

  // 1. Fetch live employee data
  const { data: employeeData } = useQuery({
    queryKey: ['employeeDetail', currentStaffId],
    queryFn: () => employeeApi.getById(currentStaffId),
    staleTime: 10000
  });

  // 2. Fetch full dossier (Degrees, CCHN, CME, Contracts, Insurances, KPIs, Pay Rates)
  const { data: dossierData } = useQuery({
    queryKey: ['employeeDossier', currentStaffId],
    queryFn: () => employeeApi.getDossier(currentStaffId),
    staleTime: 10000
  });
  const { data: licenseRenewals = [] } = useQuery<any[]>({
    queryKey: ['licenseRenewals', currentStaffId],
    queryFn: () => employeeApi.getLicenseRenewals({ staff_id: currentStaffId }),
    enabled: activeTab === 'licenses'
  });
  const submitRenewalMutation = useMutation({
    mutationFn: async (licenseId: number | string) => {
      const request = await employeeApi.createLicenseRenewal(licenseId, { notes: 'Nhân viên đề nghị gia hạn giấy phép hành nghề.' });
      return employeeApi.updateLicenseRenewal(request.id, { status: 'SUBMITTED' });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['licenseRenewals', currentStaffId] }),
    onError: (error: any) => setToastMsg({ type: 'danger', text: error?.response?.data?.message || error.message })
  });

  const { data: kpiProgress = [] } = useQuery({
    queryKey: ['myKpiProgress', currentStaffId, kpiProgressStart, kpiProgressEnd, kpiProgressGroup],
    queryFn: () => kpiApi.getMyKpiProgress({ start_date: kpiProgressStart, end_date: kpiProgressEnd, group_by: kpiProgressGroup }),
    enabled: activeTab === 'kpi_rewards'
  });
  const { data: kpiReviews = [] } = useQuery({
    queryKey: ['myKpiReviews', currentStaffId],
    queryFn: () => kpiApi.getReviews(),
    enabled: activeTab === 'kpi_rewards'
  });
  const createKpiReviewMutation = useMutation({
    mutationFn: () => kpiApi.submitReview({ kpi_id: kpiReviewTargetId, employee_statement: kpiReviewStatement }),
    onSuccess: () => {
      setKpiReviewStatement('');
      setToastMsg({ type: 'success', text: 'Đã gửi yêu cầu rà soát KPI. HR sẽ phản hồi tại mục này.' });
      queryClient.invalidateQueries({ queryKey: ['myKpiReviews'] });
    },
    onError: (error: any) => setToastMsg({ type: 'danger', text: error?.response?.data?.message || error.message })
  });

  // 3. Fetch emergency contacts
  const { data: serverEmergencyContacts } = useQuery({
    queryKey: ['emergencyContacts', currentStaffId],
    queryFn: () => employeeApi.getEmergencyContacts(currentStaffId),
    staleTime: 10000
  });

  // Synchronize form fields when data loads
  useEffect(() => {
    if (employeeData) {
      setPersonalEmail(employeeData.personal_email || '');
      setPersonalPhone(employeeData.personal_phone || '');
      setHomePhone(employeeData.home_phone || '');
      setHomeAddress(employeeData.home_address || '');
      setDistrict(employeeData.district || '');
      setCityProvince(employeeData.city_province || '');
      setPostalCode(employeeData.postal_code || '');
      setMaritalStatus(employeeData.marital_status || 'MARRIED');
    }
  }, [employeeData]);

  const handleCloseEditModal = () => {
    setShowEditProfileModal(false);
    if (employeeData) {
      setPersonalEmail(employeeData.personal_email || '');
      setPersonalPhone(employeeData.personal_phone || '');
      setHomePhone(employeeData.home_phone || '');
      setHomeAddress(employeeData.home_address || '');
      setDistrict(employeeData.district || '');
      setCityProvince(employeeData.city_province || '');
      setPostalCode(employeeData.postal_code || '');
      setMaritalStatus(employeeData.marital_status || 'MARRIED');
    }
  };

  // Mutation: Update Profile
  const updateProfileMutation = useMutation({
    mutationFn: (payload: any) => employeeApi.updateProfile(currentStaffId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employeeDetail', currentStaffId] });
      queryClient.invalidateQueries({ queryKey: ['employeeDossier', currentStaffId] });
      setShowEditProfileModal(false);
      setToastMsg({ type: 'success', text: t('personal.save_success', 'Thông tin hồ sơ đã được lưu thành công vào cơ sở dữ liệu!') });
      setTimeout(() => setToastMsg(null), 4000);
    },
    onError: (err: any) => {
      setToastMsg({ type: 'danger', text: err.response?.data?.message || t('personal.save_error', 'Không thể lưu hồ sơ') });
    }
  });

  // Mutation: Update Avatar
  const updateAvatarMutation = useMutation({
    mutationFn: (avatarUrl: string) => employeeApi.updateAvatar(currentStaffId, avatarUrl),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employeeDetail', currentStaffId] });
      queryClient.invalidateQueries({ queryKey: ['employeeDossier', currentStaffId] });
      setShowPhotoModal(false);
      setSelectedAvatarFile(null);
      setToastMsg({ type: 'success', text: t('personal.avatar_saved', 'Ảnh đại diện thẻ cán bộ y tế đã được lưu vào cơ sở dữ liệu!') });
      setTimeout(() => setToastMsg(null), 4000);
    },
    onError: (err: any) => {
      setToastMsg({ type: 'danger', text: err.response?.data?.message || t('personal.save_error', 'Không thể cập nhật ảnh thẻ') });
    }
  });

  // Mutation: Add Emergency Contact
  const addEmergencyMutation = useMutation({
    mutationFn: (payload: any) => employeeApi.addEmergencyContact(currentStaffId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['emergencyContacts', currentStaffId] });
      setShowAddEmergencyModal(false);
      setEmergencyName('');
      setEmergencyPhone('');
      setToastMsg({ type: 'success', text: t('personal.contact_saved', 'Người liên hệ khẩn cấp đã được ghi nhận vào cơ sở dữ liệu!') });
      setTimeout(() => setToastMsg(null), 4000);
    },
    onError: (err: any) => {
      setToastMsg({ type: 'danger', text: err.response?.data?.message || t('personal.save_error', 'Lỗi khi thêm liên hệ khẩn cấp') });
    }
  });

  // Mutation: Delete Emergency Contact
  const deleteEmergencyMutation = useMutation({
    mutationFn: (contactId: string | number) => employeeApi.deleteEmergencyContact(currentStaffId, contactId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['emergencyContacts', currentStaffId] });
      setToastMsg({ type: 'success', text: t('personal.contact_deleted', 'Đã xóa người liên hệ khẩn cấp khỏi cơ sở dữ liệu.') });
      setTimeout(() => setToastMsg(null), 4000);
    },
    onError: (err: any) => {
      setToastMsg({ type: 'danger', text: err.response?.data?.message || t('personal.save_error', 'Lỗi khi xóa người liên hệ') });
    }
  });

  // Mutation: Add Academic Degree
  const addDegreeMutation = useMutation({
    mutationFn: (payload: any) => employeeApi.addDegree(currentStaffId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employeeDossier', currentStaffId] });
      setShowAddDegreeModal(false);
      setDegName('');
      setDegInstitution('');
      setDegNumber('');
      setToastMsg({ type: 'success', text: t('personal.deg_add_ok') });
      setTimeout(() => setToastMsg(null), 4000);
    },
    onError: (err: any) => {
      setToastMsg({ type: 'danger', text: err.response?.data?.message || t('personal.deg_add_err') });
    }
  });

  // Mutation: Delete Academic Degree
  const deleteDegreeMutation = useMutation({
    mutationFn: (degreeId: string) => employeeApi.deleteDegree(currentStaffId, degreeId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employeeDossier', currentStaffId] });
      setToastMsg({ type: 'success', text: t('personal.deg_del_ok') });
      setTimeout(() => setToastMsg(null), 4000);
    }
  });

  // Mutation: Add Specialized Cert / CME
  const addCertMutation = useMutation({
    mutationFn: (payload: any) => employeeApi.addCertification(currentStaffId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employeeDossier', currentStaffId] });
      setShowAddCertModal(false);
      setCertName('');
      setCertOrg('');
      setCertCode('');
      setToastMsg({ type: 'success', text: t('personal.cert_add_ok') });
      setTimeout(() => setToastMsg(null), 4000);
    },
    onError: (err: any) => {
      setToastMsg({ type: 'danger', text: err.response?.data?.message || t('personal.cert_add_err') });
    }
  });

  // Mutation: Delete Specialized Cert
  const deleteCertMutation = useMutation({
    mutationFn: (certId: string) => employeeApi.deleteCertification(currentStaffId, certId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employeeDossier', currentStaffId] });
      setToastMsg({ type: 'success', text: t('personal.cert_del_ok') });
      setTimeout(() => setToastMsg(null), 4000);
    }
  });

  // Mutation: Toggle Salary Increment Date Privacy
  const toggleSalaryPrivacyMutation = useMutation({
    mutationFn: (newHiddenState: boolean) =>
      hrApi.updateSalaryIncrement(currentStaffId, { is_salary_increment_hidden: newHiddenState }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employeeDossier', currentStaffId] });
      setToastMsg({ type: 'success', text: t('personal.privacy_updated') });
      setTimeout(() => setToastMsg(null), 4000);
    }
  });

  // Handle Photo File Select
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        alert(t('personal.photo_note', 'Dung lượng ảnh tối đa là 2MB'));
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedAvatarFile(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSavePhoto = () => {
    if (selectedAvatarFile) {
      updateAvatarMutation.mutate(selectedAvatarFile);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfileMutation.mutate({
      personal_email: personalEmail,
      personal_phone: personalPhone,
      home_phone: homePhone,
      home_address: homeAddress,
      district,
      city_province: cityProvince,
      postal_code: postalCode,
      marital_status: maritalStatus
    });
  };

  const handleSaveEmergency = (e: React.FormEvent) => {
    e.preventDefault();
    if (!emergencyName || !emergencyPhone) return;
    addEmergencyMutation.mutate({
      contact_name: emergencyName,
      relationship: emergencyRelation,
      phone_number: emergencyPhone,
      priority: emergencyPriority
    });
  };

  const handleSaveDegree = (e: React.FormEvent) => {
    e.preventDefault();
    if (!degName || !degInstitution) return;
    addDegreeMutation.mutate({
      degree_level: degLevel,
      degree_name: degName,
      institution_name: degInstitution,
      graduation_year: Number(degYear),
      classification: degClass,
      degree_number: degNumber || null
    });
  };

  const handleSaveCert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!certName || !certOrg) return;
    addCertMutation.mutate({
      certificate_name: certName,
      issuing_organization: certOrg,
      issue_date: certIssueDate,
      expiration_date: certExpDate || null,
      certificate_code: certCode || null,
      cme_hours: Number(certHours)
    });
  };

  // Derived display values
  const rawLegalName = employeeData
    ? `${employeeData.last_name} ${employeeData.first_name}`.trim()
    : (user?.name || t('personal.default_staff_name', 'Cán Bộ Y Tế'));
  const legalName = formatClinicalName(rawLegalName, {
    prefix: employeeData?.clinical_title_prefix,
    role: employeeData?.role || user?.role,
    degreeLevel: employeeData?.highest_degree_level,
    lang
  });

  const roleTitle = t(`role.${employeeData?.role || user?.role || 'STAFF'}`, employeeData?.role || t('shifts.cal_role_staff'));
  const departmentTitle = employeeData?.department_name || (employeeData?.department_code ? `${t('nav.department', 'Khoa')} ${employeeData.department_code}` : t('departments.clinical_dept', 'Khoa Lâm Sàng'));
  const workEmail = employeeData?.email || '-';
  const workPhone = employeeData?.phone || '-';
  const nationalId = employeeData?.national_id || '-';
  const dob = employeeData?.dob ? employeeData.dob.split('T')[0] : '-';
  const gender = employeeData?.gender === 'MALE' ? t('personal.gender_male', 'Nam') : employeeData?.gender === 'FEMALE' ? t('personal.gender_female', 'Nữ') : (employeeData?.gender || '-');
  const nationality = employeeData?.nationality || t('personal.val_country', 'Việt Nam');
  const workLocation = employeeData?.work_location || '-';
  const avatarUrl = employeeData?.avatar_url;

  const maritalDisplay = maritalStatus === 'MARRIED'
    ? t('personal.married', 'Đã kết hôn')
    : maritalStatus === 'SINGLE'
    ? t('personal.single', 'Độc thân')
    : maritalStatus === 'DIVORCED'
    ? t('personal.divorced', 'Ly hôn')
    : t('personal.widowed', 'Góa');

  const emergencyList = (serverEmergencyContacts && serverEmergencyContacts.length > 0)
    ? serverEmergencyContacts
    : [];

  // Dossier sub-lists
  const academicDegrees = dossierData?.academic_degrees || [];
  const medicalLicenses = dossierData?.medical_licenses || [];
  const specializedCerts = dossierData?.specialized_certifications || [];
  const employmentContracts = dossierData?.employment_contracts || [];
  const socialInsurance = dossierData?.social_insurances || null;
  const commendationsDisciplines = dossierData?.commendations_disciplines || [];
  const monthlyKpis = dossierData?.monthly_kpis || [];
  const payRate = dossierData?.pay_rate || null;

  const isSalaryHidden = Boolean(payRate?.is_salary_increment_hidden);
  const lastSalaryIncrementDate = payRate?.last_salary_increment_date
    ? new Date(payRate.last_salary_increment_date).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US')
    : null;

  return (
    <Container fluid className="px-0">
      {/* Header Banner */}
      <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3 mb-3">
        <div>
          <h1 className="wd-page-title d-flex align-items-center gap-2">
            <span>{t('dossier.title', 'Hồ Sơ Cán Bộ Y Tế & Năng Lực Lâm Sàng')}</span>
            <Badge bg="primary" className="fw-normal fs-7 px-2.5 py-1">
              {currentStaffId}
            </Badge>
          </h1>
          <p className="wd-page-subtitle">
            {t('personal.subtitle', 'Quản lý toàn diện hồ sơ năng lực: bằng cấp, CCHN, đào tạo liên tục, hợp đồng lao động, bảo hiểm và đánh giá KPI.')}
          </p>
        </div>

        <div className="d-flex align-items-center gap-2">
          <button
            type="button"
            className="wd-pill-btn-outline"
            onClick={() => setShowPhotoModal(true)}
          >
            <Camera size={14} />
            <span>{t('personal.sub_change_avatar', 'Đổi Ảnh Đại Diện')}</span>
          </button>
          <button
            type="button"
            className="wd-pill-btn-primary"
            onClick={() => setShowEditProfileModal(true)}
          >
            <Edit2 size={14} />
            <span>{t('common.edit', 'Cập Nhật Hồ Sơ')}</span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <Alert
          variant={toastMsg.type}
          dismissible
          onClose={() => setToastMsg(null)}
          className="d-flex align-items-center gap-2 py-2.5 mb-4 small rounded-2"
        >
          <CheckCircle2 size={16} />
          <span>{toastMsg.text}</span>
        </Alert>
      )}

      {/* 7 Tab Navigation Strip */}
      <div className="wd-tabs-container mb-4">
        {hasOverflow && (
          <button
            type="button"
            className="wd-tab-scroll-btn d-none d-md-flex"
            onClick={() => scrollTabs('left')}
            title={t('admin.tab_scroll_prev', 'Cuộn sang trái')}
            aria-label={t('admin.tab_scroll_prev', 'Cuộn sang trái')}
          >
            <ChevronLeft size={16} />
          </button>
        )}

        <div
          className="wd-tabs"
          ref={tabsContainerRef}
          style={{
            WebkitOverflowScrolling: 'touch',
            scrollSnapType: 'x mandatory'
          }}
        >
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => handleTabChange('profile')}
          >
            <span>{t('personal.title', 'Lý Lịch & Liên Hệ')}</span>
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'degrees' ? 'active' : ''}`}
            onClick={() => handleTabChange('degrees')}
          >
            <span>{t('dossier.academic_degrees', 'Văn Bằng & Học Vị')} ({academicDegrees.length})</span>
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'licenses' ? 'active' : ''}`}
            onClick={() => handleTabChange('licenses')}
          >
            <span>{t('dossier.medical_licenses', 'Chứng Chỉ Hành Nghề')} ({medicalLicenses.length})</span>
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'certs' ? 'active' : ''}`}
            onClick={() => handleTabChange('certs')}
          >
            <span>{t('dossier.specialized_certifications', 'Chứng Chỉ Chuyên Môn & CME')} ({specializedCerts.length})</span>
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'kpi_rewards' ? 'active' : ''}`}
            onClick={() => handleTabChange('kpi_rewards')}
          >
            <span>{t('dossier.monthly_kpi', 'KPI Tháng & Khen Thưởng')}</span>
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'contracts_salary' ? 'active' : ''}`}
            onClick={() => handleTabChange('contracts_salary')}
          >
            <span>{t('dossier.employment_contracts', 'Hợp Đồng & Nâng Lương')}</span>
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'insurances' ? 'active' : ''}`}
            onClick={() => handleTabChange('insurances')}
          >
            <span>{t('dossier.social_insurances', 'Bảo Hiểm Xã Hội & Y Tế')}</span>
          </button>
        </div>

        {hasOverflow && (
          <button
            type="button"
            className="wd-tab-scroll-btn d-none d-md-flex"
            onClick={() => scrollTabs('right')}
            title={t('admin.tab_scroll_next', 'Cuộn sang phải')}
            aria-label={t('admin.tab_scroll_next', 'Cuộn sang phải')}
          >
            <ChevronRight size={16} />
          </button>
        )}
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: PROFILE & CONTACT DETAILS                                         */}
      {/* ========================================================================= */}
      {activeTab === 'profile' && (
        <Row className="g-4">
          <Col lg={7} xl={8}>
            {/* Basic Identity Card */}
            <div className="wd-card mb-4">
              <div className="wd-card-header">
                <div>
                  <span className="wd-card-title">{t('personal.title', 'Thông Tin Cán Bộ Y Tế')}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-link text-decoration-none p-0 fw-semibold"
                  style={{ color: 'var(--wd-blue)', fontSize: '13px' }}
                  onClick={() => setShowEditProfileModal(true)}
                >
                  {t('common.edit', 'Chỉnh sửa thông tin')}
                </button>
              </div>

              <div className="wd-card-body">
                <div className="d-flex align-items-center gap-3 pb-3 mb-3 border-bottom" style={{ borderColor: 'var(--wd-border-light)' }}>
                  <div className="position-relative">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={legalName}
                        className="rounded-circle object-fit-cover shadow-sm border"
                        style={{ width: '68px', height: '68px', borderColor: 'var(--wd-border)' }}
                      />
                    ) : (
                      <div
                        className="rounded-circle d-flex align-items-center justify-content-center text-white fw-bold shadow-sm"
                        style={{
                          width: '68px',
                          height: '68px',
                          fontSize: '24px',
                          backgroundColor: 'var(--wd-blue)'
                        }}
                      >
                        {legalName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <button
                      type="button"
                      className="position-absolute bottom-0 end-0 btn btn-sm btn-light rounded-circle p-1 shadow-sm border"
                      title={t('personal.sub_change_avatar', 'Thay đổi ảnh thẻ cá nhân')}
                      onClick={() => setShowPhotoModal(true)}
                      style={{ width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Camera size={12} className="text-secondary" />
                    </button>
                  </div>

                  <div className="flex-grow-1">
                    <div className="d-flex align-items-center gap-2">
                      <span className="fw-bold text-dark" style={{ fontSize: '16.5px', letterSpacing: '-0.01em' }}>
                        {legalName}
                      </span>
                    </div>
                    <div className="text-muted" style={{ fontSize: '13px' }}>
                      {roleTitle} | <span className="font-mono text-dark fw-semibold">{currentStaffId}</span>
                    </div>
                    <div className="text-muted" style={{ fontSize: '12px' }}>
                      {departmentTitle}
                    </div>
                  </div>
                </div>

                <Row className="g-3" style={{ fontSize: '13px' }}>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.dob', 'Ngày Sinh')}
                    </div>
                    <div className="fw-semibold font-mono text-dark mt-0.5">{dob}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.gender', 'Giới Tính')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">{gender}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.marital_status', 'Tình Trạng Hôn Nhân')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">{maritalDisplay}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.national_id', 'Số CCCD / Hộ Chiếu')}
                    </div>
                    <div className="fw-bold font-mono text-dark mt-0.5">{nationalId}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.nationality', 'Quốc Tịch')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">{nationality}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.work_location', 'Cơ Sở Bệnh Viện')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">{workLocation}</div>
                  </Col>
                </Row>
              </div>
            </div>

            {/* Residential Contact Details Card */}
            <div className="wd-card mb-4">
              <div className="wd-card-header">
                <div>
                  <span className="wd-card-title">{t('personal.card_home_contact_title', 'Thông Tin Cư Trú & Liên Lạc Riêng')}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-link text-decoration-none p-0 fw-semibold"
                  style={{ color: 'var(--wd-blue)', fontSize: '13px' }}
                  onClick={() => setShowEditProfileModal(true)}
                >
                  {t('common.edit', 'Chỉnh sửa')}
                </button>
              </div>

              <div className="wd-card-body">
                <Row className="g-3" style={{ fontSize: '13px' }}>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.phone', 'Điện Thoại Di Động')}
                    </div>
                    <div className="fw-semibold font-mono text-dark mt-0.5">{personalPhone || '-'}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.lbl_home_phone', 'Điện Thoại Nhà Riêng')}
                    </div>
                    <div className="fw-semibold font-mono text-dark mt-0.5">{homePhone || '-'}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.personal_email', 'Email Cá Nhân')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">{personalEmail || '-'}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.lbl_postal_code', 'Mã Bưu Chính')}
                    </div>
                    <div className="fw-bold font-mono text-dark mt-0.5">{postalCode || '-'}</div>
                  </Col>
                  <Col sm={12}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.address', 'Địa Chỉ Thường Trú')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">
                      {homeAddress ? `${homeAddress}${district ? `, ${district}` : ''}${cityProvince ? `, ${cityProvince}` : ''}` : '-'}
                    </div>
                  </Col>
                </Row>
              </div>
            </div>

            {/* Official Hospital Work Contact */}
            <div className="wd-card mb-4">
              <div className="wd-card-header">
                <div>
                  <span className="wd-card-title">{t('personal.card_work_contact_title', 'Thông Tin Công Vụ Y Tế')}</span>
                </div>
              </div>
              <div className="wd-card-body">
                <Row className="g-3" style={{ fontSize: '13px' }}>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.lbl_work_phone', 'Điện Thoại Nội Bộ')}
                    </div>
                    <div className="fw-semibold font-mono text-dark mt-0.5">{workPhone}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.work_email', 'Email Bệnh Viện')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">{workEmail}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('nav.department', 'Khoa / Phòng')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">{departmentTitle}</div>
                  </Col>
                  <Col sm={6}>
                    <div className="text-muted small fw-semibold text-uppercase" style={{ fontSize: '11px' }}>
                      {t('personal.lbl_hospital_facility', 'Địa Chỉ Bệnh Viện')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">{t('personal.val_hospital_address', '215 Hồng Bàng, Phường 11, Quận 5, TP.HCM')}</div>
                  </Col>
                </Row>
              </div>
            </div>
          </Col>

          {/* Right Column: Emergency Contacts */}
          <Col lg={5} xl={4}>
            <div className="wd-card mb-4">
              <div className="wd-card-header py-2.5">
                <div>
                  <span className="wd-card-title" style={{ fontSize: '13.5px' }}>{t('personal.contacts_table_title', 'Người Thân Khẩn Cấp')}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-link text-decoration-none p-0 fw-semibold"
                  style={{ color: 'var(--wd-blue)', fontSize: '12px' }}
                  onClick={() => setShowAddEmergencyModal(true)}
                >
                  {t('personal.contacts_add_btn', '+ Thêm mới')}
                </button>
              </div>

              <div className="table-responsive">
                <table className="wd-table" style={{ fontSize: '12px' }}>
                  <thead>
                    <tr>
                      <th>{t('personal.th_name', 'Họ và Tên')}</th>
                      <th>{t('personal.th_relation', 'Quan Hệ')}</th>
                      <th>{t('personal.th_phone', 'Điện Thoại')}</th>
                      <th className="text-end">{t('personal.th_actions', 'Thao Tác')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emergencyList.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="text-center py-3 text-muted">
                          {t('personal.contacts_no_data', 'Chưa có thông tin người liên hệ khẩn cấp.')}
                        </td>
                      </tr>
                    ) : (
                      emergencyList.map((c: any) => (
                        <tr key={c.id}>
                          <td>
                            <div className="fw-semibold text-dark">{c.contact_name}</div>
                            <div className="text-muted" style={{ fontSize: '10px' }}>
                              {c.priority === 'Secondary' ? t('personal.priority_secondary', 'Ưu tiên 2') : t('personal.priority_primary', 'Ưu tiên 1')}
                            </div>
                          </td>
                          <td className="text-secondary">
                            {c.relationship === 'PARENT' ? t('personal.relation_parent', 'Cha / Mẹ')
                              : c.relationship === 'SIBLING' ? t('personal.relation_sibling', 'Anh / Chị / Em')
                              : c.relationship === 'CHILD' ? t('personal.relation_child', 'Con cái')
                              : c.relationship === 'GUARDIAN' ? t('personal.relation_guardian', 'Người bảo hộ')
                              : t('personal.relation_spouse', 'Vợ / Chồng')}
                          </td>
                          <td className="fw-bold font-mono text-dark">{c.phone_number}</td>
                          <td className="text-end">
                            <button
                              type="button"
                              className="btn btn-sm btn-link text-danger p-0"
                              title={t('personal.btn_delete_title', 'Xóa người liên hệ')}
                              onClick={() => deleteEmergencyMutation.mutate(c.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </Col>
        </Row>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: ACADEMIC DEGREES & QUALIFICATIONS                                  */}
      {/* ========================================================================= */}
      {activeTab === 'degrees' && (
        <div className="wd-card">
          <div className="wd-card-header">
            <div>
              <span className="wd-card-title">{t('dossier.academic_degrees', 'Văn Bằng Học Vị Y Khoa & Chuyên Nghiệp')}</span>
              <div className="text-muted small">{t('personal.degrees_subtitle')}</div>
            </div>
            <button
              type="button"
              className="wd-pill-btn-primary"
              onClick={() => setShowAddDegreeModal(true)}
            >
              <Plus size={14} />
              <span>{t('personal.btn_add_degree')}</span>
            </button>
          </div>

          <div className="table-responsive">
            <table className="wd-table">
              <thead>
                <tr>
                  <th>{t('personal.col_deg_type')}</th>
                  <th>{t('personal.col_deg_name')}</th>
                  <th>{t('personal.col_institution')}</th>
                  <th>{t('personal.col_grad_year')}</th>
                  <th>{t('personal.col_classification')}</th>
                  <th>{t('personal.col_deg_number')}</th>
                  <th className="text-end">{t('timeoff.col_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {academicDegrees.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-4 text-muted">
                      {t('personal.no_degrees')}
                    </td>
                  </tr>
                ) : (
                  academicDegrees.map((deg: any) => (
                    <tr key={deg.id}>
                      <td>
                        <Badge bg="info" className="text-dark fw-semibold">
                          {deg.degree_level === 'SPECIALIST_2' ? t('personal.deg_ck2')
                            : deg.degree_level === 'SPECIALIST_1' ? t('personal.deg_ck1')
                            : deg.degree_level === 'DOCTORATE' ? t('personal.deg_phd')
                            : deg.degree_level === 'MASTER' ? t('personal.deg_master')
                            : deg.degree_level === 'RESIDENT' ? t('personal.deg_resident')
                            : t('personal.deg_bachelor')}
                        </Badge>
                      </td>
                      <td className="fw-semibold text-dark">{deg.degree_name}</td>
                      <td>{deg.institution_name}</td>
                      <td className="font-mono fw-bold">{deg.graduation_year}</td>
                      <td><span className="badge bg-light text-dark border">{deg.classification}</span></td>
                      <td className="font-mono text-muted">{deg.degree_number || '-'}</td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-link text-danger p-0"
                          onClick={() => deleteDegreeMutation.mutate(deg.id)}
                          title={t('personal.del_deg_title')}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: MEDICAL LICENSES (CCHN)                                            */}
      {/* ========================================================================= */}
      {activeTab === 'licenses' && (
        <div className="wd-card">
          <div className="wd-card-header">
            <div>
              <span className="wd-card-title">{t('dossier.medical_licenses', 'Chứng Chỉ Hành Nghề Khám Bệnh, Chữa Bệnh')}</span>
              <div className="text-muted small">{t('personal.cchn_subtitle')}</div>
            </div>
          </div>

          <div className="table-responsive">
            <table className="wd-table">
              <thead>
                <tr>
                  <th>{t('personal.col_cchn_no')}</th>
                  <th>{t('personal.col_cchn_scope')}</th>
                  <th>{t('admin.col_issued_by')}</th>
                  <th>{t('personal.col_issue_date')}</th>
                  <th>{t('personal.col_expiry')}</th>
                  <th>{t('personal.col_cchn_status')}</th>
                  <th>{t('timeoff.col_actions', 'Thao tác')}</th>
                </tr>
              </thead>
              <tbody>
                {medicalLicenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-4 text-muted">
                      {t('personal.no_cchn')}
                    </td>
                  </tr>
                ) : (
                  medicalLicenses.map((lic: any) => {
                    const isExpired = lic.days_until_expiry !== null && lic.days_until_expiry <= 0;
                    const isExpiringSoon = lic.days_until_expiry !== null && lic.days_until_expiry > 0 && lic.days_until_expiry <= 60;
                    return (
                      <tr key={lic.id}>
                        <td className="font-mono fw-bold text-primary">{lic.license_number}</td>
                        <td className="fw-semibold text-dark">{lic.license_type}</td>
                        <td>{lic.issuing_authority || t('admin.ministry_of_health')}</td>
                        <td className="font-mono">{lic.issue_date ? lic.issue_date.split('T')[0] : '-'}</td>
                        <td className="font-mono">
                          {lic.expiration_date ? lic.expiration_date.split('T')[0] : t('personal.no_expiry')}
                          {isExpiringSoon && (
                            <span className="badge bg-warning text-dark ms-2">{t('personal.expires_in_prefix')} {lic.days_until_expiry} {t('timeoff.days_unit')}</span>
                          )}
                          {isExpired && (
                            <span className="badge bg-danger ms-2">{t('admin.badge_expired')}</span>
                          )}
                        </td>
                        <td>
                          {lic.verification_status === 'VERIFIED' ? (
                            <span className="badge bg-success-subtle text-success border border-success d-inline-flex align-items-center gap-1">
                              <CheckCircle2 size={12} /> {t('personal.cchn_verified')}
                            </span>
                          ) : (
                            <span className="badge bg-warning-subtle text-warning border border-warning d-inline-flex align-items-center gap-1">
                              <Clock size={12} /> {t('personal.cchn_pending')}
                            </span>
                          )}
                        </td>
                        <td>
                          {(() => {
                            const request = licenseRenewals.find((item: any) => Number(item.license_id) === Number(lic.id) && !['APPROVED', 'REJECTED'].includes(item.status));
                            return request
                              ? <span className="badge bg-info-subtle text-info border border-info">Gia hạn: {request.status}</span>
                              : <button type="button" className="btn btn-sm btn-outline-primary" disabled={submitRenewalMutation.isPending} onClick={() => submitRenewalMutation.mutate(lic.id)}>Đề nghị gia hạn</button>;
                          })()}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: SPECIALIZED CERTIFICATIONS & CME                                   */}
      {/* ========================================================================= */}
      {activeTab === 'certs' && (
        <div className="wd-card">
          <div className="wd-card-header">
            <div>
              <span className="wd-card-title">{t('dossier.specialized_certifications', 'Chứng Chỉ Chuyên Môn & Đào Tạo Y Khoa Liên Tục')}</span>
              <div className="text-muted small">{t('personal.cme_subtitle')}</div>
            </div>
            <button
              type="button"
              className="wd-pill-btn-primary"
              onClick={() => setShowAddCertModal(true)}
            >
              <Plus size={14} />
              <span>{t('personal.btn_add_cert')}</span>
            </button>
          </div>

          <div className="table-responsive">
            <table className="wd-table">
              <thead>
                <tr>
                  <th>{t('personal.col_cert_name')}</th>
                  <th>{t('personal.col_cert_org')}</th>
                  <th>{t('personal.col_cert_code')}</th>
                  <th>{t('personal.col_cme_hours')}</th>
                  <th>{t('personal.col_issue_date')}</th>
                  <th>{t('personal.col_end_date')}</th>
                  <th className="text-end">{t('timeoff.col_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {specializedCerts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-4 text-muted">
                      {t('personal.no_certs')}
                    </td>
                  </tr>
                ) : (
                  specializedCerts.map((c: any) => (
                    <tr key={c.id}>
                      <td className="fw-semibold text-dark">{c.certificate_name}</td>
                      <td>{c.issuing_organization}</td>
                      <td className="font-mono text-muted">{c.certificate_code || '-'}</td>
                      <td>
                        <span className="badge bg-primary-subtle text-primary border border-primary font-mono fw-bold">
                          {c.cme_hours || 0} {t('personal.cme_hours_unit')}
                        </span>
                      </td>
                      <td className="font-mono">{c.issue_date ? c.issue_date.split('T')[0] : '-'}</td>
                      <td className="font-mono">{c.expiration_date ? c.expiration_date.split('T')[0] : t('personal.indefinite_word')}</td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-link text-danger p-0"
                          onClick={() => deleteCertMutation.mutate(c.id)}
                          title={t('personal.del_cert_title')}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: EMPLOYMENT CONTRACTS & SALARY INCREMENT (KEY REQUIREMENT)          */}
      {/* ========================================================================= */}
      {activeTab === 'contracts_salary' && (
        <div>
          {/* Top Banner: Last Salary Increment Date Card */}
          <div className="p-3 mb-4 rounded-3 border bg-white shadow-sm d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3">
            <div className="d-flex align-items-center gap-3">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center text-white"
                style={{ width: '48px', height: '48px', backgroundColor: '#0284c7' }}
              >
                <DollarSign size={24} />
              </div>
              <div>
                <div className="text-muted small fw-semibold text-uppercase" style={{ letterSpacing: '0.04em' }}>
                  {t('dossier.last_salary_increment', 'Ngày Tăng Lương Cuối Cùng')}
                </div>
                <div className="d-flex align-items-center gap-2 mt-0.5">
                  {isSalaryHidden ? (
                    <span className="text-muted fst-italic fs-6 d-flex align-items-center gap-1.5">
                      <Lock size={14} /> {t('dossier.salary_hidden', 'Thông tin ngày tăng lương đã được ẩn bảo mật theo chính sách bệnh viện')}
                    </span>
                  ) : (
                    <span className="fs-5 fw-bold font-mono text-dark">
                      {lastSalaryIncrementDate || t('personal.no_increment_recorded')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Privacy Toggle Action (HR / Admin only) */}
            {(isHR || isAdmin) ? (
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="wd-pill-btn-outline"
                  onClick={() => toggleSalaryPrivacyMutation.mutate(!isSalaryHidden)}
                  title={t('personal.toggle_privacy_title')}
                >
                  {isSalaryHidden ? <Eye size={14} /> : <EyeOff size={14} />}
                  <span>{isSalaryHidden ? t('personal.show_increment_btn') : t('personal.hide_increment_btn')}</span>
                </button>
              </div>
            ) : (
              <div className="d-flex align-items-center gap-1.5 text-muted small bg-light px-3 py-1.5 rounded-pill border">
                <ShieldCheck size={14} className="text-secondary" />
                <span>{t('dossier.hr_privacy_managed', 'Chế độ hiển thị do Phòng Tổ chức Cán bộ quản lý')}</span>
              </div>
            )}
          </div>

          {/* Contracts Table */}
          <div className="wd-card">
            <div className="wd-card-header">
              <div>
                <span className="wd-card-title">{t('dossier.employment_contracts', 'Hợp Đồng Lao Động & Tuyển Dụng')}</span>
              </div>
            </div>

            <div className="table-responsive">
              <table className="wd-table">
                <thead>
                  <tr>
                    <th>{t('personal.col_contract_no')}</th>
                    <th>{t('personal.col_contract_type')}</th>
                    <th>{t('personal.col_contract_title')}</th>
                    <th>{t('personal.col_start_date')}</th>
                    <th>{t('personal.col_end_date')}</th>
                    <th>{t('timeoff.col_status')}</th>
                    <th>{t('common.notes')}</th>
                  </tr>
                </thead>
                <tbody>
                  {employmentContracts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-4 text-muted">
                        {t('personal.no_contracts')}
                      </td>
                    </tr>
                  ) : (
                    employmentContracts.map((con: any) => {
                      const isExpiringSoon = con.days_until_expiry !== null && con.days_until_expiry >= 0 && con.days_until_expiry <= 30;
                      return (
                        <tr key={con.id}>
                          <td className="font-mono fw-bold text-dark">{con.contract_number}</td>
                          <td>
                            <Badge bg="secondary" className="fw-semibold">
                              {con.contract_type === 'PROBATION' ? t('personal.con_probation')
                                : con.contract_type === 'APPRENTICESHIP' ? t('personal.con_apprentice')
                                : con.contract_type === 'DEFINITE_1YR' ? t('personal.con_1yr')
                                : con.contract_type === 'DEFINITE_3YR' ? t('personal.con_3yr')
                                : con.contract_type === 'INDEFINITE' ? t('personal.con_indefinite')
                                : con.contract_type}
                            </Badge>
                          </td>
                          <td className="fw-semibold text-dark">{con.job_title}</td>
                          <td className="font-mono">{con.start_date ? con.start_date.split('T')[0] : '-'}</td>
                          <td className="font-mono">
                            {con.end_date ? con.end_date.split('T')[0] : t('personal.con_indefinite')}
                            {isExpiringSoon && (
                              <span className="badge bg-warning text-dark ms-2">{t('personal.expires_in_prefix')} {con.days_until_expiry} {t('timeoff.days_unit')}</span>
                            )}
                          </td>
                          <td>
                            {con.status === 'ACTIVE' ? (
                              <span className="badge bg-success">{t('personal.con_active')}</span>
                            ) : (
                              <span className="badge bg-secondary">{t('personal.con_expired')}</span>
                            )}
                          </td>
                          <td className="text-muted small">{con.notes || '-'}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 6: SOCIAL & HEALTH INSURANCES                                         */}
      {/* ========================================================================= */}
      {activeTab === 'insurances' && (
        <div className="wd-card">
          <div className="wd-card-header">
            <div>
              <span className="wd-card-title">{t('dossier.social_insurances', 'Bảo Hiểm Xã Hội, Y Tế & Chế Độ Phúc Lợi Y Tế')}</span>
              <div className="text-muted small">{t('personal.ins_subtitle')}</div>
            </div>
          </div>

          <div className="wd-card-body">
            {socialInsurance ? (
              <Row className="g-4">
                <Col md={6}>
                  <div className="p-3 rounded-2 border bg-light">
                    <div className="text-muted small fw-semibold text-uppercase mb-1">{t('personal.ins_bhxh_code')}</div>
                    <div className="fs-5 fw-bold font-mono text-dark">{socialInsurance.bhxh_book_number}</div>
                    <div className="text-muted small mt-2 d-flex align-items-center gap-2">
                      <span className={`badge ${socialInsurance.has_bhxh ? 'bg-success' : 'bg-danger'}`}>
                        {socialInsurance.has_bhxh ? t('personal.ins_bhxh_active') : t('personal.ins_not_enrolled')}
                      </span>
                      <span className={`badge ${socialInsurance.has_bhtn ? 'bg-info text-dark' : 'bg-secondary'}`}>
                        {socialInsurance.has_bhtn ? t('personal.ins_bhtn_yes') : t('personal.ins_bhtn_no')}
                      </span>
                    </div>
                  </div>
                </Col>

                <Col md={6}>
                  <div className="p-3 rounded-2 border bg-light">
                    <div className="text-muted small fw-semibold text-uppercase mb-1">{t('personal.ins_bhyt_code')}</div>
                    <div className="fs-5 fw-bold font-mono text-primary">{socialInsurance.bhyt_card_number}</div>
                    <div className="text-muted small mt-1">
                      {t('personal.ins_hospital_reg')} <strong>{socialInsurance.primary_hospital_name}</strong>
                    </div>
                  </div>
                </Col>

                <Col md={12}>
                  <div className="p-3 rounded-2 border bg-white">
                    <div className="fw-bold text-dark mb-2">{t('personal.ins_tnld_title')}</div>
                    <div className="d-flex align-items-center gap-3">
                      <span className={`badge ${socialInsurance.has_occupational_accident ? 'bg-success' : 'bg-secondary'} p-2`}>
                        {socialInsurance.has_occupational_accident
                          ? t('personal.ins_tnld_yes')
                          : t('personal.ins_tnld_no')}
                      </span>
                      <span className="text-muted small">{t('personal.ins_salary_base')} <strong>{Number(socialInsurance.insurance_salary).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')} VND</strong></span>
                    </div>
                  </div>
                </Col>
              </Row>
            ) : (
              <div className="text-center py-4 text-muted">
                {t('personal.no_ins')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 7: COMMENDATIONS, DISCIPLINES & MONTHLY KPIS                          */}
      {/* ========================================================================= */}
      {activeTab === 'kpi_rewards' && (
        <Row className="g-4">
          <Col xs={12}>
            <div className="wd-card p-3">
              <div className="d-flex flex-wrap align-items-end justify-content-between gap-3 mb-3">
                <div>
                  <div className="fw-bold text-dark">Tiến độ KPI trong tháng</div>
                  <div className="small text-muted">Kỳ đánh giá vẫn chốt theo tháng; phần này chỉ xem tiến độ theo ngày hoặc tuần.</div>
                </div>
                <div className="d-flex flex-wrap gap-2 align-items-end">
                  <Form.Group>
                    <Form.Label className="small mb-1">Từ ngày</Form.Label>
                    <Form.Control type="date" value={kpiProgressStart} onChange={(e) => setKpiProgressStart(e.target.value)} />
                  </Form.Group>
                  <Form.Group>
                    <Form.Label className="small mb-1">Đến ngày</Form.Label>
                    <Form.Control type="date" value={kpiProgressEnd} min={kpiProgressStart} onChange={(e) => setKpiProgressEnd(e.target.value)} />
                  </Form.Group>
                  <Form.Select aria-label="Gộp tiến độ KPI" value={kpiProgressGroup} onChange={(e) => setKpiProgressGroup(e.target.value as 'DAY' | 'WEEK')}>
                    <option value="DAY">Theo ngày</option>
                    <option value="WEEK">Theo tuần</option>
                  </Form.Select>
                </div>
              </div>
              <div className="table-responsive">
                <table className="wd-table">
                  <thead><tr><th>Kỳ xem</th><th>Lượt chấm công</th><th>Đi muộn</th><th>Giờ ghi nhận</th><th>Bàn giao hoàn tất</th></tr></thead>
                  <tbody>
                    {kpiProgress.length === 0 ? <tr><td colSpan={5} className="text-center text-muted py-3">Chưa có dữ liệu chấm công trong khoảng này.</td></tr> : kpiProgress.map((row: any) => (
                      <tr key={row.period_start}>
                        <td>{row.period_start}</td><td>{row.attendance_count}</td><td>{row.late_count}</td><td>{row.worked_hours}</td><td>{row.completed_handovers}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Col>

          <Col xs={12}>
            <div className="wd-card p-3">
              <div className="fw-bold text-dark mb-1">Giải trình hoặc đề nghị rà soát</div>
              <div className="small text-muted mb-3">Chọn kỳ KPI của bạn, nêu căn cứ cần xem lại. Yêu cầu và phản hồi được lưu cùng hồ sơ kỳ.</div>
              <Form onSubmit={(e) => { e.preventDefault(); if (kpiReviewTargetId && kpiReviewStatement.trim()) createKpiReviewMutation.mutate(); }}>
                <div className="d-flex flex-column flex-lg-row gap-2">
                  <Form.Select aria-label="Kỳ KPI cần rà soát" value={kpiReviewTargetId} onChange={(e) => setKpiReviewTargetId(e.target.value)} required>
                    <option value="">Chọn kỳ KPI</option>
                    {monthlyKpis.map((k: any) => <option key={k.id} value={k.id}>{k.kpi_month} · {k.total_kpi_score ?? 'Chưa có điểm'} · {k.status}</option>)}
                  </Form.Select>
                  <Form.Control as="textarea" rows={2} value={kpiReviewStatement} onChange={(e) => setKpiReviewStatement(e.target.value)} placeholder="Mô tả tiêu chí, dữ liệu hoặc căn cứ cần rà soát" required />
                  <button className="btn btn-primary flex-shrink-0" disabled={createKpiReviewMutation.isPending || !monthlyKpis.length}>Gửi rà soát</button>
                </div>
              </Form>
              {kpiReviews.length > 0 && <div className="mt-3 small">
                <div className="fw-semibold mb-1">Lịch sử yêu cầu rà soát</div>
                {kpiReviews.map((review: any) => <div className="border-top py-2" key={review.id}>
                  <strong>{review.kpi_month} · {review.status}</strong> — {review.employee_statement}
                  {review.reviewer_response && <div className="text-muted">Phản hồi: {review.reviewer_response}</div>}
                </div>)}
              </div>}
            </div>
          </Col>

          {/* Monthly KPIs History (Full width so 7-column KPI table never wraps) */}
          <Col xs={12}>
            <div className="wd-card">
              <div className="wd-card-header">
                <div>
                  <span className="wd-card-title">{t('dossier.monthly_kpi', 'Lịch Sử Đánh Giá KPI Hàng Tháng')}</span>
                </div>
              </div>

              <div className="table-responsive">
                <table className="wd-table">
                  <thead>
                    <tr>
                      <th>{t('personal.kpi_col_month')}</th>
                      <th>{t('personal.kpi_col_shifts')}</th>
                      <th>{t('personal.kpi_col_6g')}</th>
                      <th>{t('personal.kpi_col_incident')}</th>
                      <th>{t('personal.kpi_col_total')}</th>
                      <th>{t('personal.kpi_col_grade')}</th>
                      <th style={{ minWidth: '220px' }}>{t('personal.kpi_col_notes')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyKpis.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-3 text-muted">
                          {t('personal.no_kpis')}
                        </td>
                      </tr>
                    ) : (
                      monthlyKpis.map((k: any) => (
                        <tr key={k.id}>
                          <td className="font-mono fw-bold text-dark text-nowrap">{k.kpi_month}</td>
                          <td className="font-mono text-nowrap">
                            <div>{k.actual_shifts} {t('personal.kpi_shifts_word')} ({k.actual_hours}h)</div>
                            <div className="small text-muted">{k.on_time_attendance_rate}{t('directory.kpi_ontime_suffix')}</div>
                          </td>
                          <td className="text-nowrap">
                            <div className="small font-mono">
                              {t('directory.kpi_s1')} <strong>{Number(k.score_discipline ?? k.on_time_attendance_rate ?? 0)}</strong> | {t('directory.kpi_s2')} <strong>{Number(k.score_task_completion ?? 0)}</strong>
                            </div>
                            <div className="small font-mono text-muted">
                              {t('directory.kpi_s3')} <strong>{Number(k.score_work_quality ?? k.clinical_performance_score ?? 0)}</strong> | {t('directory.kpi_s4')} <strong>{Number(k.score_communication ?? k.patient_satisfaction_score ?? 0)}</strong>
                            </div>
                            <div className="small font-mono text-muted">
                              {t('directory.kpi_s5')} <strong>{Number(k.score_competence ?? 0)}</strong> | {t('directory.kpi_s6')} <strong>{Number(k.score_innovation ?? 0)}</strong>
                            </div>
                          </td>
                          <td className="text-nowrap">
                            {k.incident_cause && k.incident_cause !== 'NONE' ? (
                              <div className={`badge ${k.incident_cause === 'INDIVIDUAL_ERROR' ? 'bg-danger-subtle text-danger border border-danger' : 'bg-info-subtle text-info border border-info'}`} style={{ fontSize: '10px' }}>
                                {k.incident_cause === 'INDIVIDUAL_ERROR' ? `${t('directory.kpi_err_individual')}${k.incident_penalty_points || 0}${lang === 'en' ? ' pts)' : 'đ)'}` :
                                 k.incident_cause === 'SYSTEM_PROCESS' ? t('directory.kpi_err_system') :
                                 k.incident_cause === 'FACILITY_EQUIPMENT' ? t('directory.kpi_err_equip') : t('directory.kpi_err_nearmiss')}
                              </div>
                            ) : (
                              <span className="text-muted small">{t('personal.none_word')}</span>
                            )}
                          </td>
                          <td className="font-mono fw-bold text-primary fs-6 text-nowrap">{k.total_kpi_score} / 100</td>
                          <td className="text-nowrap">
                            <Badge
                              bg={
                                k.kpi_grade === 'GRADE_A' ? 'success'
                                  : k.kpi_grade === 'GRADE_B' ? 'primary'
                                  : k.kpi_grade === 'GRADE_C' ? 'warning'
                                  : 'danger'
                              }
                              className="px-2 py-1"
                            >
                              {k.kpi_grade === 'GRADE_A' ? t('directory.kpi_prev_a')
                                : k.kpi_grade === 'GRADE_B' ? t('directory.kpi_prev_b')
                                : k.kpi_grade === 'GRADE_C' ? t('directory.kpi_prev_c')
                                : t('directory.kpi_prev_d')}
                            </Badge>
                          </td>
                          <td className="small text-muted">
                            {k.evaluation_notes || t('personal.kpi_default_note')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </Col>

          {/* Commendations & Disciplines */}
          <Col xs={12}>
            <div className="wd-card">
              <div className="wd-card-header">
                <div>
                  <span className="wd-card-title">{t('dossier.rewards_disciplines', 'Khen Thưởng & Kỷ Luật')}</span>
                </div>
              </div>

              <div className="table-responsive">
                <table className="wd-table">
                  <thead>
                    <tr>
                      <th>{t('personal.rd_col_type')}</th>
                      <th>{t('personal.rd_col_decision')}</th>
                      <th>{t('personal.rd_col_title')}</th>
                      <th>{t('personal.rd_col_date')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {commendationsDisciplines.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="text-center py-3 text-muted">
                          {t('personal.no_rd')}
                        </td>
                      </tr>
                    ) : (
                      commendationsDisciplines.map((rec: any) => (
                        <tr key={rec.id}>
                          <td>
                            <Badge bg={rec.record_type === 'COMMENDATION' ? 'success' : 'danger'}>
                              {rec.record_type === 'COMMENDATION' ? t('personal.rd_commendation') : t('personal.rd_discipline')}
                            </Badge>
                          </td>
                          <td className="font-mono small">{rec.decision_number}</td>
                          <td>
                            <div className="fw-semibold text-dark">{rec.title}</div>
                            <div className="text-muted small">{rec.reason}</div>
                          </td>
                          <td className="font-mono small">{rec.decision_date ? rec.decision_date.split('T')[0] : '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </Col>
        </Row>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: ADD ACADEMIC DEGREE                                             */}
      {/* ========================================================================= */}
      <Modal show={showAddDegreeModal} onHide={() => setShowAddDegreeModal(false)} centered>
        <Form onSubmit={handleSaveDegree}>
          <Modal.Header closeButton className="border-bottom py-3">
            <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
              <GraduationCap size={18} style={{ color: 'var(--wd-blue)' }} />
              <span>{t('personal.modal_deg_title')}</span>
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <Form.Group className="mb-3">
              <label className="wd-label">{t('personal.modal_deg_level')}</label>
              <select
                className="wd-select w-100"
                value={degLevel}
                onChange={(e) => setDegLevel(e.target.value)}
              >
                <option value="BACHELOR">{t('personal.opt_deg_bachelor')}</option>
                <option value="RESIDENT">{t('personal.deg_resident')}</option>
                <option value="SPECIALIST_1">{t('personal.opt_deg_ck1')}</option>
                <option value="MASTER">{t('personal.opt_deg_master')}</option>
                <option value="SPECIALIST_2">{t('personal.opt_deg_ck2')}</option>
                <option value="DOCTORATE">{t('personal.opt_deg_phd')}</option>
              </select>
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('personal.modal_deg_name')}</label>
              <input
                type="text"
                className="wd-input w-100"
                placeholder={t('personal.modal_deg_name_ph')}
                value={degName}
                onChange={(e) => setDegName(e.target.value)}
                required
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('personal.modal_deg_inst')}</label>
              <input
                type="text"
                className="wd-input w-100"
                placeholder={t('personal.modal_deg_inst_ph')}
                value={degInstitution}
                onChange={(e) => setDegInstitution(e.target.value)}
                required
              />
            </Form.Group>

            <Row className="g-2 mb-3">
              <Col sm={6}>
                <label className="wd-label">{t('personal.col_grad_year')}</label>
                <input
                  type="number"
                  className="wd-input w-100"
                  value={degYear}
                  onChange={(e) => setDegYear(Number(e.target.value))}
                  required
                />
              </Col>
              <Col sm={6}>
                <label className="wd-label">{t('personal.modal_deg_class')}</label>
                <select
                  className="wd-select w-100"
                  value={degClass}
                  onChange={(e) => setDegClass(e.target.value)}
                >
                  <option value="Xuất sắc">{t('personal.class_excellent')}</option>
                  <option value="Giỏi">{t('personal.class_good')}</option>
                  <option value="Khá">{t('personal.class_fair')}</option>
                  <option value="Trung bình">{t('personal.class_average')}</option>
                </select>
              </Col>
            </Row>

            <Form.Group className="mb-2">
              <label className="wd-label">{t('personal.modal_deg_num')}</label>
              <input
                type="text"
                className="wd-input w-100"
                placeholder="VD: B-2022-HSTC-0042"
                value={degNumber}
                onChange={(e) => setDegNumber(e.target.value)}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5">
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setShowAddDegreeModal(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={addDegreeMutation.isPending}
              className="wd-pill-btn-primary"
            >
              {addDegreeMutation.isPending ? t('common.saving') : t('personal.save_deg_btn')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* ========================================================================= */}
      {/* MODAL 2: ADD SPECIALIZED CERT / CME                                       */}
      {/* ========================================================================= */}
      <Modal show={showAddCertModal} onHide={() => setShowAddCertModal(false)} centered>
        <Form onSubmit={handleSaveCert}>
          <Modal.Header closeButton className="border-bottom py-3">
            <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
              <FileText size={18} style={{ color: 'var(--wd-blue)' }} />
              <span>{t('personal.modal_cert_title')}</span>
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <Form.Group className="mb-3">
              <label className="wd-label">{t('personal.modal_cert_name')}</label>
              <input
                type="text"
                className="wd-input w-100"
                placeholder={t('personal.modal_cert_name_ph')}
                value={certName}
                onChange={(e) => setCertName(e.target.value)}
                required
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('personal.modal_cert_org')}</label>
              <input
                type="text"
                className="wd-input w-100"
                placeholder={t('personal.modal_cert_org_ph')}
                value={certOrg}
                onChange={(e) => setCertOrg(e.target.value)}
                required
              />
            </Form.Group>

            <Row className="g-2 mb-3">
              <Col sm={6}>
                <label className="wd-label">{t('personal.col_issue_date')}</label>
                <input
                  type="date"
                  className="wd-input w-100"
                  value={certIssueDate}
                  onChange={(e) => setCertIssueDate(e.target.value)}
                  required
                />
              </Col>
              <Col sm={6}>
                <label className="wd-label">{t('personal.modal_cert_exp')}</label>
                <input
                  type="date"
                  className="wd-input w-100"
                  value={certExpDate}
                  onChange={(e) => setCertExpDate(e.target.value)}
                />
              </Col>
            </Row>

            <Row className="g-2 mb-2">
              <Col sm={6}>
                <label className="wd-label">{t('personal.modal_cert_code')}</label>
                <input
                  type="text"
                  className="wd-input w-100"
                  placeholder="VD: CME-2026-ACLS-01"
                  value={certCode}
                  onChange={(e) => setCertCode(e.target.value)}
                />
              </Col>
              <Col sm={6}>
                <label className="wd-label">{t('personal.modal_cert_hours')}</label>
                <input
                  type="number"
                  className="wd-input w-100"
                  value={certHours}
                  onChange={(e) => setCertHours(Number(e.target.value))}
                  min={1}
                />
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5">
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setShowAddCertModal(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={addCertMutation.isPending}
              className="wd-pill-btn-primary"
            >
              {addCertMutation.isPending ? t('common.saving') : t('personal.save_cert_btn')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* ========================================================================= */}
      {/* MODAL 3: EDIT PROFILE CONTACTS                                            */}
      {/* ========================================================================= */}
      <Modal
        show={showEditProfileModal}
        onHide={handleCloseEditModal}
        size="lg"
        centered
        scrollable
      >
        <Form onSubmit={handleSaveProfile}>
          <Modal.Header closeButton className="border-bottom py-3">
            <Modal.Title className="fw-bold fs-6 text-dark d-flex align-items-center gap-2">
              <Edit2 size={17} style={{ color: 'var(--wd-blue)' }} />
              <span>{t('personal.modal_edit_title', 'Chỉnh Sửa Hồ Sơ Cá Nhân')}</span>
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
            <div className="mb-4 p-3 rounded-2" style={{ backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', fontSize: '12.5px' }}>
              <div className="d-flex align-items-start gap-2">
                <Info size={16} className="text-primary flex-shrink-0 mt-0.5" />
                <div>
                  <div className="fw-bold text-dark mb-0.5">{t('personal.modal_guideline_title', 'Quy định cập nhật thông tin hồ sơ:')}</div>
                  <div className="text-muted" style={{ fontSize: '12px', lineHeight: 1.5 }}>
                    {t('personal.modal_guideline_body')}
                  </div>
                </div>
              </div>
            </div>

            <Row className="g-3">
              <Col sm={6}>
                <label className="wd-label">{t('personal.marital_status', 'Tình Trạng Hôn Nhân')}</label>
                <select
                  className="wd-select w-100"
                  value={maritalStatus}
                  onChange={(e) => setMaritalStatus(e.target.value as any)}
                >
                  <option value="SINGLE">{t('personal.single', 'Độc thân')}</option>
                  <option value="MARRIED">{t('personal.married', 'Đã kết hôn')}</option>
                  <option value="DIVORCED">{t('personal.divorced', 'Ly hôn')}</option>
                  <option value="WIDOWED">{t('personal.widowed', 'Góa')}</option>
                </select>
              </Col>
              <Col sm={6}>
                <label className="wd-label">{t('personal.phone', 'Điện Thoại Di Động')}</label>
                <input
                  type="text"
                  className="wd-input w-100"
                  value={personalPhone}
                  onChange={(e) => setPersonalPhone(e.target.value)}
                />
              </Col>
              <Col sm={6}>
                <label className="wd-label">{t('personal.lbl_home_phone', 'Điện Thoại Nhà Riêng')}</label>
                <input
                  type="text"
                  className="wd-input w-100"
                  value={homePhone}
                  onChange={(e) => setHomePhone(e.target.value)}
                />
              </Col>
              <Col sm={6}>
                <label className="wd-label">{t('personal.personal_email', 'Email Cá Nhân')}</label>
                <input
                  type="email"
                  className="wd-input w-100"
                  value={personalEmail}
                  onChange={(e) => setPersonalEmail(e.target.value)}
                />
              </Col>
              <Col sm={12}>
                <label className="wd-label">{t('personal.address', 'Địa Chỉ Nhà Riêng')}</label>
                <input
                  type="text"
                  className="wd-input w-100"
                  value={homeAddress}
                  onChange={(e) => setHomeAddress(e.target.value)}
                />
              </Col>
              <Col sm={4}>
                <label className="wd-label">{t('personal.lbl_district', 'Quận / Huyện')}</label>
                <input
                  type="text"
                  className="wd-input w-100"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                />
              </Col>
              <Col sm={4}>
                <label className="wd-label">{t('personal.lbl_city_province', 'Tỉnh / Thành Phố')}</label>
                <input
                  type="text"
                  className="wd-input w-100"
                  value={cityProvince}
                  onChange={(e) => setCityProvince(e.target.value)}
                />
              </Col>
              <Col sm={4}>
                <label className="wd-label">{t('personal.lbl_postal_code', 'Mã Bưu Chính')}</label>
                <input
                  type="text"
                  className="wd-input w-100"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                />
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5">
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={handleCloseEditModal}
            >
              {t('personal.btn_cancel', 'Hủy Bỏ')}
            </button>
            <button
              type="submit"
              disabled={updateProfileMutation.isPending}
              className="wd-pill-btn-primary"
            >
              {updateProfileMutation.isPending ? t('personal.btn_saving_db', 'Đang lưu...') : t('common.save', 'Lưu Thay Đổi')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* ========================================================================= */}
      {/* MODAL 4: AVATAR CHANGE                                                    */}
      {/* ========================================================================= */}
      <Modal show={showPhotoModal} onHide={() => setShowPhotoModal(false)} centered>
        <Modal.Header closeButton className="border-bottom py-3">
          <Modal.Title className="fw-bold fs-6 text-dark">
            {t('personal.modal_photo_title', 'Thay Đổi Ảnh Thẻ Cán Bộ Y Tế')}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4 text-center">
          <div className="mb-3">
            {selectedAvatarFile || avatarUrl ? (
              <img
                src={selectedAvatarFile || avatarUrl}
                alt="Avatar Preview"
                className="rounded-circle object-fit-cover shadow border mx-auto"
                style={{ width: '90px', height: '90px', borderColor: 'var(--wd-border)' }}
              />
            ) : (
              <div
                className="rounded-circle d-inline-flex align-items-center justify-content-center text-white fw-bold mx-auto shadow-sm"
                style={{
                  width: '90px',
                  height: '90px',
                  fontSize: '32px',
                  backgroundColor: 'var(--wd-blue)'
                }}
              >
                {legalName.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>

          <p className="text-muted small mb-3">
            {t('personal.photo_note', 'Tải lên ảnh thẻ chân dung nền xanh hoặc trắng, dung lượng tối đa 2MB.')}
          </p>

          <input
            type="file"
            className="form-control form-control-sm"
            accept="image/*"
            onChange={handleFileChange}
          />
        </Modal.Body>
        <Modal.Footer className="border-top py-2.5">
          <button
            type="button"
            className="wd-pill-btn-outline"
            onClick={() => {
              setShowPhotoModal(false);
              setSelectedAvatarFile(null);
            }}
          >
            {t('personal.btn_cancel', 'Hủy Bỏ')}
          </button>
          <button
            type="button"
            disabled={!selectedAvatarFile || updateAvatarMutation.isPending}
            className="wd-pill-btn-primary"
            onClick={handleSavePhoto}
          >
            {updateAvatarMutation.isPending ? t('personal.btn_saving_db', 'Đang lưu...') : t('personal.btn_save_photo', 'Lưu Ảnh')}
          </button>
        </Modal.Footer>
      </Modal>

      {/* ========================================================================= */}
      {/* MODAL 5: ADD EMERGENCY CONTACT                                            */}
      {/* ========================================================================= */}
      <Modal show={showAddEmergencyModal} onHide={() => setShowAddEmergencyModal(false)} centered>
        <Form onSubmit={handleSaveEmergency}>
          <Modal.Header closeButton className="border-bottom py-3">
            <Modal.Title className="fw-bold fs-6 text-dark">
              {t('personal.modal_contact_title', 'Thêm Người Thân Khẩn Cấp')}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <Form.Group className="mb-3">
              <label className="wd-label">{t('personal.lbl_contact_name', 'Họ và Tên Người Thân')}</label>
              <input
                type="text"
                className="wd-input w-100"
                placeholder={t('personal.ph_contact_name', 'VD: Trần Thị Mai')}
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                required
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('personal.lbl_relation', 'Mối Quan Hệ')}</label>
              <select
                className="wd-select w-100"
                value={emergencyRelation}
                onChange={(e) => setEmergencyRelation(e.target.value)}
              >
                <option value="SPOUSE">{t('personal.relation_spouse', 'Vợ / Chồng')}</option>
                <option value="PARENT">{t('personal.relation_parent', 'Cha / Mẹ')}</option>
                <option value="SIBLING">{t('personal.relation_sibling', 'Anh / Chị / Em')}</option>
                <option value="CHILD">{t('personal.relation_child', 'Con cái')}</option>
                <option value="GUARDIAN">{t('personal.relation_guardian', 'Người bảo hộ hợp pháp')}</option>
              </select>
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">{t('personal.lbl_emergency_phone', 'Số Điện Thoại Khẩn Cấp')}</label>
              <input
                type="text"
                className="wd-input w-100"
                placeholder="0987 654 321"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                required
              />
            </Form.Group>

            <Form.Group className="mb-2">
              <label className="wd-label">{t('personal.emergency_priority', 'Mức Độ Ưu Tiên')}</label>
              <select
                className="wd-select w-100"
                value={emergencyPriority}
                onChange={(e) => setEmergencyPriority(e.target.value)}
              >
                <option value="Primary">{t('personal.priority_primary', 'Ưu tiên 1')}</option>
                <option value="Secondary">{t('personal.priority_secondary', 'Ưu tiên 2')}</option>
              </select>
            </Form.Group>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5">
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setShowAddEmergencyModal(false)}
            >
              {t('personal.btn_cancel', 'Hủy')}
            </button>
            <button
              type="submit"
              disabled={addEmergencyMutation.isPending}
              className="wd-pill-btn-primary"
            >
              {addEmergencyMutation.isPending ? t('personal.btn_saving_db', 'Đang lưu...') : t('personal.btn_save_contact', 'Lưu Người Thân')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>
    </Container>
  );
};

export default PersonalInformation;
