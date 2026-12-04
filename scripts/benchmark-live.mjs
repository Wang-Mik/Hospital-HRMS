/**
 * Live Online Server System & Performance Benchmark
 * Target: Production Vercel Edge + Serverless Express + TiDB Cloud Serverless
 * Safe for production: uses authenticated cookie sessions and read-only / stateless endpoints only.
 */
import { performance } from 'perf_hooks';

const BASE_URL = (process.env.LIVE_BASE_URL || 'https://hospital-hrms.vercel.app').replace(/\/+$/, '');
const ADMIN_USER = process.env.LIVE_ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.LIVE_ADMIN_PASS || '';
const DOC_USER = process.env.LIVE_DOC_USER || 'dr.c';
const DOC_PASS = process.env.LIVE_DOC_PASS || '';

function calculateStats(latencies) {
  if (latencies.length === 0) return { min: 0, avg: 0, med: 0, p90: 0, p95: 0, p99: 0, max: 0 };
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const avg = sum / sorted.length;
  const p = (pct) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * (pct / 100)))];

  return {
    min: Number(sorted[0].toFixed(1)),
    avg: Number(avg.toFixed(1)),
    med: Number(p(50).toFixed(1)),
    p90: Number(p(90).toFixed(1)),
    p95: Number(p(95).toFixed(1)),
    p99: Number(p(99).toFixed(1)),
    max: Number(sorted[sorted.length - 1].toFixed(1))
  };
}

function extractCookieHeader(res) {
  const rawList =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [res.headers.get('set-cookie')].filter(Boolean);
  return rawList
    .map((entry) => String(entry).split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

async function loginCookie(username, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.success) {
    throw new Error(`Login failed for ${username} on ${BASE_URL} (HTTP ${res.status}): ${body?.message || 'unknown'}`);
  }
  const cookie = extractCookieHeader(res);
  if (!cookie) {
    throw new Error(`No session cookie returned for ${username} on ${BASE_URL}`);
  }
  return { cookie, user: body.user };
}

function printStats(title, totalOps, durationSec, latencies, errors, statuses) {
  const stats = calculateStats(latencies);
  const rps = (totalOps / Math.max(durationSec, 0.001)).toFixed(1);

  console.log(`\n--- [${title}] ---`);
  console.log(`  Total HTTP requests : ${totalOps}`);
  console.log(`  Elapsed time        : ${durationSec.toFixed(2)} s`);
  console.log(`  Throughput (RPS)    : ${rps} req/s`);
  console.log(`  OK / Failed         : ${totalOps - errors} OK / ${errors} FAIL (${((errors / (totalOps || 1)) * 100).toFixed(2)}%)`);
  if (statuses) {
    const statusSummary = Object.entries(statuses).map(([code, cnt]) => `${code}: ${cnt}`).join(', ');
    console.log(`  HTTP status codes   : ${statusSummary}`);
  }
  console.log(`  Latency (ms)        : min=${stats.min}, p50=${stats.med}, p90=${stats.p90}, p95=${stats.p95}, p99=${stats.p99}, max=${stats.max}`);
  return stats;
}

async function testFrontendCDN() {
  console.log('\n[PART 1] Verifying live Vercel Edge CDN & dynamic Vite asset delivery...');
  const entryStart = performance.now();
  const entryRes = await fetch(`${BASE_URL}/`);
  const entryLatency = Math.round(performance.now() - entryStart);
  const html = await entryRes.text();

  const matches = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map((m) => m[1]);
  const uniqueAssets = Array.from(new Set(matches)).slice(0, 5);

  const items = [
    { label: 'HTML Entry (/)', status: entryRes.status, latency: entryLatency, sizeKb: (Buffer.byteLength(html) / 1024).toFixed(1), cache: entryRes.headers.get('x-vercel-cache') || 'EDGE', enc: entryRes.headers.get('content-encoding') || 'none' }
  ];

  for (const assetPath of uniqueAssets) {
    const s = performance.now();
    const res = await fetch(`${BASE_URL}${assetPath}`);
    const ms = Math.round(performance.now() - s);
    const buf = await res.arrayBuffer();
    items.push({
      label: assetPath.replace('/assets/', ''),
      status: res.status,
      latency: ms,
      sizeKb: (buf.byteLength / 1024).toFixed(1),
      cache: res.headers.get('x-vercel-cache') || 'HIT',
      enc: res.headers.get('content-encoding') || 'none'
    });
  }

  for (const row of items) {
    console.log(`  ${row.label.padEnd(42)} | HTTP ${row.status} | ${String(row.latency).padStart(4)} ms | ${String(row.sizeKb).padStart(6)} KB | ${row.cache} | ${row.enc}`);
  }
  return items;
}

async function testLiveHealthAndSecurity(adminCookie, docCookie) {
  console.log('\n[PART 2] Verifying live /health + RBAC/IDOR HTTP 401/403 security on production...');
  const healthRes = await fetch(`${BASE_URL}/health`);
  const healthJson = await healthRes.json().catch(() => ({}));
  const unauthRes = await fetch(`${BASE_URL}/api/employees`);
  const docPayrollRes = docCookie
    ? await fetch(`${BASE_URL}/api/payroll/runs`, { headers: { Cookie: docCookie } })
    : null;
  const benchRes = await fetch(`${BASE_URL}/api/shifts/benchmark/scenarios`, {
    headers: { Cookie: adminCookie }
  });
  const benchJson = await benchRes.json().catch(() => ({}));

  const validateRes = await fetch(`${BASE_URL}/api/shifts/validate-draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      department_code: 'DEP-HSTC',
      start_date: '2026-12-07',
      end_date: '2026-12-08',
      shifts: []
    })
  });
  const validateJson = await validateRes.json().catch(() => ({}));

  console.log(`  GET /health                      : HTTP ${healthRes.status} (${JSON.stringify(healthJson)})`);
  console.log(`  GET /api/employees (no cookie)   : HTTP ${unauthRes.status} (expected 401)`);
  if (docPayrollRes) {
    console.log(`  GET /api/payroll/runs (DOCTOR)   : HTTP ${docPayrollRes.status} (expected 403)`);
  }
  console.log(`  GET /api/shifts/benchmark/scenarios : HTTP ${benchRes.status} (scenarios=${benchJson?.data?.scenarios?.length || 0})`);
  console.log(`  POST /api/shifts/validate-draft  : HTTP ${validateRes.status} (success=${validateJson?.success})`);

  if (healthRes.status !== 200 || unauthRes.status !== 401 || (docPayrollRes && docPayrollRes.status !== 403) || benchRes.status !== 200 || validateRes.status !== 200) {
    throw new Error('Live health, RBAC, or new scheduler endpoint smoke check failed!');
  }
}

async function testEndpointConcurrency(cookie, { endpoint, label, method = 'GET', body = null, concurrency = 10, totalRequests = 40 }) {
  console.log(`\n[PART 3] Live Concurrent Benchmark: ${label} (${method} ${endpoint}, ${concurrency} VUs, ${totalRequests} reqs)`);
  const latencies = [];
  const statuses = {};
  let errors = 0;
  let completed = 0;
  const startTime = performance.now();

  async function worker() {
    while (true) {
      const idx = completed++;
      if (idx >= totalRequests) break;
      const qStart = performance.now();
      try {
        const res = await fetch(`${BASE_URL}${endpoint}`, {
          method,
          headers: {
            Cookie: cookie,
            ...(body ? { 'Content-Type': 'application/json' } : {})
          },
          ...(body ? { body: JSON.stringify(body) } : {})
        });
        const cost = Math.round(performance.now() - qStart);
        statuses[res.status] = (statuses[res.status] || 0) + 1;
        if (!res.ok) errors++;
        latencies.push(cost);
      } catch {
        errors++;
        statuses['ERR'] = (statuses['ERR'] || 0) + 1;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const durationSec = (performance.now() - startTime) / 1000;
  const stats = printStats(label, totalRequests, durationSec, latencies, errors, statuses);
  return { label, endpoint, concurrency, totalRequests, errors, durationSec: Number(durationSec.toFixed(2)), ...stats, statuses };
}

async function testMixedPeakStress(cookie, concurrency = 20, totalRequests = 100) {
  console.log(`\n[PART 4] Mixed Authenticated Peak Workload (${concurrency} VUs, ${totalRequests} reqs)`);
  const endpoints = ['/api/employees', '/api/departments', '/api/shifts', '/api/attendance', '/health'];
  const latencies = [];
  const statuses = {};
  let errors = 0;
  let completed = 0;
  const startTime = performance.now();

  async function worker() {
    while (true) {
      const idx = completed++;
      if (idx >= totalRequests) break;
      const ep = endpoints[idx % endpoints.length];
      const qStart = performance.now();
      try {
        const res = await fetch(`${BASE_URL}${ep}`, { headers: { Cookie: cookie } });
        const cost = Math.round(performance.now() - qStart);
        statuses[res.status] = (statuses[res.status] || 0) + 1;
        if (!res.ok) errors++;
        latencies.push(cost);
      } catch {
        errors++;
        statuses['ERR'] = (statuses['ERR'] || 0) + 1;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const durationSec = (performance.now() - startTime) / 1000;
  const stats = printStats('MIXED PEAK WORKLOAD', totalRequests, durationSec, latencies, errors, statuses);
  return { label: 'Mixed Peak Workload (5 Endpoints)', endpoint: 'mixed', concurrency, totalRequests, errors, durationSec: Number(durationSec.toFixed(2)), ...stats, statuses };
}

async function runAll() {
  if (!ADMIN_PASS) {
    throw new Error('LIVE_ADMIN_PASS environment variable is required to authenticate live probes.');
  }

  console.log('='.repeat(78));
  console.log(`  HOSPITAL HRMS - LIVE ONLINE BENCHMARK (${BASE_URL})`);
  console.log(`  Date: ${new Date().toISOString()}`);
  console.log('='.repeat(78));

  const adminSession = await loginCookie(ADMIN_USER, ADMIN_PASS);
  const docSession = DOC_PASS ? await loginCookie(DOC_USER, DOC_PASS) : null;

  await testFrontendCDN();
  await testLiveHealthAndSecurity(adminSession.cookie, docSession?.cookie || null);

  const results = [];
  results.push(await testEndpointConcurrency(adminSession.cookie, { endpoint: '/api/employees', label: 'Staff Directory (/api/employees)', concurrency: 10, totalRequests: 40 }));
  results.push(await testEndpointConcurrency(adminSession.cookie, { endpoint: '/api/shifts', label: 'Shift Rosters (/api/shifts)', concurrency: 10, totalRequests: 40 }));
  results.push(await testEndpointConcurrency(adminSession.cookie, { endpoint: '/api/attendance', label: 'Attendance Logs (/api/attendance)', concurrency: 10, totalRequests: 40 }));
  results.push(await testEndpointConcurrency(adminSession.cookie, { endpoint: '/api/payroll/runs', label: 'Payroll Runs (/api/payroll/runs)', concurrency: 10, totalRequests: 40 }));
  results.push(await testEndpointConcurrency(adminSession.cookie, { endpoint: '/api/shifts/benchmark/scenarios', label: '3-Scenario CSP Benchmark API', concurrency: 10, totalRequests: 30 }));
  results.push(await testMixedPeakStress(adminSession.cookie, 20, 100));

  console.log('\n=== JSON SUMMARY ===');
  console.log(JSON.stringify({ baseUrl: BASE_URL, results }, null, 2));

  const totalErrors = results.reduce((acc, r) => acc + r.errors, 0);
  if (totalErrors > 0) {
    process.exitCode = 1;
  }
}

runAll().catch((err) => {
  console.error('[benchmark-live Error]:', err);
  process.exit(1);
});
