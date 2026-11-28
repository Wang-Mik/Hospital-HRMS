/**
 * Shared helper for Vietnamese hospital clinical title & academic degree prefixes.
 * Examples: BS.CKII., BS.CKI., TS.BS., ThS.BS., BS., ĐD.CKI., CN.ĐD., CN.KTV.
 */

const DEGREE_RANK: Record<string, number> = {
  PHD: 6,
  SPECIALIST_2: 5,
  SPECIALIST_1: 4,
  MASTER: 3,
  BACHELOR: 2,
  ASSOCIATE: 1
};

export function pickHighestDegree(levels: Array<string | null | undefined> = []): string | null {
  let best: string | null = null;
  let bestRank = 0;
  for (const l of levels) {
    const k = String(l || '').toUpperCase();
    const r = DEGREE_RANK[k] || 0;
    if (r > bestRank) {
      bestRank = r;
      best = k;
    }
  }
  return best;
}

export function getClinicalTitlePrefix(
  role?: string | null,
  highestDegreeLevel?: string | null,
  explicitPrefix?: string | null
): string {
  if (explicitPrefix && explicitPrefix.trim()) return explicitPrefix.trim();

  const r = String(role || '').toUpperCase();
  const deg = String(highestDegreeLevel || '').toUpperCase();

  if (r === 'DOCTOR' || r === 'DEPARTMENT_HEAD') {
    if (deg === 'PHD') return 'TS.BS.';
    if (deg === 'SPECIALIST_2') return 'BS.CKII.';
    if (deg === 'SPECIALIST_1') return 'BS.CKI.';
    if (deg === 'MASTER') return 'ThS.BS.';
    return 'BS.';
  }
  if (r === 'NURSE' || r === 'CHIEF_NURSE') {
    if (deg === 'SPECIALIST_2') return 'ĐD.CKII.';
    if (deg === 'SPECIALIST_1') return 'ĐD.CKI.';
    if (deg === 'MASTER') return 'ThS.ĐD.';
    if (deg === 'BACHELOR') return 'CN.ĐD.';
    return 'ĐD.';
  }
  if (r === 'TECHNICIAN') {
    if (deg === 'MASTER') return 'ThS.KTV.';
    if (deg === 'BACHELOR') return 'CN.KTV.';
    return 'KTV.';
  }
  return '';
}

export function formatClinicalName(
  fullName: string,
  opts?: {
    prefix?: string | null;
    role?: string | null;
    degreeLevel?: string | null;
  }
): string {
  const clean = (fullName || '').trim();
  if (!clean) return '';
  if (/^(TS\.|ThS\.|BS\.|ĐD\.|CN\.|KTV\.)/i.test(clean)) {
    return clean;
  }
  const pfx = getClinicalTitlePrefix(opts?.role, opts?.degreeLevel, opts?.prefix);
  return pfx ? `${pfx} ${clean}` : clean;
}
