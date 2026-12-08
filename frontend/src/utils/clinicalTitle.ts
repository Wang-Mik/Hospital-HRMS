/**
 * Shared helper for hospital clinical title & academic degree prefixes.
 * Vietnamese: BS.CKII., BS.CKI., TS.BS., ThS.BS., BS., ĐD.CKI., CN.ĐD., CN.KTV.
 * English: MD, PhD / Sr. Spec. MD / Spec. MD / MSc, MD / Dr. / RN / Tech.
 */
import type { Language } from '../i18n/useLanguageStore';

const DEGREE_RANK: Record<string, number> = {
  PHD: 6,
  SPECIALIST_2: 5,
  SPECIALIST_1: 4,
  MASTER: 3,
  BACHELOR: 2,
  ASSOCIATE: 1
};

const VI_TO_EN_PREFIX: Record<string, string> = {
  'TS.BS.': 'MD, PhD',
  'BS.CKII.': 'Sr. Spec. MD',
  'BS.CKI.': 'Spec. MD',
  'ThS.BS.': 'MSc, MD',
  'BS.': 'Dr.',
  'ĐD.CKII.': 'Sr. Spec. RN',
  'ĐD.CKI.': 'Spec. RN',
  'ThS.ĐD.': 'MSc, RN',
  'CN.ĐD.': 'BSN, RN',
  'ĐD.': 'RN',
  'ThS.KTV.': 'MSc, Tech',
  'CN.KTV.': 'BSc, Tech',
  'KTV.': 'Tech'
};

export function localizeClinicalPrefix(prefix?: string | null, lang: Language = 'vi'): string {
  const clean = (prefix || '').trim();
  if (!clean) return '';
  if (lang !== 'en') return clean;
  const direct = VI_TO_EN_PREFIX[clean];
  if (direct) return direct;
  const matchedKey = Object.keys(VI_TO_EN_PREFIX).find((k) => k.toLowerCase() === clean.toLowerCase());
  return matchedKey ? VI_TO_EN_PREFIX[matchedKey] : clean;
}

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
  explicitPrefix?: string | null,
  lang: Language = 'vi'
): string {
  if (explicitPrefix && explicitPrefix.trim()) {
    return localizeClinicalPrefix(explicitPrefix, lang);
  }

  const r = String(role || '').toUpperCase();
  const deg = String(highestDegreeLevel || '').toUpperCase();

  let viPrefix = '';
  if (r === 'DOCTOR' || r === 'DEPARTMENT_HEAD') {
    if (deg === 'PHD') viPrefix = 'TS.BS.';
    else if (deg === 'SPECIALIST_2') viPrefix = 'BS.CKII.';
    else if (deg === 'SPECIALIST_1') viPrefix = 'BS.CKI.';
    else if (deg === 'MASTER') viPrefix = 'ThS.BS.';
    else viPrefix = 'BS.';
  } else if (r === 'NURSE' || r === 'CHIEF_NURSE') {
    if (deg === 'SPECIALIST_2') viPrefix = 'ĐD.CKII.';
    else if (deg === 'SPECIALIST_1') viPrefix = 'ĐD.CKI.';
    else if (deg === 'MASTER') viPrefix = 'ThS.ĐD.';
    else if (deg === 'BACHELOR') viPrefix = 'CN.ĐD.';
    else viPrefix = 'ĐD.';
  } else if (r === 'TECHNICIAN') {
    if (deg === 'MASTER') viPrefix = 'ThS.KTV.';
    else if (deg === 'BACHELOR') viPrefix = 'CN.KTV.';
    else viPrefix = 'KTV.';
  }
  return localizeClinicalPrefix(viPrefix, lang);
}

export function formatClinicalName(
  fullName: string,
  opts?: {
    prefix?: string | null;
    role?: string | null;
    degreeLevel?: string | null;
    lang?: Language;
  }
): string {
  const clean = (fullName || '').trim();
  if (!clean) return '';
  const lang = opts?.lang || 'vi';
  const existingMatch = clean.match(/^(TS\.BS\.|BS\.CKII\.|BS\.CKI\.|ThS\.BS\.|BS\.|ĐD\.CKII\.|ĐD\.CKI\.|ThS\.ĐD\.|CN\.ĐD\.|ĐD\.|ThS\.KTV\.|CN\.KTV\.|KTV\.)\s*(.*)$/i);
  if (existingMatch) {
    if (lang === 'en') {
      const translatedPfx = localizeClinicalPrefix(existingMatch[1], 'en');
      return `${translatedPfx} ${existingMatch[2]}`.trim();
    }
    return clean;
  }
  if (/^(MD,\s*PhD|Sr\.\s*Spec\.\s*(?:MD|RN)|Spec\.\s*(?:MD|RN)|MSc,\s*(?:MD|RN|Tech)|BSN,\s*RN|BSc,\s*Tech|Dr\.|RN|Tech)\b/i.test(clean)) {
    return clean;
  }
  const pfx = getClinicalTitlePrefix(opts?.role, opts?.degreeLevel, opts?.prefix, lang);
  return pfx ? `${pfx} ${clean}` : clean;
}
