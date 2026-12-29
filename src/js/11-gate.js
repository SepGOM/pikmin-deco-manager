  // ---------- 대문 ----------
  // 로그인이 있는 빌드에서만, 앱 위를 덮는 첫 화면. 로그인할지 그냥 쓸지 고른다.
  // 자동 로그인을 켜 두면 다음부터 바로 들어가고, 로그아웃했거나 로그인이 풀렸거나 오래 쓰지 않았으면 다시 보인다.
  var GATE_KEY = 'pikminDecoGate_v1' + KEY_SUFFIX; // {auto, mode: 'login'|'guest'|'', seen}
  var GATE_LOCK = 'pikminDecoAlive' + KEY_SUFFIX; // 열려 있는 탭마다 쥐고 있다. 탭이 닫히면 저절로 풀린다
  var GATE_IDLE_DAYS = 30;
  var gateQueue = []; // 대문을 지난 뒤에 할 일(처음 안내 등)
  var gateTimer = null, gateReturning = false; // 로그인하고 돌아와 처리하는 중

  function loadGate(){ try{ return JSON.parse(localStorage.getItem(GATE_KEY) || 'null'); }catch(e){ return null; } }
  function saveGate(patch){
    var pref = Object.assign({auto: true, mode: '', seen: Date.now()}, loadGate(), patch);
    try{ localStorage.setItem(GATE_KEY, JSON.stringify(pref)); }catch(e){}
  }
  // 새로고침이 아니면 앱을 새로 연 것이다. 브라우저를 껐다 켜며 탭이 되살아난 것도 여기에 든다.
  // 세션 쿠키는 브라우저가 되살려 둘 수 있어 쓰지 않는다
  function openedAnew(){
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    return !nav || nav.type !== 'reload';
  }
  function otherTabOpen(){
    if(!navigator.locks) return Promise.resolve(false);
    return navigator.locks.query().then(function(all){
      return all.held.some(function(l){ return l.name === GATE_LOCK; });
    }, function(){ return false; });
  }
  function holdTab(){
    if(navigator.locks) navigator.locks.request(GATE_LOCK, {mode: 'shared'}, function(){ return new Promise(function(){}); }).catch(function(){});
  }
  function gateIdle(pref){ return !!pref && Date.now() - pref.seen > GATE_IDLE_DAYS * 24 * 60 * 60 * 1000; }
  function gateOpen(){ return !document.getElementById('gate').hidden; }
  function gateBackground(on){
    document.documentElement.classList.toggle('gate-open', on);
    document.querySelectorAll('body > header, body > main, body > .credit, #undoFab, #catFab, #topFab').forEach(function(el){ el.inert = on; });
  }
  function showGate(notice){
    if(!AUTH_CONFIG) return;
    document.getElementById('gateIcon').src = document.querySelector('.app-icon').src;
    document.getElementById('gateOther').hidden = !authSession;
    document.getElementById('gateLogin').textContent = authSession ? authSession.email + ' 계속하기' : '로그인하고 시작';
    var line = document.getElementById('gateNotice');
    line.textContent = notice || '';
    line.hidden = !notice;
    document.getElementById('gate').hidden = false;
    gateBackground(true);
  }
  // 대문을 닫는다. 로그인에 성공해도 불린다
  function passGate(){
    gateReturning = false;
    if(gateOpen()){
      document.getElementById('gate').hidden = true;
      gateBackground(false);
    }
    runGateQueue();
  }
  function runGateQueue(){
    if(gateTimer || !gateQueue.length) return;
    var since = Date.now();
    gateTimer = setInterval(function(){
      // 가입 동의 창 같은 것이 떠 있으면 닫힌 뒤에 한다
      if(gateOpen() || document.getElementById('ovl') || authMember === false) return;
      // 로그인했으면 서버에 기록이 있는지 알 때까지 잠깐 기다린다
      if(authSession && Date.now() - since < 8000 && (authMember === null || syncing || !syncStatus)) return;
      clearInterval(gateTimer);
      gateTimer = null;
      gateQueue.splice(0).forEach(function(fn){ fn(); });
    }, 700);
  }
  // 로그아웃·탈퇴: 다음에 열어도 대문부터 보인다
  function leaveToGate(){ saveGate({mode: ''}); showGate(); }
  function afterGate(fn){
    // 로그인한 채로 이 기기를 처음 쓰면 서버 기록을 확인한 뒤에 안내를 정한다
    var waiting = gateOpen() || gateReturning;
    if(!waiting && !(AUTH_CONFIG && authSession && !isIntroSeen())){ fn(); return; }
    gateQueue.push(fn);
    if(!waiting) runGateQueue();
  }
  // 서버에 기록이 있는 사람은 처음 오는 것이 아니므로, 이 기기에서도 처음 안내를 띄우지 않는다
  function skipFirstGuide(){
    if(isIntroSeen()) return;
    showUpdateNotice(false);
    try{
      localStorage.setItem(INTRO_KEY, '1');
      localStorage.setItem('pikminDecoSetupAsked' + KEY_SUFFIX, '1');
    }catch(e){}
  }

  // 앱을 열 때 대문을 보일지 정한다. 로그인 처리(startAuth)는 돌려준 약속이 끝난 뒤에 시작한다
  function startGate(){
    if(!AUTH_CONFIG) return Promise.resolve();
    // 로그인에서 돌아온 주소는 그대로 통과시킨다(성공하면 로그인 처리에서 대문 표시를 남긴다)
    if(/[?&#](code|auth|error_description)=/.test(location.search + location.hash)){ gateReturning = true; holdTab(); return Promise.resolve(); }
    var pref = loadGate();
    var idle = gateIdle(pref);
    var show = !pref || idle || (pref.mode === 'login' && !authSession) || !pref.mode;
    var notice = '';
    // 자동 로그인을 끈 사람이 새로 열었다. 다른 탭이 열려 있으면 이어 쓰는 것이다
    var check = !!pref && !idle && !!authSession && !pref.auto && openedAnew();
    if(pref && authSession && idle){
      signOut();
      notice = '오랫동안 사용하지 않아 로그아웃했어요.';
    } else if(pref && pref.mode === 'login' && !authSession) notice = '로그인이 풀렸어요.';
    saveGate(pref ? {} : {mode: ''});
    if(!check){
      holdTab();
      if(show) showGate(notice);
      return Promise.resolve();
    }
    showGate(); // 확인하는 잠깐 동안 화면을 가린다
    return otherTabOpen().then(function(open){
      holdTab();
      if(open){ passGate(); return; }
      signOut();
      showGate();
    });
  }

  document.getElementById('gateLogin').addEventListener('click', function(){
    if(authSession){ saveGate({mode: 'login', seen: Date.now()}); passGate(); }
    else openLogin();
  });
  // 지금 로그인은 새 계정으로 로그인에 성공할 때까지 그대로 둔다
  document.getElementById('gateOther').addEventListener('click', function(){ openLogin(); });
  document.getElementById('gateGuest').addEventListener('click', function(){
    if(authSession) signOut();
    saveGate({auto: true, mode: 'guest', seen: Date.now()});
    try{ localStorage.removeItem(EXPIRED_KEY); }catch(e){}
    refreshNotices();
    passGate();
  });
  document.addEventListener('visibilitychange', function(){
    if(!AUTH_CONFIG || !loadGate() || gateOpen()) return;
    // 켜 둔 채 오래 지난 탭으로 돌아오면, 마지막 사용 시각을 새로 쓰지 않고 다시 열어 판정한다
    if(!document.hidden && authSession && gateIdle(loadGate())){ location.reload(); return; }
    saveGate({seen: Date.now()});
  });
