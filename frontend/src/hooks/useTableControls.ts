import { useEffect, useMemo, useState } from 'react';

export type SortDirection = 'asc' | 'desc';

export interface TableControlsOptions<T> {
  initialSortKey?: string | null;
  initialSortDir?: SortDirection;
  initialPageSize?: 25 | 50 | 100;
  accessors?: Record<string, (row: T) => string | number | boolean | null | undefined>;
}

/**
 * Reusable client-side sorting and pagination controller capped at max 100 rows per page.
 */
export function useTableControls<T>(
  rows: T[],
  options: TableControlsOptions<T> = {}
) {
  const {
    initialSortKey = null,
    initialSortDir = 'desc',
    initialPageSize = 100,
    accessors = {}
  } = options;

  const [sortKey, setSortKey] = useState<string | null>(initialSortKey);
  const [sortDir, setSortDir] = useState<SortDirection>(initialSortDir);
  const [pageSize, setPageSizeState] = useState<number>(Math.min(100, initialPageSize));
  const [page, setPage] = useState<number>(1);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const setPageSize = (nextSize: number) => {
    setPageSizeState(Math.max(1, Math.min(100, Number(nextSize) || 100)));
    setPage(1);
  };

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const getter = accessors[sortKey];
    const getVal = (row: T) => (getter ? getter(row) : (row as Record<string, any>)?.[sortKey]);

    return [...rows].sort((a, b) => {
      const va = getVal(a);
      const vb = getVal(b);
      const aEmpty = va === null || va === undefined || va === '';
      const bEmpty = vb === null || vb === undefined || vb === '';
      if (aEmpty && bEmpty) return 0;
      if (aEmpty) return 1;
      if (bEmpty) return -1;

      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else if (typeof va === 'boolean' && typeof vb === 'boolean') {
        cmp = Number(va) - Number(vb);
      } else {
        cmp = String(va).localeCompare(String(vb), 'vi', { numeric: true, sensitivity: 'base' });
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, sortKey, sortDir, accessors]);

  const totalItems = sortedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);

  const pagedRows = useMemo(
    () => sortedRows.slice(startIdx, endIdx),
    [sortedRows, startIdx, endIdx]
  );

  return {
    pagedRows,
    sortedRows,
    page: safePage,
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    totalItems,
    startIdx,
    endIdx,
    sortKey,
    sortDir,
    toggleSort
  };
}
