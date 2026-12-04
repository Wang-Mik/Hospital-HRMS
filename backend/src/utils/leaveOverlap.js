/**
 * Pure date-string overlap helpers between Leave_Requests (FULL / FIRST_HALF / SECOND_HALF)
 * and Shifts in fixed GMT+7 wall-clock format (YYYY-MM-DD HH:mm:ss).
 */

export function toYmd(value) {
  if (!value) return '';
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

export function normalizeDateTimeString(value) {
  if (!value) return '';
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    const hh = String(value.getHours()).padStart(2, '0');
    const mm = String(value.getMinutes()).padStart(2, '0');
    const ss = String(value.getSeconds()).padStart(2, '0');
    return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
  }
  const s = String(value).trim().replace('T', ' ').replace(/\.\d+Z?$/i, '');
  if (s.length === 10) return `${s} 00:00:00`;
  if (s.length === 16) return `${s}:00`;
  return s.slice(0, 19);
}

export function getLeaveWindow(leave) {
  const startDate = toYmd(leave?.start_date);
  const endDate = toYmd(leave?.end_date || leave?.start_date);
  const part = String(leave?.day_part || 'FULL').toUpperCase();

  if (part === 'FIRST_HALF') {
    return {
      start: `${startDate} 07:00:00`,
      end: `${endDate} 12:30:00`
    };
  }
  if (part === 'SECOND_HALF') {
    return {
      start: `${startDate} 13:30:00`,
      end: `${endDate} 21:00:00`
    };
  }
  return {
    start: `${startDate} 00:00:00`,
    end: `${endDate} 23:59:59`
  };
}

export function doesLeaveOverlapShift(leave, shiftStart, shiftEnd) {
  const { start: leaveStart, end: leaveEnd } = getLeaveWindow(leave);
  const sStart = normalizeDateTimeString(shiftStart);
  const sEnd = normalizeDateTimeString(shiftEnd);
  if (!leaveStart || !leaveEnd || !sStart || !sEnd) return false;
  return sStart < leaveEnd && sEnd > leaveStart;
}
