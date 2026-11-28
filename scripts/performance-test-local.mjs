/**
 * Layer 4: Local Performance, Ramp-Up & Prometheus Pool Stability Benchmark
 * Strictly local-only: http://localhost:4000 + local MySQL hrm_db (DENY-02 compliant).
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../backend/.env') });

const BASE_URL = 'http://localhost:4000';
const JWT_SECRET = process.env.JWT_SECRET || 'clinical_dev_secret_key_hrm_2026';

const AUTH_TOKEN = jwt.sign(
  {
    account_id: 'perf-admin-001',
    role: 'SUPER_ADMIN',
    employee_code: 'EMP-ADM-001',
    department_code: 'DEP-KHTH'
  },
  JWT_SECRET,
  { expiresIn: '1h' }
);

function calcStats(latencies) {
  if (latencies.length === 0) return { min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
  return {
    min: Number(sorted[0].toFixed(1)),
    avg: Number((sum / sorted.length).toFixed(1)),
    p50: Number(pct(0.5).toFixed(1)),
    p95: Number(pct(0.95).toFixed(1)),
    p99: Number(pct(0.99).toFixed(1)),
    max: Number(sorted[sorted.length - 1].toFixed(1))
  };
}

async function readMetricsSnapshot() {
  const res = await fetch(`${BASE_URL}/metrics`);
  const text = await res.text();
  const extract = (pattern) => {
    const m = text.match(pattern);
    return m ? Number(m[1]) : null;
  };
  const rssBytes = extract(/^hospital_hrm_process_resident_memory_bytes\s+([0-9.eE+-]+)/m);
  const heapBytes = extract(/^hospital_hrm_nodejs_heap_size_used_bytes\s+([0-9.eE+-]+)/m);
  return {
    active_connections: extract(/^hospital_hrm_mysql_pool_connections\{state="active"\}\s+([0-9.eE+-]+)/m),
    free_connections: extract(/^hospital_hrm_mysql_pool_connections\{state="free"\}\s+([0-9.eE+-]+)/m),
    queued_requests: extract(/^hospital_hrm_mysql_pool_connections\{state="queued"\}\s+([0-9.eE+-]+)/m),
    rss_memory_mb: rssBytes !== null ? Number((rssBytes / (1024 * 1024)).toFixed(1)) : null,
    heap_used_mb: heapBytes !== null ? Number((heapBytes / (1024 * 1024)).toFixed(1)) : null
  };
}

async function runScenario({ id, name, method = 'GET', path, body = null, concurrency = 10, totalRequests = 50 }) {
  const latencies = [];
  let okCount = 0;
  let errCount = 0;
  let nextIdx = 0;

  const headers = {
    Authorization: `Bearer ${AUTH_TOKEN}`,
    'Content-Type': 'application/json'
  };

  const tStart = performance.now();

  const worker = async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= totalRequests) break;
      const t0 = performance.now();
      try {
        const res = await fetch(`${BASE_URL}${path}`, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined
        });
        await res.arrayBuffer();
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        if (res.status >= 200 && res.status < 300) okCount += 1;
        else errCount += 1;
      } catch {
        errCount += 1;
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const durationSec = Math.max(0.001, (performance.now() - tStart) / 1000);
  const stats = calcStats(latencies);
  const rps = Number((totalRequests / durationSec).toFixed(1));
  const errPct = Number(((errCount / totalRequests) * 100).toFixed(2));

  return {
    id,
    name,
    concurrency,
    totalRequests,
    durationSec: Number(durationSec.toFixed(2)),
    rps,
    okCount,
    errCount,
    errPct,
    ...stats,
    slaPass: stats.p95 < 500 && errPct < 1
  };
}

async function main() {
  const beforeMetrics = await readMetricsSnapshot();

  const scenarios = [
    {
      id: 'PT-01A',
      name: 'M1 Auto-Rotate Preview (30d + Benchmark)',
      method: 'POST',
      path: '/api/shifts/auto-rotate',
      body: {
        department_code: 'DEP-HSTC',
        start_date: '2027-03-01',
        end_date: '2027-03-30',
        rotation_model: '2CA_3KIP',
        min_doctors: 1,
        min_nurses: 1,
        enable_auto_backfill: true,
        include_benchmark: true,
        preview_only: true
      },
      concurrency: 10,
      totalRequests: 40
    },
    {
      id: 'PT-01B',
      name: 'M1 Auto-Rotate Preview (90d Max Boundary)',
      method: 'POST',
      path: '/api/shifts/auto-rotate',
      body: {
        department_code: 'DEP-HSTC',
        start_date: '2027-03-01',
        end_date: '2027-05-29',
        rotation_model: '3CA_4KIP',
        min_doctors: 1,
        min_nurses: 1,
        enable_auto_backfill: true,
        include_benchmark: true,
        preview_only: true
      },
      concurrency: 10,
      totalRequests: 30
    },
    {
      id: 'PT-02A',
      name: 'M2 Surge Candidates + 5 Gates + Team + Benchmark (10 VU)',
      path: '/api/surge-dispatches/candidates/DEP-HSTC?alert_level=LEVEL_2_DISASTER',
      concurrency: 10,
      totalRequests: 50
    },
    {
      id: 'PT-02B',
      name: 'M2 Surge Candidates + 5 Gates + Team + Benchmark (50 VU)',
      path: '/api/surge-dispatches/candidates/DEP-HSTC?alert_level=LEVEL_2_DISASTER',
      concurrency: 50,
      totalRequests: 150
    },
    {
      id: 'PT-03A',
      name: 'M3 Shifts & Roster Read Ramp-up (10 VU)',
      path: '/api/shifts',
      concurrency: 10,
      totalRequests: 60
    },
    {
      id: 'PT-03B',
      name: 'M3 Shifts & Roster Read Ramp-up (50 VU)',
      path: '/api/shifts',
      concurrency: 50,
      totalRequests: 200
    },
    {
      id: 'PT-03C',
      name: 'M3 Attendance Shift-Change Peak (100 VU)',
      path: '/api/attendance',
      concurrency: 100,
      totalRequests: 300
    },
    {
      id: 'PT-04A',
      name: 'M4 Employees Directory (100 VU)',
      path: '/api/employees',
      concurrency: 100,
      totalRequests: 300
    },
    {
      id: 'PT-04B',
      name: 'M4 Payroll Runs & Health (50 VU)',
      path: '/api/payroll/runs',
      concurrency: 50,
      totalRequests: 150
    }
  ];

  const results = [];
  for (const sc of scenarios) {
    const r = await runScenario(sc);
    results.push(r);
  }

  // Wait briefly for MySQL connections to settle back into pool
  await new Promise((r) => setTimeout(r, 300));
  const afterMetrics = await readMetricsSnapshot();

  console.log(JSON.stringify({ beforeMetrics, afterMetrics, results }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
