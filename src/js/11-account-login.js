  // ---------- 로그인 ----------
  // AUTH_CONFIG는 build.py가 채운다. 비어 있으면(유저용·관리자용) 로그인 화면이 아예 없다.
  // Supabase 인증 API를 직접 부른다(외부 라이브러리 없음). 기록 동기화는 11-sync.js.
  var AUTH_CONFIG = null;
  var AUTH_KEY = 'pikminDecoAuth_v1' + KEY_SUFFIX;
  var EXPIRED_KEY = 'pikminDecoExpired_v1' + KEY_SUFFIX; // 직접 로그아웃하지 않았는데 로그인이 풀린 표시
  var PKCE_KEY = 'pikminDecoPkce_v1' + KEY_SUFFIX; // 메일 링크는 새 탭에서 열려서 localStorage에 둔다
  var CONSENT_VERSION = '2026-12-26';
  var PW_MIN = 8;
  var authSession = null;
  var authMember = null; // 가입(동의)을 마쳤는지. 모르면 null
  try{ authSession = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); }catch(e){}

  // 화면에 보여 줄 로그인 방법. 구글 계정에 비밀번호를 더한 것은 providers에 안 나와서 따로 표시해 둔다
  function userInfo(user){
    var providers = (user.app_metadata && user.app_metadata.providers) || [];
    return {
      uid: user.id || '',
      email: user.email || '',
      google: providers.indexOf('google') >= 0,
      password: providers.indexOf('email') >= 0 || !!(user.user_metadata && user.user_metadata.has_password)
    };
  }
  function keepUser(user){
    if(!authSession || !user) return;
    Object.assign(authSession, userInfo(user));
    saveSession();
  }
  function saveSession(){
    try{
      if(authSession) localStorage.setItem(AUTH_KEY, JSON.stringify(authSession));
      else localStorage.removeItem(AUTH_KEY);
    }catch(e){}
  }
  function setSession(data){
    var old = authSession;
    if(data && data.access_token) try{ localStorage.removeItem(EXPIRED_KEY); }catch(e){}
    authSession = data && data.access_token ? {
      access: data.access_token, refresh: data.refresh_token,
      expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
      uid: (old && old.uid) || '', email: (old && old.email) || '', google: !!(old && old.google), password: !!(old && old.password)
    } : null;
    if(!authSession) authMember = null;
    if(authSession && data.user) Object.assign(authSession, userInfo(data.user));
    saveSession();
    if(authSession){ saveGate({mode: 'login', seen: Date.now()}); passGate(); }
  }
  function authFetch(path, opts){
    opts = opts || {};
    var headers = {apikey: AUTH_CONFIG.key, 'Content-Type': 'application/json'};
    if(opts.token) headers.Authorization = 'Bearer ' + opts.token;
    if(opts.prefer) headers.Prefer = opts.prefer;
    return fetch(AUTH_CONFIG.url + path, {
      method: opts.method || 'POST', headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function(res){
      return res.text().then(function(text){
        var data = null;
        try{ data = text ? JSON.parse(text) : null; }catch(e){}
        if(res.ok) return data;
        var err = new Error((data && (data.msg || data.message || data.error_description)) || 'HTTP ' + res.status);
        err.status = res.status;
        err.code = (data && (data.error_code || data.code || data.error)) || '';
        throw err;
      });
    });
  }
  // 만료가 가까우면 새로 받는다. 다시 로그인해야 하는 상태면 세션을 지운다
  var refreshing = null;
  function authToken(){
    if(!authSession) return Promise.reject(new Error('not_signed_in'));
    if(authSession.expiresAt - Date.now() > 60000) return Promise.resolve(authSession.access);
    if(!refreshing) refreshing = authFetch('/auth/v1/token?grant_type=refresh_token', {body: {refresh_token: authSession.refresh}})
      .then(function(data){ refreshing = null; setSession(data); return authSession.access; }, function(err){
        refreshing = null;
        if(err.status === 400 || err.status === 401 || err.status === 403){
          setSession(null);
          try{ localStorage.setItem(EXPIRED_KEY, '1'); }catch(e){}
          refreshNotices();
          showGate('로그인이 풀렸어요.');
        }
        throw err;
      });
    return refreshing;
  }
  function userFetch(path, opts){
    return authToken().then(function(token){
      opts = opts || {};
      opts.token = token;
      return authFetch(path, opts);
    });
  }
  function rpc(name, body){ return userFetch('/rest/v1/rpc/' + name, {body: body || {}}); }

  var AUTH_ERRORS = {
    invalid_credentials: '이메일이나 비밀번호가 맞지 않아요.',
    email_not_confirmed: '메일함의 확인 링크를 먼저 눌러 주세요.',
    user_already_exists: '이미 가입한 이메일이에요.',
    weak_password: '더 긴 비밀번호를 써 주세요.',
    same_password: '지금과 다른 비밀번호를 써 주세요.',
    reauthentication_needed: '로그아웃했다가 다시 로그인한 뒤에 해 주세요.',
    over_email_send_rate_limit: '메일을 너무 자주 보냈어요. 잠시 뒤에 다시 해 주세요.',
    over_request_rate_limit: '요청이 많아요. 잠시 뒤에 다시 해 주세요.'
  };
  function authError(err){
    toast(AUTH_ERRORS[err.code] || (err.status ? '실패했어요: ' + err.message : '서버에 연결하지 못했어요.'));
  }

  // PKCE: 로그인 뒤 주소에 실려 오는 code는 이 브라우저에 둔 verifier가 있어야 쓸 수 있다
  function base64url(bytes){
    return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function newChallenge(){
    var verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
    localStorage.setItem(PKCE_KEY, verifier);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(function(hash){
      return base64url(new Uint8Array(hash));
    });
  }
  function returnUrl(flag){ return location.origin + location.pathname + (flag ? '?auth=' + flag : ''); }

  function signInGoogle(){
    newChallenge().then(function(challenge){
      location.assign(AUTH_CONFIG.url + '/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=' +
        encodeURIComponent(returnUrl()) + '&code_challenge=' + challenge + '&code_challenge_method=s256');
    });
  }
  function signInPassword(email, password){
    return authFetch('/auth/v1/token?grant_type=password', {body: {email: email, password: password}})
      .then(function(data){
        setSession(data);
        authSession.password = true;
        saveSession();
        closeModal();
        return checkMember(true);
      });
  }
  function signUpPassword(email, password){
    return newChallenge().then(function(challenge){
      return authFetch('/auth/v1/signup?redirect_to=' + encodeURIComponent(returnUrl()), {
        body: {email: email, password: password, code_challenge: challenge, code_challenge_method: 's256'}
      });
    });
  }
  // 가입 확인 메일 다시 보내기. 새 verifier를 쓰므로 가장 최근 메일의 링크를 열어야 한다
  var RESEND_WAIT = 60; // 초. 서버도 같은 주소로는 1분에 한 번만 보낸다
  function resendSignup(email){
    return newChallenge().then(function(challenge){
      return authFetch('/auth/v1/resend?redirect_to=' + encodeURIComponent(returnUrl()), {
        body: {type: 'signup', email: email, code_challenge: challenge, code_challenge_method: 's256'}
      });
    });
  }
  function sendRecovery(email){
    return newChallenge().then(function(challenge){
      return authFetch('/auth/v1/recover?redirect_to=' + encodeURIComponent(returnUrl('recovery')), {
        body: {email: email, code_challenge: challenge, code_challenge_method: 's256'}
      });
    });
  }
  function signOut(){
    var token = authSession && authSession.access;
    setSession(null);
    refreshNotices();
    if(token) authFetch('/auth/v1/logout?scope=local', {token: token}).catch(function(){});
  }
  function deleteAccount(){
    return rpc('delete_my_account').then(function(){ setSession(null); clearSync(); });
  }

  // 가입(동의)을 마쳤는지 확인하고, 아니면 동의 창을 띄운다
  function checkMember(announce){
    return userFetch('/rest/v1/profiles?select=user_id', {method: 'GET'}).then(function(rows){
      authMember = rows.length > 0;
      if(!authMember){ openConsent(); return; }
      if(announce) toast('로그인했어요.');
      syncNow();
      return rpc('touch_seen');
    });
  }

  // 로그인한 정보를 다루는 안내. 공개 전에 처리방침 본문으로 바꾼다
  var CONSENT_ITEMS = [
    {id:'age', label:'만 14세 이상이에요', need:true},
    {id:'terms', label:'이용 약관에 동의해요', need:true},
    {id:'privacy', label:'개인정보 수집·이용에 동의해요', need:true},
    {id:'overseas', label:'개인정보의 국외 처리에 동의해요', need:true},
    {id:'stats', label:'내 데코 기록을 사용자 수집 통계에 써도 돼요', need:false}
  ];
  // 눌러서 펼쳐 보는 내용. 없는 항목은 ''
  var PRIVACY = [
    '모으는 정보: 이메일, 비밀번호(암호화), 구글로 가입하면 이름·프로필 사진, 동의 내역, 접속 시각, 데코 기록',
    '쓰는 목적: 로그인, 가입 확인, 기록 보관',
    '보관 기간: 탈퇴하면 삭제해요.',
    '동의하지 않으면 가입할 수 없어요. 가입하지 않아도 지금처럼 이 기기에서 모두 쓸 수 있어요.'
  ];
  var STATS = [
    '<b>쓰는 기록</b>: 본계정의 데코 수집 기록. 부계정, 닉네임, 이메일은 통계에 넣지 않아요.',
    '<b>만드는 통계</b>: 동의한 사용자를 모아 데코별 보유율, 희귀 데코 획득률, 평균 남은 종류 수를 하루 한 번 계산해요.',
    '<b>쓰는 곳</b>: 서비스를 고치고 데코 안내를 정할 때 운영자가 참고해요. 누가 무엇을 가졌는지 공개하거나 팔지 않아요.',
    '<b>끄면</b>: 다음 계산부터 내 기록이 빠져요. 이미 계산한 통계 숫자는 남아요.',
    '동의하지 않아도 모든 기능을 쓸 수 있어요.'
  ];
  var OVERSEAS = [
    '<b>Supabase Inc.</b> (미국): 계정과 기록의 저장·로그인 처리. 이메일, 암호화한 비밀번호, 이름·프로필 사진(구글 가입), 동의 내역, 접속 시각, 데코 기록. 서버 위치는 서울이고, 탈퇴할 때까지 보관해요.',
    '<b>Resend</b> (미국, 처리 지역 일본): 가입 확인·비밀번호 재설정 메일 발송. 이메일 주소와 메일 내용. 발송 기록은 업체 정책에 따라 보관해요.',
    '가입하거나 로그인할 때, 메일을 보낼 때 인터넷(암호화 연결)으로 전달돼요.',
    '동의하지 않으면 가입할 수 없어요. 가입하지 않아도 지금처럼 이 기기에서 모두 쓸 수 있어요.'
  ];
  function consentDetail(id){
    if(id === 'terms') return termsHtml();
    var list = {privacy: PRIVACY, overseas: OVERSEAS, stats: STATS}[id];
    var html = list ? '<ul class="terms">' + list.map(function(x){ return '<li>' + x + '</li>'; }).join('') + '</ul>' : '';
    // 처리방침 요약 아래에 전문을 접어 둔다
    return id === 'privacy' ? html + '<details class="policy-full"><summary>개인정보 처리방침 전문 보기</summary>' + docHtml(POLICY_DOC) + '</details>' : html;
  }
  function openConsent(){
    var body = '<div class="consent"><label class="customToggleRow consent-all"><input type="checkbox" id="consentAll">' +
      '<span>전체 동의 (선택 항목 포함)</span></label>' + CONSENT_ITEMS.map(function(c){
      var detail = consentDetail(c.id);
      var text = '<span><b class="tag ' + (c.need ? 'need' : 'opt') + '">[' + (c.need ? '필수' : '선택') + ']</b>' + c.label + '</span>';
      // 네모는 체크, 글은 펼쳐 보기
      return '<div class="consent-row"><input type="checkbox" data-consent="' + c.id + '" aria-label="' + c.label + '">' +
        (detail ? '<details class="consent-doc"><summary>' + text + '</summary>' + detail + '</details>'
          : '<div class="consent-doc plain">' + text + '</div>') + '</div>';
    }).join('') + '</div>';
    function checked(id){ return document.querySelector('[data-consent="' + id + '"]').checked; }
    openModal('가입 동의', body, {
      locked: true, okLabel: '동의하고 가입', cancelLabel: '가입 취소',
      afterOpen: function(){
        var box = document.querySelector('.consent'), all = document.getElementById('consentAll');
        var each = Array.from(box.querySelectorAll('[data-consent]'));
        box.addEventListener('click', function(e){
          var plain = e.target.closest('.consent-doc.plain');
          if(plain) plain.previousElementSibling.click();
        });
        box.addEventListener('change', function(e){
          if(e.target === all) each.forEach(function(c){ c.checked = all.checked; });
          else all.checked = each.every(function(c){ return c.checked; });
        });
      },
      onCancel: function(){
        deleteAccount().then(function(){ leaveToGate(); toast('가입을 취소하고 계정을 지웠어요.'); }, authError);
      },
      onSubmit: function(){
        if(CONSENT_ITEMS.some(function(c){ return c.need && !checked(c.id); })){
          toast('필수 항목에 모두 동의해야 가입할 수 있어요.');
          return false;
        }
        var ok = document.getElementById('mOk'), stats = checked('stats');
        ok.disabled = true;
        rpc('complete_signup', {p_age_ok: true, p_version: CONSENT_VERSION, p_stats: stats}).then(function(){
          authMember = true;
          closeModal();
          toast('가입을 마쳤어요.');
          syncNow();
        }, function(err){ ok.disabled = false; authError(err); });
        return false;
      }
    });
  }

  function validLogin(email, password){
    if(!/^\S+@\S+\.\S+$/.test(email)){ toast('이메일 주소를 확인해 주세요.'); return false; }
    if(password !== null && password.length < PW_MIN){ toast('비밀번호는 ' + PW_MIN + '자 이상이에요.'); return false; }
    return true;
  }
  function openLogin(back){
    var gate = loadGate();
    var body = '<div class="login-box">' +
      '<button type="button" class="set-btn" data-login="google">Google로 계속하기</button>' +
      '<div class="login-or">또는 이메일</div>' +
      '<input type="email" id="loginEmail" autocomplete="email" placeholder="이메일" aria-label="이메일">' +
      '<input type="password" id="loginPw" autocomplete="current-password" placeholder="비밀번호 (' + PW_MIN + '자 이상)" aria-label="비밀번호">' +
      '<label class="switch-row"><span><b>자동 로그인</b><small>30일 넘게 쓰지 않으면 다시 로그인해요.</small></span>' +
        '<input type="checkbox" role="switch" id="loginAuto"' + (!gate || gate.auto ? ' checked' : '') + '></label>' +
      '<button type="button" class="set-btn" data-login="signup">이 이메일로 가입</button>' +
      '<button type="button" class="login-link" data-login="forgot">비밀번호를 잊었어요</button></div>';
    openModal('로그인', body, {
      okLabel: '로그인', cancelLabel: '닫기', back: back,
      onSubmit: function(){
        var email = value('loginEmail').trim(), pw = value('loginPw');
        if(validLogin(email, pw)) signInPassword(email, pw).catch(authError);
        return false;
      },
      afterOpen: function(){
        var box = document.querySelector('.login-box');
        var signBtn = box.querySelector('[data-login="signup"]');
        var sentTo = '', timer = null; // 확인 메일을 보낸 주소. 있으면 버튼은 '다시 보내기'
        function resetSignup(){
          clearInterval(timer);
          sentTo = '';
          signBtn.disabled = false;
          signBtn.textContent = '이 이메일로 가입';
        }
        function waitResend(email){
          var left = RESEND_WAIT;
          clearInterval(timer);
          sentTo = email;
          signBtn.disabled = true;
          function tick(){
            if(!signBtn.isConnected){ clearInterval(timer); return; }
            signBtn.disabled = left > 0;
            signBtn.textContent = '확인 메일 다시 보내기' + (left > 0 ? ' (' + left + '초)' : '');
            if(left-- <= 0) clearInterval(timer);
          }
          tick();
          timer = setInterval(tick, 1000);
        }
        // 구글은 다른 페이지로 다녀오므로 바꾸는 즉시 저장한다
        document.getElementById('loginAuto').addEventListener('change', function(){ saveGate({auto: this.checked}); });
        // 주소를 고치면 새 가입으로 돌아간다
        document.getElementById('loginEmail').addEventListener('input', function(){
          if(sentTo && value('loginEmail').trim() !== sentTo) resetSignup();
        });
        box.addEventListener('click', function(e){
          var el = e.target.closest('[data-login]');
          if(!el) return;
          var act = el.getAttribute('data-login');
          if(act === 'google'){ signInGoogle(); return; }
          var again = act === 'signup' && sentTo;
          var email = value('loginEmail').trim(), pw = act === 'signup' && !again ? value('loginPw') : null;
          if(!validLogin(email, pw)) return;
          el.disabled = true;
          var done = again ? resendSignup(email) : act === 'signup' ? signUpPassword(email, pw) : sendRecovery(email);
          done.then(function(){
            if(act === 'signup') waitResend(email); else el.disabled = false;
            toast(act === 'signup' ? '확인 메일을 보냈어요. 가장 최근 메일의 링크를 이 브라우저에서 열어 주세요. 오지 않으면 스팸함을 확인해 주세요. 이미 가입한 이메일이면 메일이 오지 않아요.'
              : '가입한 이메일이면 재설정 메일이 가요. 링크를 이 브라우저에서 열어 주세요.', 8000);
          }, function(err){ el.disabled = false; authError(err); });
        });
      }
    });
    function value(id){ return document.getElementById(id).value; }
  }
  // 비밀번호 재설정(메일 링크)과 구글 계정의 이메일 로그인 추가가 함께 쓴다
  function openNewPassword(adding, back){
    var field = function(id, label){
      return '<input type="password" id="' + id + '" autocomplete="new-password" placeholder="' + label + '" aria-label="' + label + '">';
    };
    openModal(adding ? '이메일 로그인 추가' : '새 비밀번호', '<div class="login-box">' +
      (adding ? '<p class="set-note">' + esc(authSession.email) + ' 과 비밀번호로도 로그인할 수 있게 해요.</p>' : '') +
      field('newPw', '새 비밀번호 (' + PW_MIN + '자 이상)') + field('newPw2', '비밀번호 확인') + '</div>', {
      okLabel: adding ? '추가' : '바꾸기', back: back,
      onSubmit: function(){
        var pw = document.getElementById('newPw').value;
        if(pw.length < PW_MIN){ toast('비밀번호는 ' + PW_MIN + '자 이상이에요.'); return false; }
        if(pw !== document.getElementById('newPw2').value){ toast('두 비밀번호가 달라요.'); return false; }
        userFetch('/auth/v1/user', {method: 'PUT', body: {password: pw, data: {has_password: true}}}).then(function(user){
          keepUser(user);
          closeModal();
          toast(adding ? '이제 이메일로도 로그인할 수 있어요.' : '비밀번호를 바꿨어요.');
        }, authError);
        return false;
      }
    });
  }

  // 설정 창: '계정' 칸 맨 위의 로그인 상태와, 로그인한 사람만 보는 맨 아래의 '계정 관리' 칸
  function authButton(act, text, cls){ return '<button type="button" class="set-btn' + (cls || '') + '" data-act="' + act + '">' + text + '</button>'; }
  function loginStatusHtml(){
    if(!AUTH_CONFIG) return '';
    if(!authSession) return '<div class="login-state"><span class="login-who"><b>로그인하지 않음</b><small>기록은 이 기기에만 저장돼요.</small></span>' +
      authButton('gate', '처음 화면') + authButton('login', '로그인 · 가입') + '</div>';
    return '<div class="login-state"><span class="login-who"><b><i class="login-dot"></i>' +
      (authMember === false ? '가입을 마치지 않음' : '로그인됨') + '</b><small>' + esc(authSession.email) + '</small></span>' +
      (authMember === false ? authButton('consent', '가입 마치기') : '') + authButton('logout', '로그아웃') + '</div>';
  }
  // 통계 분석 동의(선택 항목). 다른 기기에서 바꿨을 수 있어 설정을 열 때마다 서버에서 읽는다
  var statsConsent = null; // {uid, agreed}
  function statsAgreed(){ return statsConsent && authSession && statsConsent.uid === authSession.uid ? statsConsent.agreed : null; }
  function showStatsConsent(){
    var box = document.getElementById('statsToggle'), agreed = statsAgreed();
    if(!box) return;
    box.disabled = agreed === null;
    box.checked = agreed === true;
  }
  function loadStatsConsent(){
    if(!AUTH_CONFIG || !authSession || authMember !== true) return;
    var uid = authSession.uid;
    userFetch('/rest/v1/consents?select=agreed&kind=eq.stats&order=id.desc&limit=1', {method: 'GET'}).then(function(rows){
      statsConsent = {uid: uid, agreed: !!(rows[0] && rows[0].agreed)};
      showStatsConsent();
    }).catch(function(){}); // 읽지 못하면 누를 수 없는 채로 둔다
  }
  function setStatsConsent(agreed){
    var uid = authSession.uid, box = document.getElementById('statsToggle');
    if(box) box.disabled = true;
    rpc('set_stats_consent', {p_agreed: agreed, p_version: CONSENT_VERSION}).then(function(){
      statsConsent = {uid: uid, agreed: agreed};
      showStatsConsent();
      var when = new Date().toLocaleString('ko-KR', {dateStyle: 'long', timeStyle: 'short'});
      toast(when + (agreed ? '에 통계 수집에 동의했어요.' : '에 통계 수집 동의를 철회했어요.'));
    }, function(err){ showStatsConsent(); authError(err); });
  }
  function manageSectionHtml(){
    if(!AUTH_CONFIG || !authSession) return '';
    return '<div class="set-sec"><h4>계정 관리</h4>' +
      '<div class="login-id">' + (authSession.google ? '<span class="login-via">Google</span>' : '') +
        (authSession.password ? '<span class="login-via">이메일</span>' : '') + '<b>' + esc(authSession.email) + '</b></div>' +
      '<p class="set-note">' + (authSession.google && authSession.password ? 'Google과 이메일+비밀번호, 둘 다로 로그인할 수 있어요.'
        : authSession.google ? '다음에도 <b>Google로 계속하기</b>로 로그인해 주세요.' : '이메일과 비밀번호로 로그인해요.') + '</p>' +
      (authMember !== false && authSession.google && !authSession.password
        ? '<div class="set-row">' + authButton('addpw', '이메일 로그인 추가') + '</div>' : '') +
      (authMember === true
        ? '<label class="switch-row stats-row"><span><b>사용자 수집 통계 동의 (선택)</b><small>내 본계정 기록을 사용자 통계에 넣어요.</small></span>' +
          '<input type="checkbox" role="switch" id="statsToggle"' + (statsAgreed() === null ? ' disabled' : statsAgreed() ? ' checked' : '') + '></label>' +
          '<details class="consent-doc stats-doc"><summary>어떻게 쓰이는지 보기</summary>' + consentDetail('stats') + '</details>'
        : '') +
      '<div class="set-row">' + authButton('leave', '회원 탈퇴', ' danger') + '</div>' +
      '<p class="set-note">탈퇴하면 서버의 계정과 정보를 모두 지워요. 이 기기의 기록은 남아요.</p></div>';
  }
  // 로그아웃하면 이 기기의 기록을 지운다. 서버에 저장된 것을 확인하지 못하면 한 번 더 묻는다
  function askLogout(back){
    var done = false;
    openModal('로그아웃', '<div class="waiting-hint">로그아웃하면 <b>이 기기의 기록을 지워요.</b> 서버에 저장된 기록은 다시 로그인하면 내려받아요.</div>', {
      okLabel: '로그아웃', okDanger: true, back: function(){ if(!done && back) back(); },
      onSubmit: function(){
        var button = document.getElementById('mOk');
        button.disabled = true;
        button.textContent = '서버 확인 중…';
        savedOnServer().then(function(saved){
          if(!button.isConnected) return; // 취소했거나 기록을 고르는 창이 떴다
          done = true;
          if(saved) removeAndLogout(); else askLogoutUnsaved(back);
        });
        return false;
      }
    });
  }
  function askLogoutUnsaved(back){
    var done = false;
    openModal('서버에 저장되지 않았어요', '<div class="waiting-hint">서버에 저장됐는지 확인하지 못했어요. 지금 로그아웃하면 <b>저장되지 않은 기록은 되살릴 수 없어요.</b>' +
      '<br><br>남겨 두려면 먼저 <b>내보내기</b>를 눌러 백업하세요.</div>', {
      okLabel: '지우고 로그아웃', okDanger: true, midLabel: '내보내기', midKeeps: true, onMid: exportBackup,
      back: function(){ if(!done && back) back(); },
      onSubmit: function(){ done = true; removeAndLogout(); return false; }
    });
  }
  function removeAndLogout(){
    signOut();
    removeLocalRecords();
    saveGate({mode: ''});
    setGateCookie(false);
    try{ sessionStorage.setItem('pikminLoggedOut', '1'); }catch(e){}
    location.reload();
  }
  // 로그인 칸의 버튼이면 처리하고 true
  function loginAction(act, redraw, back){
    if(act === 'login') openLogin(back);
    else if(act === 'consent') openConsent();
    else if(act === 'addpw') openNewPassword(true, back);
    else if(act === 'logout') askLogout(back);
    else if(act === 'gate'){ closeModal(); showGate(); }
    else if(act === 'leave'){
      askConfirm('탈퇴하면 서버의 계정과 정보를 모두 지워요. 이 기기의 기록은 남아요. 되돌릴 수 없어요.', function(){
        deleteAccount().then(function(){ closeModal(); leaveToGate(); toast('탈퇴했어요.'); }, authError);
      }, {okLabel: '탈퇴'});
    }
    else return false;
    return true;
  }

  // 앱을 열 때: 로그인에서 돌아온 주소를 처리하거나, 저장된 로그인을 확인한다
  function startAuth(){
    if(!AUTH_CONFIG) return;
    refreshNotices();
    var query = new URLSearchParams(location.search);
    var hash = new URLSearchParams(location.hash.slice(1));
    var code = query.get('code'), recovery = query.get('auth') === 'recovery';
    var failed = query.get('error_description') || hash.get('error_description');
    if(code || failed || query.get('auth')){
      ['code','auth','error','error_code','error_description'].forEach(function(k){ query.delete(k); });
      var rest = query.toString();
      history.replaceState(null, '', location.pathname + (rest ? '?' + rest : ''));
    }
    if(failed){ toast('로그인하지 못했어요: ' + failed); if(!authSession) showGate(); return; }
    if(code){
      var verifier = localStorage.getItem(PKCE_KEY);
      if(!verifier){ toast('메일을 확인했어요. 로그인해 주세요.'); if(!authSession) showGate(); return; }
      authFetch('/auth/v1/token?grant_type=pkce', {body: {auth_code: code, code_verifier: verifier}}).then(function(data){
        localStorage.removeItem(PKCE_KEY);
        setSession(data);
        return checkMember(!recovery).then(function(){ if(recovery) openNewPassword(false); });
      }).catch(function(err){ authError(err); if(!authSession) showGate(); });
    } else if(authSession){
      userFetch('/auth/v1/user', {method: 'GET'}).then(keepUser)
        .then(function(){ return checkMember(false); }).catch(function(){ markSyncFail(); }); // 연결이 없으면 다음에 확인한다
    }
  }
