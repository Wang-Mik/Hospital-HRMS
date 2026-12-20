import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
  Plus,
  ExternalLink,
  Info,
  Calendar,
  Clock,
  FileText,
  AlertTriangle
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { leaveApi } from '../api/leaveApi';
import { employeeApi } from '../api/employeeApi';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/useTranslation';
import { TheoryOfNextLoader } from '../components/common/TheoryOfNextLoader';
import { ReportExportToolbar } from '../components/common/ReportExportToolbar';
import { buildRankingSummaryItems } from '../utils/reportCsv';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles';
import { useTableControls } from '../hooks/useTableControls';
import { SortableTh, TablePaginationBar } from '../components/common/DataTableControls';

interface LeaveBalanceItem {
  id: string;
  type: string;
  name: string;
  availableDays: number | string;
  totalDays: number | string;
  note: string;
  badgeLabel?: string;
}

interface UpcomingLeave {
  id: string;
  dateRange: string;
  type: string;
  quantity: string;
  status: 'APPROVED' | 'PENDING' | 'CANCELLED';
}

export const TimeOffLeaves: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isHRorAdmin = hasAnyRole(user, ROLE_GROUPS.HOSPITAL_APPROVERS);
  const isDeptHead = hasAnyRole(user, ROLE_GROUPS.DEPARTMENT_LEADERS);
  const currentStaffId = user?.employee_code || 'EMP-DOC-001';
  const { t, lang } = useTranslation();

  const policyLinks = [
    {
      title: t('timeoff.policy_1_title', 'Lịch nghỉ lễ chính thức 2026 của Nhà nước'),
      desc: t('timeoff.policy_1_desc', 'Quy định các ngày nghỉ lễ, Tết hưởng nguyên lương theo Bộ luật Lao động')
    },
    {
      title: t('timeoff.policy_2_title', 'Quy chế chuyển tiếp phép năm còn dư'),
      desc: t('timeoff.policy_2_desc', 'Tối đa chuyển tiếp 5 ngày sang năm tiếp theo trước ngày 31 tháng 3')
    },
    {
      title: t('timeoff.policy_3_title', 'Quy trình trực bù và hoán đổi ca lâm sàng'),
      desc: t('timeoff.policy_3_desc', 'Hướng dẫn điều phối ca trực bù cho bác sĩ, điều dưỡng khoa Cấp cứu và ICU')
    }
  ];

  const [showRequestModal, setShowRequestModal] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form states
  const [leaveType, setLeaveType] = useState('ANNUAL');
  const [dayPart, setDayPart] = useState<'FULL' | 'FIRST_HALF' | 'SECOND_HALF'>('FULL');
  const [startDate, setStartDate] = useState('2026-10-05');
  const [endDate, setEndDate] = useState('2026-10-08');
  const [leaveReason, setLeaveReason] = useState('');

  // Fetch current employee profile to check gender (e.g. exclude MATERNITY leave for MALE)
  const { data: employeeProfile } = useQuery({
    queryKey: ['employeeDetail', currentStaffId],
    queryFn: () => employeeApi.getById(currentStaffId),
    staleTime: 60000
  });

  const rawGender = user?.gender || employeeProfile?.gender || '';
  const isMale = rawGender.toUpperCase() === 'MALE';

  // Ensure leaveType is never MATERNITY if user is male
  React.useEffect(() => {
    if (isMale && leaveType === 'MATERNITY') {
      setLeaveType('ANNUAL');
    }
  }, [isMale, leaveType]);

  // TanStack Query: Fetch live balances from hrm_db
  const { data: serverBalances } = useQuery({
    queryKey: ['leaveBalances', currentStaffId],
    queryFn: () => leaveApi.getBalances(currentStaffId, 2026),
    staleTime: 10000
  });

  // TanStack Query: Fetch live leave requests from hrm_db
  const { data: serverRequests, isLoading: isRequestsLoading } = useQuery({
    queryKey: ['leaveRequests', currentStaffId],
    queryFn: () => leaveApi.getRequests(currentStaffId),
    staleTime: 10000
  });

  // Department Head: Fetch department leave requests
  const { data: deptLeaves = [], isLoading: isDeptLeavesLoading } = useQuery<any[]>({
    queryKey: ['deptLeaves', user?.department_code],
    queryFn: () => leaveApi.getAllRequests({ department_code: user?.department_code }),
    enabled: isDeptHead
  });

  const deptLeaveActionMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'DEPT_APPROVED' | 'REJECTED' }) =>
      leaveApi.updateRequestStatus(id, status),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['deptLeaves'] });
      queryClient.invalidateQueries({ queryKey: ['leaveRequests'] });
      setSuccessMsg(
        vars.status === 'DEPT_APPROVED'
          ? t('admin.dept_approved_toast', 'Trưởng khoa đã phê duyệt đơn nghỉ phép thành công. Đang chuyển Phòng Nhân Sự xác nhận.')
          : t('admin.toast_leave_status_rejected', 'Từ Chối')
      );
      setTimeout(() => setSuccessMsg(null), 4000);
    },
    onError: (err: any) => {
      setSuccessMsg(`${t('common.error')}: ${err.response?.data?.message || err.message}`);
    }
  });

  // Tab & Deep-link State
  const [searchParams, setSearchParams] = useSearchParams();
  const queryTab = searchParams.get('tab') as 'my_leaves' | 'dept_approvals' | 'policies' | null;
  const pendingDeptCount = deptLeaves.filter((r: any) => r.status === 'PENDING').length;

  const [activeTab, setActiveTab] = useState<'my_leaves' | 'dept_approvals' | 'policies'>(() => {
    if (queryTab && ['my_leaves', 'dept_approvals', 'policies'].includes(queryTab)) {
      return queryTab;
    }
    return isDeptHead && pendingDeptCount > 0 ? 'dept_approvals' : 'my_leaves';
  });

  // Sync state with query param
  useEffect(() => {
    if (queryTab && ['my_leaves', 'dept_approvals', 'policies'].includes(queryTab) && queryTab !== activeTab) {
      setActiveTab(queryTab);
    }
  }, [queryTab]);

  // Reactive switch for Dept Head if pending requests arrive and no explicit queryTab was provided
  useEffect(() => {
    if (isDeptHead && !queryTab && pendingDeptCount > 0 && activeTab === 'my_leaves') {
      setActiveTab('dept_approvals');
    }
  }, [isDeptHead, pendingDeptCount, queryTab]);

  const handleTabChange = (newTab: 'my_leaves' | 'dept_approvals' | 'policies') => {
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

  // Helper for displaying day numbers
  const formatDays = (val: number | string) => {
    const num = Number(val) || 0;
    return Number.isInteger(num) ? num.toString() : num.toFixed(1);
  };

  // Mutation: Submit leave request
  const submitLeaveMutation = useMutation({
    mutationFn: (payload: any) => leaveApi.submitRequest(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaveRequests'] });
      queryClient.invalidateQueries({ queryKey: ['leaveBalances'] });
      setShowRequestModal(false);
      setSuccessMsg(t('timeoff.submit_success_msg', 'Đề nghị nghỉ phép đã được gửi đến Trưởng khoa phê duyệt thành công!'));
      setTimeout(() => setSuccessMsg(null), 4000);
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || err.message || t('common.error_occurred', 'Không thể gửi đề nghị nghỉ phép');
      setSuccessMsg(`${t('common.error', 'Lỗi')}: ${msg}`);
    }
  });

  const handleSubmitLeave = (e: React.FormEvent) => {
    e.preventDefault();
    const isHalfDay = dayPart !== 'FULL';
    let calculatedDays = 1.0;
    if (isHalfDay) {
      calculatedDays = 0.5;
    } else {
      const startMs = new Date(startDate).getTime();
      const endMs = new Date(endDate).getTime();
      const diffDays = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1;
      calculatedDays = diffDays > 0 ? diffDays : 1.0;
    }

    submitLeaveMutation.mutate({
      staff_id: currentStaffId,
      start_date: startDate,
      end_date: isHalfDay ? startDate : endDate,
      leave_type: leaveType,
      day_part: dayPart,
      days_requested: calculatedDays,
      reason: leaveReason || (isHalfDay
        ? `${t('timeoff.duration', 'Nghỉ')} 0.5 ${t('timeoff.days_short', 'ngày')} (${dayPart === 'FIRST_HALF' ? t('timeoff.morning_short', 'Buổi sáng') : t('timeoff.afternoon_short', 'Buổi chiều')})`
        : t('timeoff.default_annual_reason', 'Nghỉ phép thường niên theo quy định.'))
    });
  };

  const getLeaveTypeName = (type: string) => {
    switch (type) {
      case 'ANNUAL':
        return t('timeoff.annual_leave', 'Phép Thường Niên');
      case 'SICK':
        return t('timeoff.sick_leave', 'Nghỉ Ốm Hưởng BHXH');
      case 'MATERNITY':
        return t('timeoff.maternity_leave', 'Nghỉ Thai Sản');
      case 'UNPAID':
        return t('timeoff.unpaid_leave', 'Nghỉ Không Hưởng Lương');
      case 'COMPENSATORY':
        return t('timeoff.compensatory_leave', 'Nghỉ Bù Ca Trực');
      case 'BEREAVEMENT':
        return t('leave_type.BEREAVEMENT', 'Nghỉ Việc Riêng / Tang Chế');
      case 'MARRIAGE':
        return t('leave_type.MARRIAGE', 'Nghỉ Kết Hôn');
      default:
        return `${type} Leave`;
    }
  };

  // Map server balances directly from database (exclude MATERNITY for male employees)
  const currentMonthPrefix = new Date().toISOString().slice(0, 7);
  const currentYearPrefix = new Date().toISOString().slice(0, 4);
  const getApprovedBhxhDays = (leaveType: string, prefix: string) => {
    const reqs = Array.isArray(serverRequests) ? serverRequests : [];
    return reqs
      .filter((r: any) => r.leave_type === leaveType && r.status === 'APPROVED' && String(r.start_date || '').startsWith(prefix))
      .reduce((acc: number, r: any) => acc + Number(r.days_requested || 0), 0);
  };

  const displayBalances: LeaveBalanceItem[] = (serverBalances && serverBalances.length > 0)
    ? serverBalances
        .filter((b: any) => !isMale || b.leave_type !== 'MATERNITY')
        .map((b: any) => {
        const remaining = b.remaining_days !== undefined ? Number(b.remaining_days) : (Number(b.total_days) - Number(b.used_days));
        const isBhxh = b.leave_type === 'SICK' || b.leave_type === 'MATERNITY';
        if (isBhxh) {
          const usedMonth = getApprovedBhxhDays(b.leave_type, currentMonthPrefix);
          const usedYear = Math.max(Number(b.used_days || 0), getApprovedBhxhDays(b.leave_type, currentYearPrefix));
          return {
            id: b.leave_type.toLowerCase(),
            type: b.leave_type,
            name: b.leave_type === 'SICK'
              ? (lang === 'vi' ? 'Ngày đã nghỉ BHXH trong năm / tháng' : 'BHXH Sick Days Used (Month / Year)')
              : getLeaveTypeName(b.leave_type),
            availableDays: `${formatDays(usedMonth)} / ${formatDays(usedYear)}`,
            totalDays: formatDays(usedYear),
            badgeLabel: lang === 'vi' ? 'Đã nghỉ (Tháng / Năm)' : 'Used (Month / Year)',
            note: lang === 'vi'
              ? `Tháng ${currentMonthPrefix}: ${formatDays(usedMonth)} ngày | Năm ${currentYearPrefix}: ${formatDays(usedYear)} ngày (không trừ phép năm)`
              : `Month ${currentMonthPrefix}: ${formatDays(usedMonth)} days | Year ${currentYearPrefix}: ${formatDays(usedYear)} days`
          };
        }
        return {
          id: b.leave_type.toLowerCase(),
          type: b.leave_type,
          name: getLeaveTypeName(b.leave_type),
          availableDays: formatDays(remaining),
          totalDays: formatDays(b.total_days),
          note: `${t('timeoff.accrual_cycle', 'Chu kỳ tích lũy')} ${b.accrual_year || 2026} | ${t('timeoff.used_label', 'Đã sử dụng')}: ${formatDays(b.used_days)} ${t('timeoff.days_short', 'ngày')}`
        };
      })
    : [];

  // Map server requests directly from database
  const displayRequests: UpcomingLeave[] = (serverRequests && serverRequests.length > 0)
    ? serverRequests.map((r: any) => {
        let quantityStr = `1 ${t('timeoff.days_short', 'ngày')}`;
        if (r.day_part === 'FIRST_HALF') {
          quantityStr = `0.5 ${t('timeoff.days_short', 'ngày')} (${t('timeoff.morning_short', 'Sáng')})`;
        } else if (r.day_part === 'SECOND_HALF') {
          quantityStr = `0.5 ${t('timeoff.days_short', 'ngày')} (${t('timeoff.afternoon_short', 'Chiều')})`;
        } else if (r.days_requested) {
          quantityStr = `${formatDays(r.days_requested)} ${t('timeoff.days_short', 'ngày')}`;
        }

        const dateRangeStr = (r.day_part && r.day_part !== 'FULL') || r.start_date === r.end_date
          ? `${r.start_date}`
          : `${r.start_date} - ${r.end_date}`;

        return {
          id: String(r.id),
          dateRange: dateRangeStr,
          type: r.leave_type === 'ANNUAL' ? t('leave_type.ANNUAL', 'Phép năm') : (t(`leave_type.${r.leave_type}`, r.leave_type)),
          quantity: quantityStr,
          status: r.status
        };
      })
    : [];

  const myLeavesTable = useTableControls(displayRequests, {
    initialSortKey: 'dateRange',
    initialSortDir: 'desc',
    initialPageSize: 100
  });

  const deptLeavesTable = useTableControls(deptLeaves, {
    initialSortKey: 'start_date',
    initialSortDir: 'desc',
    initialPageSize: 100,
    accessors: {
      staff: (lr: any) => lr.staff_name || lr.staff_id || '',
      leave_type: (lr: any) => lr.leave_type || '',
      start_date: (lr: any) => lr.start_date || '',
      days: (lr: any) => Number(lr.days_requested || (lr.day_part !== 'FULL' ? 0.5 : 1.0)),
      status: (lr: any) => lr.status || ''
    }
  });

  return (
    <Container fluid className="px-0">
      {/* Page Header */}
      <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="wd-page-title">{t('timeoff.title', 'Quản Lý Nghỉ Phép')}</h1>
          <p className="wd-page-subtitle">
            {isMale
              ? t('timeoff.subtitle_male', 'Quản lý phép năm, nghỉ ốm bảo hiểm và bù trực')
              : t('timeoff.subtitle', 'Quản lý phép năm, nghỉ ốm bảo hiểm, nghỉ thai sản và bù trực')}
          </p>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <ReportExportToolbar
            compact
            filename="report_nghi_phep"
            title={lang === 'vi' ? 'Báo Cáo Nghỉ Phép & BHXH Theo Tháng' : 'Monthly Leave & BHXH Report'}
            columns={[
              { key: 'staff_id', label: lang === 'vi' ? 'Mã NV' : 'Staff ID' },
              { key: 'staff_name', label: lang === 'vi' ? 'Họ tên' : 'Staff Name' },
              { key: 'leave_type', label: lang === 'vi' ? 'Loại nghỉ' : 'Leave Type', formatter: (v) => v === 'ANNUAL' ? 'Phép năm' : v === 'SICK' ? 'Nghỉ ốm (BHXH)' : v === 'MATERNITY' ? 'Thai sản (BHXH)' : v === 'UNPAID' ? 'Không lương' : v || '-' },
              { key: 'reason', label: lang === 'vi' ? 'Lý do xin nghỉ' : 'Reason', formatter: (v) => v || '-' },
              { key: 'start_date', label: lang === 'vi' ? 'Từ ngày' : 'Start Date' },
              { key: 'end_date', label: lang === 'vi' ? 'Đến ngày' : 'End Date' },
              { key: 'days_requested', label: lang === 'vi' ? 'Số ngày' : 'Days' },
              { key: 'substitute_staff_name', label: lang === 'vi' ? 'Bàn giao trực/công việc' : 'Handover Staff', formatter: (v, r: any) => v || r.substitute_staff_id || '-' },
              { key: 'status', label: lang === 'vi' ? 'Trạng thái' : 'Status', formatter: (v) => v === 'APPROVED' ? 'Đã duyệt' : v === 'REJECTED' ? 'Từ chối' : 'Chờ duyệt' }
            ]}
            rows={(Array.isArray(deptLeaves) && deptLeaves.length > 0) ? deptLeaves : (Array.isArray(serverRequests) ? serverRequests : [])}
            monthlyReport={{
              dateKeys: ['start_date', 'created_at'],
              buildReport: (filtered, month) => {
                const byStaff = new Map<string, { staff_id: string; staff_name: string; department_code: string; annual_days: number; bhxh_days: number; unpaid_days: number; other_days: number; total_days: number; request_count: number }>();
                filtered.forEach((r: any) => {
                  const sid = r.staff_id || currentStaffId;
                  const sname = r.staff_name || sid;
                  const dept = r.department_code || r.department_name || '-';
                  const cur = byStaff.get(sid) || { staff_id: sid, staff_name: sname, department_code: dept, annual_days: 0, bhxh_days: 0, unpaid_days: 0, other_days: 0, total_days: 0, request_count: 0 };
                  const days = Number(r.days_requested || 0);
                  cur.total_days += days;
                  if (r.leave_type === 'ANNUAL') cur.annual_days += days;
                  else if (r.leave_type === 'SICK' || r.leave_type === 'MATERNITY') cur.bhxh_days += days;
                  else if (r.leave_type === 'UNPAID') cur.unpaid_days += days;
                  else cur.other_days += days;
                  cur.request_count += 1;
                  byStaff.set(sid, cur);
                });
                const summaryRows = Array.from(byStaff.values()).sort((a, b) => b.total_days - a.total_days);
                const totalBhxh = summaryRows.reduce((s, x) => s + x.bhxh_days, 0);
                const totalAnnual = summaryRows.reduce((s, x) => s + x.annual_days, 0);
                const ranking = buildRankingSummaryItems(summaryRows, {
                  labelKey: 'staff_name',
                  valueKey: 'total_days',
                  totalLabel: lang === 'vi' ? 'Tổng ngày nghỉ' : 'Total Leave Days',
                  maxLabel: lang === 'vi' ? 'Nghỉ nhiều nhất' : 'Highest Leave',
                  minLabel: lang === 'vi' ? 'Nghỉ ít nhất' : 'Lowest Leave',
                  unit: lang === 'vi' ? 'ngày' : 'days'
                });
                return {
                  title: lang === 'vi' ? `Báo Cáo Nghỉ Phép & Chế Độ BHXH Tháng ${month}` : `Leave & BHXH Report (${month})`,
                  subtitle: lang === 'vi' ? 'Thống kê tổng số ngày nghỉ theo từng cán bộ y tế (phân rã phép năm, BHXH, không lương)' : 'Monthly leave & BHXH breakdown per employee',
                  filename: `report_nghi_phep_${month}`,
                  summaryItems: [
                    ...ranking,
                    { label: lang === 'vi' ? 'Tổng phép năm' : 'Total Annual', value: `${totalAnnual} ${lang === 'vi' ? 'ngày' : 'days'}` },
                    { label: lang === 'vi' ? 'Tổng đã nghỉ BHXH' : 'Total BHXH', value: `${totalBhxh} ${lang === 'vi' ? 'ngày' : 'days'}` },
                    { label: lang === 'vi' ? 'Số nhân sự phát sinh' : 'Staff Count', value: summaryRows.length }
                  ],
                  columns: [
                    { key: 'staff_id', label: lang === 'vi' ? 'Mã NV' : 'Staff ID' },
                    { key: 'staff_name', label: lang === 'vi' ? 'Họ tên' : 'Staff Name' },
                    { key: 'department_code', label: lang === 'vi' ? 'Khoa' : 'Dept' },
                    { key: 'annual_days', label: lang === 'vi' ? 'Phép năm (ngày)' : 'Annual' },
                    { key: 'bhxh_days', label: lang === 'vi' ? 'Đã nghỉ BHXH (ngày)' : 'BHXH' },
                    { key: 'unpaid_days', label: lang === 'vi' ? 'Không lương (ngày)' : 'Unpaid' },
                    { key: 'other_days', label: lang === 'vi' ? 'Loại khác (ngày)' : 'Other' },
                    { key: 'total_days', label: lang === 'vi' ? 'Tổng ngày nghỉ' : 'Total' },
                    { key: 'request_count', label: lang === 'vi' ? 'Số đơn' : 'Requests' }
                  ],
                  rows: summaryRows
                };
              }
            }}
          />
          <button
            type="button"
            className="wd-pill-btn-primary"
            onClick={() => setShowRequestModal(true)}
          >
            <Plus size={15} />
            <span>{t('timeoff.leave_registration', 'Xin Nghỉ Phép / Vắng Mặt')}</span>
          </button>
        </div>
      </div>

      {successMsg && (
        <Alert
          variant={successMsg.startsWith(t('common.error', 'Lỗi')) ? 'danger' : 'success'}
          dismissible
          onClose={() => setSuccessMsg(null)}
          className="mb-4 py-2.5 small rounded-2"
        >
          {successMsg}
        </Alert>
      )}

      {/* Admin/HR Approval Portal Jump Banner */}
      {isHRorAdmin && (
        <div
          className="py-2.5 px-3 mb-4 rounded-3 d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 border"
          style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0', color: '#166534' }}
        >
          <div className="d-flex align-items-center gap-2 small">
            <Info size={16} className="text-success flex-shrink-0" />
            <span className="fw-medium">
              {t('timeoff.viewing_personal_notice', 'Bạn đang xem lịch nghỉ cá nhân. Để xem và phê duyệt danh sách đơn xin nghỉ phép của cán bộ toàn viện:')}
            </span>
          </div>
          <Link
            to="/hr?tab=leaves"
            className="btn btn-sm btn-success rounded-pill px-3 py-1 text-nowrap fw-semibold shadow-sm align-self-start align-self-sm-center"
            style={{ fontSize: '12px' }}
          >
            {t('timeoff.go_to_hr_approval', 'Vào Cổng Phê Duyệt Viện')} -&gt;
          </Link>
        </div>
      )}

      {/* Emergency Sticky Banner for Dept Head */}
      {isDeptHead && pendingDeptCount > 0 && activeTab !== 'dept_approvals' && (
        <Alert
          variant="warning"
          className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 py-2.5 px-3 mb-4 shadow-xs border-warning"
        >
          <div className="d-flex align-items-center gap-2">
            <AlertTriangle size={18} className="text-warning-emphasis flex-shrink-0" />
            <span className="fw-medium small">
              {t('admin.dept_leave_pending_alert', 'Khoa của bạn đang có')} <strong>{pendingDeptCount}</strong> {t('admin.dept_leave_pending_suffix', 'đơn xin nghỉ phép/đổi ca chờ duyệt khẩn cấp.')}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-warning px-3 py-1 fw-semibold text-dark shadow-xs"
            onClick={() => handleTabChange('dept_approvals')}
          >
            {t('admin.review_now', 'Chuyển sang duyệt ngay')} -&gt;
          </button>
        </Alert>
      )}

      {/* Navigation Tabs */}
      <div className="wd-tabs mb-4">
        <button
          type="button"
          className={`wd-tab-btn ${activeTab === 'my_leaves' ? 'active' : ''}`}
          onClick={() => handleTabChange('my_leaves')}
        >
          <span>{t('timeoff.tab_my_leaves', 'Đơn Của Tôi & Hạn Mức')}</span>
        </button>

        {isDeptHead && (
          <button
            type="button"
            className={`wd-tab-btn ${activeTab === 'dept_approvals' ? 'active' : ''}`}
            onClick={() => handleTabChange('dept_approvals')}
          >
            <span>{t('timeoff.tab_dept_approvals', 'Phê Duyệt Của Khoa')}</span>
            {pendingDeptCount > 0 ? (
              <Badge bg="danger" pill className="ms-2 font-mono">
                {pendingDeptCount}
              </Badge>
            ) : (
              <span className="badge rounded-pill bg-light text-dark ms-2">{deptLeaves.length}</span>
            )}
          </button>
        )}

        <button
          type="button"
          className={`wd-tab-btn ${activeTab === 'policies' ? 'active' : ''}`}
          onClick={() => handleTabChange('policies')}
        >
          <span>{t('timeoff.tab_policies', 'Chính Sách & Quy Định')}</span>
        </button>
      </div>

      {/* TAB 1: MY LEAVES & BALANCES */}
      {activeTab === 'my_leaves' && (
        <div>
          {/* 2-Column Layout */}
          <Row className="g-4">
            {/* COLUMN 1 (LEFT): AVAILABLE BALANCE */}
            <Col lg={6}>
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="text-muted fw-semibold" style={{ fontSize: '12px' }}>
                  {t('timeoff.available_balance_title', 'Hạn Mức Phép Còn Lại')}
                </span>
                <span className="text-muted" style={{ fontSize: '11px' }}>
                  {t('common.year', 'Năm')} 2026
                </span>
              </div>

              <div className="wd-card mb-4">
                <div className="p-0">
                  {displayBalances.map((item, idx) => {
                    const isLast = idx === displayBalances.length - 1;
                    return (
                      <div
                        key={item.id}
                        className={`p-3 px-4 d-flex align-items-center justify-content-between ${
                          !isLast ? 'border-bottom' : ''
                        }`}
                        style={{ borderColor: 'var(--wd-border-light)' }}
                      >
                        <div>
                          <div className="fw-semibold text-dark" style={{ fontSize: '14px' }}>
                            {item.name}
                          </div>
                          <div className="text-muted" style={{ fontSize: '12px' }}>
                            {item.note}
                          </div>
                        </div>

                        <div className="text-end ps-3">
                          <div
                            className="fw-bold font-mono text-dark"
                            style={{ fontSize: '1.65rem', lineHeight: 1.1 }}
                          >
                            {item.availableDays}
                          </div>
                          <div className="text-muted fw-semibold" style={{ fontSize: '11px' }}>
                            {item.badgeLabel || t('timeoff.available_days_badge', 'Ngày Khả Dụng')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Col>

            {/* COLUMN 2 (RIGHT): UPCOMING TIME OFF */}
            <Col lg={6}>
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="text-muted fw-semibold" style={{ fontSize: '12px' }}>
                  {t('timeoff.upcoming_title', 'Lịch Nghỉ Sắp Tới')}
                </span>
                <span className="wd-badge-neutral" style={{ fontSize: '11px' }}>
                  {displayRequests.length} {t('timeoff.plans_count', 'Kế Hoạch')}
                </span>
              </div>

              {/* Table Card */}
              <div className="wd-card mb-4">
                <div className="table-responsive">
                  <table className="wd-table">
                    <thead>
                      <tr>
                        <SortableTh label={t('timeoff.time_range', 'Thời Gian Nghỉ')} sortKey="dateRange" activeSortKey={myLeavesTable.sortKey} sortDir={myLeavesTable.sortDir} onSort={myLeavesTable.toggleSort} />
                        <SortableTh label={t('timeoff.leave_type', 'Loại Nghỉ Phép')} sortKey="type" activeSortKey={myLeavesTable.sortKey} sortDir={myLeavesTable.sortDir} onSort={myLeavesTable.toggleSort} />
                        <SortableTh label={t('timeoff.duration', 'Thời Lượng')} sortKey="quantity" activeSortKey={myLeavesTable.sortKey} sortDir={myLeavesTable.sortDir} onSort={myLeavesTable.toggleSort} />
                        <SortableTh label={t('common.status', 'Trạng Thái')} sortKey="status" activeSortKey={myLeavesTable.sortKey} sortDir={myLeavesTable.sortDir} onSort={myLeavesTable.toggleSort} className="text-end" />
                      </tr>
                    </thead>
                    <tbody>
                      {isRequestsLoading ? (
                        <TheoryOfNextLoader isTableBody columns={4} rows={3} />
                      ) : myLeavesTable.pagedRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="text-center py-4 text-muted">
                            {t('timeoff.no_upcoming', 'Chưa có lịch nghỉ phép nào được lên kế hoạch.')}
                          </td>
                        </tr>
                      ) : (
                        myLeavesTable.pagedRows.map((leave) => (
                          <tr key={leave.id}>
                            <td className="fw-semibold text-dark">
                              {leave.dateRange}
                            </td>
                            <td className="text-secondary">
                              {leave.type}
                            </td>
                            <td className="fw-bold font-mono text-dark">
                              {leave.quantity}
                            </td>
                            <td className="text-end">
                              {leave.status === 'APPROVED' ? (
                                <span className="wd-badge-success">
                                  {t('common.approved', 'Đã Phê Duyệt')}
                                </span>
                              ) : leave.status === 'CANCELLED' ? (
                                <span className="wd-badge-neutral">
                                  {t('status.cancelled', 'Đã Hủy')}
                                </span>
                              ) : (
                                <span className="wd-badge-warning">
                                  {t('common.pending', 'Chờ Duyệt')}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <TablePaginationBar
                  page={myLeavesTable.page}
                  totalPages={myLeavesTable.totalPages}
                  totalItems={myLeavesTable.totalItems}
                  startIdx={myLeavesTable.startIdx}
                  endIdx={myLeavesTable.endIdx}
                  pageSize={myLeavesTable.pageSize}
                  onPageChange={myLeavesTable.setPage}
                  onPageSizeChange={myLeavesTable.setPageSize}
                />
              </div>
            </Col>
          </Row>
        </div>
      )}

      {/* TAB 2: DEPARTMENT APPROVALS (FOR DEPT HEAD) */}
      {activeTab === 'dept_approvals' && isDeptHead && (
        <div className="wd-card p-4 mb-4 border-start border-4 border-primary">
          <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 mb-3 pb-3 border-bottom">
            <div>
              <h2 className="h6 fw-bold text-dark d-flex align-items-center gap-2 mb-1">
                <Calendar size={18} className="text-primary" />
                <span>{t('admin.dept_leave_approval_title')} ({user?.department_code || t('departments.clinical_dept')})</span>
              </h2>
              <p className="text-muted small mb-0">
                {t('admin.dept_leave_approval_subtitle')}
              </p>
            </div>
            <span className="badge rounded-pill bg-primary bg-opacity-10 text-primary py-1.5 px-3 font-monospace">
              {deptLeaves.filter((r: any) => r.status === 'PENDING').length} {t('timeoff.dept_pending_badge')}
            </span>
          </div>

          <div className="table-responsive">
            <table className="wd-table w-100">
              <thead>
                <tr>
                  <SortableTh label={t('timeoff.col_staff')} sortKey="staff" activeSortKey={deptLeavesTable.sortKey} sortDir={deptLeavesTable.sortDir} onSort={deptLeavesTable.toggleSort} />
                  <SortableTh label={t('timeoff.col_leave_type')} sortKey="leave_type" activeSortKey={deptLeavesTable.sortKey} sortDir={deptLeavesTable.sortDir} onSort={deptLeavesTable.toggleSort} />
                  <SortableTh label={t('timeoff.col_dates')} sortKey="start_date" activeSortKey={deptLeavesTable.sortKey} sortDir={deptLeavesTable.sortDir} onSort={deptLeavesTable.toggleSort} />
                  <SortableTh label={t('timeoff.col_days')} sortKey="days" activeSortKey={deptLeavesTable.sortKey} sortDir={deptLeavesTable.sortDir} onSort={deptLeavesTable.toggleSort} />
                  <th>{t('timeoff.col_reason')}</th>
                  <SortableTh label={t('timeoff.col_status')} sortKey="status" activeSortKey={deptLeavesTable.sortKey} sortDir={deptLeavesTable.sortDir} onSort={deptLeavesTable.toggleSort} />
                  <th className="text-end">{t('timeoff.col_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {isDeptLeavesLoading ? (
                  <tr>
                    <td colSpan={7} className="text-center py-3 text-muted">{t('timeoff.dept_loading')}</td>
                  </tr>
                ) : deptLeavesTable.pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-3 text-muted">{t('timeoff.dept_empty')}</td>
                  </tr>
                ) : (
                  deptLeavesTable.pagedRows.map((lr: any) => (
                    <tr key={lr.id}>
                      <td>
                        <div className="fw-semibold text-dark">{lr.staff_name || lr.staff_id}</div>
                        <div className="text-muted small font-monospace">{lr.staff_id} | {lr.role}</div>
                      </td>
                      <td>
                        <span className="badge bg-light text-dark border">{lr.leave_type}</span>
                      </td>
                      <td className="small text-nowrap">
                        {lr.start_date?.slice(0, 10)}
                        {lr.end_date && lr.end_date !== lr.start_date && ` - ${lr.end_date?.slice(0, 10)}`}
                      </td>
                      <td>
                        <strong>{lr.days_requested || (lr.day_part !== 'FULL' ? '0.5' : '1.0')} {t('timeoff.days_unit')}</strong>
                      </td>
                      <td style={{ maxWidth: '180px' }} className="text-truncate small" title={lr.reason}>
                        {lr.reason || '-'}
                      </td>
                      <td>
                        {(() => {
                          switch (lr.status) {
                            case 'PENDING':
                              return <span className="badge bg-warning text-dark">{t('timeoff.badge_submitted')}</span>;
                            case 'DEPT_APPROVED':
                              return <span className="badge bg-info text-white">{t('timeoff.badge_dept_approved')}</span>;
                            case 'APPROVED':
                              return <span className="badge bg-success text-white">{t('timeoff.badge_completed')}</span>;
                            case 'REJECTED':
                              return <span className="badge bg-danger text-white">{t('timeoff.badge_rejected')}</span>;
                            default:
                              return <span className="badge bg-secondary">{lr.status}</span>;
                          }
                        })()}
                      </td>
                      <td className="text-end">
                        {lr.status === 'PENDING' ? (
                          <div className="d-flex align-items-center justify-content-end gap-1.5">
                            <button
                              type="button"
                              className="btn btn-sm btn-success py-1 px-3 fw-semibold shadow-xs"
                              disabled={deptLeaveActionMutation.isPending}
                              onClick={() => deptLeaveActionMutation.mutate({ id: lr.id, status: 'DEPT_APPROVED' })}
                            >
                              {t('timeoff.btn_approve')}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger py-1 px-2"
                              disabled={deptLeaveActionMutation.isPending}
                              onClick={() => deptLeaveActionMutation.mutate({ id: lr.id, status: 'REJECTED' })}
                            >
                              {t('timeoff.btn_reject')}
                            </button>
                          </div>
                        ) : (
                          <span className="text-muted small">{t('timeoff.processed_lbl')}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <TablePaginationBar
            page={deptLeavesTable.page}
            totalPages={deptLeavesTable.totalPages}
            totalItems={deptLeavesTable.totalItems}
            startIdx={deptLeavesTable.startIdx}
            endIdx={deptLeavesTable.endIdx}
            pageSize={deptLeavesTable.pageSize}
            onPageChange={deptLeavesTable.setPage}
            onPageSizeChange={deptLeavesTable.setPageSize}
          />
        </div>
      )}

      {/* TAB 3: POLICIES & REGULATIONS */}
      {activeTab === 'policies' && (
        <div className="wd-card p-4 mb-4">
          <div className="mb-3 pb-2 border-bottom">
            <h2 className="h6 fw-bold text-dark mb-1">
              {t('timeoff.policy_title', 'Chính Sách & Hướng Dẫn Liên Quan')}
            </h2>
            <p className="text-muted small mb-0">
              {t('timeoff.policy_subtitle', 'Quy định chế độ nghỉ phép năm, nghỉ lễ Tết và quy trình bù trực lâm sàng theo chuẩn y tế.')}
            </p>
          </div>

          <div className="p-0">
            {policyLinks.map((link, idx) => {
              const isLast = idx === policyLinks.length - 1;
              return (
                <div
                  key={idx}
                  className={`p-3 px-4 d-flex align-items-center justify-content-between ${
                    !isLast ? 'border-bottom' : ''
                  }`}
                  style={{ borderColor: 'var(--wd-border-light)' }}
                >
                  <div>
                    <div className="fw-semibold text-dark" style={{ fontSize: '14px' }}>
                      {link.title}
                    </div>
                    <div className="text-muted" style={{ fontSize: '12px' }}>
                      {link.desc}
                    </div>
                  </div>
                  <ExternalLink size={16} className="text-muted flex-shrink-0 ms-3" />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Request Time Off Modal */}
      <Modal show={showRequestModal} onHide={() => setShowRequestModal(false)} centered>
        <Form onSubmit={handleSubmitLeave}>
          <Modal.Header closeButton className="border-bottom py-3" style={{ borderColor: 'var(--wd-border)' }}>
            <Modal.Title className="fw-bold fs-6 text-dark">
              {t('timeoff.leave_registration', 'Đăng Ký Nghỉ Phép / Vắng Mặt')}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <Form.Group className="mb-3">
              <label className="wd-label">
                {t('timeoff.leave_type', 'Loại Nghỉ Phép')}
              </label>
              <select
                aria-label={t('timeoff.leave_type', 'Loại Nghỉ Phép')}
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="wd-select w-100"
              >
                <option value="ANNUAL">{t('timeoff.annual_leave', 'Phép Thường Niên')}</option>
                <option value="SICK">{t('timeoff.sick_leave', 'Nghỉ Ốm Hưởng BHXH')}</option>
                {!isMale && (
                  <option value="MATERNITY">{t('timeoff.maternity_leave', 'Nghỉ Thai Sản')}</option>
                )}
                <option value="COMPENSATORY">{t('timeoff.compensatory_leave', 'Nghỉ Bù Ca Trực')}</option>
                <option value="UNPAID">{t('timeoff.unpaid_leave', 'Nghỉ Không Hưởng Lương')}</option>
              </select>
            </Form.Group>

            <Form.Group className="mb-3">
              <label className="wd-label">
                {t('timeoff.duration', 'Thời Lượng Nghỉ')}
              </label>
              <div className="d-flex flex-wrap gap-2 pt-1">
                <label
                  className={`wd-pill-btn cursor-pointer ${dayPart === 'FULL' ? 'wd-pill-btn-primary' : 'wd-pill-btn-outline'}`}
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                >
                  <input
                    type="radio"
                    name="dayPart"
                    value="FULL"
                    checked={dayPart === 'FULL'}
                    onChange={() => setDayPart('FULL')}
                    className="d-none"
                  />
                  <span>{t('timeoff.full_day', 'Cả ngày')}</span>
                </label>
                <label
                  className={`wd-pill-btn cursor-pointer ${dayPart === 'FIRST_HALF' ? 'wd-pill-btn-primary' : 'wd-pill-btn-outline'}`}
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                >
                  <input
                    type="radio"
                    name="dayPart"
                    value="FIRST_HALF"
                    checked={dayPart === 'FIRST_HALF'}
                    onChange={() => {
                      setDayPart('FIRST_HALF');
                      setEndDate(startDate);
                    }}
                    className="d-none"
                  />
                  <span>{t('timeoff.morning_half', 'Nửa ngày - Buổi sáng')}</span>
                </label>
                <label
                  className={`wd-pill-btn cursor-pointer ${dayPart === 'SECOND_HALF' ? 'wd-pill-btn-primary' : 'wd-pill-btn-outline'}`}
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                >
                  <input
                    type="radio"
                    name="dayPart"
                    value="SECOND_HALF"
                    checked={dayPart === 'SECOND_HALF'}
                    onChange={() => {
                      setDayPart('SECOND_HALF');
                      setEndDate(startDate);
                    }}
                    className="d-none"
                  />
                  <span>{t('timeoff.afternoon_half', 'Nửa ngày - Buổi chiều')}</span>
                </label>
              </div>
            </Form.Group>

            {dayPart === 'FULL' ? (
              <Row className="g-3 mb-3">
                <Col sm={6}>
                  <Form.Group>
                    <label className="wd-label">
                      {t('timeoff.start_date', 'Ngày Bắt Đầu')}
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      required
                      className="wd-input w-100"
                    />
                  </Form.Group>
                </Col>
                <Col sm={6}>
                  <Form.Group>
                    <label className="wd-label">
                      {t('timeoff.end_date', 'Ngày Kết Thúc')}
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      required
                      className="wd-input w-100"
                    />
                  </Form.Group>
                </Col>
              </Row>
            ) : (
              <Form.Group className="mb-3">
                <label className="wd-label">
                  {t('timeoff.day_single', 'Ngày')} (0.5 {t('timeoff.days_short', 'ngày')} - {dayPart === 'FIRST_HALF' ? t('timeoff.morning_short', 'Buổi sáng') : t('timeoff.afternoon_short', 'Buổi chiều')})
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setEndDate(e.target.value);
                  }}
                  required
                  className="wd-input w-100"
                />
              </Form.Group>
            )}

            <Form.Group className="mb-2">
              <label className="wd-label">
                {t('timeoff.handover_notes', 'Lý Do & Nhân Sự Bàn Giao Ca Trực')}
              </label>
              <textarea
                rows={3}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder={t('timeoff.handover_placeholder', 'Ghi rõ đồng nghiệp nhận bàn giao ca trực hoặc phụ trách buồng bệnh thay thế...')}
                className="wd-input w-100"
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer className="border-top py-2.5" style={{ borderColor: 'var(--wd-border)' }}>
            <button
              type="button"
              className="wd-pill-btn-outline"
              onClick={() => setShowRequestModal(false)}
            >
              {t('common.cancel', 'Hủy')}
            </button>
            <button
              type="submit"
              disabled={submitLeaveMutation.isPending}
              className="wd-pill-btn-primary"
            >
              {submitLeaveMutation.isPending ? t('timeoff.submitting', 'Đang gửi...') : t('timeoff.submit_btn', 'Gửi Đề Nghị Phê Duyệt')}
            </button>
          </Modal.Footer>
        </Form>
      </Modal>
    </Container>
  );
};

export default TimeOffLeaves;
