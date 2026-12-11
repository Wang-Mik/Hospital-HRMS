/**
 * Automated Full-English Online Demo Director (Chrome DevTools Protocol, 1920x1080)
 *
 * Usage:
 *   node scripts/demo-director.mjs --url=https://your-app.vercel.app --mode=dry-run --safe --speed=4
 *   node scripts/demo-director.mjs --mode=live --full-write
 *   node scripts/demo-director.mjs --mode=produce --full-write
 */
import { spawn } from 'child_process';
import dotenv from 'dotenv';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(PROJECT_ROOT, '.env.demo') });

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
];

function findBrowserExecutable() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Chrome or Edge executable on this machine.');
}

function parseCliArgs(argv) {
  const opts = {
    url: process.env.DEMO_URL || 'http://localhost:5173',
    mode: 'live', // live | dry-run | produce
    safe: true,
    fullWrite: false,
    speed: 1.0,
    captions: true,
    startModule: 0,
    cdpPort: 9225
  };

  for (const raw of argv) {
    if (raw.startsWith('--url=')) opts.url = raw.slice(6).replace(/\/+$/, '');
    else if (raw.startsWith('--mode=')) opts.mode = raw.slice(7);
    else if (raw === '--full-write') {
      opts.fullWrite = true;
      opts.safe = false;
    } else if (raw === '--safe') {
      opts.safe = true;
      opts.fullWrite = false;
    } else if (raw.startsWith('--speed=')) {
      const s = Number(raw.slice(8));
      if (!Number.isNaN(s) && s > 0) opts.speed = s;
    } else if (raw === '--no-captions') opts.captions = false;
    else if (raw === '--captions') opts.captions = true;
    else if (raw.startsWith('--start-module=')) {
      opts.startModule = Number(raw.slice(15)) || 0;
    } else if (raw.startsWith('--port=')) {
      opts.cdpPort = Number(raw.slice(7)) || 9225;
    }
  }
  return opts;
}

const OPTS = parseCliArgs(process.argv.slice(2));
const DEMO_ADMIN_USER = process.env.DEMO_ADMIN_USER || 'admin';
const DEMO_ADMIN_PASS = process.env.DEMO_ADMIN_PASS || 'admin123';
const DEMO_HEAD_USER = process.env.DEMO_HEAD_USER || 'dr.b';
const DEMO_HEAD_PASS = process.env.DEMO_HEAD_PASS || 'password123';
const DEMO_DOC_USER = process.env.DEMO_DOC_USER || 'dr.c';
const DEMO_DOC_PASS = process.env.DEMO_DOC_PASS || 'password123';

const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(10, Math.round(ms))));
const scaledMs = (ms) => Math.max(60, Math.round(ms / OPTS.speed));

class DemoCDP {
  constructor(wsUrl, rawFramesDir = null) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.http5xx = [];
    this.rawFramesDir = rawFramesDir;
    this.recording = false;
    this.recordingStartMs = 0;
    this.frameCount = 0;
    this.frameLog = [];
    this.cursor = { x: 960, y: 540 };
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
        if (status >= 500) this.http5xx.push(`${status} ${url}`);
      } else if (msg.method === 'Page.screencastFrame') {
        const { data, sessionId, metadata } = msg.params || {};
        this.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
        if (this.recording && this.rawFramesDir && data) {
          this.frameCount += 1;
          const fileName = `frame_${String(this.frameCount).padStart(6, '0')}.jpg`;
          fs.writeFileSync(path.join(this.rawFramesDir, fileName), Buffer.from(data, 'base64'));
          const tsMs = metadata?.timestamp ? Math.round(metadata.timestamp * 1000) : Date.now();
          if (this.recordingStartMs === 0) this.recordingStartMs = tsMs;
          this.frameLog.push({
            file: fileName,
            offsetMs: Math.max(0, tsMs - this.recordingStartMs)
          });
        }
      }
    });

    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false
    });
  }

  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async startScreencast() {
    if (!this.rawFramesDir) return;
    fs.mkdirSync(this.rawFramesDir, { recursive: true });
    this.recording = true;
    this.recordingStartMs = Date.now();
    await this.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 88,
      maxWidth: 1920,
      maxHeight: 1080,
      everyNthFrame: 1
    });
  }

  async stopScreencast() {
    if (!this.recording) return;
    this.recording = false;
    await this.send('Page.stopScreencast').catch(() => {});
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
    await this.send('Page.navigate', { url: `${OPTS.url}${urlPath}` });
    await sleep(Math.max(1000, scaledMs(1800)));
    await this.installVisualOverlays();
  }

  async installVisualOverlays() {
    await this.evalJs(`(() => {
      if (!document.getElementById('__demo_cursor')) {
        const cur = document.createElement('div');
        cur.id = '__demo_cursor';
        cur.style.cssText = 'position:fixed;left:960px;top:540px;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(26,115,232,0.85);border:2.5px solid #ffffff;box-shadow:0 2px 10px rgba(0,0,0,0.35);pointer-events:none;z-index:2147483647;transition:transform 0.14s ease;';
        document.body.appendChild(cur);
      }
      if (${JSON.stringify(OPTS.captions)} && !document.getElementById('__demo_hud')) {
        const hud = document.createElement('div');
        hud.id = '__demo_hud';
        if (${JSON.stringify(OPTS.mode === 'produce')}) {
          // Keep top-center micro timer pill only so post-produced bottom caption bar has zero overlap
          hud.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);background:rgba(15,23,42,0.82);color:#e2e8f0;padding:3px 10px;border-radius:999px;font-family:monospace;font-size:11px;letter-spacing:0.04em;pointer-events:none;z-index:2147483646;';
          hud.innerHTML = '<span id="__demo_hud_clock">00:00</span>';
        } else {
          hud.style.cssText = 'position:fixed;right:20px;bottom:18px;max-width:560px;background:rgba(15,23,42,0.90);color:#f8fafc;padding:10px 14px;border-radius:10px;border-left:4px solid #1a73e8;font-family:system-ui,-apple-system,sans-serif;font-size:12.5px;line-height:1.4;box-shadow:0 8px 24px rgba(0,0,0,0.28);pointer-events:none;z-index:2147483646;';
          hud.innerHTML = '<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:2px;"><span id="__demo_hud_title" style="font-weight:700;color:#93c5fd;">Hospital HRMS Demo</span><span id="__demo_hud_clock" style="font-family:monospace;font-size:11px;color:#cbd5e1;">00:00</span></div><div id="__demo_hud_body">Initializing...</div>';
        }
        document.body.appendChild(hud);
      }
      window.__demoPaused = window.__demoPaused || false;
      window.__demoSkipBeat = false;
      if (!window.__demoKeysBound) {
        window.__demoKeysBound = true;
        window.addEventListener('keydown', (e) => {
          if (e.code === 'Space' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName || '')) {
            e.preventDefault();
            window.__demoPaused = !window.__demoPaused;
          } else if (e.code === 'ArrowRight') {
            window.__demoSkipBeat = true;
          } else if (e.code === 'KeyH') {
            const h = document.getElementById('__demo_hud');
            if (h) h.style.display = h.style.display === 'none' ? 'block' : 'none';
          }
        });
      }
    })()`).catch(() => {});
  }

  async setHudCaption(title, text) {
    if (!OPTS.captions) return;
    await this.installVisualOverlays();
    await this.evalJs(`(() => {
      const t = document.getElementById('__demo_hud_title');
      const b = document.getElementById('__demo_hud_body');
      if (t) t.textContent = ${JSON.stringify(title)};
      if (b) b.textContent = ${JSON.stringify(text)};
    })()`).catch(() => {});
  }

  async waitForText(substr, timeoutMs = 15000) {
    const start = Date.now();
    const needle = String(substr).toLowerCase();
    while (Date.now() - start < timeoutMs) {
      const found = await this.evalJs(
        `Boolean(document.body && (document.body.innerText || '').toLowerCase().includes(${JSON.stringify(needle)}))`
      ).catch(() => false);
      if (found) return true;
      await sleep(300);
    }
    return false;
  }

  async waitDwell(ms) {
    const target = scaledMs(ms);
    let elapsed = 0;
    const step = 250;
    while (elapsed < target) {
      if (OPTS.mode === 'live') {
        const flags = await this.evalJs('({ p: !!window.__demoPaused, s: !!window.__demoSkipBeat })').catch(() => ({ p: false, s: false }));
        if (flags.s) {
          await this.evalJs('window.__demoSkipBeat = false').catch(() => {});
          break;
        }
        if (flags.p) {
          await sleep(250);
          continue;
        }
      }
      // Subtle compositor tick keeps CDP Page.startScreencast streaming crisp frames during static reading pauses
      const secTotal = this.recordingStartMs ? Math.floor((Date.now() - this.recordingStartMs) / 1000) : Math.floor(elapsed / 1000);
      const clockTxt = `${String(Math.floor(secTotal / 60)).padStart(2, '0')}:${String(secTotal % 60).padStart(2, '0')}`;
      await this.evalJs(`(() => {
        const clk = document.getElementById('__demo_hud_clock');
        if (clk) clk.textContent = ${JSON.stringify(clockTxt)};
      })()`).catch(() => {});
      await sleep(step);
      elapsed += step;
    }
  }

  async smoothMoveAndClickRect(rect) {
    if (!rect || typeof rect.x !== 'number') return false;
    const steps = OPTS.speed >= 3 ? 4 : 12;
    const startX = this.cursor.x;
    const startY = this.cursor.y;
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const nx = Math.round(startX + (rect.x - startX) * ease);
      const ny = Math.round(startY + (rect.y - startY) * ease);
      await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: nx, y: ny }).catch(() => {});
      await this.evalJs(`(() => {
        const c = document.getElementById('__demo_cursor');
        if (c) { c.style.left='${nx}px'; c.style.top='${ny}px'; }
      })()`).catch(() => {});
      await sleep(OPTS.speed >= 3 ? 12 : 24);
    }
    this.cursor = { x: rect.x, y: rect.y };

    // Spotlight ripple animation
    await this.evalJs(`(() => {
      const r = document.createElement('div');
      r.style.cssText = 'position:fixed;left:${rect.x}px;top:${rect.y}px;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;border:3px solid #1a73e8;pointer-events:none;z-index:2147483647;opacity:0.95;transition:all 0.35s ease-out;';
      document.body.appendChild(r);
      requestAnimationFrame(() => { r.style.transform = 'scale(1.9)'; r.style.opacity = '0'; });
      setTimeout(() => r.remove(), 380);
    })()`).catch(() => {});

    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await sleep(60);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    return true;
  }

  async clickButtonByText(substrOrList, exact = false) {
    const needles = (Array.isArray(substrOrList) ? substrOrList : [substrOrList]).map((s) =>
      String(s).trim().toLowerCase()
    );
    const hit = await this.evalJs(`(() => {
      const needles = ${JSON.stringify(needles)};
      const btns = Array.from(document.querySelectorAll('button, a, [role="button"]'));
      for (const needle of needles) {
        const target = btns.find((b) => {
          if (b.disabled) return false;
          const txt = (b.innerText || '').trim().toLowerCase();
          return ${exact ? 'txt === needle' : 'txt.includes(needle)'};
        });
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const r = target.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), matched: needle };
          }
        }
      }
      return null;
    })()`);
    if (!hit) {
      console.log(`[Click MISS] ${JSON.stringify(substrOrList)}`);
      return false;
    }
    console.log(`[Click OK] ${hit.matched}`);
    await sleep(scaledMs(250));
    return this.smoothMoveAndClickRect(hit);
  }

  async getSelectorRect(selector) {
    if (!selector) return null;
    return this.evalJs(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      return {
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height)
      };
    })()`).catch(() => null);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function loginEnglish(cdp, username, password) {
  // Log out server cookie and clear Zustand store BEFORE navigating to /login
  await cdp.evalJs(`(async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }); } catch {}
    try { localStorage.clear(); sessionStorage.clear(); } catch {}
    try { localStorage.setItem('hrms-language-storage', JSON.stringify({ state: { lang: 'en' }, version: 0 })); } catch {}
  })()`).catch(() => {});
  await cdp.goto('/login');
  // Re-ensure clean storage in case Login saw stale state before logout resolved
  await cdp.evalJs(`(() => {
    if (window.location.pathname !== '/login') {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem('hrms-language-storage', JSON.stringify({ state: { lang: 'en' }, version: 0 }));
      window.location.replace('/login');
    }
  })()`).catch(() => {});

  const formReadyDeadline = Date.now() + 15000;
  let formReady = false;
  while (Date.now() < formReadyDeadline) {
    formReady = await cdp.evalJs(
      `Boolean(document.querySelector('#loginUsername, input[type="text"]') && document.querySelector('#loginPassword, input[type="password"]'))`
    ).catch(() => false);
    if (formReady) break;
    await sleep(250);
  }
  if (!formReady) throw new Error(`Login form did not mount for user ${username}`);

  await cdp.clickButtonByText('English', true);
  await sleep(Math.max(450, scaledMs(600)));

  const submitRect = await cdp.evalJs(`(() => {
    const setVal = (el, val) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const u = document.querySelector('#loginUsername, input[type="text"]');
    const p = document.querySelector('#loginPassword, input[type="password"]');
    const btn = document.querySelector('button[type="submit"]');
    if (!u || !p || !btn) return null;
    setVal(u, ${JSON.stringify(username)});
    setVal(p, ${JSON.stringify(password)});
    const r = btn.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  if (!submitRect) throw new Error(`Login form controls missing for user ${username}`);
  await cdp.smoothMoveAndClickRect(submitRect);

  const deadline = Date.now() + 15000;
  let pathNow = '/login';
  while (Date.now() < deadline) {
    pathNow = await cdp.evalJs('window.location.pathname').catch(() => '/login');
    if (pathNow && pathNow !== '/login') break;
    await sleep(300);
  }
  if (pathNow === '/login') {
    const errTxt = await cdp.evalJs('document.querySelector(".alert-danger")?.innerText || ""').catch(() => '');
    throw new Error(`Login did not navigate away from /login for ${username}${errTxt ? `: ${errTxt}` : ''}`);
  }
  console.log(`[Auth] Signed in as ${username} -> ${pathNow}`);
  await cdp.installVisualOverlays();
}

async function main() {
  if (!DEMO_ADMIN_PASS || !DEMO_DOC_PASS) {
    console.error('[ERROR] Missing DEMO_ADMIN_PASS or DEMO_DOC_PASS.');
    console.error('Copy .env.demo.example -> .env.demo and fill in your deployed URL + test credentials.');
    process.exit(1);
  }

  const storyboard = JSON.parse(fs.readFileSync(path.join(__dirname, 'demo-storyboard.json'), 'utf8'));
  const artifactsDir = path.join(PROJECT_ROOT, 'artifacts', 'demo');
  const rawFramesDir = path.join(artifactsDir, 'raw');
  if (OPTS.mode === 'produce') {
    fs.rmSync(rawFramesDir, { recursive: true, force: true });
    fs.mkdirSync(rawFramesDir, { recursive: true });
  }

  const browserExe = findBrowserExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-demo-'));
  const chromeArgs = [
    ...(OPTS.mode === 'live' ? [] : ['--headless=new']),
    '--disable-gpu',
    '--no-sandbox',
    `--remote-debugging-port=${OPTS.cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--window-size=1920,1080',
    '--force-device-scale-factor=1',
    'about:blank'
  ];

  console.log(`[DemoDirector] Target URL: ${OPTS.url}`);
  console.log(`[DemoDirector] Mode: ${OPTS.mode} | FullWrite: ${OPTS.fullWrite} | Speed: ${OPTS.speed}x | Lang: FULL ENGLISH`);

  const chrome = spawn(browserExe, chromeArgs, { stdio: 'ignore' });
  const timelineEvents = [];
  const report = [];
  let cdp = null;
  let createdSurgeId = null;

  const recordBeatEvent = async (beat) => {
    const rect = await cdp.getSelectorRect(beat.zoomTarget);
    const offsetMs = cdp.recordingStartMs ? Math.max(0, Date.now() - cdp.recordingStartMs) : 0;
    timelineEvents.push({
      id: beat.id,
      captionTitle: beat.captionTitle,
      captionText: beat.captionText,
      offsetMs,
      focusRect: rect
    });
    await cdp.setHudCaption(beat.captionTitle, beat.captionText);
  };

  try {
    let targetWsUrl = null;
    for (let i = 0; i < 40; i += 1) {
      try {
        const res = await fetch(`http://127.0.0.1:${OPTS.cdpPort}/json/list`);
        const pages = await res.json();
        const page = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
        if (page) {
          targetWsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // retry
      }
      await sleep(250);
    }
    if (!targetWsUrl) throw new Error('Failed to attach Chrome CDP endpoint');

    cdp = new DemoCDP(targetWsUrl, OPTS.mode === 'produce' ? rawFramesDir : null);
    await cdp.connect();
    if (OPTS.mode === 'produce') await cdp.startScreencast();

    const mods = storyboard.modules;

    // ===================== MODULE 0: OPENING (~45s) =====================
    if (OPTS.startModule <= 0) {
      await recordBeatEvent(mods[0].beats[0]);
      await loginEnglish(cdp, DEMO_ADMIN_USER, DEMO_ADMIN_PASS);
      await cdp.waitDwell(15000);

      await recordBeatEvent(mods[0].beats[1]);
      await cdp.waitForText('Dashboard', 10000);
      await cdp.waitDwell(22000);
      report.push({ step: 'Opening EN Onboarding + Dashboard', status: 'PASS' });
    } else {
      await loginEnglish(cdp, DEMO_ADMIN_USER, DEMO_ADMIN_PASS);
    }

    // ===================== MODULE 1: RAPID SHIFT & CALENDAR (~5m 00s) =====================
    if (OPTS.startModule <= 1) {
      await cdp.goto('/shifts');
      await cdp.waitForText('Today', 12000) || await cdp.waitForText('Hôm nay', 3000);
      // Step back to seeded November clinical shift week before Week -> Month -> Agenda showcase
      for (let w = 0; w < 3; w += 1) {
        const hasCard = await cdp.evalJs(`Boolean(document.querySelector('.gcal-event-card'))`);
        if (hasCard) break;
        await cdp.evalJs(`document.querySelector('button[aria-label="Previous"]')?.click()`);
        await sleep(scaledMs(700));
      }
      await recordBeatEvent(mods[1].beats[0]);
      await cdp.waitDwell(20000);
      await cdp.clickButtonByText(['Month', 'Tháng'], true);
      await cdp.waitDwell(20000);
      await cdp.clickButtonByText(['Agenda', 'Lịch biểu'], true);
      await cdp.waitDwell(20000);
      await cdp.clickButtonByText(['Week', 'Tuần'], true);
      await cdp.waitDwell(14000);

      // Flow 1B: Dept Head (dr.b) Ward Secretary Delegation & Shift Overrun Review
      await recordBeatEvent(mods[1].beats[1]);
      await loginEnglish(cdp, DEMO_HEAD_USER, DEMO_HEAD_PASS);
      await cdp.goto('/shifts');
      await (await cdp.waitForText('Today', 12000) || await cdp.waitForText('Hôm nay', 3000));
      const openedDelegation = await cdp.clickButtonByText(['Appoint Ward Secretary', 'Chỉ Định Thư Ký Khoa']);
      if (openedDelegation) {
        await cdp.waitDwell(18000);
        await cdp.clickButtonByText(['Cancel', 'Hủy'], true);
        await sleep(scaledMs(500));
      }
      for (let w = 0; w < 4; w += 1) {
        const hasCard = await cdp.evalJs(`Boolean(document.querySelector('.gcal-event-card'))`);
        if (hasCard) break;
        await cdp.evalJs(`document.querySelector('button[aria-label="Previous"]')?.click()`);
        await sleep(scaledMs(700));
      }
      const clickedCard = await cdp.evalJs(`(() => {
        const card = document.querySelector('.gcal-event-card');
        if (!card) return false;
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.click();
        return true;
      })()`);
      if (clickedCard) {
        await cdp.waitForText('Record Clinical Shift Overrun', 5000);
        await cdp.waitDwell(12000);
        if (await cdp.clickButtonByText(['+ Extend shift', '+ Kéo dài ca'])) {
          await sleep(scaledMs(700));
          await cdp.clickButtonByText(['Cardiac Arrest CPR', 'Extended Surgery', 'Phẫu Thuật Kéo Dài']);
          await cdp.waitDwell(20000);
        }
        await cdp.clickButtonByText(['Close', 'Đóng'], true);
      }
      await cdp.waitDwell(8000);

      // Flow 1C: Admin HR Rapid Roster Studio (Single / Batch / Auto-Rotate WITHOUT Deliberate Review)
      await loginEnglish(cdp, DEMO_ADMIN_USER, DEMO_ADMIN_PASS);
      await cdp.goto('/shifts');
      await (await cdp.waitForText('Today', 12000) || await cdp.waitForText('Hôm nay', 3000));
      await recordBeatEvent(mods[1].beats[2]);
      await cdp.clickButtonByText(['Create Shift', 'Tạo Ca']);
      await cdp.waitForText('Single Shift', 12000);
      await cdp.waitDwell(22000);
      await cdp.clickButtonByText(['Recurring Batch Schedule', 'Lịch Định Kỳ']);
      await cdp.waitDwell(24000);

      await recordBeatEvent(mods[1].beats[3]);
      await cdp.clickButtonByText(['Auto-Rotate (3-Shift 4-Team)', 'Tự Động Xoay Kíp']);
      await sleep(scaledMs(900));
      await cdp.evalJs(`(() => {
        for (const sel of document.querySelectorAll('select')) {
          const opt = Array.from(sel.options).find((o) => o.value === 'DEP-HSTC' || o.value === 'DEP-NOI');
          if (opt) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
            setter.call(sel, opt.value);
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            break;
          }
        }
      })()`);
      await sleep(scaledMs(800));
      await cdp.clickButtonByText(['Preview Rotation Schedule', 'Xem Trước Lịch Xoay Kíp']);
      await (await cdp.waitForText('Rotation Roster Confirmation Sheet', 15000) || await cdp.waitForText('Tổng ca dự kiến', 5000));
      await cdp.waitDwell(12000);

      // Skip Shift List (Deliberate Review) -> Matrix, Workload & 3-Scenario Benchmark
      await cdp.clickButtonByText(['Coverage Matrix', 'Lịch phân bổ theo ca']);
      await cdp.waitDwell(20000);
      await cdp.clickButtonByText(['Workload & Fairness', 'Phân bổ ca & Giờ trực']);
      await cdp.waitDwell(20000);
      await cdp.clickButtonByText(['Strategy Benchmark', 'Đối chứng Chiến lược']);
      await cdp.waitForText('S0..S3', 10000);
      await cdp.waitDwell(28000);
      report.push({ step: 'Module 1: Rapid Shift & Benchmark (No Deliberate Review)', status: 'PASS' });
    }

    // ===================== MODULE 2: SURGE DISPATCH COMMAND CENTER (~4m 30s) =====================
    if (OPTS.startModule <= 2) {
      if (OPTS.fullWrite) {
        // Ensure pre-existing active dispatches are cleanly closed before opening cockpit
        await cdp.evalJs(`(async () => {
          const r = await fetch('/api/surge-dispatches/active', { credentials: 'include' });
          const j = await r.json().catch(() => ({}));
          const list = Array.isArray(j?.data) ? j.data : [];
          for (const s of list) {
            const sid = s.dispatch_id || s.id;
            if (sid) {
              await fetch('/api/surge-dispatches/' + encodeURIComponent(sid) + '/resolve', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ resolution_notes: 'Pre-demo cleanup' })
              }).catch(() => {});
            }
          }
        })()`).catch(() => {});
      }

      await cdp.goto('/shifts');
      await (await cdp.waitForText('Surge Dispatch', 12000) || await cdp.waitForText('Điều Động', 3000));
      await recordBeatEvent(mods[2].beats[0]);
      await cdp.clickButtonByText(['Surge Dispatch', 'Điều Động Tăng Cường']);
      await (await cdp.waitForText('Emergency Surge Dispatch', 12000) || await cdp.waitForText('Điều động nhân lực', 3000));
      await sleep(scaledMs(900));

      // Switch Target Department from Planning Office (DEP-KHTH) to ICU (DEP-HSTC) & Alert Level to LEVEL_2_DISASTER
      await cdp.evalJs(`(() => {
        for (const sel of document.querySelectorAll('.modal select')) {
          if (Array.from(sel.options).some((o) => o.value === 'DEP-HSTC')) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
            setter.call(sel, 'DEP-HSTC');
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
          if (Array.from(sel.options).some((o) => o.value === 'LEVEL_2_DISASTER')) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
            setter.call(sel, 'LEVEL_2_DISASTER');
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      })()`);
      for (let t = 0; t < 20; t += 1) {
        const loaded = await cdp.evalJs(`Boolean(document.querySelector('input[name="surgeCandidateRadio"]'))`);
        if (loaded) break;
        await sleep(500);
      }
      await cdp.clickButtonByText(['Cross-dept', 'Liên khoa']);
      await cdp.waitDwell(10000);
      await cdp.clickButtonByText(['All', 'Tất cả']);
      await cdp.waitDwell(8000);
      await cdp.clickButtonByText(['Ranking Rationale', 'Lý do xếp hạng']);
      await cdp.waitDwell(18000);
      await cdp.clickButtonByText(['Multi-Role Team', 'Kíp đa vai trò']);
      await cdp.waitDwell(20000);
      await cdp.clickButtonByText(['Dispatch', 'Điều động'], true);
      await sleep(scaledMs(900));

      if (OPTS.fullWrite) {
        // Ensure DEP-HSTC + LEVEL_1_SURGE for controlled Auto-Fallback -> Standby Responder SLA -> Level 2 Escalation
        await cdp.evalJs(`(() => {
          for (const sel of document.querySelectorAll('.modal select')) {
            if (Array.from(sel.options).some((o) => o.value === 'DEP-HSTC')) {
              const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
              setter.call(sel, 'DEP-HSTC');
              sel.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (Array.from(sel.options).some((o) => o.value === 'LEVEL_1_SURGE')) {
              const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
              setter.call(sel, 'LEVEL_1_SURGE');
              sel.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
        })()`);
        for (let t = 0; t < 20; t += 1) {
          const ready = await cdp.evalJs(`(() => {
            const radio = document.querySelector('input[name="surgeCandidateRadio"]');
            if (radio && !radio.checked) radio.click();
            const btn = Array.from(document.querySelectorAll('.modal button')).find((b) =>
              (b.innerText || '').toLowerCase().includes('launch dispatch') || (b.innerText || '').toLowerCase().includes('phát lệnh điều động')
            );
            return Boolean(radio && btn && !btn.disabled);
          })()`);
          if (ready) break;
          await sleep(500);
        }
        await recordBeatEvent(mods[2].beats[1]);
        await cdp.waitDwell(12000);
        await cdp.clickButtonByText(['Launch dispatch', 'Phát lệnh điều động']);
        await (await cdp.waitForText('No answer', 12000) || await cdp.waitForText('Không nghe máy', 3000));
        await cdp.waitDwell(16000);
        // Log No Answer to prove Auto-Fallback Promotion to Rank #2 (EMP-NUR-001 -> rn.f)
        await cdp.clickButtonByText(['No answer', 'Không nghe máy']);
        await cdp.waitDwell(24000);
        await cdp.clickButtonByText(['Close (keep active)', 'Đóng (giữ phiên chạy)']);
        await cdp.waitDwell(6000);

        const activeInfo = await cdp.evalJs(`(async () => {
          const r = await fetch('/api/surge-dispatches/active', { credentials: 'include' });
          const j = await r.json();
          const list = Array.isArray(j?.data) ? j.data : (j?.data ? [j.data] : []);
          const s = list[0] || {};
          return { id: s.dispatch_id || s.id || null, responderId: s.selected_staff_id || null };
        })()`).catch(() => ({ id: null, responderId: null }));
        createdSurgeId = activeInfo.id;

        const staffToUser = {
          'EMP-DOC-001': 'dr.b',
          'EMP-DOC-002': 'dr.c',
          'EMP-DOC-003': 'dr.d',
          'EMP-DOC-004': 'dr.e',
          'EMP-NUR-001': 'rn.f',
          'EMP-NUR-002': 'rn.g',
          'EMP-TECH-001': 'tech.h'
        };
        const responderUser = staffToUser[activeInfo.responderId] || DEMO_DOC_USER;
        console.log(`[Surge] Active session ${createdSurgeId} assigned to ${activeInfo.responderId} -> logging in as ${responderUser}`);

        // Multi-Role Responder Switch -> Exact Promoted Clinician SLA Banner Accept 15m
        await recordBeatEvent(mods[2].beats[2]);
        await loginEnglish(cdp, responderUser, 'password123');
        await cdp.goto('/shifts');
        const bannerVisible = await (await cdp.waitForText('Accept (15m)', 12000) || await cdp.waitForText('Nhận lệnh (15p)', 3000));
        await cdp.waitDwell(24000);
        if (bannerVisible) {
          await cdp.clickButtonByText(['Accept (15m)', 'Nhận lệnh (15p)']);
          await cdp.waitDwell(24000);
        }

        // Back to Admin Cockpit -> Select DEP-HSTC -> Escalate to Level 2 -> Close Session -> Analytics & Benchmark
        await loginEnglish(cdp, DEMO_ADMIN_USER, DEMO_ADMIN_PASS);
        await cdp.goto('/shifts');
        await (await cdp.waitForText('Surge Dispatch', 12000) || await cdp.waitForText('Điều Động', 3000));
        await cdp.clickButtonByText(['Surge Dispatch', 'Điều Động Tăng Cường']);
        await (await cdp.waitForText('Emergency Surge Dispatch', 12000) || await cdp.waitForText('Điều động nhân lực', 3000));
        await sleep(scaledMs(700));
        await cdp.evalJs(`(() => {
          for (const sel of document.querySelectorAll('.modal select')) {
            if (Array.from(sel.options).some((o) => o.value === 'DEP-HSTC')) {
              const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
              setter.call(sel, 'DEP-HSTC');
              sel.dispatchEvent(new Event('change', { bubbles: true }));
              break;
            }
          }
        })()`);
        await (await cdp.waitForText('Close session', 12000) || await cdp.waitForText('Kết thúc phiên', 3000));
        await recordBeatEvent(mods[2].beats[3]);
        await cdp.waitDwell(12000);
        await cdp.clickButtonByText(['Escalate to Level 2', 'Request Level 2', 'Leo thang Mức 2']);
        await cdp.waitDwell(22000);
        await recordBeatEvent(mods[2].beats[4]);
        await cdp.clickButtonByText(['Close session', 'Kết thúc phiên']);
        await sleep(scaledMs(700));
        await cdp.clickButtonByText(['Confirm close', 'Xác nhận đóng phiên']);
        createdSurgeId = null;
        await (await cdp.waitForText('Analytics & Benchmark', 12000) || await cdp.waitForText('Thống kê & Đối chứng', 3000));
        await cdp.evalJs(`(() => {
          for (const sel of document.querySelectorAll('.modal select')) {
            if (Array.from(sel.options).some((o) => o.value === 'DEP-HSTC')) {
              const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
              setter.call(sel, 'DEP-HSTC');
              sel.dispatchEvent(new Event('change', { bubbles: true }));
              break;
            }
          }
        })()`);
        await sleep(scaledMs(800));
        await cdp.clickButtonByText(['Analytics & Benchmark', 'Thống kê & Đối chứng']);
        await cdp.waitDwell(26000);
        await cdp.clickButtonByText(['Close', 'Đóng'], true);
      } else {
        await recordBeatEvent(mods[2].beats[1]);
        await cdp.waitDwell(14000);
        await recordBeatEvent(mods[2].beats[2]);
        await cdp.clickButtonByText(['Analytics & Benchmark', 'Thống kê & Đối chứng']);
        await cdp.waitDwell(22000);
        await recordBeatEvent(mods[2].beats[4]);
        await cdp.clickButtonByText(['Close', 'Đóng'], true);
      }
      report.push({ step: 'Module 2: Multi-Stage Surge Dispatch & Doctor SLA', status: 'PASS' });
    }

    // ===================== MODULE 3: CLINICAL KPI GOVERNANCE & RBAC (~2m 50s) =====================
    if (OPTS.startModule <= 3) {
      await cdp.goto('/hr?tab=monthly_kpis');
      await (await cdp.waitForText('Monthly KPI Evaluation & Grading', 12000) || await cdp.waitForText('Đánh Giá & Xếp Loại KPI', 3000));
      await recordBeatEvent(mods[3].beats[0]);
      // Select November 2026 (2026-11) which holds seeded shift/attendance/handover telemetry
      await cdp.evalJs(`(() => {
        const inp = document.querySelector('input[type="month"]');
        if (inp) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(inp, '2026-11');
          inp.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`);
      await sleep(scaledMs(1500));
      if (OPTS.fullWrite) {
        await cdp.clickButtonByText(['Auto-Compute KPIs', 'Tính Toán Tự Động KPI']);
        await sleep(scaledMs(2500));
      }
      await cdp.waitForText('Score', 10000);
      await cdp.waitDwell(24000);

      // Contrast Role Weights + Blame-Free Incident Taxonomy
      await recordBeatEvent(mods[3].beats[1]);
      if (await cdp.clickButtonByText(['Score', 'Chấm Điểm'])) {
        await cdp.waitForText('2. Medical Incident & Error Classification', 10000);
        await cdp.waitDwell(20000);
        await cdp.evalJs(`(() => {
          const selects = Array.from(document.querySelectorAll('.modal select'));
          const causeSel = selects.find((s) => Array.from(s.options).some((o) => o.value === 'NEAR_MISS_PREVENTED'));
          if (causeSel) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
            setter.call(causeSel, 'NEAR_MISS_PREVENTED');
            causeSel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        })()`);
        await cdp.waitDwell(20000);
        await cdp.evalJs(`(() => {
          const selects = Array.from(document.querySelectorAll('.modal select'));
          const causeSel = selects.find((s) => Array.from(s.options).some((o) => o.value === 'INDIVIDUAL_ERROR'));
          if (causeSel) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
            setter.call(causeSel, 'INDIVIDUAL_ERROR');
            causeSel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        })()`);
        await cdp.waitDwell(20000);
        await cdp.clickButtonByText(['Cancel', 'Hủy'], true);
      }

      // Doctor Self-Service KPI + RBAC 403 Proof
      await recordBeatEvent(mods[3].beats[2]);
      await loginEnglish(cdp, DEMO_DOC_USER, DEMO_DOC_PASS);
      await cdp.goto('/profile');
      await cdp.waitForText('Monthly Clinical KPI Rating', 10000);
      await cdp.clickButtonByText('Monthly Clinical KPI Rating');
      await cdp.waitDwell(26000);

      const rbacStatus = await cdp.evalJs(`(async () => {
        const st = JSON.parse(localStorage.getItem('auth-storage') || '{}');
        const tok = st?.state?.token || '';
        const r = await fetch('/api/payroll/runs', { headers: tok ? { Authorization: 'Bearer ' + tok } : {} });
        return r.status;
      })()`);
      if (rbacStatus !== 403 && rbacStatus !== 401) {
        throw new Error(`Expected RBAC 403/401 on /api/payroll/runs for Doctor, got ${rbacStatus}`);
      }
      await cdp.goto('/payroll');
      await cdp.waitDwell(22000);
      report.push({ step: `Module 3: KPI Governance & Doctor RBAC (${rbacStatus})`, status: 'PASS' });
    }

    // ===================== CLOSING =====================
    await loginEnglish(cdp, DEMO_ADMIN_USER, DEMO_ADMIN_PASS);
    await recordBeatEvent(mods[4].beats[0]);
    await cdp.waitDwell(18000);

    if (OPTS.mode === 'produce') {
      await cdp.stopScreencast();
      const manifestPath = path.join(rawFramesDir, 'manifest.json');
      fs.writeFileSync(
        manifestPath,
        JSON.stringify(
          {
            storyboardTitle: storyboard.title,
            totalFrames: cdp.frameLog.length,
            frames: cdp.frameLog,
            timelineEvents
          },
          null,
          2
        )
      );
      console.log(`[DemoDirector] Captured ${cdp.frameLog.length} raw frames -> compiling edited MP4...`);
      const outputMp4Path = path.join(artifactsDir, 'Hospital_HRMS_Demo_EN.mp4');
      await new Promise((resolve, reject) => {
        const py = spawn(
          'python',
          [
            path.join(__dirname, 'demo-edit-produce.py'),
            `--manifest=${manifestPath}`,
            `--output=${outputMp4Path}`,
            ...(OPTS.captions ? [] : ['--no-captions'])
          ],
          { stdio: 'inherit' }
        );
        py.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Video compiler exited ${code}`))));
      });
    }

    console.log(
      JSON.stringify(
        {
          mode: OPTS.mode,
          url: OPTS.url,
          http5xx: cdp.http5xx,
          consoleErrors: cdp.consoleErrors,
          results: report
        },
        null,
        2
      )
    );
    if (cdp.http5xx.length > 0) process.exitCode = 1;
  } finally {
    if (cdp && createdSurgeId && OPTS.fullWrite) {
      await cdp
        .evalJs(`(async () => {
          await fetch('/api/surge-dispatches/' + encodeURIComponent(${JSON.stringify(String(createdSurgeId))}) + '/resolve', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ resolution_notes: 'Automated demo cleanup' })
          });
        })()`)
        .catch(() => {});
    }
    if (cdp) {
      await cdp.stopScreencast().catch(() => {});
      cdp.close();
    }
    chrome.kill('SIGKILL');
    await sleep(300);
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[DemoDirector Fatal]:', err);
  process.exit(1);
});
