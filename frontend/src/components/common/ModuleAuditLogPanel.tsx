import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, Search, RefreshCw, ShieldAlert } from 'lucide-react';
import { adminApi, type AuditLogItem } from '../../api/adminApi';
import { hrApi } from '../../api/hrApi';
import { useAuthStore } from '../../store/authStore';
import { useTranslation } from '../../i18n/useTranslation';
import { ReportExportToolbar } from './ReportExportToolbar';
import type { ReportColumn } from '../../utils/reportCsv';

interface ModuleAuditLogPanelProps {
  moduleCode?: string;
  title?: string;
  subtitle?: string;
  showModuleFilter?: boolean;
  pageSize?: number;
}

const MODULE_OPTIONS = [
  'ALL',
  'PAYROLL',
  'ATTENDANCE',
  'HR',
  'KPI',
  'CONFIG',
  'SHIFTS',
  'SURGE',
  'EMPLOYEES',
  'DEPARTMENTS',
  'HANDOVER',
  'TASKS',
  'LEAVES',
  'ADMIN'
];

function summarizeJsonDiff(value: any): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return JSON.stringify(parsed);
    } catch {
      return value;
    }
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export const ModuleAuditLogPanel: React.FC<ModuleAuditLogPanelProps> = ({
  moduleCode,
  title,
  subtitle,
  showModuleFilter = false,
  pageSize = 15
}) => {
  const { lang } = useTranslation();
  const isVi = lang === 'vi';
  const user = useAuthStore((s) => s.user);
  const role = String(user?.role || user?.role_code || '').toUpperCase();

  const isAdmin = ['SUPER_ADMIN', 'IT_ADMIN'].includes(role);
  const isHrOrPayroll = [
    'HR_MANAGER',
    'HR_STAFF',
    'ACCOUNTANT',
    'FINANCE_MANAGER',
    'CHIEF_ACCOUNTANT'
  ].includes(role);
  const canViewLogs = isAdmin || isHrOrPayroll;

  const [selectedModule, setSelectedModule] = useState<string>(moduleCode || 'ALL');
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);

  const effectiveModule = moduleCode || (selectedModule !== 'ALL' ? selectedModule : undefined);

  const { data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ['moduleAuditLogs', role, effectiveModule || 'ALL', search, actionFilter, page, pageSize],
    enabled: canViewLogs,
    queryFn: async () => {
      const params = {
        page,
        limit: pageSize,
        module_code: effectiveModule,
        search: search.trim() || undefined,
        action: actionFilter.trim() || undefined
      };
      return isAdmin ? adminApi.getAuditLogs(params) : hrApi.getAuditLogs(params);
    }
  });

  const logs: AuditLogItem[] = data?.data || [];
  const totalPages = Math.max(1, Number(data?.totalPages || 1));
  const totalRows = Number(data?.total || logs.length);

  const exportColumns = useMemo<ReportColumn<AuditLogItem>[]>(
    () => [
      { key: 'created_at', label: isVi ? 'Thời gian' : 'Timestamp' },
      { key: 'module_code', label: isVi ? 'Phân hệ' : 'Module', formatter: (v) => v || 'SYSTEM' },
      { key: 'actor_id', label: isVi ? 'Mã người thao tác' : 'Actor ID' },
      { key: 'actor_name', label: isVi ? 'Người thao tác' : 'Actor Name' },
      { key: 'action', label: isVi ? 'Hành động' : 'Action' },
      { key: 'resource_type', label: isVi ? 'Bảng / Đối tượng' : 'Resource Type' },
      { key: 'resource_id', label: isVi ? 'Mã đối tượng' : 'Resource ID' },
      { key: 'old_values', label: isVi ? 'Giá trị cũ' : 'Old Values', formatter: (v) => summarizeJsonDiff(v) },
      { key: 'new_values', label: isVi ? 'Giá trị mới' : 'New Values', formatter: (v) => summarizeJsonDiff(v) }
    ],
    [isVi]
  );

  if (!canViewLogs) {
    return (
      <div className="alert alert-light border d-flex align-items-center gap-2 mb-0">
        <ShieldAlert size={16} className="text-muted" />
        <span className="small text-muted">
          {isVi
            ? 'Nhật ký thay đổi dữ liệu phân hệ chỉ hiển thị cho Quản trị viên, Nhân sự (HR) hoặc Kế toán lương.'
            : 'Module change logs are visible only to Admin, HR, and Payroll Finance roles.'}
        </span>
      </div>
    );
  }

  return (
    <div className="card border shadow-sm">
      <div className="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
            <History size={17} className="text-primary" />
            <span>
              {title ||
                (isVi
                  ? `Nhật ký thay đổi dữ liệu${effectiveModule ? ` (${effectiveModule})` : ''}`
                  : `Audit Change Logs${effectiveModule ? ` (${effectiveModule})` : ''}`)}
            </span>
          </h6>
          <div className="small text-muted mt-1">
            {subtitle ||
              (isVi
                ? 'Theo dõi toàn bộ thay đổi cấu hình, bảng công, bảng lương và hồ sơ quan trọng (giá trị cũ -> giá trị mới).'
                : 'Tracks configuration, attendance, payroll, and core record mutations (old -> new values).')}
          </div>
        </div>

        <ReportExportToolbar
          compact
          csvOnly
          filename={`audit_logs_${(effectiveModule || 'all').toLowerCase()}`}
          title={title || `Audit Logs (${effectiveModule || 'ALL'})`}
          subtitle={subtitle}
          columns={exportColumns}
          rows={logs}
          extraActions={
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              <RefreshCw size={14} className={isFetching ? 'spin' : ''} />
              <span>{isVi ? 'Làm mới' : 'Refresh'}</span>
            </button>
          }
        />
      </div>

      <div className="card-body">
        <div className="row g-2 mb-3">
          <div className={showModuleFilter && !moduleCode ? 'col-md-5' : 'col-md-7'}>
            <div className="input-group input-group-sm">
              <span className="input-group-text bg-light">
                <Search size={14} />
              </span>
              <input
                type="text"
                className="form-control"
                placeholder={isVi ? 'Tìm theo người sửa, mã đối tượng, nội dung thay đổi...' : 'Search actor, ID, diff...'}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>

          <div className={showModuleFilter && !moduleCode ? 'col-md-4' : 'col-md-5'}>
            <input
              type="text"
              className="form-control form-control-sm"
              placeholder={isVi ? 'Lọc hành động (VD: UPDATE_PAY_RATE, IMPORT...)' : 'Filter action code...'}
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
            />
          </div>

          {showModuleFilter && !moduleCode && (
            <div className="col-md-3">
              <select
                className="form-select form-select-sm"
                value={selectedModule}
                onChange={(e) => {
                  setSelectedModule(e.target.value);
                  setPage(1);
                }}
              >
                {MODULE_OPTIONS.map((mod) => (
                  <option key={mod} value={mod}>
                    {mod === 'ALL' ? (isVi ? 'Tất cả phân hệ' : 'All Modules') : mod}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {error && (
          <div className="alert alert-warning py-2 small">
            {isVi ? 'Không thể tải nhật ký thay đổi từ máy chủ.' : 'Failed to load audit logs from server.'}
          </div>
        )}

        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.84rem' }}>
            <thead className="table-light">
              <tr>
                <th>{isVi ? 'Thời gian' : 'Time'}</th>
                <th>{isVi ? 'Phân hệ' : 'Module'}</th>
                <th>{isVi ? 'Người thao tác' : 'Actor'}</th>
                <th>{isVi ? 'Hành động' : 'Action'}</th>
                <th>{isVi ? 'Đối tượng' : 'Target'}</th>
                <th>{isVi ? 'Chi tiết thay đổi (Cũ -> Mới)' : 'Change Diff (Old -> New)'}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="text-center py-4 text-muted">
                    {isVi ? 'Đang tải nhật ký...' : 'Loading logs...'}
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-4 text-muted">
                    {isVi ? 'Chưa có bản ghi nhật ký phù hợp.' : 'No matching audit log records found.'}
                  </td>
                </tr>
              ) : (
                logs.map((item) => (
                  <tr key={item.id}>
                    <td className="text-nowrap font-monospace" style={{ fontSize: '0.78rem' }}>
                      {String(item.created_at || '').replace('T', ' ').slice(0, 19)}
                    </td>
                    <td>
                      <span className="badge bg-light text-dark border">{item.module_code || 'SYSTEM'}</span>
                    </td>
                    <td>
                      <div className="fw-semibold">{item.actor_name || item.actor_id}</div>
                      <div className="text-muted font-monospace" style={{ fontSize: '0.74rem' }}>
                        {item.actor_id}
                      </div>
                    </td>
                    <td>
                      <span className="badge bg-primary-subtle text-primary border border-primary-subtle">
                        {item.action}
                      </span>
                    </td>
                    <td>
                      <div className="fw-medium">{item.resource_type}</div>
                      {item.resource_id && (
                        <div className="text-muted font-monospace" style={{ fontSize: '0.74rem' }}>
                          {item.resource_id}
                        </div>
                      )}
                    </td>
                    <td style={{ maxWidth: 360 }}>
                      <details>
                        <summary className="text-primary small" style={{ cursor: 'pointer' }}>
                          {isVi ? 'Xem chi tiết thay đổi' : 'Inspect JSON diff'}
                        </summary>
                        <div className="mt-1 p-2 rounded bg-light border font-monospace" style={{ fontSize: '0.72rem' }}>
                          <div className="text-danger mb-1">
                            <strong>{isVi ? 'Cũ:' : 'Old:'}</strong> {summarizeJsonDiff(item.old_values)}
                          </div>
                          <div className="text-success">
                            <strong>{isVi ? 'Mới:' : 'New:'}</strong> {summarizeJsonDiff(item.new_values)}
                          </div>
                        </div>
                      </details>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="d-flex flex-wrap justify-content-between align-items-center mt-3 gap-2">
          <div className="small text-muted">
            {isVi ? `Tổng ${totalRows} bản ghi` : `Total ${totalRows} records`} |{' '}
            {isVi ? `Trang ${page}/${totalPages}` : `Page ${page}/${totalPages}`}
          </div>
          <div className="btn-group btn-group-sm">
            <button
              type="button"
              className="btn btn-outline-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              {isVi ? 'Trước' : 'Prev'}
            </button>
            <button
              type="button"
              className="btn btn-outline-secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              {isVi ? 'Sau' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ModuleAuditLogPanel;
