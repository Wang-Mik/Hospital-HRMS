import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Cpu, MapPin, Plus, Trash2, Edit3, FileEdit, CheckCircle2, XCircle } from 'lucide-react';
import { attendanceApi, type AttendanceDevice, type AttendanceAdjustment } from '../../api/attendanceApi';
import { departmentApi } from '../../api/departmentApi';
import { useAuthStore } from '../../store/authStore';
import { ROLE_GROUPS, hasAnyRole } from '../../constants/roles';
import { useTranslation } from '../../i18n/useTranslation';
import { ReportExportToolbar } from '../common/ReportExportToolbar';
import type { ReportColumn } from '../../utils/reportCsv';

export const AttendanceDevicesAndAdjustmentsPanel: React.FC = () => {
  const { lang } = useTranslation();
  const isVi = lang === 'vi';
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canManageDevices = hasAnyRole(user, ROLE_GROUPS.HR_OPERATIONS);
  const canReviewAdjustments = hasAnyRole(user, [...ROLE_GROUPS.HR_OPERATIONS, ...ROLE_GROUPS.DEPARTMENT_LEADERS]);

  const [subTab, setSubTab] = useState<'adjustments' | 'devices'>('adjustments');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const { data: devices = [] } = useQuery({
    queryKey: ['attendanceDevices'],
    queryFn: () => attendanceApi.getDevices()
  });

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getAll()
  });

  const { data: adjustments = [] } = useQuery({
    queryKey: ['attendanceAdjustments'],
    queryFn: () => attendanceApi.getAdjustments()
  });

  // Device Form
  const [deviceForm, setDeviceForm] = useState<Partial<AttendanceDevice>>({
    device_code: '',
    device_name: '',
    location_name: '',
    department_code: '',
    clock_method: 'BIOMETRIC',
    is_active: true
  });

  const saveDeviceMutation = useMutation({
    mutationFn: (payload: Partial<AttendanceDevice>) =>
      payload.id ? attendanceApi.updateDevice(payload.id, payload) : attendanceApi.createDevice(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendanceDevices'] });
      setDeviceForm({
        device_code: '',
        device_name: '',
        location_name: '',
        department_code: '',
        clock_method: 'BIOMETRIC',
        is_active: true
      });
      setFeedback({ type: 'success', msg: isVi ? 'Đã lưu máy chấm công giả lập (ID & vị trí).' : 'Saved simulated device.' });
    },
    onError: (err: any) => setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message })
  });

  const deleteDeviceMutation = useMutation({
    mutationFn: (id: string) => attendanceApi.deleteDevice(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['attendanceDevices'] })
  });

  // Adjustment Submit Form
  const [adjForm, setAdjForm] = useState({
    device_id: '',
    requested_clock_in: '',
    requested_clock_out: '',
    adjustment_type: 'FIX_TIME' as 'FIX_TIME' | 'MISSED_PUNCH' | 'EXCUSED_LATE',
    reason: ''
  });

  const submitAdjMutation = useMutation({
    mutationFn: (payload: any) => attendanceApi.submitAdjustment(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendanceAdjustments'] });
      setAdjForm({
        device_id: '',
        requested_clock_in: '',
        requested_clock_out: '',
        adjustment_type: 'FIX_TIME',
        reason: ''
      });
      setFeedback({
        type: 'success',
        msg: isVi ? 'Đã gửi yêu cầu sửa công chờ Quản lý/HR duyệt.' : 'Submitted attendance adjustment.'
      });
    },
    onError: (err: any) => setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message })
  });

  // Review modal/inline state
  const [reviewTarget, setReviewTarget] = useState<AttendanceAdjustment | null>(null);
  const [reviewFeedback, setReviewFeedback] = useState('');

  const reviewAdjMutation = useMutation({
    mutationFn: ({ id, status, text }: { id: string; status: 'APPROVED' | 'REJECTED'; text: string }) =>
      attendanceApi.reviewAdjustment(id, { status, reviewer_feedback: text }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendanceAdjustments'] });
      queryClient.invalidateQueries({ queryKey: ['attendances'] });
      queryClient.invalidateQueries({ queryKey: ['payrollRuns'] });
      setReviewTarget(null);
      setReviewFeedback('');
      setFeedback({
        type: 'success',
        msg: isVi
          ? 'Đã duyệt/phản hồi sửa công và đồng bộ bảng công + kỳ lương chưa chốt.'
          : 'Reviewed adjustment and synced attendance & unlocked payroll.'
      });
    },
    onError: (err: any) => setFeedback({ type: 'danger', msg: err?.response?.data?.message || err.message })
  });

  const adjExportCols = useMemo<ReportColumn<AttendanceAdjustment>[]>(
    () => [
      { key: 'created_at', label: isVi ? 'Ngày gửi' : 'Submitted' },
      { key: 'staff_id', label: isVi ? 'Mã NV' : 'Staff ID' },
      { key: 'staff_name', label: isVi ? 'Họ tên' : 'Staff Name' },
      { key: 'adjustment_type', label: isVi ? 'Loại điều chỉnh' : 'Type' },
      { key: 'requested_clock_in', label: isVi ? 'Giờ vào đề nghị' : 'Req Clock-In' },
      { key: 'requested_clock_out', label: isVi ? 'Giờ ra đề nghị' : 'Req Clock-Out' },
      { key: 'device_location', label: isVi ? 'Vị trí máy' : 'Device Location' },
      { key: 'reason', label: isVi ? 'Lý do' : 'Reason' },
      { key: 'status', label: isVi ? 'Trạng thái' : 'Status' },
      { key: 'reviewer_feedback', label: isVi ? 'Phản hồi duyệt' : 'Reviewer Feedback' }
    ],
    [isVi]
  );

  const deviceExportCols = useMemo<ReportColumn<AttendanceDevice>[]>(
    () => [
      { key: 'device_code', label: isVi ? 'Mã máy' : 'Code' },
      { key: 'device_name', label: isVi ? 'Tên thiết bị' : 'Name' },
      { key: 'location_name', label: isVi ? 'Vị trí lắp đặt' : 'Location' },
      { key: 'department_code', label: isVi ? 'Khoa' : 'Dept' },
      { key: 'clock_method', label: isVi ? 'Phương thức' : 'Method' },
      { key: 'is_active', label: isVi ? 'Hoạt động' : 'Active' }
    ],
    [isVi]
  );

  const formatInputToSql = (val: string) => {
    if (!val) return '';
    return val.includes('T') ? `${val.replace('T', ' ')}:00` : val;
  };

  return (
    <div className="d-flex flex-column gap-3">
      {feedback && (
        <div className={`alert alert-${feedback.type} py-2 mb-0 d-flex justify-content-between align-items-center`}>
          <span className="small">{feedback.msg}</span>
          <button type="button" className="btn-close btn-sm" onClick={() => setFeedback(null)} />
        </div>
      )}

      <div className="d-flex flex-wrap gap-2">
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'adjustments' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
          onClick={() => setSubTab('adjustments')}
        >
          <FileEdit size={14} />
          <span>{isVi ? 'Đề xuất & Duyệt sửa công' : 'Attendance Adjustments'}</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'devices' ? 'btn-primary' : 'btn-outline-secondary'} d-inline-flex align-items-center gap-1`}
          onClick={() => setSubTab('devices')}
        >
          <Cpu size={14} />
          <span>{isVi ? 'Danh mục máy chấm công & vị trí' : 'Attendance Devices Registry'}</span>
        </button>
      </div>

      {subTab === 'adjustments' && (
        <div className="card border shadow-sm">
          <div className="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
            <h6 className="mb-0 fw-bold">
              {isVi ? 'Quy trình sửa công: Nhân sự gửi -> Trưởng khoa/HR duyệt & phản hồi đồng bộ' : 'Attendance Adjustment Workflow'}
            </h6>
            <ReportExportToolbar
              compact
              csvOnly
              filename="de_xuat_sua_cong"
              title={isVi ? 'Báo cáo Đề xuất & Duyệt sửa công' : 'Attendance Adjustments Report'}
              columns={adjExportCols}
              rows={adjustments}
            />
          </div>

          <div className="card-body">
            <div className="p-3 rounded border bg-light mb-3">
              <div className="fw-semibold small mb-2">{isVi ? 'Gửi yêu cầu điều chỉnh công mới' : 'Submit New Adjustment'}</div>
              <div className="row g-2 align-items-end">
                <div className="col-md-2">
                  <label className="form-label small">{isVi ? 'Loại điều chỉnh' : 'Type'}</label>
                  <select
                    className="form-select form-select-sm"
                    value={adjForm.adjustment_type}
                    onChange={(e) => setAdjForm({ ...adjForm, adjustment_type: e.target.value as any })}
                  >
                    <option value="FIX_TIME">{isVi ? 'Sửa giờ công' : 'Fix Time'}</option>
                    <option value="MISSED_PUNCH">{isVi ? 'Quên chấm công' : 'Missed Punch'}</option>
                    <option value="EXCUSED_LATE">{isVi ? 'Giải trình đi trễ' : 'Excused Late'}</option>
                  </select>
                </div>
                <div className="col-md-2">
                  <label className="form-label small">{isVi ? 'Máy chấm công' : 'Device'}</label>
                  <select
                    className="form-select form-select-sm"
                    value={adjForm.device_id}
                    onChange={(e) => setAdjForm({ ...adjForm, device_id: e.target.value })}
                  >
                    <option value="">{isVi ? '-- Chọn máy --' : '-- Device --'}</option>
                    {devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.device_code} ({d.location_name})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-md-2">
                  <label className="form-label small">{isVi ? 'Giờ vào đề nghị *' : 'Clock In *'}</label>
                  <input
                    type="datetime-local"
                    className="form-control form-control-sm"
                    value={adjForm.requested_clock_in}
                    onChange={(e) => setAdjForm({ ...adjForm, requested_clock_in: e.target.value })}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label small">{isVi ? 'Giờ ra đề nghị' : 'Clock Out'}</label>
                  <input
                    type="datetime-local"
                    className="form-control form-control-sm"
                    value={adjForm.requested_clock_out}
                    onChange={(e) => setAdjForm({ ...adjForm, requested_clock_out: e.target.value })}
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small">{isVi ? 'Lý do điều chỉnh *' : 'Reason *'}</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder={isVi ? 'VD: Quên bấm vân tay do cấp cứu' : 'Reason...'}
                    value={adjForm.reason}
                    onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
                  />
                </div>
                <div className="col-md-1">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm w-100"
                    disabled={!adjForm.requested_clock_in || adjForm.reason.trim().length < 3 || submitAdjMutation.isPending}
                    onClick={() =>
                      submitAdjMutation.mutate({
                        device_id: adjForm.device_id || null,
                        requested_clock_in: formatInputToSql(adjForm.requested_clock_in),
                        requested_clock_out: adjForm.requested_clock_out ? formatInputToSql(adjForm.requested_clock_out) : null,
                        adjustment_type: adjForm.adjustment_type,
                        reason: adjForm.reason.trim()
                      })
                    }
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            </div>

            {reviewTarget && (
              <div className="p-3 rounded border bg-warning-subtle mb-3">
                <div className="fw-bold small mb-2">
                  {isVi ? 'Duyệt sửa công cho:' : 'Review adjustment:'} {reviewTarget.staff_name || reviewTarget.staff_id} ({reviewTarget.adjustment_type})
                </div>
                <div className="row g-2 align-items-end">
                  <div className="col-md-7">
                    <label className="form-label small">{isVi ? 'Phản hồi gửi nhân sự *' : 'Reviewer Feedback *'}</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder={isVi ? 'VD: Đã đối chiếu camera trực & đồng ý cập nhật công...' : 'Feedback...'}
                      value={reviewFeedback}
                      onChange={(e) => setReviewFeedback(e.target.value)}
                    />
                  </div>
                  <div className="col-md-5 d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-success btn-sm d-inline-flex align-items-center gap-1"
                      disabled={reviewFeedback.trim().length < 2 || reviewAdjMutation.isPending}
                      onClick={() =>
                        reviewAdjMutation.mutate({
                          id: reviewTarget.id,
                          status: 'APPROVED',
                          text: reviewFeedback.trim()
                        })
                      }
                    >
                      <CheckCircle2 size={14} />
                      <span>{isVi ? 'Duyệt & Đồng bộ' : 'Approve & Sync'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm d-inline-flex align-items-center gap-1"
                      disabled={reviewFeedback.trim().length < 2 || reviewAdjMutation.isPending}
                      onClick={() =>
                        reviewAdjMutation.mutate({
                          id: reviewTarget.id,
                          status: 'REJECTED',
                          text: reviewFeedback.trim()
                        })
                      }
                    >
                      <XCircle size={14} />
                      <span>{isVi ? 'Từ chối' : 'Reject'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => setReviewTarget(null)}
                    >
                      {isVi ? 'Hủy' : 'Cancel'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.84rem' }}>
                <thead className="table-light">
                  <tr>
                    <th>{isVi ? 'Nhân sự' : 'Staff'}</th>
                    <th>{isVi ? 'Loại & Thiết bị' : 'Type & Device'}</th>
                    <th>{isVi ? 'Giờ đề nghị (Vào -> Ra)' : 'Requested Times'}</th>
                    <th>{isVi ? 'Lý do' : 'Reason'}</th>
                    <th>{isVi ? 'Trạng thái & Phản hồi' : 'Status & Feedback'}</th>
                    <th className="text-end">{isVi ? 'Duyệt' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  {adjustments.map((adj) => (
                    <tr key={adj.id}>
                      <td>
                        <div className="fw-semibold">{adj.staff_name || adj.staff_id}</div>
                        <div className="text-muted font-monospace" style={{ fontSize: '0.74rem' }}>
                          {adj.staff_id}
                        </div>
                      </td>
                      <td>
                        <div>{adj.adjustment_type}</div>
                        {adj.device_location && (
                          <div className="small text-muted d-flex align-items-center gap-1">
                            <MapPin size={12} /> {adj.device_code || ''} - {adj.device_location}
                          </div>
                        )}
                      </td>
                      <td className="font-monospace" style={{ fontSize: '0.78rem' }}>
                        <div>{String(adj.requested_clock_in || '').slice(0, 16)}</div>
                        <div>{adj.requested_clock_out ? String(adj.requested_clock_out).slice(0, 16) : '-'}</div>
                      </td>
                      <td style={{ maxWidth: 240 }}>{adj.reason}</td>
                      <td style={{ maxWidth: 240 }}>
                        <span
                          className={`badge ${
                            adj.status === 'APPROVED'
                              ? 'bg-success'
                              : adj.status === 'REJECTED'
                                ? 'bg-danger'
                                : 'bg-warning text-dark'
                          }`}
                        >
                          {adj.status}
                        </span>
                        {adj.reviewer_feedback && <div className="small text-muted mt-1">{adj.reviewer_feedback}</div>}
                      </td>
                      <td className="text-end">
                        {adj.status === 'PENDING' && canReviewAdjustments ? (
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm py-0 px-2"
                            onClick={() => {
                              setReviewTarget(adj);
                              setReviewFeedback('');
                            }}
                          >
                            {isVi ? 'Xử lý' : 'Review'}
                          </button>
                        ) : (
                          <span className="small text-muted">{adj.reviewer_name || '-'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {adjustments.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-4 text-muted">
                        {isVi ? 'Chưa có đề xuất sửa công.' : 'No attendance adjustments yet.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'devices' && (
        <div className="card border shadow-sm">
          <div className="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div>
              <h6 className="mb-0 fw-bold">
                {isVi ? 'Danh mục máy chấm công giả lập (Lưu ID máy & Vị trí khoa phòng)' : 'Simulated Attendance Devices Registry'}
              </h6>
            </div>
            <ReportExportToolbar
              compact
              csvOnly
              filename="danh_muc_may_cham_cong"
              title={isVi ? 'Danh mục Máy chấm công & Vị trí' : 'Attendance Devices Registry'}
              columns={deviceExportCols}
              rows={devices}
            />
          </div>

          <div className="card-body">
            {canManageDevices && (
              <div className="row g-2 align-items-end mb-3 pb-3 border-bottom">
                <div className="col-md-2">
                  <label className="form-label small">{isVi ? 'Mã máy *' : 'Device Code *'}</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="MCC-ICU-01"
                    value={deviceForm.device_code || ''}
                    onChange={(e) => setDeviceForm({ ...deviceForm, device_code: e.target.value })}
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small">{isVi ? 'Tên thiết bị *' : 'Device Name *'}</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder={isVi ? 'VD: Máy vân tay Hồi sức' : 'Device Name'}
                    value={deviceForm.device_name || ''}
                    onChange={(e) => setDeviceForm({ ...deviceForm, device_name: e.target.value })}
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small">{isVi ? 'Vị trí lắp đặt *' : 'Location *'}</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder={isVi ? 'Tầng 2 - Cửa khoa ICU' : 'Location'}
                    value={deviceForm.location_name || ''}
                    onChange={(e) => setDeviceForm({ ...deviceForm, location_name: e.target.value })}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label small">{isVi ? 'Khoa phòng' : 'Department'}</label>
                  <select
                    className="form-select form-select-sm"
                    value={deviceForm.department_code || ''}
                    onChange={(e) => setDeviceForm({ ...deviceForm, department_code: e.target.value })}
                  >
                    <option value="">{isVi ? 'Dùng chung' : 'Shared'}</option>
                    {departments.map((d) => (
                      <option key={d.department_code} value={d.department_code}>
                        {d.department_code}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-md-2 d-flex gap-1">
                  <select
                    className="form-select form-select-sm"
                    value={deviceForm.clock_method || 'BIOMETRIC'}
                    onChange={(e) => setDeviceForm({ ...deviceForm, clock_method: e.target.value as any })}
                  >
                    <option value="BIOMETRIC">BIOMETRIC</option>
                    <option value="RFID_CARD">RFID_CARD</option>
                    <option value="KIOSK_TERMINAL">KIOSK</option>
                    <option value="MOBILE_GEOFENCE">MOBILE</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!deviceForm.device_code || !deviceForm.device_name || !deviceForm.location_name}
                    onClick={() => saveDeviceMutation.mutate(deviceForm)}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            )}

            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.84rem' }}>
                <thead className="table-light">
                  <tr>
                    <th>{isVi ? 'Mã máy' : 'Code'}</th>
                    <th>{isVi ? 'Tên thiết bị' : 'Name'}</th>
                    <th>{isVi ? 'Vị trí' : 'Location'}</th>
                    <th>{isVi ? 'Khoa' : 'Dept'}</th>
                    <th>{isVi ? 'Phương thức' : 'Method'}</th>
                    <th>{isVi ? 'Trạng thái' : 'Status'}</th>
                    {canManageDevices && <th className="text-end">{isVi ? 'Thao tác' : 'Action'}</th>}
                  </tr>
                </thead>
                <tbody>
                  {devices.map((dev) => (
                    <tr key={dev.id}>
                      <td className="font-monospace fw-bold">{dev.device_code}</td>
                      <td>{dev.device_name}</td>
                      <td>{dev.location_name}</td>
                      <td>{dev.department_code || 'ALL'}</td>
                      <td><span className="badge bg-light text-dark border">{dev.clock_method}</span></td>
                      <td>
                        <span className={`badge ${dev.is_active ? 'bg-success' : 'bg-secondary'}`}>
                          {dev.is_active ? 'ACTIVE' : 'INACTIVE'}
                        </span>
                      </td>
                      {canManageDevices && (
                        <td className="text-end">
                          <button
                            type="button"
                            className="btn btn-link btn-sm text-primary p-0 me-2"
                            onClick={() => setDeviceForm(dev)}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-link btn-sm text-danger p-0"
                            onClick={() => deleteDeviceMutation.mutate(dev.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AttendanceDevicesAndAdjustmentsPanel;
