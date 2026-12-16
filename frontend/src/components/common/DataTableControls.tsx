import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from '../../i18n/useTranslation';
import { SortDirection } from '../../hooks/useTableControls';

interface SortableThProps {
  label: string;
  sortKey: string;
  activeSortKey: string | null;
  sortDir: SortDirection;
  onSort: (key: string) => void;
  className?: string;
}

/**
 * Clickable table header cell with sort direction indicator.
 */
export const SortableTh: React.FC<SortableThProps> = ({
  label,
  sortKey,
  activeSortKey,
  sortDir,
  onSort,
  className = ''
}) => {
  const isActive = activeSortKey === sortKey;
  const alignEnd = className.includes('text-end');

  return (
    <th className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`btn btn-link p-0 text-decoration-none text-reset fw-semibold d-inline-flex align-items-center gap-1 ${
          alignEnd ? 'justify-content-end w-100' : ''
        }`}
        style={{ fontSize: 'inherit', letterSpacing: 'inherit', textTransform: 'inherit' }}
      >
        <span>{label}</span>
        {isActive ? (
          sortDir === 'asc' ? (
            <ArrowUp size={12} className="text-primary flex-shrink-0" />
          ) : (
            <ArrowDown size={12} className="text-primary flex-shrink-0" />
          )
        ) : (
          <ArrowUpDown size={12} className="text-muted opacity-50 flex-shrink-0" />
        )}
      </button>
    </th>
  );
};

interface TablePaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  startIdx: number;
  endIdx: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

/**
 * Standard compact pagination footer capped at max 100 rows per page.
 */
export const TablePaginationBar: React.FC<TablePaginationBarProps> = ({
  page,
  totalPages,
  totalItems,
  startIdx,
  endIdx,
  pageSize,
  onPageChange,
  onPageSizeChange
}) => {
  const { lang } = useTranslation();

  if (totalItems === 0) return null;

  const pageNumbers: (number | 'ellipsis')[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i += 1) pageNumbers.push(i);
  } else {
    pageNumbers.push(1);
    if (page > 3) pageNumbers.push('ellipsis');
    const startP = Math.max(2, page - 1);
    const endP = Math.min(totalPages - 1, page + 1);
    for (let i = startP; i <= endP; i += 1) pageNumbers.push(i);
    if (page < totalPages - 2) pageNumbers.push('ellipsis');
    pageNumbers.push(totalPages);
  }

  return (
    <div
      className="px-3 py-2.5 border-top d-flex flex-wrap align-items-center justify-content-between gap-2 bg-light"
      style={{ borderColor: 'var(--wd-border-light)', fontSize: '12px' }}
    >
      <div className="text-muted">
        {lang === 'en' ? (
          <>
            Showing <strong className="text-dark font-mono">{startIdx + 1}</strong> -{' '}
            <strong className="text-dark font-mono">{endIdx}</strong> of{' '}
            <strong className="text-dark font-mono">{totalItems}</strong>
          </>
        ) : (
          <>
            Hiển thị <strong className="text-dark font-mono">{startIdx + 1}</strong> -{' '}
            <strong className="text-dark font-mono">{endIdx}</strong> /{' '}
            <strong className="text-dark font-mono">{totalItems}</strong> dòng
          </>
        )}
      </div>

      <div className="d-flex flex-wrap align-items-center gap-3">
        <div className="d-flex align-items-center gap-1.5">
          <span className="text-muted">
            {lang === 'en' ? 'Rows/page:' : 'Số dòng/trang:'}
          </span>
          <select
            aria-label={lang === 'en' ? 'Rows per page' : 'Số dòng mỗi trang'}
            className="form-select form-select-sm font-mono"
            style={{ width: 'auto', minWidth: '76px', paddingLeft: '0.625rem', paddingRight: '2.25rem', fontSize: '12px' }}
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </div>

        <div className="d-flex align-items-center gap-1">
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center px-2 py-1 bg-white"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label={lang === 'en' ? 'Previous page' : 'Trang trước'}
          >
            <ChevronLeft size={14} />
          </button>

          {pageNumbers.map((p, i) =>
            p === 'ellipsis' ? (
              <span key={`el-${i}`} className="px-1.5 text-muted">
                ...
              </span>
            ) : (
              <button
                key={p}
                type="button"
                className={`btn btn-sm font-mono px-2.5 py-0.5 ${
                  p === page ? 'btn-primary text-white fw-semibold' : 'btn-outline-secondary bg-white'
                }`}
                style={{ fontSize: '12px' }}
                onClick={() => onPageChange(p)}
              >
                {p}
              </button>
            )
          )}

          <button
            type="button"
            className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center px-2 py-1 bg-white"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label={lang === 'en' ? 'Next page' : 'Trang sau'}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
