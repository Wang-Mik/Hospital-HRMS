/**
 * Computes exact statutory hospital night-duty hours (22:00 -- 06:00 GMT+7)
 * using integer calendar minutes so timezone offsets never skew calculations.
 */

function parseWallClockEpochMinutes(dtValue) {
  if (!dtValue) return null;
  let str;
  if (dtValue instanceof Date) {
    const y = dtValue.getFullYear();
    const m = dtValue.getMonth() + 1;
    const d = dtValue.getDate();
    const hh = dtValue.getHours();
    const mm = dtValue.getMinutes();
    return Math.floor(Date.UTC(y, m - 1, d, hh, mm, 0) / 60000);
  }
  str = String(dtValue).trim().replace('T', ' ');
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return null;
  return Math.floor(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0) / 60000
  );
}

export function computeStatutoryNightHours(clockInTime, clockOutTime) {
  const inMin = parseWallClockEpochMinutes(clockInTime);
  const outMin = parseWallClockEpochMinutes(clockOutTime);
  if (inMin === null || outMin === null || outMin <= inMin) return 0;

  const firstDayIdx = Math.floor(inMin / 1440);
  const lastDayIdx = Math.floor(outMin / 1440);
  let overlapMinutes = 0;

  for (let dayIdx = firstDayIdx; dayIdx <= lastDayIdx; dayIdx += 1) {
    const dayStart = dayIdx * 1440;
    // Window 1: 00:00 -- 06:00 of dayIdx
    const morningEnd = dayStart + 6 * 60;
    const ov1Start = Math.max(inMin, dayStart);
    const ov1End = Math.min(outMin, morningEnd);
    if (ov1End > ov1Start) overlapMinutes += ov1End - ov1Start;

    // Window 2: 22:00 -- 24:00 of dayIdx
    const nightStart = dayStart + 22 * 60;
    const dayEnd = dayStart + 1440;
    const ov2Start = Math.max(inMin, nightStart);
    const ov2End = Math.min(outMin, dayEnd);
    if (ov2End > ov2Start) overlapMinutes += ov2End - ov2Start;
  }

  return Number((overlapMinutes / 60).toFixed(2));
}
