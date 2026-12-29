  // ---------- 스크롤에 따라 접히는 헤더(휴대폰) ----------
  // 아래 내용을 보려고 밀면 상단이 접히면서 "접기"가 켜지고, 그 뒤로는 위로 쓸어 맨
  // 위에 닿아도 접힌 채다. 펼치기는 "접기" 버튼이나, 맨 위에서 한 번 더 당기기. 흔들림에 접히지 않게
  // 같은 방향으로 20px 넘게 움직여야 반응하고, iOS 바운스 구간은 잘라낸다.
  var hdr = document.querySelector('header');
  var compactQuery = window.matchMedia('(max-width:699px), (max-height:500px)');
  var hdrFullH = 0, hdrSettleUntil = 0, lastScrollY = 0, scrollRun = 0, ignoreScrollUntil = 0;
  // "접기" 토글. 버튼으로 바꾼 값만 기기에 저장한다 - 스크롤로 켜진 것까지 저장하면
  // 앱이 거의 항상 접힌 채로 열린다.
  var FOLD_KEY = 'pikminDecoFold_v1' + KEY_SUFFIX;
  var foldLocked = false;
  try { foldLocked = localStorage.getItem(FOLD_KEY) === '1'; } catch(e){}
  var foldBtn = document.getElementById('foldLock');
  function holdCompact(){ return foldLocked && compactQuery.matches; }
  function setHdrPad(h){ document.documentElement.style.setProperty('--hdr-h', h + 'px'); }
  function syncHdrHeight(){
    // 고정된 카테고리 제목이 붙는 위치 - 접히는 중에도 계속 따라간다
    document.documentElement.style.setProperty('--hdr-cur', hdr.offsetHeight + 'px');
    // 접혀 있거나 펼치는 중일 때의 높이는 기록하지 않는다(목록 위치가 흔들림).
    // 다만 접어둔 상태에서는 접힌 높이가 곧 목록의 시작 위치다.
    if(Date.now() < hdrSettleUntil) return;
    if(hdr.classList.contains('compact')){ if(holdCompact()) schedulePadFix(); return; }
    hdrFullH = hdr.offsetHeight;
    setHdrPad(hdrFullH);
  }
  // 접어둔 상태에서는 목록 시작 위치를 접힌 높이에 맞춰야 맨 위에 빈틈이 안 생긴다.
  // 스크롤하는 도중에 맞추면 관성 스크롤이 끊기므로, 멈춘 뒤에 스크롤 위치까지 같이 옮긴다.
  var padTimer = null;
  function schedulePadFix(){ clearTimeout(padTimer); padTimer = setTimeout(applyHoldPad, 220); }
  function applyHoldPad(){
    if(!holdCompact() || Date.now() < hdrSettleUntil) return;
    var old = parseFloat(getComputedStyle(document.body).paddingTop) || 0, h = hdr.offsetHeight;
    if(Math.abs(h - old) < 1) return;
    var y = window.scrollY;
    ignoreScrollUntil = Date.now() + 100;
    setHdrPad(h);
    if(y > 0) window.scrollTo(0, Math.max(0, y + h - old));
    lastScrollY = window.scrollY;
  }
  function setCompact(on){
    if(holdCompact()) on = true;
    if(hdr.classList.contains('compact') === on) return;
    if(!on){ hdrSettleUntil = Date.now() + 250; setTimeout(syncHdrHeight, 270); }
    hdr.classList.toggle('compact', on);
    document.body.classList.toggle('hdr-compact', on); // 상단이 접힌 상태
  }
  // 접어 둔 동안만 당겨서 새로고침을 끈다. 끌 때는 당기는 손을 뗄 때까지 잠깐 기다린다.
  var holdClassTimer = null;
  function syncHoldClass(){
    clearTimeout(holdClassTimer);
    if(holdCompact()) document.documentElement.classList.add('fold-hold');
    else holdClassTimer = setTimeout(function(){
      if(!holdCompact()) document.documentElement.classList.remove('fold-hold');
    }, 800);
  }
  function syncFoldBtn(){
    foldBtn.classList.toggle('on', foldLocked);
    foldBtn.setAttribute('aria-pressed', foldLocked ? 'true' : 'false');
    syncHoldClass();
  }
  foldBtn.addEventListener('click', function(){
    var oldPad = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
    foldLocked = !foldLocked;
    try { localStorage.setItem(FOLD_KEY, foldLocked ? '1' : '0'); } catch(e){}
    syncFoldBtn();
    ignoreScrollUntil = Date.now() + 600; scrollRun = 0;
    setCompact(foldLocked);
    hdrSettleUntil = Date.now() + 320;
    // 상단 높이가 바뀐 만큼 스크롤을 맞춰, 보고 있던 목록이 튀지 않게 한다
    setTimeout(function(){
      var h = hdr.offsetHeight, y = window.scrollY;
      if(!hdr.classList.contains('compact')) hdrFullH = h;
      setHdrPad(h);
      if(y > 0) window.scrollTo(0, Math.max(0, y + h - oldPad));
      lastScrollY = window.scrollY;
    }, 340);
  });
  function onScroll(){
    var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    var y = Math.min(Math.max(window.scrollY, 0), max);
    var delta = y - lastScrollY;
    lastScrollY = y;
    if(Date.now() < ignoreScrollUntil){ scrollRun = 0; return; }
    if(holdCompact()){
      scrollRun = 0; setCompact(true);
      // 위로 올라가다 접힌 상단의 목록 시작점에 닿으면 바로 빈틈을 없앤다. 멈출 때까지
      // 기다리면 펼친 상단 높이만큼의 빈 칸이 보였다가 뒤늦게 당겨진다.
      var gap = (parseFloat(getComputedStyle(document.body).paddingTop) || 0) - hdr.offsetHeight;
      if(delta < 0 && gap > 1 && y <= gap + 8) applyHoldPad(); else schedulePadFix();
      return;
    }
    // 맨 위 근처에서는 항상 펼친다(접으면 헤더와 목록 사이에 빈틈이 생김)
    if(!compactQuery.matches || y <= hdrFullH - 100){ scrollRun = 0; setCompact(false); return; }
    if(delta === 0) return;
    if((delta > 0) !== (scrollRun > 0)) scrollRun = 0;
    scrollRun += delta;
    if(scrollRun > 20 && document.activeElement !== document.getElementById('search')){
      foldLocked = true;
      syncFoldBtn();
      setCompact(true);
      schedulePadFix();
    }
  }
  // 접힌 채 맨 위에 있을 때 한 번 더 아래로 당기면 접기를 푼다. 맨 위까지 올라오던
  // 같은 동작으로는 풀리지 않게, 맨 위에서 새로 시작한 동작만 센다.
  var PULL_UNFOLD_PX = 60;
  function atFoldedTop(){
    var pad = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
    return holdCompact() && window.scrollY <= 1 && pad - hdr.offsetHeight <= 1 &&
      !document.getElementById('ovl') && document.getElementById('helpPanel').hidden &&
      document.getElementById('catSheet').hidden && !drag;
  }
  function unfoldByPull(){
    foldLocked = false;
    try { localStorage.setItem(FOLD_KEY, '0'); } catch(e){}
    syncFoldBtn();
    ignoreScrollUntil = Date.now() + 600; scrollRun = 0;
    setCompact(false);
    hdrSettleUntil = Date.now() + 320;
    setTimeout(function(){
      hdrFullH = hdr.offsetHeight;
      setHdrPad(hdrFullH);
      window.scrollTo(0, 0);
      lastScrollY = 0;
    }, 340);
  }
  var pullStartY = null;
  document.addEventListener('touchstart', function(e){
    pullStartY = e.touches.length === 1 && atFoldedTop() ? e.touches[0].clientY : null;
  }, {passive:true});
  document.addEventListener('touchmove', function(e){
    if(pullStartY === null) return;
    if(e.touches.length !== 1 || window.scrollY > 1){ pullStartY = null; return; }
    if(e.touches[0].clientY - pullStartY < PULL_UNFOLD_PX) return;
    pullStartY = null;
    if(!drag) unfoldByPull();
  }, {passive:true});
  // 좁은 창에서 마우스 휠/트랙패드를 쓰는 경우
  var wheelAt = 0, wheelPull = null;
  window.addEventListener('wheel', function(e){
    var now = Date.now();
    if(now - wheelAt > 200) wheelPull = atFoldedTop() ? 0 : null;
    wheelAt = now;
    if(wheelPull === null) return;
    wheelPull = e.deltaY < 0 ? wheelPull - e.deltaY : 0;
    if(wheelPull >= PULL_UNFOLD_PX){ wheelPull = null; unfoldByPull(); }
  }, {passive:true});
  new ResizeObserver(syncHdrHeight).observe(hdr, {box:'border-box'});
  window.addEventListener('scroll', onScroll, {passive:true});
  // 맨 위로 버튼. 접어 둔 상단은 올라가도 펼치지 않는다
  var TOP_FAB_AFTER = 300;
  var topFab = document.getElementById('topFab');
  window.addEventListener('scroll', function(){ topFab.classList.toggle('on', window.scrollY > TOP_FAB_AFTER); }, {passive:true});
  topFab.addEventListener('click', function(){
    applyHoldPad(); // 접힌 상태면 목록 시작 위치를 먼저 맞춘다. 올라가는 도중에 맞추면 스크롤이 끊긴다
    window.scrollTo({top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  });
  compactQuery.addEventListener('change', function(){ setCompact(false); syncHdrHeight(); syncHoldClass(); });
  syncFoldBtn();
  hdr.classList.add('no-anim'); // 처음 접을 때는 애니메이션 없이(첫 렌더 뒤에 푼다)
  if(holdCompact()) setCompact(true);

  function setSetupMode(on){
    setupMode = on;
    document.getElementById('setupBar').hidden = !on;
    if(on && curTab !== 'loc') document.getElementById('tabLoc').click(); else render();
  }
  // 초기 설정을 켤 때마다 안내를 띄운다. "다시 보지 않음"은 기기에 저장되고, 설정 창에서 언제든 다시 본다
  var GUIDE_OFF_KEY = 'pikminDecoSetupGuideOff_v1' + KEY_SUFFIX;
  function isGuideOff(){ try{ return localStorage.getItem(GUIDE_OFF_KEY) === '1'; }catch(e){ return false; } }
  var SETUP_TIPS = [
    ['칩 누르기', '누를 때마다 1마리씩 늘고, <b>−</b>로 줄여요.'],
    ['전체 +1', '아이템 오른쪽 위의 <b>전체 +1</b>을 누르면 모든 색이 1마리씩 늘어요.'],
    ['칩 길게 누르기', '여러 마리를 숫자로 한 번에 입력해요. 지금은 0마리여도 모은 적이 있으면 <b>수집함</b>을 체크해요.'],
    ['일반 피크민', '아직 데코를 안 입은 피크민은 아이템 오른쪽 위의 <b>🥚</b> 버튼에 입력해요.'],
    ['희귀 해금', '일반 데코를 모두 모으면 자동으로 열려요. 게임에서 이미 해금했다면 카드를 펼쳐 <b>이미 해금했어요</b>를 눌러요.'],
    ['희귀 레벨·선물상자', '희귀를 입력하면 레벨이 마릿수에 맞춰 올라가요. 레벨이 더 높으면 <b>🎁 Lv</b> 표시를, 안 연 상자가 있으면 <b>선물상자</b> 칸을 고쳐요.']
  ];
  function setGuideOff(on){
    try{ if(on) localStorage.setItem(GUIDE_OFF_KEY, '1'); else localStorage.removeItem(GUIDE_OFF_KEY); }catch(e){}
  }
  // from: 'start' = 설정에서 초기 설정을 시작함(X는 시작을 취소하고 설정으로), 'view' = 설정에서 안내만 봄
  function openSetupGuide(from, top){
    var body = '<ol class="guideList">' + SETUP_TIPS.map(function(t){ return '<li><b>' + t[0] + '</b><span>' + t[1] + '</span></li>'; }).join('') + '</ol>' +
      '<div class="waiting-hint">잘못 눌렀으면 <b>↩ 되돌리기</b>(최대 ' + UNDO_MAX + '번), 다 입력했으면 <b>설정 완료</b>를 눌러요.<br>이 안내는 <b>설정</b>에서 다시 볼 수 있어요.</div>' +
      '<label class="customToggleRow"><input type="checkbox" id="fGuideOff"' + (isGuideOff() ? ' checked' : '') + '> 다시 보지 않음</label>';
    openModal('초기 설정 안내', body, {
      x: true,
      onX: from === 'start' ? function(){ setSetupMode(false); openSettings(top); } : null,
      back: from === 'view' ? function(){ openSettings(top); } : null,
      afterOpen: function(){
        document.getElementById('fGuideOff').addEventListener('change', function(e){ setGuideOff(e.target.checked); });
      },
      onSubmit: function(){}
    });
    document.getElementById('mCancel').style.display = 'none';
  }
  // 앞선 창을 닫는 동작 뒤에 열리도록 한 틱 미룬다
  function startSetup(from, top){
    setSetupMode(true);
    if(!isGuideOff()) setTimeout(function(){ openSetupGuide(from, top); }, 0);
  }
  document.getElementById('setupDone').addEventListener('click', function(){ setSetupMode(false); });
  document.getElementById('previewDone').addEventListener('click', function(){ previewDay = ''; render(); });
  // 앱을 켜 둔 채 날짜가 바뀌면 고정과 공개를 새로 반영한다(입력 창이 열려 있을 땐 기다린다)
  function refreshOnNewDay(){
    if(!document.hidden && !previewDay && shownDay && todayKey() !== shownDay && !document.getElementById('ovl')) render();
  }
  document.addEventListener('visibilitychange', refreshOnNewDay);
  document.getElementById('creditVersion').textContent = '버전 ' + APP_VERSION; // 맨 아래 표시
  setInterval(refreshOnNewDay, 60000);

  // ---------- 도움말 ----------
  // 내용은 build.py가 도움말.md에서 만들어 help-content에 넣는다
  var helpPanel = document.getElementById('helpPanel'), helpBody = document.getElementById('helpBody');
  // 도움말 창 안에서 도움말과 업데이트 기록(업데이트.md)을 바꿔 본다
  var logBody = document.getElementById('logBody');
  // "업데이트 소식 보지 않기": 업데이트 안내 창에서 켜고, 설정 창에서 다시 끌 수 있다
  var NOTICE_OFF_KEY = 'pikminDecoNoUpdateNotice' + KEY_SUFFIX;
  function isNoticeOff(){ try{ return localStorage.getItem(NOTICE_OFF_KEY) === '1'; }catch(e){ return false; } }
  function noticeOffHtml(){
    return '<label class="customToggleRow"><input type="checkbox" class="noticeOff"' + (isNoticeOff() ? ' checked' : '') + '> 업데이트 소식 보지 않기</label>';
  }
  document.addEventListener('change', function(e){
    if(!e.target.classList.contains('noticeOff')) return;
    try{ localStorage.setItem(NOTICE_OFF_KEY, e.target.checked ? '1' : ''); }catch(err){}
  });
  function showLog(on){
    if(on && !logBody.firstChild){
      logBody.appendChild(document.getElementById('changelog-content').content.cloneNode(true));
    }
    logBody.hidden = !on;
    helpBody.hidden = on;
    helpResults.hidden = true;
    document.getElementById('helpSearchRow').hidden = on;
    document.getElementById('helpNav').hidden = on;
    document.getElementById('helpHome').hidden = on;
    document.getElementById('helpTitle').textContent = on ? '업데이트 기록' : '도움말';
    document.getElementById('logToggle').textContent = on ? '도움말 보기' : '업데이트 기록';
  }
  document.getElementById('logToggle').addEventListener('click', function(){ showLog(logBody.hidden); });
  // 도움말은 위키처럼 장마다 한 페이지씩 보여 준다. 0번은 소개와 목차, 나머지는 도움말.md의 "## n." 장이다.
  function buildHelp(){
    var page;
    function addPage(){
      page = document.createElement('section');
      page.className = 'help-page';
      helpBody.appendChild(page);
    }
    addPage();
    Array.from(document.getElementById('help-content').content.cloneNode(true).children).forEach(function(el){
      if(el.tagName === 'H2' && el.id) addPage();
      page.appendChild(el);
    });
    var pages = Array.from(helpBody.children);
    pages.slice(1).forEach(function(pg, i){
      var n = i + 1, subs = pg.querySelectorAll('h3');
      if(subs.length > 1){
        pg.querySelector('h2').insertAdjacentHTML('afterend', '<div class="help-toc"><b>이 페이지 목차</b>' +
          Array.from(subs).map(function(h){ return '<a href="#" data-goto="' + n + '">' + h.innerHTML + '</a>'; }).join('') + '</div>');
      }
      function pagerLink(to, before, after){
        return pages[to] && to > 0 ? '<a href="#" data-goto="' + to + '">' + before + pages[to].querySelector('h2').innerHTML + after + '</a>' : '';
      }
      pg.insertAdjacentHTML('beforeend', '<div class="help-pager">' + pagerLink(n - 1, '‹ ', '') + pagerLink(n + 1, '', ' ›') + '</div>');
    });
  }
  // 본 페이지를 차례로 적어 두고 ‹ ›로 오간다. 돌아갔을 때는 읽던 위치를 되살린다.
  var helpHistory = [], helpAt = 0;
  function showHelpPage(){
    var now = helpHistory[helpAt];
    helpResults.hidden = true;
    helpBody.hidden = false;
    Array.from(helpBody.children).forEach(function(pg, i){ pg.hidden = i !== now.page; });
    helpBody.scrollTop = now.scroll;
    document.getElementById('helpPrev').disabled = helpAt === 0;
    document.getElementById('helpNext').disabled = helpAt === helpHistory.length - 1;
  }
  // heading이 있으면 그 소제목 위치로 간다
  function goHelp(page, heading){
    helpHistory[helpAt].scroll = helpBody.scrollTop;
    helpHistory.length = helpAt + 1;
    helpHistory.push({page:page, scroll:0});
    helpAt += 1;
    showHelpPage();
    if(heading) helpBody.scrollTop = heading.offsetTop - 10;
  }
  function stepHelp(step){
    helpHistory[helpAt].scroll = helpBody.scrollTop;
    helpAt += step;
    showHelpPage();
  }
  document.getElementById('helpPrev').addEventListener('click', function(){ stepHelp(-1); });
  document.getElementById('helpNext').addEventListener('click', function(){ stepHelp(1); });
  // 검색: 소제목(자주 묻는 질문은 질문) 단위로 찾는다. 띄어 쓴 낱말은 모두 들어 있어야 하고, 본문의 띄어쓰기는 무시한다
  var helpSearch = document.getElementById('helpSearch'), helpResults = document.getElementById('helpResults');
  var helpIndex = null, helpFound = [];
  function squeeze(s){ return s.toLowerCase().replace(/\s+/g, ''); }
  function buildHelpIndex(){
    helpIndex = [];
    Array.from(helpBody.children).forEach(function(pg, n){
      if(!n) return; // 소개와 목차
      var chapter = pg.querySelector('h2').textContent, block = null;
      function add(title, el){
        block = {page: n, chapter: chapter, title: title, el: el, text: ''};
        helpIndex.push(block);
        return block;
      }
      add(chapter, null);
      Array.from(pg.children).forEach(function(el){
        if(el.matches('h2, .help-toc, .help-pager, .help-links')) return;
        if(el.tagName === 'H3') add(el.textContent, el);
        else if(el.matches('details.faq')){
          var q = el.querySelector('summary').textContent;
          add(q, el).text = el.querySelector('p').textContent;
          block = helpIndex[helpIndex.length - 1];
        }
        else {
          var parts = el.matches('table, ul, ol') ? el.querySelectorAll('th, td, li') : [el];
          block.text += ' ' + Array.from(parts).map(function(x){ return x.textContent; }).join(' · ');
        }
      });
    });
    helpIndex = helpIndex.filter(function(b){ return b.text.trim(); });
  }
  function snippet(text, word){
    // 띄어쓰기를 뺀 위치를 원래 글의 위치로 되돌린다
    var at = squeeze(text).indexOf(word), i = 0;
    for(var seen = 0; at > 0 && i < text.length && seen < at; i++) if(!/\s/.test(text[i])) seen++;
    var from = Math.max(0, i - 24);
    return (from ? '…' : '') + text.slice(from, from + 90).trim() + (from + 90 < text.length ? '…' : '');
  }
  function searchHelp(){
    var words = helpSearch.value.toLowerCase().split(/\s+/).filter(Boolean);
    helpResults.hidden = !words.length;
    helpBody.hidden = !!words.length;
    if(!words.length) return;
    if(!helpIndex) buildHelpIndex();
    helpFound = helpIndex.filter(function(b){
      var all = squeeze(b.chapter + b.title + b.text);
      return words.every(function(w){ return all.indexOf(w) >= 0; });
    }).sort(function(a, b){ // 제목에 있는 것부터
      return (squeeze(b.title).indexOf(words[0]) >= 0) - (squeeze(a.title).indexOf(words[0]) >= 0);
    });
    helpResults.innerHTML = helpFound.length ? '<p class="help-count">' + helpFound.length + '곳</p>' + helpFound.map(function(b, i){
      return '<button type="button" class="help-hit" data-hit="' + i + '"><small>' + esc(b.chapter) + '</small><b>' + esc(b.title) + '</b><span>' +
        esc(snippet(b.text.trim(), words[0])) + '</span></button>';
    }).join('') : '<p class="help-count">찾는 내용이 없어요. 다른 낱말로 검색해 보세요.</p>';
    helpResults.scrollTop = 0;
  }
  helpSearch.addEventListener('input', searchHelp);
  helpSearch.addEventListener('focus', function(){ if(helpResults.hidden && this.value.trim()) searchHelp(); });
  helpSearch.addEventListener('keydown', function(e){
    if(e.key === 'Enter') this.blur();
    // 검색어가 있으면 Esc는 검색어만 지운다
    if(e.key === 'Escape' && this.value){ e.preventDefault(); e.stopPropagation(); this.value = ''; searchHelp(); }
  });
  helpResults.addEventListener('click', function(e){
    var hit = e.target.closest('[data-hit]');
    if(!hit) return;
    var b = helpFound[Number(hit.getAttribute('data-hit'))];
    helpSearch.blur();
    goHelp(b.page, b.el);
    var el = b.el || helpBody.children[b.page].querySelector('h2');
    if(el.tagName === 'DETAILS') el.open = true;
    el.classList.add('help-flash');
    setTimeout(function(){ el.classList.remove('help-flash'); }, 1600);
  });
  document.getElementById('helpHome').addEventListener('click', function(){
    helpSearch.value = '';
    if(!helpResults.hidden && helpHistory[helpAt].page === 0){ showHelpPage(); return; }
    if(helpHistory[helpAt].page !== 0) goHelp(0); else helpBody.scrollTop = 0;
  });
  var helpBack = null; // 도움말 창을 닫으면 돌아갈 곳(설정에서 업데이트 기록을 연 경우)
  function setHelp(open){
    if(open) helpBack = null;
    else if(helpBack){ setTimeout(helpBack, 0); helpBack = null; }
    if(open){ helpSearch.value = ''; showLog(false); }
    if(open && !helpBody.firstChild) buildHelp();
    if(open){
      var last = backupInfo.last ? new Date(backupInfo.last).toLocaleDateString('ko-KR') : '없음';
      document.getElementById('helpInfo').textContent = '버전 ' + APP_VERSION + ' · 마지막 백업 ' + last;
      if(FEEDBACK_URL){
        var link = document.getElementById('feedbackLink');
        link.href = FEEDBACK_URL;
        link.hidden = false;
      }
    }
    helpPanel.hidden = !open;
    document.body.classList.toggle('help-open', open);
    if(open){ helpHistory = [{page:0, scroll:0}]; helpAt = 0; showHelpPage(); } // 열 때는 목차부터
  }
  document.getElementById('helpBtn').addEventListener('click', function(){ setHelp(true); this.blur(); });
  document.getElementById('helpClose').addEventListener('click', function(){ setHelp(false); });
  document.getElementById('feedbackLink').addEventListener('click', function(e){
    if(!SUPPORT_EMAIL) return; // 설문 폼만 있으면 링크 그대로 연다
    e.preventDefault();
    openFeedback();
  });
  helpPanel.addEventListener('click', function(e){
    if(e.target === helpPanel){ setHelp(false); return; }
    var link = e.target.closest('[data-goto]');
    if(!link) return;
    e.preventDefault();
    var n = Number(link.getAttribute('data-goto')), page = helpBody.children[n];
    if(!page) return;
    // 링크 글자가 그 페이지의 소제목과 같으면 그 소제목으로 바로 간다
    goHelp(n, Array.from(page.querySelectorAll('h3')).find(function(h){ return h.textContent === link.textContent; }));
  });
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape' && !helpPanel.hidden) setHelp(false);
  });

