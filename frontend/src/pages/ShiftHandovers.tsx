import React, { useEffect, useRef, useState } from 'react';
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
  Plus,
  Clock,
  FileText,
  BookOpen,
  Camera,
  Link as LinkIcon,
  ExternalLink,
  Eye,
  MapPin,
  Building2,
  Calendar,
  Search,
  CheckCircle2,
  PenTool,
  AlertTriangle
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { handoverApi, ShiftHandoverRecord, DocType, HandoverStatus } from '../api/handoverApi';
import { shiftApi } from '../api/shiftApi';
import { departmentApi } from '../api/departmentApi';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/useTranslation';
import { TheoryOfNextLoader } from '../components/common/TheoryOfNextLoader';
import { ReportExportToolbar } from '../components/common/ReportExportToolbar';
import { useTableControls } from '../hooks/useTableControls';
import { SortableTh, TablePaginationBar } from '../components/common/DataTableControls';
import { VoiceDictationButton } from '../components/common/VoiceDictationButton';

export const ShiftHandovers: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const currentStaffId = user?.employee_code || 'EMP-DOC-001';
  const { t, lang } = useTranslation();

  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkHandoverId = searchParams.get('handoverId');
  const handledDeepLinkRef = useRef<string | null>(null);

  // Filters & Tabs
  const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'physical' | 'image' | 'link'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState('');

  // Modals
  const [selectedHandover, setSelectedHandover] = useState<ShiftHandoverRecord | null>(null);
  const [showDetailModal, setShowDetailModal] = useState<boolean>(false);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Create Form State
  const defaultDeptCode = user?.department_code || 'DEP-HSTC';
  const [departmentCode, setDepartmentCode] = useState(defaultDeptCode);
  const [outgoingShiftId, setOutgoingShiftId] = useState('');
  const [incomingShiftId, setIncomingShiftId] = useState('');
  const [docType, setDocType] = useState<DocType>('PHYSICAL_BOOK');
  const [physicalBookName, setPhysicalBookName] = useState('');
  const [physicalBookPage, setPhysicalBookPage] = useState('');
  const [physicalStorageLocation, setPhysicalStorageLocation] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [externalLink, setExternalLink] = useState('');
  const [criticalNotes, setCriticalNotes] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [formStatus, setFormStatus] = useState<HandoverStatus>('PENDING_SIGNATURE');

  // 1. Fetch Shift Handovers (category = SHIFT_HANDOVER)
  const { data: serverHandovers, isLoading } = useQuery({
    queryKey: ['shift_handovers'],
    queryFn: () => handoverApi.getAll({ handover_category: 'SHIFT_HANDOVER' }),
    staleTime: 10000
  });

  // 2. Fetch Shifts for selection
  const { data: serverShifts } = useQuery({
    queryKey: ['shifts'],
    queryFn: () => shiftApi.getAll(),
    staleTime: 30000
  });

  // 3. Fetch Departments
  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll(),
    staleTime: 60000
  });

  // Create Mutation
  const createHandoverMutation = useMutation({
    mutationFn: (payload: any) => handoverApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shift_handovers'] });
      setShowCreateModal(false);
      resetForm();
      setSuccessToast(t('handovers.create_success', 'Biên bản bàn giao ca trực đã được ghi nhận vào hệ thống thành công!'));
      setTimeout(() => setSuccessToast(null), 5000);
    },
    onError: (err: any) => {
      setSuccessToast(`${t('common.error', 'Lỗi')}: ${err.response?.data?.message || err.message}`);
    }
  });

  // Sign Handover Mutation
  const signHandoverMutation = useMutation({
    mutationFn: (handoverId: string) => handoverApi.sign(handoverId, currentStaffId),
    onSuccess: (updatedHandover) => {
      queryClient.invalidateQueries({ queryKey: ['shift_handovers'] });
      setSelectedHandover(updatedHandover);
      setSuccessToast(t('handovers.sign_success', 'Đã ký xác nhận bàn giao ca trực thành công!'));
      setTimeout(() => setSuccessToast(null), 5000);
    },
    onError: (err: any) => {
      setSuccessToast(`${t('common.error', 'Lỗi')}: ${err.response?.data?.message || err.message}`);
    }
  });

  const resetForm = () => {
    setOutgoingShiftId('');
    setIncomingShiftId('');
    setDocType('PHYSICAL_BOOK');
    setPhysicalBookName('');
    setPhysicalBookPage('');
    setPhysicalStorageLocation('');
    setFileUrl('');
    setExternalLink('');
    setCriticalNotes('');
    setVoiceError(null);
    setFormStatus('PENDING_SIGNATURE');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    createHandoverMutation.mutate({
      outgoing_shift_id: outgoingShiftId || null,
      incoming_shift_id: incomingShiftId || null,
      department_code: departmentCode,
      handover_category: 'SHIFT_HANDOVER',
      doc_type: docType,
      physical_book_name: docType === 'PHYSICAL_BOOK' ? physicalBookName : null,
      physical_book_page: docType === 'PHYSICAL_BOOK' ? physicalBookPage : null,
      physical_storage_location: docType === 'PHYSICAL_BOOK' ? physicalStorageLocation : null,
      file_url: docType === 'IMAGE_UPLOAD' ? fileUrl : null,
      external_link: docType === 'DOCUMENT_LINK' ? externalLink : null,
      critical_notes: criticalNotes,
      logged_by: currentStaffId,
      status: formStatus
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFileUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const openDetail = (handover: ShiftHandoverRecord) => {
    setSelectedHandover(handover);
    setShowDetailModal(true);
  };

  // Filter & prioritize pending handovers
  const handovers = serverHandovers || [];

  useEffect(() => {
    if (!deepLinkHandoverId) {
      handledDeepLinkRef.current = null;
      return;
    }
    if (handledDeepLinkRef.current === deepLinkHandoverId) return;

    const match = handovers.find(
      (h) => h.id === deepLinkHandoverId || h.id.startsWith(deepLinkHandoverId)
    );
    if (match) {
      handledDeepLinkRef.current = deepLinkHandoverId;
      setSelectedHandover(match);
      setShowDetailModal(true);
      const next = new URLSearchParams(searchParams);
      next.delete('handoverId');
      setSearchParams(next, { replace: true });
    } else if (serverHandovers) {
      handledDeepLinkRef.current = deepLinkHandoverId;
      handoverApi
        .getById(deepLinkHandoverId)
        .then((record) => {
          if (record) {
            setSelectedHandover(record);
            setShowDetailModal(true);
          }
        })
        .catch(() => {});
    }
  }, [deepLinkHandoverId, handovers, serverHandovers, searchParams, setSearchParams]);

  const pendingCount = handovers.filter((h) => h.status === 'PENDING_SIGNATURE').length;

  const filteredHandovers = handovers
    .filter((h) => {
      if (activeTab === 'pending' && h.status !== 'PENDING_SIGNATURE') return false;
      if (activeTab === 'physical' && h.doc_type !== 'PHYSICAL_BOOK') return false;
      if (activeTab === 'image' && h.doc_type !== 'IMAGE_UPLOAD') return false;
      if (activeTab === 'link' && h.doc_type !== 'DOCUMENT_LINK' && h.doc_type !== 'TEXT_NOTES') return false;

      if (selectedDeptFilter && h.department_code !== selectedDeptFilter) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchId = h.id?.toLowerCase().includes(q);
        const matchBook = h.physical_book_name?.toLowerCase().includes(q);
        const matchNotes = h.critical_notes?.toLowerCase().includes(q);
        const matchStaff = h.logged_by_name?.toLowerCase().includes(q) || h.logged_by?.toLowerCase().includes(q);
        const matchDept = h.department_name?.toLowerCase().includes(q) || h.department_code?.toLowerCase().includes(q);
        return matchId || matchBook || matchNotes || matchStaff || matchDept;
      }

      return true;
    });

  const handoverTable = useTableControls(filteredHandovers, {
    initialSortKey: 'created_at',
    initialSortDir: 'desc',
    initialPageSize: 100,
    accessors: {
      department: (h) => h.department_name || h.department_code || '',
      doc_type: (h) => h.doc_type,
      staff: (h) => h.logged_by_name || h.logged_by || '',
      status: (h) => (h.status === 'PENDING_SIGNATURE' ? '0_PENDING' : h.status),
      created_at: (h) => {
        const ts = h.created_at ? new Date(h.created_at).getTime() : 0;
        return Number.isFinite(ts) ? ts : 0;
      }
    }
  });

  const renderDocTypeBadge = (type: DocType) => {
    switch (type) {
      case 'PHYSICAL_BOOK':
        return (
          <span className="badge rounded-pill bg-light text-primary border border-primary-subtle d-inline-flex align-items-center px-2.5 py-1 fw-medium" style={{ fontSize: '11px' }}>
            <span>{t('handovers.source_physical', 'Sổ Vật Lý')}</span>
          </span>
        );
      case 'IMAGE_UPLOAD':
        return (
          <span className="badge rounded-pill bg-light text-success border border-success-subtle d-inline-flex align-items-center px-2.5 py-1 fw-medium" style={{ fontSize: '11px' }}>
            <span>{t('handovers.source_upload', 'Ảnh Chụp Trang Sổ')}</span>
          </span>
        );
      case 'DOCUMENT_LINK':
        return (
          <span className="badge rounded-pill bg-light text-info border border-info-subtle d-inline-flex align-items-center px-2.5 py-1 fw-medium" style={{ fontSize: '11px' }}>
            <span>{t('handovers.source_link', 'Link Tài Liệu')}</span>
          </span>
        );
      case 'TEXT_NOTES':
        return (
          <span className="badge rounded-pill bg-light text-secondary border d-inline-flex align-items-center px-2.5 py-1 fw-medium" style={{ fontSize: '11px' }}>
            <span>{t('handovers.source_text', 'Ghi Chú Text')}</span>
          </span>
        );
    }
  };

  const isHandoverBlockedStale = (item: ShiftHandoverRecord) =>
    Boolean(item?.is_stale) ||
    item?.status === 'CANCELLED' ||
    item?.outgoing_shift_status === 'CANCELLED' ||
    item?.incoming_shift_status === 'CANCELLED';

  const renderStatusBadge = (status: HandoverStatus, isStale?: boolean) => {
    if (isStale) {
      return (
        <span className="badge rounded-pill bg-danger-subtle text-danger border border-danger-subtle d-inline-flex align-items-center gap-1 px-2.5 py-1 fw-medium" style={{ fontSize: '11px' }}>
          <AlertTriangle size={11} />
          <span>{t('handovers.status_stale')}</span>
        </span>
      );
    }
    switch (status) {
      case 'PENDING_SIGNATURE':
        return (
          <span className="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle d-inline-flex align-items-center gap-1 px-2.5 py-1 fw-medium" style={{ fontSize: '11px' }}>
            <Clock size={11} />
            <span>{t('handovers.status_pending', 'Chờ Ký Nhận')}</span>
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="badge rounded-pill bg-success-subtle text-success border border-success-subtle d-inline-flex align-items-center gap-1 px-2.5 py-1 fw-medium" style={{ fontSize: '11px' }}>
            <CheckCircle2 size={11} />
            <span>{t('handovers.status_completed', 'Đã Hoàn Tất')}</span>
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="badge rounded-pill bg-danger-subtle text-danger border border-danger-subtle d-inline-flex align-items-center gap-1 px-2.5 py-1 fw-medium" style={{ fontSize: '11px' }}>
            <span>{t('handovers.status_cancelled')}</span>
          </span>
        );
      case 'DRAFT':
      default:
        return (
          <span className="badge rounded-pill bg-light text-secondary border d-inline-flex align-items-center gap-1 px-2.5 py-1 fw-medium" style={{ fontSize: '11px' }}>
            <span>{t('handovers.status_draft', 'Bản Nháp')}</span>
          </span>
        );
    }
  };

  return (
    <Container fluid className="px-0 py-3">
      {/* Header Banner */}
      <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-4 pb-2 border-bottom">
        <div>
          <div className="d-flex align-items-center gap-2 mb-1">
            <h1 className="wd-page-title mb-0">{t('handovers.page_title', 'Biên Bản Bàn Giao Ca Trực Lâm Sàng')}</h1>
            <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-0.5" style={{ fontSize: '11px' }}>
              {t('handovers.rule_badge', 'Quy Chế Bệnh Viện')}
            </span>
          </div>
          <p className="wd-page-subtitle mb-0">
            {t('handovers.page_desc', 'Lưu vết bàn giao ca trực 24/7 theo sổ bàn giao vật lý, ảnh scan/chụp trang sổ có chữ ký hai bên, hoặc hồ sơ điện tử')}
          </p>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <ReportExportToolbar
            compact
            filename="so_ban_giao_ca_truc"
            title={t('handovers.page_title', 'Biên Bản Bàn Giao Ca Trực Lâm Sàng')}
            columns={[
              { key: 'handover_date', label: 'Ngày bàn giao', formatter: (v, r) => v || (r.created_at ? r.created_at.slice(0, 10) : '') },
              { key: 'department_code', label: 'Mã khoa' },
              { key: 'department_name', label: 'Tên khoa', formatter: (v, r) => v || r.department_code || '-' },
              { key: 'outgoing_shift_type', label: 'Ca trực', formatter: (v) => v === 'NIGHT' ? 'Ca Đêm' : v === 'AFTERNOON' ? 'Ca Chiều' : v === 'MORNING' ? 'Ca Sáng' : v || '-' },
              { key: 'doc_type', label: 'Hình thức', formatter: (v) => v === 'PHYSICAL_BOOK' ? 'Sổ vật lý' : v === 'IMAGE_UPLOAD' ? 'Ảnh chụp trang sổ' : 'Hồ sơ điện tử' },
              { key: 'logged_by_name', label: 'Người giao ca', formatter: (v, r: any) => v || r.logged_by || r.outgoing_staff_id || '-' },
              { key: 'acknowledged_by_name', label: 'Người nhận ca', formatter: (v, r: any) => v || r.acknowledged_by || r.incoming_staff_id || '-' },
              { key: 'patient_count', label: 'Số BN' },
              { key: 'critical_cases_count', label: 'BN nặng' },
              { key: 'status', label: 'Trạng thái', formatter: (v) => v === 'COMPLETED' ? 'Đã hoàn tất' : v === 'PENDING_SIGNATURE' ? 'Chờ ký nhận' : v === 'CANCELLED' ? 'Đã hủy' : 'Bản nháp' },
              { key: 'critical_notes', label: 'Diễn biến & Y lệnh' }
            ]}
            rows={filteredHandovers}
            monthlyReport={{
              dateKeys: ['handover_date', 'created_at'],
              buildReport: (filtered, month) => {
                const totalPatients = filtered.reduce((s: number, x: any) => s + Number(x.patient_count || 0), 0);
                const totalCritical = filtered.reduce((s: number, x: any) => s + Number(x.critical_cases_count || 0), 0);
                const completedCount = filtered.filter((x: any) => x.status === 'COMPLETED').length;
                const completedRate = filtered.length > 0 ? Math.round((completedCount / filtered.length) * 100) : 0;

                // Department stats
                const deptCountMap = new Map<string, number>();
                filtered.forEach((x: any) => {
                  const d = x.department_name || x.department_code || 'Khác';
                  deptCountMap.set(d, (deptCountMap.get(d) || 0) + 1);
                });
                const sortedDepts = Array.from(deptCountMap.entries()).sort((a, b) => b[1] - a[1]);
                const topDept = sortedDepts[0];

                return {
                  title: `Báo Cáo Bàn Giao Ca Lâm Sàng Tháng ${month}`,
                  subtitle: 'Chi tiết các phiên bàn giao ca trực 24/7 theo Quy chế Bệnh viện Bộ Y Tế',
                  filename: `report_ban_giao_ca_${month}`,
                  summaryItems: [
                    { label: 'Tổng số phiên bàn giao', value: filtered.length },
                    { label: 'Tổng lượt người bệnh', value: totalPatients },
                    { label: 'Tổng ca nặng/hồi sức', value: totalCritical },
                    { label: 'Tỷ lệ đã hoàn tất ký nhận', value: `${completedRate}%` },
                    { label: 'Khoa có nhiều phiên nhất', value: topDept ? `${topDept[0]} (${topDept[1]} ca)` : '-' }
                  ],
                  columns: [
                    { key: 'handover_date', label: 'Ngày bàn giao', formatter: (v, r) => v || (r.created_at ? r.created_at.slice(0, 10) : '') },
                    { key: 'department_code', label: 'Khoa' },
                    { key: 'outgoing_shift_type', label: 'Ca trực', formatter: (v) => v === 'NIGHT' ? 'Ca Đêm' : v === 'AFTERNOON' ? 'Ca Chiều' : v === 'MORNING' ? 'Ca Sáng' : v || '-' },
                    { key: 'doc_type', label: 'Hình thức', formatter: (v) => v === 'PHYSICAL_BOOK' ? 'Sổ vật lý' : v === 'IMAGE_UPLOAD' ? 'Ảnh chụp' : 'Điện tử' },
                    { key: 'logged_by_name', label: 'Người giao ca', formatter: (v, r: any) => v || r.logged_by || r.outgoing_staff_id || '-' },
                    { key: 'acknowledged_by_name', label: 'Người nhận ca', formatter: (v, r: any) => v || r.acknowledged_by || r.incoming_staff_id || '-' },
                    { key: 'patient_count', label: 'Số BN' },
                    { key: 'critical_cases_count', label: 'BN nặng' },
                    { key: 'status', label: 'Trạng thái', formatter: (v) => v === 'COMPLETED' ? 'Đã ký hoàn tất' : v === 'PENDING_SIGNATURE' ? 'Chờ ký nhận' : v === 'CANCELLED' ? 'Đã hủy' : 'Bản nháp' },
                    { key: 'critical_notes', label: 'Diễn biến & Y lệnh trọng điểm' }
                  ],
                  rows: filtered
                };
              }
            }}
          />
          <button
            type="button"
            className="wd-pill-btn-primary"
            onClick={() => setShowCreateModal(true)}
          >
            <Plus size={15} />
            <span>{t('handovers.create_btn', 'Ghi Sổ Bàn Giao Ca Mới')}</span>
          </button>
        </div>
      </div>

      {successToast && (
        <Alert
          variant={successToast.startsWith(t('common.error', 'Lỗi')) ? 'danger' : 'success'}
          dismissible
          onClose={() => setSuccessToast(null)}
          className="d-flex align-items-center gap-2 py-2.5 mb-4 small rounded-2"
        >
          <CheckCircle2 size={16} />
          <span>{successToast}</span>
        </Alert>
      )}

      {/* Filter and Search Bar */}
      <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3">
        {/* Navigation Tabs */}
        <div className="wd-tabs mb-0">
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            {t('handovers.tab_all', 'Tất Cả Biên Bản')} ({handovers.length})
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'pending' ? 'active' : ''}`}
            onClick={() => setActiveTab('pending')}
          >
            {t('handovers.tab_pending', 'Chờ Ký Nhận')} ({pendingCount})
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'physical' ? 'active' : ''}`}
            onClick={() => setActiveTab('physical')}
          >
            {t('handovers.tab_physical', 'Sổ Vật Lý')} ({handovers.filter((h) => h.doc_type === 'PHYSICAL_BOOK').length})
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'image' ? 'active' : ''}`}
            onClick={() => setActiveTab('image')}
          >
            {t('handovers.tab_image', 'Ảnh Chụp Trang Sổ')} ({handovers.filter((h) => h.doc_type === 'IMAGE_UPLOAD').length})
          </button>
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'link' ? 'active' : ''}`}
            onClick={() => setActiveTab('link')}
          >
            {t('handovers.tab_link_notes', 'Link / Ghi Chú')} ({handovers.filter((h) => h.doc_type === 'DOCUMENT_LINK' || h.doc_type === 'TEXT_NOTES').length})
          </button>
        </div>

        {/* Search & Dept Filter */}
        <div className="d-flex align-items-center gap-2">
          <div className="position-relative" style={{ minWidth: '220px' }}>
            <Search size={14} className="position-absolute text-muted" style={{ top: '10px', left: '10px' }} />
            <input
              type="text"
              aria-label={t('handovers.search_placeholder', 'Tìm theo sổ, người lập, nội dung...')}
              placeholder={t('handovers.search_placeholder', 'Tìm theo sổ, người lập, nội dung...')}
              className="wd-input ps-4 py-1.5 w-100"
              style={{ fontSize: '12px' }}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select
            aria-label={t('handovers.all_departments', 'Lọc theo khoa phòng')}
            className="wd-select py-1.5"
            style={{ fontSize: '12px', minWidth: '180px' }}
            value={selectedDeptFilter}
            onChange={(e) => setSelectedDeptFilter(e.target.value)}
          >
            <option value="">{t('handovers.all_departments', '-- Tất cả khoa phòng --')}</option>
            {departments?.map((d) => (
              <option key={d.department_code} value={d.department_code}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="wd-card">
        <div className="table-responsive">
          <table className="wd-table">
            <thead>
              <tr>
                <SortableTh label={t('handovers.th_code', 'MÃ BIÊN BẢN')} sortKey="created_at" activeSortKey={handoverTable.sortKey} sortDir={handoverTable.sortDir} onSort={handoverTable.toggleSort} />
                <SortableTh label={t('handovers.th_dept_shift', 'KHOA PHÒNG & CA TRỰC')} sortKey="department" activeSortKey={handoverTable.sortKey} sortDir={handoverTable.sortDir} onSort={handoverTable.toggleSort} />
                <SortableTh label={t('handovers.th_storage_type', 'HÌNH THỨC LƯU TRỮ')} sortKey="doc_type" activeSortKey={handoverTable.sortKey} sortDir={handoverTable.sortDir} onSort={handoverTable.toggleSort} />
                <th>{t('handovers.th_storage_info', 'THÔNG TIN LƯU TRỮ SỔ')}</th>
                <SortableTh label={t('handovers.th_staff', 'CÁN BỘ BÀN GIAO')} sortKey="staff" activeSortKey={handoverTable.sortKey} sortDir={handoverTable.sortDir} onSort={handoverTable.toggleSort} />
                <SortableTh label={t('handovers.th_status', 'TRẠNG THÁI')} sortKey="status" activeSortKey={handoverTable.sortKey} sortDir={handoverTable.sortDir} onSort={handoverTable.toggleSort} />
                <th className="text-end">{t('common.actions', 'THAO TÁC')}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <TheoryOfNextLoader isTableBody columns={7} rows={4} />
              ) : handoverTable.pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-5 text-muted small">
                    {t('handovers.empty', 'Chưa có biên bản bàn giao nào phù hợp với bộ lọc hiện tại.')}
                  </td>
                </tr>
              ) : (
                handoverTable.pagedRows.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span className="font-mono fw-semibold text-primary" style={{ fontSize: '12px' }}>
                        #{item.id.slice(0, 8)}
                      </span>
                      <div className="text-muted" style={{ fontSize: '11px' }}>
                        {item.created_at ? item.created_at.slice(0, 16).replace('T', ' ') : ''}
                      </div>
                    </td>
                    <td>
                      <div className="d-flex align-items-center gap-1.5">
                        <Building2 size={13} className="text-muted" />
                        <span className="fw-semibold text-dark" style={{ fontSize: '13px' }}>
                          {item.department_name || item.department_code || t('handovers.entire_hospital', 'Toàn Viện')}
                        </span>
                      </div>
                      <div className="text-muted ps-3.5" style={{ fontSize: '11px' }}>
                        {item.outgoing_shift_type ? `${t('handovers.shift_prefix', 'Ca')} ${item.outgoing_shift_type}` : t('handovers.default_shift', 'Ca trực bàn giao')}
                        {item.outgoing_start_time && ` (${item.outgoing_start_time.slice(11, 16)} - ${item.outgoing_end_time?.slice(11, 16)})`}
                      </div>
                    </td>
                    <td>
                      {renderDocTypeBadge(item.doc_type)}
                    </td>
                    <td>
                      {item.doc_type === 'PHYSICAL_BOOK' && (
                        <div>
                          <div className="text-dark fw-medium" style={{ fontSize: '12px' }}>
                            {item.physical_book_name || t('handovers.default_book', 'Sổ bàn giao trực khoa')}
                          </div>
                          <div className="text-muted" style={{ fontSize: '11px' }}>
                            {item.physical_book_page ? `${t('handovers.book_page', 'Trang')}: ${item.physical_book_page}` : ''}
                            {item.physical_storage_location && ` | ${t('handovers.location_prefix', 'Vị trí')}: ${item.physical_storage_location}`}
                          </div>
                        </div>
                      )}

                      {item.doc_type === 'IMAGE_UPLOAD' && (
                        <div className="d-flex align-items-center gap-2">
                          {item.file_url ? (
                            <img
                              src={item.file_url}
                              alt={t('handovers.logbook_alt', 'Trang sổ bàn giao')}
                              className="rounded border"
                              style={{ width: '40px', height: '40px', objectFit: 'cover', cursor: 'pointer' }}
                              onClick={() => setPreviewImage(item.file_url || null)}
                            />
                          ) : (
                            <div className="rounded border bg-light d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px' }}>
                              <Camera size={16} className="text-muted" />
                            </div>
                          )}
                          <div style={{ fontSize: '11px' }} className="text-muted">
                            {t('handovers.signed_photo_desc', 'Ảnh chụp trang sổ có chữ ký')}
                          </div>
                        </div>
                      )}

                      {item.doc_type === 'DOCUMENT_LINK' && (
                        <div>
                          <a
                            href={item.external_link || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-decoration-none d-inline-flex align-items-center gap-1 small text-info fw-medium"
                          >
                            <span>{t('handovers.open_link', 'Mở hồ sơ liên kết')}</span>
                            <ExternalLink size={12} />
                          </a>
                        </div>
                      )}

                      {item.doc_type === 'TEXT_NOTES' && (
                        <div className="text-muted text-truncate" style={{ maxWidth: '240px', fontSize: '12px' }}>
                          {item.critical_notes || t('handovers.no_extra_notes', 'Không có ghi chú thêm')}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="text-dark fw-medium" style={{ fontSize: '13px' }}>
                        {item.logged_by_name || item.logged_by}
                      </div>
                      <div className="text-muted" style={{ fontSize: '11px' }}>
                        {item.logged_by_role || t('handovers.default_role', 'Cán bộ trực giao ca')}
                      </div>
                    </td>
                    <td>
                      {renderStatusBadge(item.status, Boolean(item.is_stale))}
                    </td>
                    <td className="text-end">
                      <div className="d-flex align-items-center justify-content-end gap-1.5">
                        {item.file_url && (
                          <button
                            type="button"
                            className="btn btn-sm btn-light border py-1 px-2 text-dark"
                            title={t('handovers.view_photo', 'Xem ảnh chụp trang sổ')}
                            onClick={() => setPreviewImage(item.file_url || null)}
                          >
                            <Eye size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="wd-pill-btn-outline py-1 px-2.5"
                          onClick={() => openDetail(item)}
                        >
                          <span>{t('handovers.view_details', 'Xem Chi Tiết')}</span>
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
          page={handoverTable.page}
          totalPages={handoverTable.totalPages}
          totalItems={handoverTable.totalItems}
          startIdx={handoverTable.startIdx}
          endIdx={handoverTable.endIdx}
          pageSize={handoverTable.pageSize}
          onPageChange={handoverTable.setPage}
          onPageSizeChange={handoverTable.setPageSize}
        />
      </div>

      {/* Modal 1: Handover Details */}
      <Modal
        show={showDetailModal}
        onHide={() => setShowDetailModal(false)}
        size="lg"
        centered
      >
        {selectedHandover && (
          <>
            <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
              <div className="d-flex align-items-center gap-2">
                <FileText size={18} style={{ color: 'var(--wd-blue)' }} />
                <Modal.Title className="fs-6 fw-bold text-dark mb-0">
                  {t('handovers.detail_title', 'Biên Bản Bàn Giao Ca')} #{selectedHandover.id.slice(0, 8)}
                </Modal.Title>
                <div className="ms-2 d-flex align-items-center gap-1.5">
                  {renderDocTypeBadge(selectedHandover.doc_type)}
                  {renderStatusBadge(selectedHandover.status, Boolean(selectedHandover.is_stale))}
                </div>
              </div>
            </Modal.Header>

            <Modal.Body className="p-4">
              {isHandoverBlockedStale(selectedHandover) && (
                <Alert variant="danger" className="small py-2 mb-3 d-flex align-items-center gap-2">
                  <AlertTriangle size={16} />
                  <span>
                    {t('handovers.stale_blocked_prefix')} ({selectedHandover.stale_reason || 'STALE'}). {t('handovers.stale_blocked_suffix')}
                  </span>
                </Alert>
              )}
              {/* Department & Shift Header */}
              <div
                className="p-3 rounded-2 border mb-3"
                style={{ backgroundColor: '#f8fafc', borderColor: 'var(--wd-border)' }}
              >
                <Row className="g-2 small">
                  <Col md={6}>
                    <div className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>
                      {t('handovers.detail_dept', 'Khoa Phòng Thực Hiện')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5 fs-6">
                      {selectedHandover.department_name || selectedHandover.department_code || t('handovers.entire_hospital', 'Toàn Viện')}
                    </div>
                    <div className="text-secondary small mt-0.5">
                      {t('handovers.detail_time', 'Thời điểm lập:')} {selectedHandover.created_at ? selectedHandover.created_at.slice(0, 16).replace('T', ' ') : ''}
                    </div>
                  </Col>

                  <Col md={6}>
                    <div className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>
                      {t('handovers.outgoing', 'Cán Bộ Bàn Giao')}
                    </div>
                    <div className="fw-semibold text-dark mt-0.5">
                      {selectedHandover.logged_by_name || selectedHandover.logged_by}
                    </div>
                    <div className="text-secondary small mt-0.5">
                      {selectedHandover.logged_by_role || t('handovers.default_role', 'Bác sĩ / Điều dưỡng trưởng ca')}
                    </div>
                  </Col>
                </Row>
              </div>

              {/* Handover Signature & Acknowledgment Status */}
              <div
                className="p-3 rounded-2 border mb-3"
                style={{
                  backgroundColor: selectedHandover.status === 'COMPLETED' ? '#f0fdf4' : '#fffbeb',
                  borderColor: selectedHandover.status === 'COMPLETED' ? '#bbf7d0' : '#fef3c7'
                }}
              >
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="fw-semibold small" style={{ color: selectedHandover.status === 'COMPLETED' ? '#15803d' : '#b45309' }}>
                    <span>{t('handovers.acknowledged_by_title', 'Cán Bộ Nhận Ca & Ký Xác Nhận')}</span>
                  </div>
                  {renderStatusBadge(selectedHandover.status)}
                </div>
                <Row className="g-2 small">
                  <Col md={6}>
                    <div className="text-muted" style={{ fontSize: '11px' }}>{t('handovers.incoming', 'Cán Bộ Nhận Ca')}</div>
                    <div className="fw-semibold text-dark mt-0.5">
                      {selectedHandover.acknowledged_by_name || selectedHandover.acknowledged_by || t('handovers.acknowledged_none', 'Chưa ký nhận')}
                    </div>
                    {selectedHandover.acknowledged_by_role && (
                      <div className="text-muted" style={{ fontSize: '11px' }}>{selectedHandover.acknowledged_by_role}</div>
                    )}
                  </Col>
                  <Col md={6}>
                    <div className="text-muted" style={{ fontSize: '11px' }}>{t('common.status', 'Trạng Thái Xác Nhận')}</div>
                    <div className="mt-0.5">
                      {selectedHandover.status === 'COMPLETED' ? (
                        <span className="text-success fw-medium">{t('handovers.detail_verified_msg')}</span>
                      ) : (
                        <span className="text-warning-emphasis fw-medium">{t('handovers.detail_waiting_msg')}</span>
                      )}
                    </div>
                  </Col>
                </Row>
              </div>

              {/* Physical Book Details if applicable */}
              {selectedHandover.doc_type === 'PHYSICAL_BOOK' && (
                <div className="p-3 rounded-2 border mb-3" style={{ backgroundColor: '#fffbeb', borderColor: '#fef3c7' }}>
                  <div className="d-flex align-items-center gap-2 mb-2 text-warning-emphasis fw-bold small">
                    <BookOpen size={16} />
                    <span>{t('handovers.physical_book_section', 'HỒ SỔ SỔ BÀN GIAO VẬT LÝ TẠI KHOA')}</span>
                  </div>
                  <Row className="g-2 small text-dark">
                    <Col md={6}>
                      <span className="text-muted">{t('handovers.book_name_label', 'Tên quyển sổ:')}</span>{' '}
                      <strong>{selectedHandover.physical_book_name || t('handovers.default_book', 'Sổ giao ca trực khoa')}</strong>
                    </Col>
                    <Col md={6}>
                      <span className="text-muted">{t('handovers.book_page_label', 'Số trang biên bản:')}</span>{' '}
                      <strong>{selectedHandover.physical_book_page || t('handovers.unspecified_page', 'Chưa ghi trang')}</strong>
                    </Col>
                    <Col md={12}>
                      <span className="text-muted">{t('handovers.book_location_label', 'Vị trí tủ/kệ lưu trữ:')}</span>{' '}
                      <strong>{selectedHandover.physical_storage_location || t('handovers.default_cabinet', 'Tủ hồ sơ phòng trực khoa')}</strong>
                    </Col>
                  </Row>
                </div>
              )}

              {/* Photo Evidence if applicable */}
              {selectedHandover.doc_type === 'IMAGE_UPLOAD' && selectedHandover.file_url && (
                <div className="mb-3">
                  <label className="wd-label">{t('handovers.logbook_photo', 'Ảnh Chụp Trang Sổ Bàn Giao')}</label>
                  <div className="border rounded-2 p-2 text-center bg-light">
                    <img
                      src={selectedHandover.file_url}
                      alt={t('handovers.logbook_alt', 'Ảnh trang sổ bàn giao ca trực')}
                      className="img-fluid rounded"
                      style={{ maxHeight: '350px', cursor: 'pointer' }}
                      onClick={() => setPreviewImage(selectedHandover.file_url || null)}
                    />
                    <div className="small text-muted mt-1">{t('handovers.click_to_zoom', 'Nhấp vào ảnh để phóng to toàn màn hình')}</div>
                  </div>
                </div>
              )}

              {/* External Link if applicable */}
              {selectedHandover.doc_type === 'DOCUMENT_LINK' && selectedHandover.external_link && (
                <div className="p-3 rounded-2 border mb-3 bg-light">
                  <div className="text-muted text-uppercase fw-bold mb-1" style={{ fontSize: '10px' }}>
                    {t('handovers.emr_link_title', 'Đường Dẫn Hồ Sơ Điện Tử')}
                  </div>
                  <a
                    href={selectedHandover.external_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary fw-medium text-break d-inline-flex align-items-center gap-1"
                  >
                    <span>{selectedHandover.external_link}</span>
                    <ExternalLink size={14} />
                  </a>
                </div>
              )}

              {/* Critical Notes */}
              <div className="mb-3">
                <label className="wd-label">{t('handovers.patient_and_orders', 'Tình Hình Người Bệnh Nặng & Y Lệnh Bàn Giao')}</label>
                <div
                  className="p-3 rounded-2 border text-dark"
                  style={{
                    backgroundColor: '#ffffff',
                    borderColor: 'var(--wd-border)',
                    fontSize: '13px',
                    lineHeight: 1.55,
                    whiteSpace: 'pre-line'
                  }}
                >
                  {selectedHandover.critical_notes || t('handovers.no_anomaly', 'Không ghi nhận biến động bất thường.')}
                </div>
              </div>

              {/* Equipment, Records & Patient Assets Verification Card */}
              <div className="p-3 rounded-2 border mb-3" style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' }}>
                <div className="fw-bold text-success small mb-1.5">
                  <span>{t('handovers.asset_section_title', 'Bàn Giao Trang Thiết Bị, Hồ Sơ & Tài Sản Người Bệnh')}</span>
                </div>
                <div className="small text-muted mb-2" style={{ fontSize: '11.5px' }}>
                  {t('handovers.asset_responsible_note', 'Người nhận bàn giao chịu trách nhiệm: Điều dưỡng trưởng thay mặt Trưởng khoa tiếp nhận kiểm đếm. Trưởng khoa nghe báo cáo tổng hợp để chỉ đạo xử lý khi có thiếu hụt.')}
                </div>
                <div className="d-flex flex-column gap-1.5 small text-dark">
                  <div className="d-flex align-items-start gap-1.5">
                    <span>-</span>
                    <span>{t('handovers.check_equipment', 'Trang thiết bị y sinh, máy thở, monitor & cơ sở vật chất: Đầy đủ, vận hành tốt')}</span>
                  </div>
                  <div className="d-flex align-items-start gap-1.5">
                    <span>-</span>
                    <span>{t('handovers.check_records', 'Hồ sơ bệnh án nội trú, kết quả xét nghiệm & y lệnh điều trị: Khớp sổ trực')}</span>
                  </div>
                  <div className="d-flex align-items-start gap-1.5">
                    <span>-</span>
                    <span>{t('handovers.check_patient_assets', 'Tài sản & tư trang người bệnh nội trú/cấp cứu: Đã kiểm kê và bàn giao')}</span>
                  </div>
                </div>
              </div>
            </Modal.Body>

            <Modal.Footer className="border-top py-2.5 d-flex justify-content-between" style={{ borderColor: 'var(--wd-border)' }}>
              <div>
                {selectedHandover.status === 'PENDING_SIGNATURE' &&
                  selectedHandover.logged_by !== currentStaffId && (
                  <button
                    type="button"
                    className="wd-pill-btn-primary d-inline-flex align-items-center gap-1.5"
                    disabled={signHandoverMutation.isPending || isHandoverBlockedStale(selectedHandover)}
                    onClick={() => signHandoverMutation.mutate(selectedHandover.id)}
                  >
                    <PenTool size={14} />
                    <span>
                      {signHandoverMutation.isPending
                        ? t('handovers.signing', 'Đang Ký Nhận...')
                        : t('handovers.sign_action_btn', 'Ký Nhận Bàn Giao Ca')}
                    </span>
                  </button>
                )}
                {selectedHandover.status === 'PENDING_SIGNATURE' &&
                  selectedHandover.logged_by === currentStaffId && (
                  <span className="text-muted small">
                    {t('handovers.self_sign_blocked_note', 'Chờ cán bộ nhận ca ký xác nhận.')}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="wd-pill-btn-outline"
                onClick={() => setShowDetailModal(false)}
              >
                {t('common.close', 'Đóng')}
              </button>
            </Modal.Footer>
          </>
        )}
      </Modal>

      {/* Modal 2: Create Handover */}
      <Modal show={showCreateModal} onHide={() => setShowCreateModal(false)} centered size="lg">
        <Form onSubmit={handleCreateSubmit}>
          <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
            <Modal.Title className="fs-6 fw-bold text-dark">
              {t('handovers.create', 'Lập Biên Bản Bàn Giao Ca Trực')}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <Row className="g-3 mb-3">
              <Col md={4}>
                <label className="wd-label">{t('nav.department', 'Khoa / Phòng Trực')} *</label>
                <select
                  required
                  aria-label={t('nav.department', 'Khoa / Phòng Trực')}
                  value={departmentCode}
                  onChange={(e) => {
                    setDepartmentCode(e.target.value);
                    setOutgoingShiftId('');
                  }}
                  disabled={user?.role === 'DEPARTMENT_HEAD'}
                  className="wd-select w-100"
                >
                  {departments
                    ?.filter((d) => user?.role !== 'DEPARTMENT_HEAD' || d.department_code === (user?.department_code || 'DEP-HSTC'))
                    .map((d) => (
                      <option key={d.department_code} value={d.department_code}>
                        {d.name}
                      </option>
                  ))}
                </select>
              </Col>

              <Col md={4}>
                <label className="wd-label">{t('shifts.assign_shift', 'Ca Trực Bàn Giao')}</label>
                <select
                  aria-label={t('shifts.assign_shift', 'Ca Trực Bàn Giao')}
                  value={outgoingShiftId}
                  onChange={(e) => setOutgoingShiftId(e.target.value)}
                  className="wd-select w-100"
                >
                  <option value="">{t('handovers.select_shift_placeholder', '-- Chọn ca trực bàn giao --')}</option>
                  {(serverShifts || [])
                    .filter((s: any) => !departmentCode || s.department_code === departmentCode)
                    .filter((s: any) => s.status !== 'CANCELLED')
                    .sort((a: any, b: any) => String(b.start_time || '').localeCompare(String(a.start_time || '')))
                    .map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.start_time?.slice(0, 10)} | {s.staff_name || s.staff_id} | {t('handovers.shift_prefix', 'Ca')} {s.shift_type}: {s.start_time?.slice(11, 16)} - {s.end_time?.slice(11, 16)}
                      </option>
                    ))}
                </select>
              </Col>

              <Col md={4}>
                <label className="wd-label">{t('common.status', 'Trạng Thái')} *</label>
                <select
                  aria-label={t('common.status', 'Trạng Thái')}
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as HandoverStatus)}
                  className="wd-select w-100"
                >
                  <option value="PENDING_SIGNATURE">{t('handovers.status_pending', 'Chờ Ký Nhận')} {t('handovers.opt_default_suffix')}</option>
                  <option value="COMPLETED">{t('handovers.status_completed', 'Đã Hoàn Tất')} {t('handovers.opt_paper_suffix')}</option>
                </select>
              </Col>
            </Row>

            {/* Document Option Radio Cards */}
            <div className="mb-3">
              <label className="wd-label mb-2">{t('handovers.form_storage_type', 'Hình Thức Lưu Trữ Biên Bản Bàn Giao')} *</label>
              <Row className="g-2">
                <Col sm={6} md={3}>
                  <div
                    className={`p-2.5 rounded-2 border text-center cursor-pointer transition-all ${
                      docType === 'PHYSICAL_BOOK'
                        ? 'border-primary bg-primary-subtle text-primary fw-bold'
                        : 'bg-light text-secondary'
                    }`}
                    onClick={() => setDocType('PHYSICAL_BOOK')}
                    style={{ cursor: 'pointer' }}
                  >
                    <BookOpen size={18} className="mb-1 d-block mx-auto" />
                    <span style={{ fontSize: '12px' }}>{t('handovers.opt_physical', '1. Sổ Vật Lý Tại Khoa')}</span>
                  </div>
                </Col>

                <Col sm={6} md={3}>
                  <div
                    className={`p-2.5 rounded-2 border text-center cursor-pointer transition-all ${
                      docType === 'IMAGE_UPLOAD'
                        ? 'border-success bg-success-subtle text-success fw-bold'
                        : 'bg-light text-secondary'
                    }`}
                    onClick={() => setDocType('IMAGE_UPLOAD')}
                    style={{ cursor: 'pointer' }}
                  >
                    <Camera size={18} className="mb-1 d-block mx-auto" />
                    <span style={{ fontSize: '12px' }}>{t('handovers.opt_image', '2. Tải Ảnh Chụp Sổ')}</span>
                  </div>
                </Col>

                <Col sm={6} md={3}>
                  <div
                    className={`p-2.5 rounded-2 border text-center cursor-pointer transition-all ${
                      docType === 'DOCUMENT_LINK'
                        ? 'border-info bg-info-subtle text-info fw-bold'
                        : 'bg-light text-secondary'
                    }`}
                    onClick={() => setDocType('DOCUMENT_LINK')}
                    style={{ cursor: 'pointer' }}
                  >
                    <LinkIcon size={18} className="mb-1 d-block mx-auto" />
                    <span style={{ fontSize: '12px' }}>{t('handovers.opt_link', '3. Dán Link Tài Liệu')}</span>
                  </div>
                </Col>

                <Col sm={6} md={3}>
                  <div
                    className={`p-2.5 rounded-2 border text-center cursor-pointer transition-all ${
                      docType === 'TEXT_NOTES'
                        ? 'border-dark bg-secondary-subtle text-dark fw-bold'
                        : 'bg-light text-secondary'
                    }`}
                    onClick={() => setDocType('TEXT_NOTES')}
                    style={{ cursor: 'pointer' }}
                  >
                    <FileText size={18} className="mb-1 d-block mx-auto" />
                    <span style={{ fontSize: '12px' }}>{t('handovers.opt_text', '4. Ghi Chú Trực Tiếp')}</span>
                  </div>
                </Col>
              </Row>
            </div>

            {/* Dynamic Input based on docType */}
            {docType === 'PHYSICAL_BOOK' && (
              <div className="p-3 rounded-2 border mb-3 bg-light">
                <div className="fw-semibold text-dark small mb-2 d-flex align-items-center gap-1.5">
                  <BookOpen size={14} className="text-primary" />
                  <span>{t('handovers.section_physical', 'Khai Báo Định Danh Sổ Bàn Giao Vật Lý')}</span>
                </div>
                <Row className="g-2">
                  <Col md={6}>
                    <label className="form-label small text-muted mb-1">{t('handovers.book_name', 'Tên Quyển Sổ')} *</label>
                    <input
                      type="text"
                      required
                      placeholder={t('handovers.book_placeholder', 'VD: Sổ Giao Ca Cấp Cứu - Quyển 02/2026')}
                      className="wd-input w-100"
                      value={physicalBookName}
                      onChange={(e) => setPhysicalBookName(e.target.value)}
                    />
                  </Col>
                  <Col md={6}>
                    <label className="form-label small text-muted mb-1">{t('handovers.book_page', 'Số Trang Biên Bản')} *</label>
                    <input
                      type="text"
                      required
                      placeholder="Trang 34 - 35"
                      className="wd-input w-100"
                      value={physicalBookPage}
                      onChange={(e) => setPhysicalBookPage(e.target.value)}
                    />
                  </Col>
                  <Col md={12}>
                    <label className="form-label small text-muted mb-1">{t('handovers.book_location', 'Vị Trí Tủ / Kệ Lưu Trữ Tại Khoa')}</label>
                    <input
                      type="text"
                      placeholder={t('handovers.location_placeholder', 'VD: Tủ hồ sơ phòng trực Bác sĩ, ngăn số 2')}
                      className="wd-input w-100"
                      value={physicalStorageLocation}
                      onChange={(e) => setPhysicalStorageLocation(e.target.value)}
                    />
                  </Col>
                </Row>
              </div>
            )}

            {docType === 'IMAGE_UPLOAD' && (
              <div className="p-3 rounded-2 border mb-3 bg-light">
                <div className="fw-semibold text-dark small mb-2 d-flex align-items-center gap-1.5">
                  <Camera size={14} className="text-success" />
                  <span>{t('handovers.section_upload', 'Tải Lên Ảnh Chụp Trang Sổ Đã Ký Tên Hai Bên')}</span>
                </div>
                <Form.Group className="mb-2">
                  <Form.Control
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="wd-input w-100"
                  />
                </Form.Group>
                {fileUrl && (
                  <div className="mt-2 text-center">
                    <img
                      src={fileUrl}
                      alt={t('handovers.preview_alt', 'Xem trước ảnh biên bản bàn giao')}
                      className="img-thumbnail"
                      style={{ maxHeight: '180px' }}
                    />
                    <div className="small text-success mt-1">{t('handovers.image_selected_success', 'Đã chọn ảnh thành công!')}</div>
                  </div>
                )}
              </div>
            )}

            {docType === 'DOCUMENT_LINK' && (
              <div className="p-3 rounded-2 border mb-3 bg-light">
                <div className="fw-semibold text-dark small mb-2 d-flex align-items-center gap-1.5">
                  <LinkIcon size={14} className="text-info" />
                  <span>{t('handovers.document_link', 'Đường Dẫn Tài Liệu Bệnh Viện')}</span>
                </div>
                <input
                  type="url"
                  required
                  placeholder={t('handovers.link_placeholder', 'VD: https://drive.google.com/... hoặc link hệ thống EMR')}
                  className="wd-input w-100"
                  value={externalLink}
                  onChange={(e) => setExternalLink(e.target.value)}
                />
              </div>
            )}

            <Form.Group className="mb-3">
              <div className="d-flex align-items-center justify-content-between mb-1.5">
                <label className="wd-label mb-0">
                  {t('handovers.section_notes', 'Tóm Tắt Tình Hình Bệnh Nhân Nặng & Y Lệnh Bàn Giao')}
                </label>
                <div className="d-flex align-items-center gap-2">
                  <VoiceDictationButton
                    active={showCreateModal}
                    value={criticalNotes}
                    onChange={setCriticalNotes}
                    onError={setVoiceError}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-link text-primary p-0 text-decoration-none small fw-medium"
                    style={{ fontSize: '12px' }}
                    onClick={() => {
                      const sbarTemplate = t('handovers.sbar_template');
                      setCriticalNotes(prev => prev ? `${prev}\n\n${sbarTemplate}` : sbarTemplate);
                    }}
                  >
                    {t('handovers.insert_sbar_btn')}
                  </button>
                </div>
              </div>
              <textarea
                rows={5}
                placeholder={t('handovers.notes_placeholder')}
                value={criticalNotes}
                onChange={(e) => setCriticalNotes(e.target.value)}
                className="wd-input w-100"
              />
              {voiceError && (
                <div className="small text-danger mt-1">
                  {voiceError}
                </div>
              )}
            </Form.Group>

            {/* Equipment, Records & Patient Assets Verification Card */}
            <div className="p-3 rounded-2 border mb-3" style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' }}>
              <div className="fw-bold text-success small mb-1.5">
                <span>{t('handovers.asset_section_title', 'Bàn Giao Trang Thiết Bị, Hồ Sơ & Tài Sản Người Bệnh')}</span>
              </div>
              <div className="small text-muted mb-2" style={{ fontSize: '11.5px' }}>
                {t('handovers.asset_responsible_note', 'Người nhận bàn giao chịu trách nhiệm: Điều dưỡng trưởng thay mặt Trưởng khoa tiếp nhận kiểm đếm. Trưởng khoa nghe báo cáo tổng hợp để chỉ đạo xử lý khi có thiếu hụt.')}
              </div>
              <div className="d-flex flex-column gap-1.5 small text-dark">
                <div className="d-flex align-items-start gap-1.5">
                  <span>-</span>
                  <span>{t('handovers.check_equipment', 'Trang thiết bị y sinh, máy thở, monitor & cơ sở vật chất: Đầy đủ, vận hành tốt')}</span>
                </div>
                <div className="d-flex align-items-start gap-1.5">
                  <span>-</span>
                  <span>{t('handovers.check_records', 'Hồ sơ bệnh án nội trú, kết quả xét nghiệm & y lệnh điều trị: Khớp sổ trực')}</span>
                </div>
                <div className="d-flex align-items-start gap-1.5">
                  <span>-</span>
                  <span>{t('handovers.check_patient_assets', 'Tài sản & tư trang người bệnh nội trú/cấp cứu: Đã kiểm kê và bàn giao')}</span>
                </div>
              </div>
            </div>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5" style={{ borderColor: 'var(--wd-border)' }}>
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setShowCreateModal(false)}
            >
              {t('common.cancel', 'Hủy')}
            </button>
            <button
              type="submit"
              disabled={createHandoverMutation.isPending}
              className="wd-pill-btn-primary"
            >
              {createHandoverMutation.isPending ? t('handovers.saving', 'Đang lưu...') : t('handovers.save_btn', 'Lưu Biên Bản Vào Hệ Thống')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* Modal 3: Fullscreen Image Preview */}
      <Modal show={!!previewImage} onHide={() => setPreviewImage(null)} size="lg" centered>
        <Modal.Header closeButton className="py-2">
          <Modal.Title className="fs-6 fw-bold">{t('handovers.photo_modal_title', 'Ảnh Chụp Sổ Bàn Giao Ca Trực')}</Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-2 text-center bg-dark">
          {previewImage && (
            <img
              src={previewImage}
              alt={t('handovers.logbook_alt', 'Ảnh trang sổ bàn giao ca trực')}
              className="img-fluid"
              style={{ maxHeight: '80vh', objectFit: 'contain' }}
            />
          )}
        </Modal.Body>
      </Modal>
    </Container>
  );
};

export default ShiftHandovers;
