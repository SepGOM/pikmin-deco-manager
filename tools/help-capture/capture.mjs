// 도움말 그림을 다시 찍는다: 화면이 바뀌었을 때 실행한다.
//
//   node tools/help-capture/capture.mjs            # 전부
//   node tools/help-capture/capture.mjs chips wait # 일부만
//
// index_beta.html로 유저용 화면을 임시 폴더에 만들고, 헤드리스 Chrome에 시연용 기록을 넣어
// scenes.mjs의 장면을 찍은 뒤 assets/help/<이름>.webp로 저장한다(cwebp 필요).
// 실제 기록은 쓰지 않는다. 휴대폰 화면 그림(home-*.webp)은 직접 찍은 것이라 여기서 만들지 않는다.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, cpSync, rmSync } from 'node:fs';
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
for (const p of ['index_beta.html', 'build.py', '도움말.md', '업데이트.md', 'assets/icons/material', 'assets/icons/app', 'assets/help'])
  cpSync(join(ROOT, p), join(work, p), { recursive: true });
execFileSync('python3', ['build.py'], { cwd: work, stdio: 'ignore' });
const PAGE = pathToFileURL(join(work, 'docs', 'index.html')).href;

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
    await load(PAGE);
    await sleep(500);
    const clip = await withTimeout(evaluate(shot.setup), 15000, shot.name);
    await sleep(350);
    const params = { format: 'png' };
    if (clip) params.clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 };
    const img = await send('Page.captureScreenshot', params);
    const png = join(work, shot.name + '.png');
    writeFileSync(png, Buffer.from(img.data, 'base64'));
    execFileSync('cwebp', ['-quiet', '-q', '80', '-m', '6', png, '-o', join(ROOT, 'assets', 'help', shot.name + '.webp')]);
    console.log('저장:', 'assets/help/' + shot.name + '.webp');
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
