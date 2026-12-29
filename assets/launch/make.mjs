// 아이폰 홈 화면 앱의 시작 화면 그림을 다시 만든다: node assets/launch/make.mjs (Google Chrome 필요)
// 크기 목록은 build.py의 LAUNCH_SIZES와 같아야 한다. 아이콘이나 바탕색이 바뀌면 다시 만든다.
import {spawn} from 'node:child_process';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..');
const sizes = [...readFileSync(join(root, 'build.py'), 'utf8').match(/LAUNCH_SIZES = \(([\s\S]*?)\n\)/)[1]
  .matchAll(/\((\d+), (\d+), (\d+)\)/g)].map((m) => m.slice(1).map(Number));
const icon = 'data:image/png;base64,' + readFileSync(join(root, 'docs', 'icon-512.png')).toString('base64');
const page = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#f5f2eb}
body{display:flex;flex-direction:column;align-items:center;justify-content:center}
img{width:144px;height:144px}b{margin-top:8px;font:800 24px -apple-system,'Apple SD Gothic Neo',sans-serif;color:#2b2a26}</style>
<img src="${icon}" alt=""><b>데코 도감</b>`;

const work = mkdtempSync(join(tmpdir(), 'launch-')), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=9377',
  '--user-data-dir=' + work, '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'], {stdio: 'ignore'});
try {
  let target;
  for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch('http://127.0.0.1:9377/json/list')).json()).find((t) => t.type === 'page'); } catch { await sleep(150); } }
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let seq = 0; const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d.result); pending.delete(d.id); } };
  const send = (method, params = {}) => new Promise((r) => { pending.set(++seq, r); ws.send(JSON.stringify({id: seq, method, params})); });
  await send('Page.enable');
  const {frameTree} = await send('Page.getFrameTree');
  await send('Page.setDocumentContent', {frameId: frameTree.frame.id, html: page});
  await sleep(500);
  for (const [width, height, ratio] of sizes) {
    await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: ratio, mobile: false});
    await sleep(200);
    const {data} = await send('Page.captureScreenshot', {format: 'png'});
    writeFileSync(join(here, `launch-${width * ratio}x${height * ratio}.png`), Buffer.from(data, 'base64'));
  }
  console.log('만듦:', sizes.length, '장');
  ws.close();
} finally { chrome.kill(); await sleep(400); rmSync(work, {recursive: true, force: true}); }
