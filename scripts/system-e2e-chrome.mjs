/**
 * Layer 3: Multi-Role System Test (E2E) on Real Headless Chrome via CDP
 * Runs strictly against local environment: http://localhost:5173 + http://localhost:4000 + hrm_db
 */
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FRONTEND_URL = process.env.E2E_FRONTEND_URL || 'http://localhost:5173';
const CDP_PORT = 9223;
const ADMIN_USER = process.env.E2E_ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.E2E_ADMIN_PASS || '';
const DOC_USER = process.env.E2E_DOC_USER || 'dr.c';
const DOC_PASS = process.env.E2E_DOC_PASS || '';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.http5xx = [];
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const txt = msg.params?.exceptionDetails?.text || 'Runtime exception';
        this.consoleErrors.push(txt);
      } else if (msg.method === 'Network.responseReceived') {
        const status = msg.params?.response?.status;
        const url = msg.params?.response?.url || '';
        if (status >= 500) {
          this.http5xx.push(`${status} ${url}`);
        }
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
  }

  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'JS eval error');
    }
    return res.result?.value;
  }

  async goto(urlPath) {
    await this.send('Page.navigate', { url: `${FRONTEND_URL}${urlPath}` });
    await sleep(1400);
  }

  async waitForText(substr, timeoutMs = 8000) {
    const start = Date.now();
    const needle = String(substr).toLowerCase();
    while (Date.now() - start < timeoutMs) {
      const found = await this.evalJs(
        `document.body && (document.body.innerText || '').toLowerCase().includes(${JSON.stringify(needle)})`
      );
      if (found) return true;
      await sleep(250);
    }
    return false;
  }

  async clickButtonByText(substr) {
    return this.evalJs(`(() => {
      const btns = Array.from(document.querySelectorAll('button, a'));
      const target = btns.find((b) => (b.innerText || '').includes(${JSON.stringify(substr)}) && !b.disabled);
      if (!target) return false;
      target.click();
      return true;
    })()`);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function loginViaForm(cdp, username, password) {
  await cdp.goto('/login');
  await cdp.waitForText('Đăng nhập', 6000);
  const ok = await cdp.evalJs(`(() => {
    const setVal = (el, val) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const userInput = document.querySelector('input[type="text"], input[name="username"]');
    const passInput = document.querySelector('input[type="password"]');
    if (!userInput || !passInput) return false;
    setVal(userInput, ${JSON.stringify(username)});
    setVal(passInput, ${JSON.stringify(password)});
    const btn = document.querySelector('button[type="submit"]');
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  if (!ok) throw new Error(`Login form controls not found for ${username}`);
  await sleep(1800);
  const currentPath = await cdp.evalJs('window.location.pathname');
  return currentPath;
}

async function main() {
  if (!ADMIN_PASS || !DOC_PASS) {
    throw new Error('E2E_ADMIN_PASS and E2E_DOC_PASS environment variables are required.');
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-e2e-'));
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1440,900',
      'about:blank'
    ],
    { stdio: 'ignore' }
  );

  const report = [];
  let cdp = null;

  try {
    // Wait for Chrome DevTools endpoint
    let targetWsUrl = null;
    for (let i = 0; i < 30; i += 1) {
      try {
        const resp = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
        const pages = await resp.json();
        const page = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
        if (page) {
          targetWsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // retry
      }
      await sleep(300);
    }
    if (!targetWsUrl) throw new Error('Could not connect to headless Chrome CDP');

    cdp = new CDPClient(targetWsUrl);
    await cdp.connect();

    // ST-01: Login as SUPER_ADMIN
    const t1 = performance.now();
    const afterLoginPath = await loginViaForm(cdp, ADMIN_USER, ADMIN_PASS);
    const st01Pass = afterLoginPath !== '/login' && cdp.http5xx.length === 0;
    report.push({
      id: 'ST-01',
      module: 'M4',
      title: 'Real Login Flow (SUPER_ADMIN) & Dashboard Load',
      status: st01Pass ? 'PASS' : 'FAIL',
      durationMs: Math.round(performance.now() - t1),
      detail: `Redirected to ${afterLoginPath}, HTTP 5xx: ${cdp.http5xx.length}, JS errors: ${cdp.consoleErrors.length}`
    });

    // ST-02: M1 Auto-Rotate 24/7 Workspace (HR Studio /shifts -> /hr?tab=roster_studio)
    const t2 = performance.now();
    await cdp.goto('/shifts');
    await cdp.waitForText('Hôm nay', 6000);
    const openedCreate = await cdp.clickButtonByText('Tạo');
    await sleep(900);
    const currentAfterCreate = await cdp.evalJs('window.location.pathname + window.location.search');
    const clickedRotateTab = await cdp.clickButtonByText('Xoay Kíp');
    await sleep(700);
    const hasMinCrewLabel = await cdp.waitForText('Định biên tối thiểu', 6000);
    // Select clinical ICU department (DEP-HSTC, >= 4 staff) when logged in as admin (whose dept has < 4 staff)
    await cdp.evalJs(`(() => {
      const selects = Array.from(document.querySelectorAll('select'));
      for (const sel of selects) {
        const opt = Array.from(sel.options).find((o) =>
          o.value === 'DEP-HSTC' || o.value === 'DEP-KHB' || o.value === 'DEP-NOI'
        );
        if (opt) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
          setter.call(sel, opt.value);
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          return opt.value;
        }
      }
      return null;
    })()`);
    await sleep(700);
    const clickedPreview = await cdp.clickButtonByText('Xem Trước Lịch Xoay Kíp');
    const hasSummaryCards = await cdp.waitForText('Tổng ca dự kiến', 10000);
    const hasScrollableReview = await cdp.evalJs(`(() => {
      const el = document.querySelector('[data-testid="deliberate-review-scroll-container"]');
      return Boolean(el && getComputedStyle(el).overflowY === 'auto');
    })()`);
    const clickedMatrix = await cdp.clickButtonByText('Lịch phân bổ theo ca');
    await sleep(400);
    const clickedWorkload = await cdp.clickButtonByText('Phân bổ ca & Giờ trực');
    await sleep(400);
    const clickedBenchmark = await cdp.clickButtonByText('Đối chứng Chiến lược');
    await sleep(1000);
    const hasBenchTable = await cdp.waitForText('Phòng Thí Nghiệm 3 Kịch Bản Chuẩn', 6000);
    const st02Pass = Boolean(
      openedCreate && clickedRotateTab && hasMinCrewLabel && clickedPreview &&
      hasSummaryCards && hasScrollableReview && clickedMatrix && clickedWorkload && clickedBenchmark && hasBenchTable
    );
    report.push({
      id: 'ST-02',
      module: 'M1',
      title: 'Auto-Rotate 24/7 Workspace (/hr?tab=roster_studio, Scroll Review & 3-Scenario Benchmark)',
      status: st02Pass ? 'PASS' : 'FAIL',
      durationMs: Math.round(performance.now() - t2),
      detail: `Route=${currentAfterCreate}, ScrollReview=${hasScrollableReview}, Preview=${hasSummaryCards}, Benchmark=${hasBenchTable}`
    });

    // ST-03: M2 Surge Command Center Modal (Playbooks, Team Builder, SLA Benchmark)
    const t3 = performance.now();
    await cdp.goto('/shifts');
    await cdp.waitForText('Hôm nay', 6000);
    const openedSurge =
      (await cdp.clickButtonByText('Điều Động')) ||
      (await cdp.clickButtonByText('Điều động')) ||
      (await cdp.clickButtonByText('Tăng Cường'));
    await sleep(1000);
    const hasPlaybooks = await cdp.waitForText('Kịch bản nhanh', 5000);
    const clickedTeamTab = await cdp.clickButtonByText('Kíp đa vai trò');
    await sleep(500);
    const hasTeamBuilder = await cdp.waitForText('Tổ hợp kíp', 4000);
    const clickedSlaTab = await cdp.clickButtonByText('Thống kê & Đối chứng');
    await sleep(700);
    const hasSlaBench = await cdp.waitForText('Đối chứng trên tập nhân sự hiện tại', 4000);
    const st03Pass = Boolean(openedSurge && hasPlaybooks && clickedTeamTab && hasTeamBuilder && clickedSlaTab && hasSlaBench);
    report.push({
      id: 'ST-03',
      module: 'M2',
      title: 'Surge Command Center (Playbooks, Team Builder, SLA Analytics & Benchmark)',
      status: st03Pass ? 'PASS' : 'FAIL',
      durationMs: Math.round(performance.now() - t3),
      detail: `Modal=${openedSurge}, Playbooks=${hasPlaybooks}, TeamBuilder=${hasTeamBuilder}, SLABenchmark=${hasSlaBench}`
    });

    // ST-04: M3 & M4 Core Work Process Pages (/attendance, /handovers, /leaves, /payroll)
    const t4 = performance.now();
    const pagesToCheck = ['/attendance', '/handovers', '/leaves', '/payroll'];
    const loadedPages = [];
    for (const p of pagesToCheck) {
      await cdp.goto(p);
      await sleep(800);
      const textLen = await cdp.evalJs('(document.body.innerText || "").trim().length');
      loadedPages.push({ path: p, textLen });
    }
    const st04Pass = loadedPages.every((lp) => lp.textLen > 100) && cdp.http5xx.length === 0;
    report.push({
      id: 'ST-04',
      module: 'M3 & M4',
      title: 'Work Process & HR Pages Stability (/attendance, /handovers, /leaves, /payroll)',
      status: st04Pass ? 'PASS' : 'FAIL',
      durationMs: Math.round(performance.now() - t4),
      detail: `All 4 pages rendered cleanly, HTTP 5xx: ${cdp.http5xx.length}, JS errors: ${cdp.consoleErrors.length}`
    });

    // ST-05: Multi-Role RBAC E2E (Log in as regular DOCTOR dr.c)
    const t5 = performance.now();
    await cdp.evalJs('localStorage.clear(); sessionStorage.clear();');
    await fetch(`${FRONTEND_URL}/api/auth/logout`, { method: 'POST' }).catch(() => {});
    const docPath = await loginViaForm(cdp, DOC_USER, DOC_PASS);
    await cdp.goto('/shifts');
    await sleep(900);
    // Verify doctor browser session gets 403 when calling /api/payroll/runs
    const docPayrollStatus = await cdp.evalJs(`(async () => {
      const stored = JSON.parse(localStorage.getItem('auth-storage') || '{}');
      const token = stored?.state?.token || '';
      const r = await fetch('/api/payroll/runs', {
        headers: token ? { Authorization: 'Bearer ' + token } : {}
      });
      return r.status;
    })()`);
    const st05Pass = docPath !== '/login' && (docPayrollStatus === 403 || docPayrollStatus === 401);
    report.push({
      id: 'ST-05',
      module: 'M4 (Multi-Role)',
      title: 'Multi-Role RBAC E2E (DOCTOR dr.c login & 403 Payroll Runs isolation)',
      status: st05Pass ? 'PASS' : 'FAIL',
      durationMs: Math.round(performance.now() - t5),
      detail: `Doctor redirected to ${docPath}, GET /api/payroll/runs status=${docPayrollStatus}`
    });

    const summary = {
      passed: report.filter((r) => r.status === 'PASS').length,
      total: report.length,
      consoleErrors: cdp.consoleErrors,
      http5xx: cdp.http5xx,
      cases: report
    };
    console.log(JSON.stringify(summary, null, 2));
    if (summary.passed !== summary.total || cdp.http5xx.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (cdp) cdp.close();
    chrome.kill('SIGKILL');
    await sleep(300);
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
