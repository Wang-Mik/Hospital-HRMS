export function countLeaveDays(startDate, endDate, dayPart = 'FULL', policy = {}) {
  const start = String(startDate || '').slice(0, 10);
  const end = String(endDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) return 0;
  const countingMethod = policy.counting_method;
  const workingWeekdays = policy.calendar?.working_weekdays;
  const holidays = new Set(policy.calendar?.holidays || []);
  let count = 0;
  for (let day = Date.parse(`${start}T00:00:00Z`); day <= Date.parse(`${end}T00:00:00Z`); day += 86400000) {
    const ymd = new Date(day).toISOString().slice(0, 10);
    const weekday = new Date(day).getUTCDay();
    const isCounted = countingMethod === 'CALENDAR_DAYS'
      || (countingMethod === 'WORKING_DAYS' && workingWeekdays?.includes(weekday) && !holidays.has(ymd));
    if (isCounted) count += 1;
  }
  if (start === end && dayPart && dayPart !== 'FULL') count = count > 0 ? 0.5 : 0;
  return count;
}
