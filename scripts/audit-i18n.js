import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const srcDir = path.join(__dirname, '..', 'frontend', 'src');

const VIETNAMESE_REGEX = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;

// Per user decision Q4: CSV export files remain Vietnamese; DB matching checks (e.g., Sidebar 'dược') & token expiry check stay intact; tests live in __tests__.
const EXCLUDED_FILES = new Set([
  'translations.ts',
  'payrollCsv.ts',
  'rosterCsv.ts',
]);

function walk(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory() && file !== 'node_modules' && file !== 'dist' && file !== '__tests__') {
      results = results.concat(walk(fullPath));
    } else if (file.endsWith('.tsx') || file.endsWith('.ts')) {
      if (!EXCLUDED_FILES.has(file)) results.push(fullPath);
    }
  }
  return results;
}

function parseTranslationKeys(trPath) {
  const txt = fs.readFileSync(trPath, 'utf8');
  const lines = txt.split('\n');
  let section = null;
  let depth = 0;
  const keys = { vi: new Set(), en: new Set() };
  const enVietnameseLeaks = [];
  const ALLOWED_EN_VN = new Set(['common.vietnamese', 'settings.lang_vi_label']);

  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].trim();
    if (!s || s.startsWith('//')) continue;
    const secMatch = s.match(/^(vi|en)\s*:\s*\{/);
    if (secMatch && depth === 1) {
      section = secMatch[1];
    } else if (section && depth === 2) {
      const kMatch = s.match(/^([A-Za-z0-9_.-]+|"[^"]+"|'[^']+')\s*:/);
      if (kMatch) {
        const keyName = kMatch[1].replace(/^['"]|['"]$/g, '');
        keys[section].add(keyName);
        if (section === 'en' && VIETNAMESE_REGEX.test(s) && !ALLOWED_EN_VN.has(keyName)) {
          enVietnameseLeaks.push(`L${i + 1}: ${s}`);
        }
      }
    }
    depth += (s.match(/\{/g) || []).length - (s.match(/\}/g) || []).length;
    if (depth <= 1) section = null;
  }
  return { keys, enVietnameseLeaks };
}

const { keys: dictKeys, enVietnameseLeaks } = parseTranslationKeys(path.join(srcDir, 'i18n', 'translations.ts'));
const files = walk(srcDir);
const summary = [];
const missingInVi = new Map();
const missingInEn = new Map();

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative(srcDir, file);

  // Check t('key') references
  const tKeyRegex = /\bt\(\s*['"]([A-Za-z0-9_.-]+)['"]/g;
  let m;
  while ((m = tKeyRegex.exec(content)) !== null) {
    const key = m[1];
    if (!dictKeys.vi.has(key)) missingInVi.set(key, [...(missingInVi.get(key) || []), rel]);
    if (!dictKeys.en.has(key)) missingInEn.set(key, [...(missingInEn.get(key) || []), rel]);
  }

  const lines = content.split('\n');
  let count = 0;
  let inBlock = false;
  const samples = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (inBlock) {
      if (line.includes('*/')) inBlock = false;
      continue;
    }
    if (line.startsWith('/*')) {
      if (!line.includes('*/')) inBlock = true;
      continue;
    }
    if (line.startsWith('//') || line.startsWith('{/*') || line.startsWith('*')) continue;

    // Skip intentional DB value matching & token expiry substring checks
    if (line.includes(".includes('dược')") || line.includes(".includes('hết hạn')")) continue;

    // Strip inline comments outside string literals
    const withoutComment = line.includes('//') && !line.includes('://') && !/['"][^'"]*\/\//.test(line)
      ? line.replace(/\/\/.*$/, '')
      : line;

    // Strip t('key', 'fallback') when key exists in BOTH vi & en
    const withoutTranslatedT = withoutComment.replace(
      /\bt\(\s*(['"])([A-Za-z0-9_.-]+)\1\s*(?:,\s*(['"])[^'"]*\3)?\s*\)/g,
      (full, _q1, keyName) => (dictKeys.vi.has(keyName) && dictKeys.en.has(keyName) ? '' : full)
    );

    if (VIETNAMESE_REGEX.test(withoutTranslatedT)) {
      count++;
      if (samples.length < 5) {
        samples.push(`L${i + 1}: ${line}`);
      }
    }
  }
  if (count > 0) {
    summary.push({ file: rel, count, samples });
  }
}

summary.sort((a, b) => b.count - a.count);
console.log('=== SUMMARY OF FILES WITH HARDCODED VIETNAMESE ===');
if (summary.length > 0) {
  console.table(summary.map((s) => ({ File: s.file, 'Hardcoded Lines': s.count })));
  for (const s of summary) {
    if (s.count <= 10) {
      console.log(`\nSamples for ${s.file}:`);
      s.samples.forEach((samp) => console.log('  ', samp));
    }
  }
} else {
  console.log('No hardcoded Vietnamese lines found.');
}

const totalHardcoded = summary.reduce((acc, s) => acc + s.count, 0);
console.log('\nTOTAL HARDCODED LINES:', totalHardcoded);
console.log('MISSING KEYS IN translations.vi:', missingInVi.size);
console.log('MISSING KEYS IN translations.en:', missingInEn.size);
console.log('VIETNAMESE TEXT IN translations.en:', enVietnameseLeaks.length);

if (missingInEn.size > 0) {
  console.log('\nMissing in EN:', [...missingInEn.keys()].slice(0, 30));
}
if (enVietnameseLeaks.length > 0) {
  console.log('\nLeaks in EN:', enVietnameseLeaks.slice(0, 20));
}
