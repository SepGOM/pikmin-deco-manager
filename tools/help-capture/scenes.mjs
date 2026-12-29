// 시연용 기록: 실제 기록이 아니라 고정된 난수로 만든 예시 데이터
export const seedJs = `(() => {
  const cat = JSON.parse(document.getElementById('catalog-data').textContent);
  let s = 20261208;
  const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const state = {'migrated::2026-12': 1}, wait = {};
  const combos = (it) => { const out = []; it.colors.forEach(c => { const n = (it.colorTargets && it.colorTargets[c]) || 1;
    if (n <= 1) out.push({c, key: it.id + '::' + c}); else for (let i = 0; i < n; i++) out.push({c, key: it.id + '::' + c + '::' + i}); }); return out; };
  const put = (key, n) => { state[key + '::seen'] = 1; if (n > 0) state[key] = n; };
  const FIXED = ['1','2','3','4','11'];
  cat.locations.forEach((g, gi) => {
    if (FIXED.includes(String(g.id))) return;
    const r = rnd();
    const prof = r < .14 ? 'gold' : r < .34 ? 'done' : r < .52 ? 'almost' : r < .9 ? 'part' : 'empty';
    const base = [];
    g.items.forEach(it => { if (!it.isRare) combos(it).forEach(cb => base.push({it, cb})); });
    let missing = new Set();
    if (prof === 'almost') { const k = ri(1, 3); while (missing.size < Math.min(k, base.length - 1)) missing.add(ri(0, base.length - 1)); }
    base.forEach((b, i) => {
      if (prof === 'empty' || missing.has(i)) return;
      if (prof === 'part' && rnd() < .3) return;
      const n = prof === 'gold' ? ri(5, 9) : rnd() < .12 ? 0 : ri(1, 6);
      put(b.cb.key, n);
    });
    g.items.forEach(it => {
      if (it.isRare || it.optional || prof === 'empty') return;
      if (rnd() < .3) { const c = it.colors[ri(0, it.colors.length - 1)]; wait[it.id + '::' + c] = ri(1, 3); }
    });
    if ((prof === 'gold' || prof === 'done') && g.items.some(it => it.isRare)) {
      state['rareUnlocked::' + g.id] = true;
      state['rare::' + g.id] = ri(800, 14000);
      g.items.forEach(it => { if (it.isRare) combos(it).forEach(cb => { if (rnd() < .35) put(cb.key, 1); }); });
    }
  });
  cat.specialGroups.forEach(g => {
    const p = rnd() * .9;
    g.items.forEach(it => combos(it).forEach(cb => { if (rnd() < p) put(cb.key, rnd() < .1 ? 0 : ri(1, 6)); }));
  });
  // 시연용 카테고리: 칸별 마릿수(null = 수집 안 함, 0 = 수집했지만 지금 0마리)
  const G = (id) => cat.locations.find(g => String(g.id) === id);
  const fill = (it, arr) => it.colors.forEach((c, i) => { const v = arr[i]; if (v != null) put(it.id + '::' + c, v); });
  const W = (it, i, n) => { wait[it.id + '::' + it.colors[i]] = n; };
  const base = (g) => g.items.filter(it => !it.isRare);
  const rare = (g) => g.items.filter(it => it.isRare);
  { const g = G('1'); fill(base(g)[0], [3,5,2,6,1,4,2,3]); fill(rare(g)[0], [null,1]); W(base(g)[0], 2, 1);
    state['rareUnlocked::' + g.id] = true; state['rare::' + g.id] = 6200; }
  { const g = G('2'); fill(base(g)[0], [2,null,4,1,3,null,2,5]); W(base(g)[0], 1, 1); }
  { const g = G('3'); const [a, b] = base(g); fill(a, [null,2,6,0,3,null,5]); W(a, 1, 1); W(a, 5, 2); fill(b, [1,1,null,4,7,2,null]); }
  { const g = G('4'); fill(base(g)[0], [null,null,null,2,5,1,3]); }
  { const g = G('11'); const [a, b] = base(g); fill(a, [2,4,1,null,3,2,6]); fill(b, [null,3,2,5,1,null,2,4]); W(a, 3, 1); W(b, 0, 1); W(b, 5, 2); }
  const now = Date.now();
  localStorage.clear();
  localStorage.setItem('pikminDecoState_v2', JSON.stringify(state));
  localStorage.setItem('pikminDecoWait_v1', JSON.stringify(wait));
  localStorage.setItem('pikminDecoSetupAsked', '1');
  localStorage.setItem('pikminDecoSetupGuideOff_v1', '1');
  localStorage.setItem('pikminDecoNoUpdateNotice', '1');
  localStorage.setItem('pikminDecoIntroSeen_v1', '1');
  localStorage.setItem('pikminDecoBackup_v1', JSON.stringify({since: now, last: now}));
  localStorage.setItem('pikminDecoTheme_v1', 'light');
  localStorage.setItem('pikminDecoGate_v1', JSON.stringify({auto: true, mode: 'guest', seen: now}));
  return Object.keys(state).length;
})()`;

// 표시: 요소 둘레에 빨간 테두리와 번호
export const markLib = `
window.__mark = function(el, n, opt){
  opt = opt || {};
  const r = el.getBoundingClientRect(), pad = opt.pad == null ? 3 : opt.pad;
  const box = document.createElement('div');
  box.className = '__mk';
  Object.assign(box.style, {position:'fixed', left:(r.left-pad)+'px', top:(r.top-pad)+'px', width:(r.width+pad*2)+'px', height:(r.height+pad*2)+'px',
    border:'2.5px solid #ff3b30', borderRadius:(opt.radius||10)+'px', zIndex:9999, pointerEvents:'none', boxSizing:'border-box'});
  document.body.appendChild(box);
  if(n != null){
    const b = document.createElement('div');
    b.className = '__mk';
    b.textContent = n;
    const side = opt.side || 'tl';
    const x = side.includes('r') ? r.right + pad - 11 : r.left - pad - 11;
    const y = side.includes('b') ? r.bottom + pad - 11 : r.top - pad - 11;
    Object.assign(b.style, {position:'fixed', left:Math.max(1, Math.min(innerWidth-23, x))+'px', top:Math.max(1, y)+'px', width:'22px', height:'22px', borderRadius:'50%',
      background:'#ff3b30', color:'#fff', font:'800 13px/22px -apple-system,system-ui,sans-serif', textAlign:'center', zIndex:10000,
      boxShadow:'0 1px 3px rgba(0,0,0,.35)', pointerEvents:'none'});
    document.body.appendChild(b);
  }
};
window.__rect = function(els, pad){
  pad = pad == null ? 8 : pad;
  let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  els.forEach(el => { const r = el.getBoundingClientRect(); x1=Math.min(x1,r.left); y1=Math.min(y1,r.top); x2=Math.max(x2,r.right); y2=Math.max(y2,r.bottom); });
  x1 = Math.max(0, x1-pad); y1 = Math.max(0, y1-pad); x2 = Math.min(innerWidth, x2+pad); y2 = Math.min(innerHeight, y2+pad);
  return {x:x1, y:y1, width:x2-x1, height:y2-y1};
};
`;

const ONLY = (ids) => `document.querySelectorAll('#main details.loc').forEach(d => { if (!${JSON.stringify(ids)}.includes(d.getAttribute('data-group-id'))) d.style.display = 'none'; });`;
const OPEN = (id) => `(() => { const d = document.querySelector('#main details.loc[data-group-id="${id}"]'); if (!d.open) d.querySelector('summary').click(); })();`;
const card = (id) => `document.querySelector('#main details.loc[data-group-id="${id}"]')`;
const Q = (s) => `document.querySelector(${JSON.stringify(s)})`;
const M = markLib + `(() => { const st = document.createElement('style'); st.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'; document.head.appendChild(st); })();`;
const later = (ms, body) => `new Promise(r => setTimeout(() => { ${body} }, ${ms}))`;
const SETUP_ONLY_LOCK = `${Q('#settingsBtn')}.click(); ${Q('[data-act=setup]')}.click(); (() => { const st = document.createElement('style'); st.textContent = '#main details.loc .item{display:none!important}'; document.head.appendChild(st); })();`;

// 그림 속 빨간 번호는 도움말.md의 표 번호(①…)나 단계 번호(1. 2. …)와 같아야 한다.
// 번호가 없는 곳은 테두리만 그린다(__mark(el, null)).
export const shots = [
  // 처음 실행 가이드(src/js의 INTRO_SLIDES). 번호 없이 테두리만. 칩 색과 선물상자는 chips, rare를 같이 쓴다
  { name: 'guide-tap', height: 1400, setup: M + ONLY(['3']) + OPEN('3') + `(() => {
    const it = ${card('3')}.querySelector('.item');
    const chip = it.querySelectorAll('.chip')[1];
    __mark(chip, null, {pad:12, radius:16});
    return __rect([it], 6); })()` },
  { name: 'guide-wait', height: 1400, setup: M + ONLY(['3']) + OPEN('3') + `(() => {
    const it = ${card('3')}.querySelector('.item');
    __mark(it.querySelector('.waitItemBtn'), null, {pad:3, radius:12});
    return __rect([it], 6); })()` },
  { name: 'guide-setup', height: 1400, setup: M + SETUP_ONLY_LOCK + ONLY(['2']) + later(500, `
    ${card('2')}.open = true;
    const a = ${card('2')};
    __mark(a.querySelector('.rareUnlockBtn'), null, {pad:2, radius:12});
    r(__rect([a], 8));`) },
  { name: 'guide-filter', setup: M + `(() => {
    __mark(${Q('#colorSummary')}, null, {pad:2});
    __mark(${Q('#search')}, null, {pad:2});
    return __rect([${Q('#colorSummary')}, document.querySelector('.tabsRow'), ${Q('#search')}], 4); })()` },
  { name: 'guide-backup', height: 1900, setup: M + `${Q('#settingsBtn')}.click();` + later(300, `
    const a = document.querySelector('#settingsBox [data-act=export]'), sec = a.closest('.set-sec');
    __mark(a, null, {pad:2, radius:12});
    __mark(sec.querySelector('[data-act=import]'), null, {pad:2, radius:12});
    r(__rect([sec], 8));`) },
  // 3. 화면 구성: 표의 ①~⑦ 순서
  { name: 'screen', setup: M + `
    __mark(document.querySelector('.overview .fold'), 1, {pad:4});
    __mark(${Q('#colorSummary')}, 2, {pad:2});
    __mark(document.querySelector('.tabsRow .tabs'), 3, {pad:2});
    __mark(document.querySelector('.head-btns'), 4, {pad:3});
    __mark(${Q('#statsPager')}, 5, {pad:2});
    __mark(${Q('#catFab')}, 6, {pad:3, radius:30});
    const undo = ${Q('#undoFab')}; undo.disabled = false; undo.hidden = false;
    __mark(undo, 7, {pad:3, radius:30, side:'tr'});
    null` },
  // 4. 칩 색으로 상태 확인하기: 표의 ①~④
  { name: 'chips', height: 1400, setup: M + ONLY(['3']) + OPEN('3') + `(() => {
    const it = ${card('3')}.querySelector('.item');
    const chips = it.querySelectorAll('.chip');
    chips.forEach((c, i) => { if(i < 4) __mark(c, i + 1, i ? {pad:9, side:'tr'} : {pad:3}); }); // ②~④는 왼쪽 위 −·× 버튼이 가려지지 않게. 버튼 없는 ①은 작게(위 글자 피함)
    return __rect([it], 6); })()` },
  // 5. 마릿수 입력하기: 단계 2(칩), 3(닫기)
  { name: 'wait', setup: M + ONLY(['3']) + OPEN('3') + `(() => {
    ${card('3')}.querySelector('.item .waitItemBtn').click();
    return ` + later(300, `
      const m = document.querySelector('#modalRoot .modal');
      __mark(m.querySelector('.egg-chips'), 2, {pad:10, radius:14});
      __mark([...m.querySelectorAll('button')].find(b => b.id === 'mOk'), 3, {pad:3, radius:14, side:'tr'});
      const b = m.getBoundingClientRect();
      r({x:0, y:b.top, width:innerWidth, height:innerHeight - b.top});`) + `; })()` },
  // 6. 완료까지 N종: 번호 없음
  { name: 'almost', height: 1200, setup: M + ONLY(['11']) + `(() => {
    const c = ${card('11')};
    __mark(c.querySelector('.loc-almost'), null, {pad:3, radius:12});
    return __rect([c], 8); })()` },
  // 6. 클리어 예정: 완료 가능 칩에 테두리
  { name: 'rail', setup: M + `(() => {
    const now = document.querySelector('#almostRail .al-chip.now');
    if (now) __mark(now, null, {pad:2, radius:20});
    return __rect([${Q('#statsPager')}], 8); })()` },
  { name: 'catsheet', setup: M + `(() => {
    ${Q('#catFab')}.click();
    return ` + later(300, `
      const b = document.querySelector('#catSheet .cat-box').getBoundingClientRect();
      r({x:b.left, y:b.top, width:b.width, height:Math.min(b.height, 560)});`) + `; })()` },
  // 7. 희귀 선물상자: 상자 칩에 테두리
  { name: 'rare', height: 1400, setup: M + ONLY(['1']) + OPEN('1') + `(() => {
    const c = ${card('1')};
    __mark(c.querySelector('summary .hc-box'), null, {pad:2, radius:8});
    return __rect([c.querySelector('summary'), c.querySelector('.item')], 8); })()` },
  // 2. 희귀 해금 표시하기: 단계 3(이미 해금했어요)
  { name: 'setup', height: 1400, setup: M + SETUP_ONLY_LOCK + ONLY(['2']) + later(500, `
    ${card('2')}.open = true;
    const a = ${card('2')};
    __mark(a.querySelector('.rareUnlockBtn'), 3, {pad:2, radius:12});
    r(__rect([a], 8));`) },
  // 7. 희귀 선물상자: 초기 설정의 상자 칸에 테두리
  { name: 'setup-box', height: 1400, setup: M + SETUP_ONLY_LOCK + ONLY(['1']) + later(500, `
    ${card('1')}.open = true;
    const b = ${card('1')};
    __mark(b.querySelector('.rareBoxEdit'), null, {pad:3, radius:10});
    r(__rect([b], 8));`) },
  { name: 'dashboard', height: 1400, setup: M + `${Q('#tabDashboard')}.click();` + later(300, `
    const b = document.querySelector('#main > *').getBoundingClientRect();
    r({x:0, y:Math.max(0, b.top - 8), width:innerWidth, height:Math.min(620, innerHeight - b.top)});`) },
  // 9. 스페셜 상단 고정: 단계 2(📌 고정), 이벤트 항목은 테두리만
  { name: 'pin', height: 1400, setup: M + `${Q('#tabSpecial')}.click();` + later(300, `
    const ev = document.querySelector('#main .userPinBtn.admin');
    const evCard = ev && ev.closest('details.loc');
    const d = document.querySelector('#main button.userPinBtn').closest('details.loc');
    document.querySelectorAll('#main details.loc').forEach(x => { if (x !== d && x !== evCard) x.style.display = 'none'; });
    if (!d.open) d.querySelector('summary').click();
    setTimeout(() => {
      const d2 = document.querySelector('#main details.loc[open]') || d;
      const ev2 = document.querySelector('#main .userPinBtn.admin');
      if (ev2) __mark(ev2, null, {pad:2, radius:14});
      __mark(d2.querySelector('button.userPinBtn'), 2, {pad:2, radius:14});
      const parts = [d2.querySelector('summary')]; if (ev2) parts.push(ev2.closest('details.loc').querySelector('summary'));
      r(__rect(parts, 10));
    }, 400);`) },
  // 12. 설정 창: 번호 없음
  { name: 'settings', height: 1900, setup: M + `${Q('#settingsBtn')}.click();` + later(300, `
    document.querySelectorAll('#settingsBox .noticeOff, #settingsBox .guideOff').forEach(x => x.checked = false); // 처음 상태로 보인다
    const b = document.querySelector('#modalRoot .modal').getBoundingClientRect();
    r({x:0, y:b.top, width:innerWidth, height:innerHeight - b.top});`) },
  // 13. 계정과 동기화: 첫 화면과, 로그인한 상태의 설정
  { name: 'gate', setup: M + `${Q('#settingsBtn')}.click();` + later(300, `
    document.querySelector('#settingsBox [data-act=gate]').click();
    setTimeout(() => r(null), 300);`) },
  { name: 'sync', height: 1900,
    before: `localStorage.setItem('pikminDecoAuth_v1', JSON.stringify({access:'a', refresh:'r', expiresAt: Date.now() + 36e5, uid:'00000000-0000-4000-8000-000000000000', email:'bloom@example.com', google:true}));
      localStorage.setItem('pikminDecoGate_v1', JSON.stringify({auto:true, mode:'login', seen: Date.now()}));`,
    after: `Object.keys(localStorage).filter(k => /pikminDeco(Auth|Sync|BeforeSync)/.test(k)).forEach(k => localStorage.removeItem(k));
      localStorage.setItem('pikminDecoGate_v1', JSON.stringify({auto:true, mode:'guest', seen: Date.now()}));`,
    setup: M + `document.querySelector('#modalRoot').innerHTML = ''; ${Q('#settingsBtn')}.click();` + later(600, `
      const m = document.querySelector('#modalRoot .modal').getBoundingClientRect();
      const s = document.querySelector('#settingsBox [data-act=sync]').closest('.set-sec').getBoundingClientRect(); // 백업·동기화 칸까지
      r({x:0, y:m.top, width:innerWidth, height:s.bottom - m.top + 8});`) },
  // 11. 부계정: 단계 1(부계정 사용), 2(+ 부계정 추가), 3(전환).
  // 계정 설정이 저장돼 뒤 장면에 남으므로 맨 끝에 둔다
  { name: 'account', height: 1400, setup: M + `${Q('#settingsBtn')}.click();` + later(300, `
    const box = document.querySelector('#settingsBox');
    box.querySelector('.multiToggle').click();
    ['새싹', '열매'].forEach((name, i) => {
      const input = box.querySelectorAll('.accName')[i];
      input.value = name;
      input.dispatchEvent(new Event('input', {bubbles:true}));
    });
    const sec = box.querySelector('.set-sec');
    __mark(sec.querySelector('.multiToggle').closest('label'), 1, {pad:3, radius:8, side:'tr'});
    __mark(sec.querySelector('[data-act=add]'), 2, {pad:3, radius:12, side:'tr'});
    __mark(sec.querySelector('[data-act=switch]:not([disabled])'), 3, {pad:3, radius:12});
    const m = document.querySelector('#modalRoot .modal').getBoundingClientRect(), s = sec.getBoundingClientRect();
    r({x:0, y:m.top, width:innerWidth, height:s.bottom - m.top + 8});`) },
];
