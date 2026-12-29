// 도움말 그림을 다시 찍는다: 화면이 바뀌었을 때 실행한다.
//
//   node tools/help-capture/capture.mjs            # 전부
//   node tools/help-capture/capture.mjs chips wait # 일부만
//
// src/로 유저용 화면을 임시 폴더에 만들고, 헤드리스 Chrome에 시연용 기록을 넣어
// scenes.mjs의 장면을 찍은 뒤 assets/help/<이름>.webp로 저장한다(cwebp 필요).
// 실제 기록은 쓰지 않는다. 휴대폰 화면 그림(home-*.webp)은 직접 찍은 것이라 여기서 만들지 않는다.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, writeFileSync, readFileSync, mkdtempSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { shots, seedJs } from './scenes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9344;
const only = process.argv.slice(2);

// 1) 임시 폴더에 유저용 화면 만들기(원본 폴더는 건드리지 않는다)
const work = mkdtempSync(join(tmpdir(), 'help-capture-'));
for (const p of ['src', 'build.py', '도움말.md', '업데이트.md', 'assets/icons/material', 'assets/help', 'assets/launch'])
  cpSync(join(ROOT, p), join(work, p), { recursive: true });
// 도움말이 가리키는 새 그림이 아직 없으면 만들기가 멈추므로 임시로 채워 둔다
for (const s of shots) {
  const file = join(work, 'assets', 'help', s.name + '.webp');
  if (!existsSync(file)) cpSync(join(work, 'assets', 'help', 'chips.webp'), file);
}
execFileSync('python3', ['build.py'], { cwd: work, stdio: ['ignore', 'ignore', 'inherit'] });
const HTML = join(work, 'docs', 'index.html');
// 로그인 화면까지 찍을 수 있게 가짜 서버 설정을 넣는다. 실제 서버에는 아무것도 보내지 않는다
const STUB = `<script>(() => { const real = window.fetch.bind(window);
  window.fetch = (url, opt) => { url = String(url); if (!url.startsWith('https://capture.invalid')) return real(url, opt);
    const uid = '00000000-0000-4000-8000-000000000000';
    const data = url.includes('/profiles') ? [{user_id: uid}] : url.includes('/consents') ? [{agreed: true}]
      : url.includes('/auth/v1/user') ? {id: uid, email: 'bloom@example.com', app_metadata: {providers: ['google']}}
      : url.includes('save_record') ? 1 : url.includes('/rpc/') ? null : [];
    return Promise.resolve(new Response(JSON.stringify(data), {status: 200, headers: {'Content-Type': 'application/json'}})); }; })();<\/script>`.replace('<\\/', '</');
let html = readFileSync(HTML, 'utf8');
// 배포본에는 운영 서버 설정과 CSP가 들어 있다. 운영 서버로 가지 않게 바꾸고, 끼워 넣을 스크립트가 막히지 않게 CSP를 뺀다
const AUTH = /var AUTH_CONFIG = [^;]*;/;
if (!AUTH.test(html)) throw new Error('AUTH_CONFIG 자리를 찾지 못했어요.');
html = html.replace(AUTH, () => 'var AUTH_CONFIG = {url: "https://capture.invalid", key: "capture"};');
html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
html = html.replace('<script', () => STUB + '<script');
writeFileSync(HTML, html);
const PAGE = pathToFileURL(HTML).href;

// 2) 헤드리스 Chrome
const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + join(work, 'profile'),
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--lang=ko-KR', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, seq = 0;
const pending = new Map();
let loaded = false;
function send(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => pending.set(id, { res, rej, method }));
}
async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('JS 오류: ' + JSON.stringify(r.exceptionDetails).slice(0, 600));
  return r.result.value;
}
async function load(url) {
  loaded = false;
  await send('Page.navigate', { url });
  for (let i = 0; i < 100 && !loaded; i++) await sleep(50);
  await sleep(400);
}
async function withTimeout(p, ms, what) {
  return Promise.race([p, sleep(ms).then(() => { throw new Error(what + ' 시간 초과'); })]);
}

try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch { await sleep(150); }
  }
  if (!target) throw new Error('Chrome에 연결하지 못했어요.');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      const p = pending.get(d.id); pending.delete(d.id);
      d.error ? p.rej(new Error(p.method + ': ' + d.error.message)) : p.res(d.result);
    } else if (d.method === 'Page.loadEventFired') loaded = true;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  await load(PAGE);
  await evaluate(seedJs); // 시연용 기록

  for (const shot of shots) {
    if (only.length && !only.includes(shot.name)) continue;
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: shot.height || 844, deviceScaleFactor: 2, mobile: true });
    if (shot.before) await evaluate(shot.before);
    await load(PAGE);
    await sleep(shot.before ? 2500 : 500);
    const clip = await withTimeout(evaluate(shot.setup), 15000, shot.name);
    await sleep(350);
    const params = { format: 'png' };
    if (clip) params.clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 };
    const img = await send('Page.captureScreenshot', params);
    const png = join(work, shot.name + '.png');
    writeFileSync(png, Buffer.from(img.data, 'base64'));
    execFileSync('cwebp', ['-quiet', '-q', '80', '-m', '6', png, '-o', join(ROOT, 'assets', 'help', shot.name + '.webp')]);
    console.log('저장:', 'assets/help/' + shot.name + '.webp');
    if (shot.after) await evaluate(shot.after);
  }
} catch (e) {
  console.error(e.stack || e);
  process.exitCode = 1;
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill();
  await sleep(300);
  rmSync(work, { recursive: true, force: true });
}
