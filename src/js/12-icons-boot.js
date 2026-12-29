  // ---------- 위치 카테고리 아이콘과 현황 ----------
  // 카테고리 아이콘(assets/icons/material). 카테고리 번호별로 짝을 정했고, 구성에 icon이
  // 따로 적혀 있으면 그것을 쓴다. 이미지는 build.py가 icon-data에 넣어 준다.
  var LOC_ICONS = {1:'Restaurant',2:'Cafe',3:'Sweetshop',4:'Movie_Theater',5:'Pharmacy',6:'Zoo',7:'Forest',8:'Waterside',
    9:'Post_Office',10:'Art_Gallery',11:'Airport',12:'Station',13:'Beach',14:'Burger_Place',15:'Mini-mart',
    16:'Supermarket',17:'Bakery',18:'Hair_Salon',19:'Clothes_Store',20:'Park',21:'Library',22:'Roadside',
    23:'Sushi_Restaurant',24:'Mountain',25:'Stadium',26:'Rainy_Day',27:'Snowy_Day',28:'ThemePark',29:'Bus_Stop',
    30:'Italian_Restaurant',31:'Ramen_Restaurant',32:'Bridge',33:'Hotel',34:'Makeup',35:'Shrine',
    36:'Appliances_Store',37:'Curry_Restaurant',38:'DIY_Store',39:'University',40:'Mexican_Restaurant',
    41:'Laundry',42:'Korean_Restaurant',43:'Stationery_Store'};
  var ICON_DATA = {};
  try { ICON_DATA = JSON.parse(document.getElementById('icon-data').textContent) || {}; } catch(e){}
  function locIconHtml(group, kind){
    var src = kind === 'loc' ? ICON_DATA[group.icon || LOC_ICONS[group.id]] : '';
    return src ? '<span class="cat-ico" role="img" aria-hidden="true" style="--ico:url(' + src + ')"></span>' : '';
  }
  function groupStatus(group){
    var gap = groupClearGap(group), met = 0, goalTotal = 0;
    releasedItems(group).forEach(function(it){
      if(it.optional) return;
      itemCombos(it).forEach(function(cb){ goalTotal += 1; if(getCount(cb.key) >= CATALOG.goal) met += 1; });
    });
    return {owned:gap.owned, total:gap.total, remaining:gap.remaining, pct:gap.total ? gap.owned / gap.total : 0,
      complete:gap.total > 0 && gap.owned >= gap.total, goal:goalTotal > 0 && met >= goalTotal};
  }
  function ringHtml(pct, color){
    var r = 44, len = 2 * Math.PI * r;
    return '<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="' + r +
      '" fill="none" stroke="var(--border)" stroke-width="7"/>' + (pct > 0 ? '<circle cx="50" cy="50" r="' + r +
      '" fill="none" stroke="' + color + '" stroke-width="7" stroke-linecap="round" stroke-dasharray="' +
      (len * pct).toFixed(1) + ' ' + len.toFixed(1) + '"/>' : '') + '</svg>';
  }
  var catSheet = document.getElementById('catSheet');
  function setCatSheet(open){
    catSheet.hidden = !open;
    document.body.classList.toggle('sheet-open', open);
  }
  // 시트의 보기: 전체 / 미완료(수집을 다 못 한 곳) / 5마리 미달성(수집은 끝냈지만 전부 5마리는 아닌 곳)
  var catView = 'all', catData = [];
  var CAT_VIEWS = [['all','전체'], ['incomplete','미완료'], ['notgold','5마리 미달성']];
  function catInView(d, view){
    return view === 'all' || (view === 'incomplete' ? !d.st.complete : d.st.complete && !d.st.goal);
  }
  function catCellHtml(d){
    var g = d.group, st = d.st;
    var src = ICON_DATA[g.icon || LOC_ICONS[g.id]] || '';
    var label = g.name + ', ' + (st.goal ? '5마리 달성' : st.complete ? '수집 완료' : st.owned + '/' + st.total);
    return '<button type="button" class="cat-cell" data-group="' + esc(g.id) + '" aria-label="' + esc(label) + '" title="' + esc(g.name) + '">' +
      '<span class="cat-dot' + (st.goal ? ' gold' : '') + '">' + ringHtml(st.complete ? 1 : st.pct, st.goal ? 'var(--met)' : 'var(--accent)') +
      (src ? '<span class="ico" aria-hidden="true" style="--ico:url(' + src + ')"></span>' : '') + (st.complete ? '<span class="badge">✓</span>' : '') + '</span>' +
      '</button>';
  }
  function renderCatSheet(){
    document.getElementById('catFilter').innerHTML = CAT_VIEWS.map(function(v){
      var n = catData.filter(function(d){ return catInView(d, v[0]); }).length;
      return '<button type="button" data-view="' + v[0] + '" aria-pressed="' + (catView === v[0]) + '"' +
        (catView === v[0] ? ' class="on"' : '') + '>' + v[1] + ' <b>' + n + '</b></button>';
    }).join('');
    var list = catData.filter(function(d){ return catInView(d, catView); });
    var empty = catView === 'incomplete' ? '모든 카테고리를 수집했어요.' : '모든 카테고리가 5마리를 달성했어요.';
    document.getElementById('catGrid').innerHTML = list.length ? list.map(catCellHtml).join('') :
      '<div class="cat-empty">' + empty + '</div>';
  }
  function openCatSheet(){
    var done = 0, gold = 0;
    catData = CATALOG.locations.map(function(g){
      var st = groupStatus(g);
      if(st.complete) done += 1;
      if(st.goal) gold += 1;
      return {group:g, st:st};
    });
    catView = 'all';
    document.getElementById('catSum').innerHTML = '수집 완료 <b>' + done + '/' + CATALOG.locations.length +
      '</b> · 5마리 달성 <b>' + gold + '</b>';
    renderCatSheet();
    document.querySelector('.cat-body').scrollTop = 0;
    setCatSheet(true);
  }
  // 이동하는 동안에는 상단의 애니메이션을 꺼서, 접히거나 줄어드는 중의 높이로 위치를 잡지 않게 한다
  var snapTimer = null;
  function snapHeader(){
    hdr.classList.add('snap');
    clearTimeout(snapTimer);
    snapTimer = setTimeout(function(){ hdr.classList.remove('snap'); }, 400);
  }
  function goToGroup(id){
    snapHeader();
    setCatSheet(false);
    var sel = '#main details.loc[data-group-id="' + id + '"]';
    var loc = document.querySelector(sel);
    // 검색이나 필터에 가려진 카테고리면 필터를 풀고 보여 준다
    if(loc && loc.style.display === 'none'){
      colorFilter = null; onlyIncomplete = false; searchTerm = ''; searchQuery = null;
      document.getElementById('search').value = '';
      document.getElementById('filterBtn').classList.remove('on');
      pendingFreshOpen = true;
      render();
      loc = document.querySelector(sel);
    }
    if(!loc) return;
    setGroupOpenState(id, true);
    loc.open = true;
    syncExpandBtn();
    function scrollToCard(){
      ignoreScrollUntil = Date.now() + 700;
      applyHoldPad();
      var top = loc.getBoundingClientRect().top + window.scrollY - hdr.offsetHeight - 8;
      window.scrollTo(0, Math.max(0, top));
      lastScrollY = window.scrollY;
      if(!loc.classList.contains('flash')){ loc.classList.add('flash'); setTimeout(function(){ loc.classList.remove('flash'); }, 1500); }
    }
    // 휴대폰에서 상단이 펼쳐져 있으면 먼저 접는다. 접히는 동안 높이가 계속 바뀌어 위치를
    // 잡기 어려우니, 이때만 애니메이션 없이 바로 접는다.
    if(compactQuery.matches && !holdCompact()){
      foldLocked = true; syncFoldBtn(); setCompact(true);
      scrollToCard();
    } else {
      scrollToCard();
    }
  }
  // 클리어 안내 칩: 카테고리를 펼치고 그 데코가 있는 곳으로 이동한다
  function goToItem(groupId, itemId){
    goToGroup(groupId);
    var loc = document.querySelector('#main details.loc[data-group-id="' + groupId + '"]');
    var el = loc && Array.prototype.find.call(loc.querySelectorAll('.item'), function(x){ return x.getAttribute('data-item-id') === itemId; });
    if(!el) return;
    ignoreScrollUntil = Date.now() + 700;
    applyHoldPad();
    // 펼친 카드의 제목은 상단 아래에 붙어 있으므로 그 높이까지 빼야 데코가 가려지지 않는다.
    // 카드 첫머리에서 데코가 다 보이면 안내 칩이 남도록 더 움직이지 않는다.
    var covered = hdr.offsetHeight + loc.querySelector('summary').offsetHeight;
    var bottom = window.innerHeight;
    var r = el.getBoundingClientRect();
    if(r.top < covered || r.bottom > bottom) window.scrollTo(0, Math.max(0, r.top + window.scrollY - covered - 8));
    lastScrollY = window.scrollY;
    el.classList.add('flash'); setTimeout(function(){ el.classList.remove('flash'); }, 1500);
  }
  // 캡처 단계에서 받아, 카드 접힘 토글(summary 기본 동작)과 다른 클릭 처리보다 먼저 막는다
  document.getElementById('main').addEventListener('click', function(e){
    var chip = e.target.closest ? e.target.closest('.la-chip') : null;
    if(!chip) return;
    e.preventDefault(); e.stopPropagation();
    var loc = chip.closest('details.loc');
    if(loc) goToItem(loc.getAttribute('data-group-id'), chip.getAttribute('data-item-id'));
  }, true);
  // 현황판의 미완성 표: 카테고리 이름을 누르면 위치별/스페셜 탭의 그 카드로 이동한다
  function openGroupFromDashboard(cell){
    var id = cell.getAttribute('data-group');
    var special = cell.getAttribute('data-kind') === 'special';
    snapHeader();
    switchTab(special ? 'special' : 'loc', document.getElementById(special ? 'tabSpecial' : 'tabLoc'));
    goToGroup(id);
  }
  document.getElementById('main').addEventListener('click', function(e){
    var cell = e.target.closest('.dash-cat[data-group]');
    if(cell) openGroupFromDashboard(cell);
  });
  document.getElementById('main').addEventListener('keydown', function(e){
    var cell = e.target.closest ? e.target.closest('.dash-cat[data-group]') : null;
    if(cell && e.key === 'Enter'){ e.preventDefault(); openGroupFromDashboard(cell); }
  });
  // 통계 박스 자동 전환: 7초마다 클리어 예정과 통계를 번갈아 보여 준다. 손이 닿는 동안과 직접 넘긴 뒤 10초,
  // 필터 중, 상단이 접혀 있을 때, 창이 가려졌을 때, 모션 줄이기 설정에서는 멈춘다.
  var STATS_ROTATE_MS = 7000, STATS_IDLE_MS = 10000;
  var statsHover = false, statsTouching = false, statsLastTouch = 0, statsAutoUntil = 0;
  var statsPagerEl = document.getElementById('statsPager');
  function statsTouched(){ statsLastTouch = Date.now(); }
  statsPagerEl.addEventListener('pointerdown', function(){ statsTouching = true; statsTouched(); });
  statsPagerEl.addEventListener('wheel', statsTouched, {passive:true});
  statsPagerEl.addEventListener('pointerenter', function(e){ if(e.pointerType === 'mouse') statsHover = true; });
  statsPagerEl.addEventListener('pointerleave', function(e){ if(e.pointerType === 'mouse') statsHover = false; });
  ['pointerup','pointercancel'].forEach(function(ev){
    document.addEventListener(ev, function(){ if(statsTouching){ statsTouching = false; statsTouched(); } });
  });
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function rotateStats(){
    var track = document.getElementById('statsTrack');
    if(document.hidden || reducedMotion.matches || statsHover || statsTouching) return;
    if(Date.now() - statsLastTouch < STATS_IDLE_MS) return;
    if(document.getElementById('almostRail').hidden || hdr.classList.contains('compact')) return;
    if(!document.getElementById('ovl') && !document.getElementById('helpPanel').hidden) return;
    if(!document.getElementById('ovl') && !document.getElementById('catSheet').hidden) return;
    if(document.getElementById('ovl')) return;
    var step = track.firstElementChild.getBoundingClientRect().width + 8;
    if(track.scrollWidth <= track.clientWidth + 2) return; // 나란히 보이는 넓은 화면
    var next = Math.round(track.scrollLeft / step) >= 1 ? 0 : 1;
    track.scrollTo({left: next * step, behavior: 'smooth'});
  }
  setInterval(rotateStats, STATS_ROTATE_MS);
  document.getElementById('statsTrack').addEventListener('scroll', syncStatsDots, {passive:true});
  document.getElementById('statsDots').addEventListener('click', function(e){
    var b = e.target.closest('button');
    if(!b) return;
    var track = document.getElementById('statsTrack');
    track.scrollTo({left: Number(b.getAttribute('data-i')) * (track.firstElementChild.getBoundingClientRect().width + 8), behavior:'smooth'});
  });
  document.getElementById('almostRail').addEventListener('click', function(e){
    var chip = e.target.closest('.al-chip');
    if(chip) goToGroup(chip.getAttribute('data-group'));
  });
  document.getElementById('catFab').addEventListener('click', openCatSheet);
  document.getElementById('catClose').addEventListener('click', function(){ setCatSheet(false); });
  catSheet.addEventListener('click', function(e){
    if(e.target === catSheet){ setCatSheet(false); return; }
    var view = e.target.closest('#catFilter button');
    if(view){ catView = view.getAttribute('data-view'); renderCatSheet(); return; }
    var cell = e.target.closest('.cat-cell');
    if(cell) goToGroup(cell.getAttribute('data-group'));
  });
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape' && !catSheet.hidden) setCatSheet(false);
  });

  render();
  // 가져온 뒤 새로 연 경우: 불러올 때의 정리까지 끝난 내용을 "백업됨"의 기준으로 삼는다
  if(backupInfo.fresh){ delete backupInfo.fresh; markBackup(backupInfo.last); }
  updateBackupBar();
  try{ if(sessionStorage.getItem('pikminImportDone')){ sessionStorage.removeItem('pikminImportDone'); toast('가져오기를 완료했어요.'); } }catch(e){}
  // 첫 화면이 그려지기 전에 목록 시작 위치를 상단 높이에 맞춘다(나중에 맞추면 목록이 밀린다)
  syncHdrHeight();
  setHdrPad(hdr.offsetHeight);
  hdr.classList.remove('no-anim');

  // 기록이 하나도 없는 첫 방문에는 초기 설정을 한 번 안내한다
  // 홈 화면에 추가하는 방법. 설명과 그림은 도움말(도움말.md)의 것을 그대로 가져온다
  var HOME_GUIDES = {android: ['home-chrome', 'home-samsung'], ios: ['home-ios']};
  function homeGuideHtml(os){
    var help = document.getElementById('help-content').content;
    var html = HOME_GUIDES[os].map(function(name){
      var img = help.querySelector('img[src*="' + name + '"]');
      if(!img) return '';
      var steps = img.closest('figure').previousElementSibling, title = steps.previousElementSibling;
      return title.outerHTML + steps.outerHTML + '<figure class="help-fig">' + img.outerHTML + '</figure>';
    }).join('');
    return html + (os === 'ios' ? '<div class="note">추가한 뒤에는 <b>홈 화면 아이콘으로만</b> 열어 주세요. Safari와 기록이 따로 저장돼요.</div>' : '');
  }
  function openHomeGuide(next){
    function show(os, btnId){
      return function(){
        var box = document.getElementById('homeGuide');
        box.innerHTML = homeGuideHtml(os);
        box.hidden = false;
        box.scrollTop = 0;
        ['mCancel','mMid'].forEach(function(id){ document.getElementById(id).classList.toggle('on', id === btnId); });
        return false;
      };
    }
    openModal('홈 화면에 추가해 주세요', '<div class="waiting-hint">바로가기를 만들면 앱처럼 열 수 있어요. <b>기록을 입력하기 전에</b> 먼저 추가해 주세요. ' +
      '쓰는 기기를 누르면 방법이 보여요.</div><div class="help-body home-guide" id="homeGuide" hidden></div>', {
      cancelLabel: '안드로이드', midLabel: '아이폰/아이패드', okLabel: '시작하기',
      onCancel: show('android', 'mCancel'), onMid: show('ios', 'mMid'), midKeeps: true,
      onSubmit: function(){ setTimeout(next, 0); } // 이 창이 닫힌 뒤에 다음 창을 연다
    });
  }
  // 처음 쓰는 방법: 옆으로 넘기는 안내. 처음 온 사람은 초기 설정을 묻기 전에, 쓰던 사람은 업데이트 안내를 닫은 뒤에
  // 한 번 보고, 설정 창에서 다시 본다. 그림은 tools/help-capture가 찍는다(guide-*, chips, rare)
  var INTRO_KEY = 'pikminDecoIntroSeen_v1' + KEY_SUFFIX;
  var INTRO_SLIDES = [
    {title:'칩을 눌러 기록해요', img:'guide-tap', lines:[
      '칩을 누르면 데코 피크민이 <b>1마리</b> 늘어요.',
      '<b>−</b>는 돌려보낼 때 눌러요. 잘못 눌렀다면 <b>↩ 되돌리기</b>를 눌러요.',
      '길게 누르면 숫자로 입력해요.']},
    {title:'칩 색과 숫자', img:'chips', lines:[
      '① 흐림: 아직 없음 · ② 초록: 1~4마리',
      '③ 금색: 5마리 이상 · ④ 테두리만: 모았지만 지금 0마리',
      '<b>2/1</b>은 데코 2마리 / 일반 피크민 1마리예요.']},
    {title:'일반 피크민', img:'guide-wait', lines:[
      '아직 데코를 안 입은 피크민은 <b>🥚</b> 버튼에 넣어요.',
      '데코를 입으면 칩을 눌러요. 데코는 1마리 늘고 일반은 1마리 줄어요.']},
    {title:'희귀 데코와 선물상자', img:'rare', lines:[
      '일반 데코를 모든 색까지 모으면 희귀 데코가 열려요.',
      '카테고리 제목 아래의 <b>🎁 상자 N</b>은 안 연 상자예요. 희귀를 입력하면 상자 1개와 같은 이름의 일반 데코 1마리가 줄어요.',
      '레벨이 게임과 다르면 <b>🎁 Lv</b> 표시를 눌러 맞춰요.']},
    {title:'이미 모은 게 있다면', img:'guide-setup', lines:[
      '<b>설정(⚙) → 초기 설정 시작</b>에서 가진 피크민을 입력해요.',
      '게임에서 이미 희귀를 열었다면 <b>이미 해금했어요</b>를 눌러요.',
      '가진 희귀 데코도 여기에서 입력해야 일반 데코가 줄지 않아요.']},
    {title:'골라 보고 검색하기', img:'guide-filter', lines:[
      '색 버튼을 누르면 그 색만 보여요.',
      '검색 예: <b>빨강&amp;클로버</b>, <b>일반</b>(일반 피크민이 있는 곳)',
      '<b>미완료만</b>을 누르면 남은 것만 보여요.']},
    {title:'백업을 꼭 해 두세요', img:'guide-backup', lines:[
      AUTH_CONFIG ? '<b>로그인하지 않으면</b> 기록은 이 기기에만 저장돼요. 로그인하면 서버에도 저장돼요.'
        : '기록은 <b>이 기기에만</b> 저장돼요. 브라우저 데이터를 지우면 사라져요.',
      '<b>설정(⚙)</b>의 <b>📤 백업 내보내기</b>로 백업하고, <b>📥 백업 가져오기</b>로 되살려요.',
      '이 안내는 <b>설정</b>에서 다시 볼 수 있고, 자세한 내용은 <b>?</b> 도움말에 있어요.']}
  ];
  function isIntroSeen(){ try{ return localStorage.getItem(INTRO_KEY) === '1'; }catch(e){ return true; } }
  // after: 닫은 뒤에 이어서 할 일. view: 설정에서 다시 보는 중.
  // 처음 보는 안내는 끝까지 넘겨야 닫힌다(×·건너뛰기·바깥 누르기·Esc 없음, 점으로 앞질러 가지 못함)
  function openIntro(after, view){
    var page = 0, seen = 0, last = INTRO_SLIDES.length - 1, track, timer;
    var body = '<div class="intro-track">' + INTRO_SLIDES.map(function(s){
      return '<section class="intro-slide"><h4>' + s.title + '</h4><div class="intro-fig"><img src="assets/help/' + s.img + '.webp" alt=""></div>' +
        '<ul>' + s.lines.map(function(l){ return '<li>' + l + '</li>'; }).join('') + '</ul></section>';
    }).join('') + '</div><div class="intro-dots">' + INTRO_SLIDES.map(function(s, i){
      return '<button type="button" data-page="' + i + '" aria-label="' + (i + 1) + '번째 안내"></button>';
    }).join('') + '</div>';
    function sync(){
      document.querySelectorAll('.intro-dots button').forEach(function(d, i){ d.classList.toggle('on', i === page); });
      seen = Math.max(seen, page);
      var cancel = document.getElementById('mCancel');
      cancel.textContent = page ? '이전' : '닫기';
      cancel.style.display = page || view ? '' : 'none';
      document.getElementById('mOk').textContent = page < last ? '다음' : view ? '닫기' : '시작하기';
    }
    function go(i){
      page = i;
      track.scrollTo({left: i * track.clientWidth, behavior: 'smooth'});
      sync();
    }
    openModal('사용 방법', body, {
      x: !!view,
      locked: !view,
      back: function(){
        try{ localStorage.setItem(INTRO_KEY, '1'); }catch(e){}
        if(after) after();
      },
      onCancel: function(){ if(page){ go(page - 1); return false; } },
      onSubmit: function(){ if(page < last){ go(page + 1); return false; } },
      afterOpen: function(){
        track = document.querySelector('.intro-track');
        track.addEventListener('scroll', function(){
          clearTimeout(timer);
          timer = setTimeout(function(){ page = Math.round(track.scrollLeft / (track.clientWidth || 1)); if(document.contains(track)) sync(); }, 90);
        }, {passive:true});
        document.querySelector('.intro-dots').addEventListener('click', function(e){
          var d = e.target.closest('button[data-page]');
          if(!d) return;
          var to = Number(d.getAttribute('data-page'));
          if(view || to <= seen) go(to);
        });
        sync();
      }
    });
  }
  // 업데이트 안내: 끝자리 업데이트(1.2.1 등)는 띄우지 않는다. 끝자리가 0인 가장 최근 기록에
  // 마무리 문구 말고도 알릴 내용이 있을 때(두 줄 이상) 처음 한 번만 띄우므로, 그 판을 못 본 사람은
  // 끝자리 업데이트 뒤에 열어도 보게 된다. 처음 온 사람에게는 띄우지 않고 본 것으로만 남긴다.
  // 끝자리 업데이트라도 NOTICE_PATCHES에 적은 판은 띄우며, 못 본 앞선 안내는 판마다 제목을 붙여 함께 보여 준다.
  // 창을 띄웠으면 true. after는 그 창을 닫은 뒤에 할 일
  var NOTICE_PATCHES = ['1.4.1', '1.4.2', '1.4.3', '1.5.1', '1.5.2', '1.6.1', '1.7.1'];
  function showUpdateNotice(returning, after){
    var log = document.getElementById('changelog-content').content;
    var heads = Array.prototype.slice.call(log.querySelectorAll('h2'));
    function isMain(h){ return /^\d+\.\d+\.0 /.test(h.textContent); }
    var title = heads.find(function(h){ return isMain(h) || NOTICE_PATCHES.indexOf(h.textContent.split(' ')[0]) >= 0; });
    if(!title || !title.nextElementSibling) return false;
    var key = 'pikminDecoSeenUpdate' + KEY_SUFFIX;
    var seen;
    try{
      seen = localStorage.getItem(key);
      if(seen === title.textContent) return false;
      localStorage.setItem(key, title.textContent);
    }catch(e){ return false; }
    var main = heads.find(isMain);
    var seenAt = heads.findIndex(function(h){ return h.textContent === seen; });
    // 아직 못 본 안내(최신 판부터 끝자리 0 판까지)를 모은다. 오래된 판이 위, 최신 판이 아래
    var mainAt = main ? heads.indexOf(main) : -1;
    var unseen = [title];
    for(var i = heads.indexOf(title) + 1; i <= mainAt; i++){
      var h = heads[i];
      if(!(isMain(h) || NOTICE_PATCHES.indexOf(h.textContent.split(' ')[0]) >= 0)) continue;
      if(seenAt >= 0 && i >= seenAt) continue;
      unseen.unshift(h);
    }
    var CLOSING = '더 편하게 쓸 수 있도록 다듬고, 사소한 버그를 고쳤습니다.';
    var body, count;
    if(unseen.length === 1){
      var list = title.nextElementSibling;
      count = list.children.length;
      body = list.outerHTML;
    }else{
      // 여러 판이면 판마다 제목과 내용을 나누고, 마무리 문구는 맨 아래에 한 번만 둔다
      var hasClosing = false;
      body = ''; count = 0;
      unseen.forEach(function(h){
        var items = Array.prototype.slice.call(h.nextElementSibling.children).filter(function(li){
          if(li.textContent.trim() === CLOSING){ hasClosing = true; return false; }
          return true;
        });
        if(!items.length) return;
        count += items.length;
        body += '<h4 class="notice-ver">' + esc(h.textContent.split(' ')[0]) + ' 업데이트</h4><ul>' +
          items.map(function(li){ return li.outerHTML; }).join('') + '</ul><hr class="notice-sep">';
      });
      if(hasClosing){ count++; body += '<ul><li>' + CLOSING + '</li></ul>'; }
    }
    if(!returning || isNoticeOff() || count < 2) return false;
    // 목록 아래에 이어지는 문단(감사 인사 등)도 함께 보여 준다
    var extra = '';
    for(var n = title.nextElementSibling.nextElementSibling; n && n.tagName !== 'H2'; n = n.nextElementSibling){
      if(n.tagName === 'P') extra += n.outerHTML;
    }
    openModal('업데이트 안내', '<div class="help-body home-guide">' + body + extra + '</div>' + noticeOffHtml(), {
      note: '버전 ' + title.textContent.split(' ')[0],
      back: after,
      onSubmit: function(){},
      afterOpen: function(){ document.getElementById('mCancel').style.display = 'none'; }
    });
    return true;
  }
  var gateReady = startGate();
  function firstGuide(){
    var key = 'pikminDecoSetupAsked' + KEY_SUFFIX;
    function markAsked(){ try{ localStorage.setItem(key, '1'); }catch(e){} }
    var asked;
    try{ asked = localStorage.getItem(key); }catch(e){ return; }
    var hasRecord = Object.keys(waitState).length || Object.keys(state).some(function(k){
      return k.indexOf('migrated::') !== 0 && k.indexOf('pin::') !== 0;
    });
    var returning = !!(asked || hasRecord);
    function intro(next){
      if(!isIntroSeen()) openIntro(next); else if(next) next();
    }
    if(returning){
      markAsked();
      if(!showUpdateNotice(true, function(){ intro(); })) intro();
      return;
    }
    showUpdateNotice(false);
    function askSetup(){
      markAsked();
      openModal('처음 오셨나요?', '<div class="waiting-hint">게임에서 이미 획득한 피크민이 있다면 초기 설정에서 입력해 주세요. 희귀 해금 표시도 여기에서 해요. ' +
        '나중에 상단의 설정에서도 할 수 있어요.</div>', {
        okLabel: '초기 설정 시작', cancelLabel: '나중에',
        onSubmit: function(){ startSetup(); }
      });
    }
    // 휴대폰·태블릿 브라우저에서는 홈 화면 추가부터 알린다(홈 화면 앱으로 열었으면 건너뛴다).
    // 안드로이드는 홈 화면 앱과 브라우저가 저장소를 같이 쓰므로, "시작하기"를 누르기 전에는 본 것으로 치지 않는다.
    var installed = navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
    function afterHome(){ intro(askSetup); }
    if(window.matchMedia('(pointer:coarse)').matches && !installed) openHomeGuide(afterHome); else afterHome();
  }
  // 새로 가입했고 이 기기에 수집 기록이 없으면 처음 온 사람으로 본다. 안내를 본 브라우저에서도 다시 띄운다
  function guideNewMember(){
    if(hasRecord()) return;
    try{
      localStorage.removeItem(INTRO_KEY);
      localStorage.removeItem('pikminDecoSetupAsked' + KEY_SUFFIX);
    }catch(e){}
    if(gateQueue.indexOf(firstGuide) < 0) afterGate(firstGuide); // 가입 창이 닫히고 동기화한 뒤에 뜬다
  }
  if(!IS_DECO){
    afterGate(firstGuide);
    checkCatalog();
    document.addEventListener('visibilitychange', function(){ if(!document.hidden){ checkCatalog(); checkBuild(); } });
  }
  gateReady.then(startAuth);
  startDeco();
  try{
    if(sessionStorage.getItem('pikminSynced')){
      sessionStorage.removeItem('pikminSynced');
      toast(sessionStorage.getItem(RESTORED_KEY) ? '이전 기록으로 복원했어요.' : '서버의 기록을 받아 왔어요.');
      sessionStorage.removeItem(RESTORED_KEY);
    }
    if(sessionStorage.getItem('pikminLoggedOut')){
      sessionStorage.removeItem('pikminLoggedOut');
      toast('로그아웃하고 이 기기의 기록을 지웠어요.');
    }
    if(sessionStorage.getItem('pikminAccountDeleted')){
      sessionStorage.removeItem('pikminAccountDeleted');
      toast('탈퇴했어요. 이 기기의 기록도 지웠어요.');
    }
  }catch(e){}
})();
