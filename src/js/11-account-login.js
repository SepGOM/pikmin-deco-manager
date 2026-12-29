  // ---------- 로그인 ----------
  // AUTH_CONFIG는 build.py가 채운다. 비어 있으면(유저용·관리자용) 로그인 화면이 아예 없다.
  // Supabase 인증 API를 직접 부른다(외부 라이브러리 없음). 기록 동기화는 11-sync.js.
  var AUTH_CONFIG = null;
  var AUTH_KEY = 'pikminDecoAuth_v1' + KEY_SUFFIX;
  var EXPIRED_KEY = 'pikminDecoExpired_v1' + KEY_SUFFIX; // 직접 로그아웃하지 않았는데 로그인이 풀린 표시
  var PKCE_KEY = 'pikminDecoPkce_v1' + KEY_SUFFIX; // 메일 링크는 새 탭에서 열려서 localStorage에 둔다
  var CONSENT_VERSION = '2026-12-30';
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
    var server = AUTH_CONFIG || DECO_CONFIG;
    var headers = {apikey: server.key, 'Content-Type': 'application/json'};
    if(opts.token) headers.Authorization = 'Bearer ' + opts.token;
    if(opts.prefer) headers.Prefer = opts.prefer;
    return fetch(server.url + path, {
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
    email_not_confirmed: '가입 확인을 먼저 마쳐 주세요.',
    user_already_exists: '이미 가입한 이메일이에요.',
    weak_password: '더 긴 비밀번호를 써 주세요.',
    same_password: '지금과 다른 비밀번호를 써 주세요.',
    reauthentication_needed: '로그아웃했다가 다시 로그인한 뒤에 해 주세요.',
    otp_expired: '코드가 맞지 않거나 시간이 지났어요. 가장 최근 메일의 코드를 입력해 주세요.',
    over_email_send_rate_limit: '메일을 너무 자주 보냈어요. 잠시 뒤에 다시 해 주세요.',
    over_request_rate_limit: '요청이 많아요. 잠시 뒤에 다시 해 주세요.',
    captcha_failed: '사람인지 확인하지 못했어요. 다시 해 주세요.'
  };
  function authError(err){
    toast(AUTH_ERRORS[err.code] || (err.status ? '실패했어요: ' + err.message : '서버에 연결하지 못했어요.'));
  }

  // 봇 차단(Cloudflare Turnstile). AUTH_CONFIG.captcha(사이트 키)가 있을 때만 쓴다.
  // 토큰은 한 번만 쓸 수 있어서, 요청에 넣을 때마다 새로 받는다
  var CAPTCHA_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  var CAPTCHA_WAIT = 30000;
  var captchaScript = null;
  function loadCaptcha(){
    if(!captchaScript) captchaScript = new Promise(function(resolve, reject){
      var script = document.createElement('script');
      script.src = CAPTCHA_SRC;
      script.onload = function(){ resolve(window.turnstile); };
      script.onerror = function(){ captchaScript = null; script.remove(); reject(captchaError()); };
      document.head.appendChild(script);
    });
    return captchaScript;
  }
  function captchaError(){
    var err = new Error('captcha_failed');
    err.code = 'captcha_failed';
    return err;
  }
  // 창의 #captchaBox에 위젯을 띄우고, 토큰을 하나 꺼내는 함수를 돌려준다
  var captchaWidget = null;
  function mountCaptcha(){
    var box = document.getElementById('captchaBox');
    if(!AUTH_CONFIG.captcha || !box) return function(){ return Promise.resolve(''); };
    var token = '', waiting = null, api = null, id = null;
    function give(){
      if(!waiting || !token) return;
      var done = waiting, value = token;
      waiting = null; token = '';
      clearTimeout(done.timer);
      done.resolve(value);
      api.reset(id);
    }
    function fail(){
      if(!waiting) return;
      var done = waiting;
      waiting = null;
      clearTimeout(done.timer);
      done.reject(captchaError());
    }
    function start(){
      return loadCaptcha().then(function(turnstile){
        if(!box.isConnected || id !== null) return;
        api = turnstile;
        if(captchaWidget !== null) try{ api.remove(captchaWidget); }catch(e){} // 닫힌 창의 위젯
        id = captchaWidget = api.render(box, {
          sitekey: AUTH_CONFIG.captcha, size: 'flexible', appearance: 'interaction-only', language: 'ko',
          callback: function(value){ token = value; give(); },
          'expired-callback': function(){ token = ''; },
          'error-callback': function(){ token = ''; fail(); return true; }
        });
      });
    }
    start().catch(function(){}); // 못 불러오면 요청할 때 다시 시도한다
    return function(){
      return start().then(function(){
        return new Promise(function(resolve, reject){
          if(!api || !box.isConnected) return reject(captchaError());
          fail();
          waiting = {resolve: resolve, reject: reject, timer: setTimeout(function(){ fail(); api.reset(id); }, CAPTCHA_WAIT)};
          if(token) give();
        });
      });
    };
  }
  var CAPTCHA_BOX = '<div id="captchaBox"></div>';
  function withCaptcha(body, captcha){
    if(captcha) body.gotrue_meta_security = {captcha_token: captcha};
    return body;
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
  function signInPassword(email, password, captcha){
    return authFetch('/auth/v1/token?grant_type=password', {body: withCaptcha({email: email, password: password}, captcha)})
      .then(function(data){
        setSession(data);
        authSession.password = true;
        saveSession();
        closeModal();
        return checkMember(true);
      });
  }
  function signUpPassword(email, password, captcha){
    return newChallenge().then(function(challenge){
      return authFetch('/auth/v1/signup?redirect_to=' + encodeURIComponent(returnUrl()), {
        body: withCaptcha({email: email, password: password, code_challenge: challenge, code_challenge_method: 's256'}, captcha)
      });
    });
  }
  // 메일의 코드로 가입 확인. 메일 링크와 달리 브라우저를 거치지 않아, 홈 화면 웹 앱에서도 바로 끝난다
  function verifySignup(email, code){
    return authFetch('/auth/v1/verify', {body: {type: 'email', email: email, token: code}}).then(function(data){
      setSession(data);
      authSession.password = true;
      saveSession();
      closeModal();
      return checkMember(true);
    });
  }
  // 재설정 메일의 코드로 로그인한 뒤 바로 새 비밀번호를 정한다
  function verifyRecovery(email, code, back){
    return authFetch('/auth/v1/verify', {body: {type: 'recovery', email: email, token: code}}).then(function(data){
      setSession(data);
      authSession.password = true;
      saveSession();
      closeModal();
      return checkMember(false).then(function(){ openNewPassword(false, back); });
    });
  }
  // 가입 확인 메일 다시 보내기. 새 verifier를 쓰므로 가장 최근 메일의 링크를 열어야 한다
  var RESEND_WAIT = 60; // 초. 서버도 같은 주소로는 1분에 한 번만 보낸다
  function resendSignup(email, captcha){
    return newChallenge().then(function(challenge){
      return authFetch('/auth/v1/resend?redirect_to=' + encodeURIComponent(returnUrl()), {
        body: withCaptcha({type: 'signup', email: email, code_challenge: challenge, code_challenge_method: 's256'}, captcha)
      });
    });
  }
  function sendRecovery(email, captcha){
    return newChallenge().then(function(challenge){
      return authFetch('/auth/v1/recover?redirect_to=' + encodeURIComponent(returnUrl('recovery')), {
        body: withCaptcha({email: email, code_challenge: challenge, code_challenge_method: 's256'}, captcha)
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
      if(!authMember){
        var agreed = takeAgreed();
        if(!agreed){ openConsent(); return; }
        authMember = false;
        return completeSignup(agreed.stats).catch(function(err){ authError(err); openConsent(); });
      }
      takeAgreed();
      if(announce) toast('로그인했어요.');
      syncNow();
      return rpc('touch_seen');
    });
  }

  // 가입 창에서 먼저 받은 동의. 메일 확인이나 Google을 다녀온 뒤에 그대로 기록한다.
  // 다른 사람의 로그인에 붙지 않게, 가입을 시작한 그 주소(또는 방금 누른 Google 가입)에만 쓴다
  var AGREED_KEY = 'pikminDecoAgreed_v1' + KEY_SUFFIX;
  function keepAgreed(data){
    try{ localStorage.setItem(AGREED_KEY, JSON.stringify(Object.assign({version: CONSENT_VERSION, at: Date.now()}, data))); }catch(e){}
  }
  function forgetAgreed(){ try{ localStorage.removeItem(AGREED_KEY); }catch(e){} }
  function takeAgreed(){
    var a = null;
    try{ a = JSON.parse(localStorage.getItem(AGREED_KEY) || 'null'); }catch(e){}
    forgetAgreed();
    if(!a || !authSession || a.version !== CONSENT_VERSION) return null;
    var age = Date.now() - a.at;
    var mine = a.google ? authSession.google && age < 10 * 60 * 1000
      : a.email === String(authSession.email).toLowerCase() && age < 24 * 60 * 60 * 1000;
    return mine ? a : null;
  }
  function completeSignup(stats){
    return rpc('complete_signup', {p_age_ok: true, p_version: CONSENT_VERSION, p_stats: !!stats}).then(function(){
      authMember = true;
      toast('가입을 마쳤어요.');
      guideNewMember();
      syncNow();
    });
  }

  // 가입 동의 항목. 모으는 것과 맡기는 업체는 처리방침(POLICY_DOC)과 맞아야 한다
  var CONSENT_ITEMS = [
    {id:'age', label:'만 14세 이상입니다.', need:true},
    {id:'terms', label:'이용약관 동의', need:true},
    {id:'privacy', label:'개인정보 수집·이용 동의', need:true},
    {id:'overseas', label:'개인정보 국외 이전 동의', need:true},
    {id:'stats', label:'수집 기록 통계 활용 동의', need:false}
  ];
  // 눌러서 펼쳐 보는 내용. 없는 항목은 ''
  var PRIVACY = [
    '<b>수집 항목</b><br>이메일 주소, 암호화된 비밀번호, 약관 동의 내역, 접속 일시, 접속 IP 주소, 기기·브라우저 정보, 데코 수집 기록, 게임 계정 닉네임(입력한 경우) 및 Google 계정으로 가입한 경우 이름과 프로필 사진',
    '<b>수집 및 이용 목적</b><br>회원가입 및 본인 인증, 계정 관리, 서비스 제공 및 수집 기록 저장, 서비스 운영 및 부정 이용 방지',
    '<b>보유 및 이용 기간</b><br>회원 탈퇴 시까지 보유하며, 탈퇴 시 지체 없이 파기합니다.',
    '<b>동의 거부 권리 및 불이익</b><br>개인정보 수집·이용에 대한 동의를 거부할 수 있습니다. 다만, 동의하지 않을 경우 회원가입이 제한되며 비회원으로 서비스를 이용할 수 있습니다.'
  ];
  function bullets(list){ return '<ul>' + list.map(function(x){ return '<li>' + x + '</li>'; }).join('') + '</ul>'; }
  function overseasHtml(){
    function rows(list){ return bullets(list.map(function(x){ return '<b>' + x[0] + '</b> — ' + x[1]; })); }
    return '<p>서비스 제공을 위해 다음과 같이 개인정보의 처리 및 보관 업무를 외부 전문업체에 위탁합니다.</p>' +
      '<h6>1. Supabase Inc.</h6>' + rows([
        ['이전 목적', '회원 인증, 계정 관리 및 데이터 저장'],
        ['이전 항목', '이메일 주소, 암호화된 비밀번호, 이름 및 프로필 사진(Google 가입 시), 약관 동의 내역, 접속 일시, 접속 IP 주소, 기기·브라우저 정보, 데코 수집 기록, 게임 계정 닉네임(입력한 경우)'],
        ['사업자 소재지', '미국'],
        ['데이터 저장 지역', '대한민국(서울)'],
        ['보유 및 이용 기간', '회원 탈퇴 시까지']]) +
      '<h6>2. Resend</h6>' + rows([
        ['이전 목적', '회원가입 인증 및 비밀번호 재설정 이메일 발송'],
        ['이전 항목', '이메일 주소 및 이메일 내용'],
        ['이전 국가', '미국 및 일본'],
        ['보유 및 이용 기간', '발송일로부터 30일']]) +
      '<h6>3. Cloudflare, Inc.</h6>' + rows([
        ['이전 목적', '회원가입·로그인 시 봇 차단'],
        ['이전 항목', '접속 IP 주소, 기기·브라우저 정보'],
        ['이전 국가', '미국'],
        ['보유 및 이용 기간', '업체 정책에 따름']]) +
      '<h6>이전 시점 및 방법</h6><p>회원가입, 로그인, 데이터 저장 및 인증 이메일 발송 시 암호화된 네트워크를 통해 전송됩니다.</p>' +
      '<h6>동의 거부 권리 및 불이익</h6><p>개인정보 국외 이전에 대한 동의를 거부할 수 있습니다. 다만, 동의하지 않을 경우 회원가입이 제한되며 비회원으로 서비스를 이용할 수 있습니다.</p>';
  }
  var STATS_AGREE = '본계정의 데코 수집 기록을 서비스 통계 산출에 활용하는 데 동의합니다.';
  var STATS = [
    '<b>활용 대상</b><br>본계정의 데코 수집 기록만 활용하며, 부계정 기록, 닉네임 및 이메일은 통계 산출에서 제외합니다.',
    '<b>통계 산출 항목</b><br>동의한 이용자의 기록을 바탕으로 데코별 보유율, 희귀 데코 획득률, 평균 미수집 종류 수 등을 매일 1회 산출합니다.',
    '<b>활용 목적</b><br>서비스 개선 및 데코 수집 관련 정보 제공을 위한 참고 자료로 활용합니다. 이용자별 수집 내역은 공개하거나 판매하지 않습니다.',
    '<b>동의 철회</b><br>언제든지 설정에서 동의를 철회할 수 있으며, 철회 이후 다음 통계 산출 시부터 해당 기록이 제외됩니다. 이미 산출된 통계 결과는 유지됩니다.',
    '<b>동의 거부에 따른 불이익</b><br>동의하지 않더라도 서비스의 모든 기능을 제한 없이 이용할 수 있습니다.'
  ];
  function consentDetail(id){
    if(id === 'terms') return termsHtml();
    var inner = id === 'privacy' ? bullets(PRIVACY) : id === 'overseas' ? overseasHtml()
      : id === 'stats' ? '<p>' + STATS_AGREE + '</p>' + bullets(STATS) : '';
    if(!inner) return '';
    // 처리방침 요약 아래에 전문을 접어 둔다
    return '<div class="terms consent-text">' + inner + '</div>' +
      (id === 'privacy' ? '<details class="policy-full"><summary>개인정보 처리방침 전문 보기</summary>' + docHtml(POLICY_DOC) + '</details>' : '');
  }
  // signup: 가입 정보를 입력하기 전에 받을 때. {back, agreed, onAgree(stats)}
  // 없으면 이미 로그인했는데 동의 기록이 없는 사람(로그인 창의 Google로 처음 온 경우 등)에게 받는다
  function openConsent(signup){
    var body = '<div class="consent"><label class="customToggleRow consent-all"><input type="checkbox" id="consentAll">' +
      '<span>전체 동의 (선택 항목 포함)</span></label>' + CONSENT_ITEMS.map(function(c){
      var detail = consentDetail(c.id);
      var text = '<span><b class="tag ' + (c.need ? 'need' : 'opt') + '">[' + (c.need ? '필수' : '선택') + ']</b>' + c.label + '</span>';
      // 네모는 체크, 글은 펼쳐 보기
      return '<div class="consent-row"><input type="checkbox" data-consent="' + c.id + '" aria-label="' + c.label + '">' +
        (detail ? '<details class="consent-doc"><summary>' + text + '</summary>' + detail + '</details>'
          : '<div class="consent-doc plain">' + text + '</div>') + '</div>';
    }).join('') + '<p class="consent-foot">선택 항목에 동의하지 않아도 회원가입 및 서비스 이용이 가능합니다.</p></div>';
    function checked(id){ return document.querySelector('[data-consent="' + id + '"]').checked; }
    openModal('가입 동의', body, {
      locked: !signup, okLabel: signup ? '동의하고 계속' : '동의하고 가입하기', cancelLabel: signup ? '뒤로' : '취소',
      back: signup && signup.back,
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
        // 가입 정보 창에서 돌아오면 전에 고른 대로 둔다
        if(signup && signup.agreed){
          each.forEach(function(c){ c.checked = c.getAttribute('data-consent') !== 'stats' || signup.agreed.stats; });
          all.checked = signup.agreed.stats;
        }
      },
      onCancel: function(){
        if(signup) return; // 아직 계정이 없으니 창만 닫는다
        deleteAccount().then(function(){ leaveToGate(); toast('가입을 취소하고 계정을 지웠어요.'); }, authError);
      },
      onSubmit: function(){
        if(CONSENT_ITEMS.some(function(c){ return c.need && !checked(c.id); })){
          toast('필수 항목에 모두 동의해야 가입할 수 있어요.');
          return false;
        }
        var ok = document.getElementById('mOk'), stats = checked('stats');
        if(signup){ signup.onAgree(stats); return false; }
        ok.disabled = true;
        completeSignup(stats).then(closeModal, function(err){ ok.disabled = false; authError(err); });
        return false;
      }
    });
  }

  function validLogin(email, password){
    if(!/^\S+@\S+\.\S+$/.test(email)){ toast('이메일 주소를 확인해 주세요.'); return false; }
    if(password !== null && password.length < PW_MIN){ toast('비밀번호는 ' + PW_MIN + '자 이상이에요.'); return false; }
    return true;
  }
  var GOOGLE_BUTTON = '<button type="button" class="set-btn" data-login="google">Google로 계속하기</button><div class="login-or">또는 이메일</div>';
  function loginField(type, id, label, autocomplete){
    return '<input type="' + type + '" id="' + id + '" autocomplete="' + autocomplete + '" placeholder="' + label + '" aria-label="' + label + '">';
  }
  function fieldValue(id){ return document.getElementById(id).value; }
  // email: 가입 창에서 돌아올 때 적어 둔 주소
  function openLogin(back, email){
    var gate = loadGate();
    var body = '<div class="login-box">' + GOOGLE_BUTTON +
      loginField('email', 'loginEmail', '이메일', 'email') +
      loginField('password', 'loginPw', '비밀번호', 'current-password') +
      '<label class="switch-row"><span><b>자동 로그인</b><small>30일 넘게 쓰지 않으면 다시 로그인해요.</small></span>' +
        '<input type="checkbox" role="switch" id="loginAuto"' + (!gate || gate.auto ? ' checked' : '') + '></label>' +
      '<button type="button" class="login-link" data-login="forgot">비밀번호를 잊었어요</button>' +
      CAPTCHA_BOX +
      '<button type="button" class="set-btn" data-login="signup">회원가입</button></div>';
    var captcha = null;
    openModal('로그인', body, {
      okLabel: '로그인', cancelLabel: '닫기', back: back,
      onSubmit: function(){
        var email = fieldValue('loginEmail').trim(), pw = fieldValue('loginPw');
        if(!validLogin(email, pw)) return false;
        var ok = document.getElementById('mOk');
        ok.disabled = true;
        captcha().then(function(token){ return signInPassword(email, pw, token); }).catch(function(err){
          ok.disabled = false;
          authError(err);
          if(err.code === 'email_not_confirmed') openSignupSent(back, email, true); // 코드를 넣을 곳을 다시 연다
        });
        return false;
      },
      afterOpen: function(){
        captcha = mountCaptcha();
        if(email) document.getElementById('loginEmail').value = email;
        // 구글은 다른 페이지로 다녀오므로 바꾸는 즉시 저장한다
        document.getElementById('loginAuto').addEventListener('change', function(){ saveGate({auto: this.checked}); });
        document.querySelector('.login-box').addEventListener('click', function(e){
          var el = e.target.closest('[data-login]');
          if(!el) return;
          var act = el.getAttribute('data-login'), typed = fieldValue('loginEmail').trim();
          if(act === 'google'){ forgetAgreed(); signInGoogle(); return; }
          if(act === 'signup'){ startSignup(back, typed); return; }
          if(!validLogin(typed, null)) return;
          el.disabled = true;
          captcha().then(function(token){ return sendRecovery(typed, token); }).then(function(){
            openRecoverySent(back, typed);
          }, function(err){ el.disabled = false; authError(err); });
        });
      }
    });
  }
  // 가입: 동의를 먼저 받고, 그다음에 가입 정보를 정한다
  function startSignup(back, email, agreed){
    openConsent({back: function(){ openLogin(back, email); }, agreed: agreed,
      onAgree: function(stats){ openSignup(back, email, {stats: stats}); }});
  }
  function openSignup(back, email, agreed){
    var sent = false, captcha = null;
    openModal('회원가입', '<div class="login-box">' + GOOGLE_BUTTON +
      loginField('email', 'signEmail', '이메일', 'email') +
      loginField('password', 'signPw', '비밀번호 (' + PW_MIN + '자 이상)', 'new-password') +
      loginField('password', 'signPw2', '비밀번호 확인', 'new-password') +
      '<p class="set-note" id="signMatch" aria-live="polite"></p>' + CAPTCHA_BOX + '</div>', {
      okLabel: '가입하기', cancelLabel: '뒤로',
      back: function(){ if(!sent) startSignup(back, email, agreed); },
      onSubmit: function(){
        var address = fieldValue('signEmail').trim(), pw = fieldValue('signPw');
        if(!validLogin(address, pw)) return false;
        if(pw !== fieldValue('signPw2')){ toast('두 비밀번호가 달라요.'); return false; }
        var ok = document.getElementById('mOk');
        ok.disabled = true;
        captcha().then(function(token){ return signUpPassword(address, pw, token); }).then(function(){
          keepAgreed({email: address.toLowerCase(), stats: agreed.stats});
          if(!ok.isConnected) return; // 그사이 창을 닫았다
          sent = true;
          openSignupSent(back, address);
        }, function(err){ ok.disabled = false; authError(err); });
        return false;
      },
      afterOpen: function(){
        captcha = mountCaptcha();
        if(email) document.getElementById('signEmail').value = email;
        document.getElementById('signEmail').addEventListener('input', function(){ email = this.value.trim(); });
        document.querySelector('[data-login="google"]').addEventListener('click', function(){
          keepAgreed({google: true, stats: agreed.stats});
          signInGoogle();
        });
        ['signPw', 'signPw2'].forEach(function(id){
          document.getElementById(id).addEventListener('input', function(){
            var again = fieldValue('signPw2');
            document.getElementById('signMatch').textContent = !again ? '' : again === fieldValue('signPw') ? '비밀번호가 일치해요.' : '비밀번호가 달라요.';
          });
        });
      }
    });
  }
  var CODE_LENGTH = 6; // Supabase의 Email OTP Length와 같아야 한다
  // 칸 모양은 그림이고 실제 입력칸은 그 위의 하나다. 그래야 메일의 코드 자동 완성과 붙여넣기가 한 번에 들어온다
  function codeField(id){
    return '<div class="code-box"><input type="text" id="' + id + '" inputmode="numeric" autocomplete="one-time-code" aria-label="메일의 ' + CODE_LENGTH + '자리 코드">' +
      new Array(CODE_LENGTH + 1).join('<span aria-hidden="true"></span>') + '</div>';
  }
  function bindCodeField(id){
    var input = document.getElementById(id), cells = input.parentNode.querySelectorAll('span');
    function paint(){
      var digits = input.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
      if(input.value !== digits) input.value = digits;
      var focused = document.activeElement === input;
      cells.forEach(function(cell, i){
        cell.textContent = digits.charAt(i);
        cell.classList.toggle('on', focused && i === Math.min(digits.length, CODE_LENGTH - 1));
      });
    }
    // 가운데를 눌러도 늘 끝에서 이어 쓰고 지운다
    function toEnd(){ setTimeout(function(){ input.setSelectionRange(input.value.length, input.value.length); }, 0); }
    ['input', 'focus', 'blur'].forEach(function(type){ input.addEventListener(type, paint); });
    input.addEventListener('focus', toEnd);
    input.addEventListener('click', toEnd);
    input.focus();
    paint();
  }
  // 가입 확인과 비밀번호 재설정이 함께 쓰는 코드 입력 창. o: {email, back, text, okLabel, verify(code), resend(captcha)}
  function openCodeSent(o){
    openModal('메일을 확인해 주세요', '<div class="waiting-hint">' + o.text + '</div>' +
      '<div class="login-box">' + codeField('mailCode') +
      '<button type="button" class="set-btn" id="mailResend"></button>' + CAPTCHA_BOX + '</div>', {
      okLabel: o.okLabel, cancelLabel: '닫기', back: o.back,
      onSubmit: function(){
        var code = fieldValue('mailCode');
        if(code.length !== CODE_LENGTH){ toast('메일에 적힌 ' + CODE_LENGTH + '자리 코드를 입력해 주세요.'); return false; }
        var ok = document.getElementById('mOk');
        ok.disabled = true;
        o.verify(code).catch(function(err){ ok.disabled = false; authError(err); });
        return false;
      },
      afterOpen: function(){
        bindCodeField('mailCode');
        var button = document.getElementById('mailResend'), timer = null, captcha = mountCaptcha();
        function wait(){
          var left = RESEND_WAIT;
          clearInterval(timer);
          function tick(){
            if(!button.isConnected){ clearInterval(timer); return; }
            button.disabled = left > 0;
            button.textContent = '메일 다시 보내기' + (left > 0 ? ' (' + left + '초)' : '');
            if(left-- <= 0) clearInterval(timer);
          }
          tick();
          timer = setInterval(tick, 1000);
        }
        button.addEventListener('click', function(){
          button.disabled = true;
          captcha().then(function(token){ return o.resend(token); }).then(function(){
            wait();
            toast('다시 보냈어요. 가장 최근 메일의 코드를 입력해 주세요.');
          }, function(err){ button.disabled = false; authError(err); });
        });
        wait();
      }
    });
  }
  function openSignupSent(back, email, again){
    openCodeSent({email: email, back: back, okLabel: '가입 완료',
      text: '<b>' + esc(email) + '</b>' +
        (again ? '의 가입 확인이 남아 있어요. 받은 메일의 코드를 입력해 주세요.' : '로 확인 메일을 보냈어요. 메일에 적힌 코드를 아래에 입력하면 가입이 끝나요.') +
        '<br><br>오지 않으면 스팸함을 확인해 주세요. 이미 가입한 이메일이면 메일이 오지 않아요.',
      verify: function(code){ return verifySignup(email, code); },
      resend: function(token){ return resendSignup(email, token); }});
  }
  function openRecoverySent(back, email){
    openCodeSent({email: email, back: back, okLabel: '다음',
      text: '<b>' + esc(email) + '</b>로 가입했다면 코드가 담긴 메일이 가요. 코드를 입력하면 새 비밀번호를 정할 수 있어요.' +
        '<br><br>오지 않으면 스팸함을 확인해 주세요.',
      verify: function(code){ return verifyRecovery(email, code, back); },
      resend: function(token){ return sendRecovery(email, token); }});
  }
  // 비밀번호 재설정(코드나 메일 링크)과 구글 계정의 이메일 로그인 추가가 함께 쓴다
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

  // 설정의 '개발자' 칸. 운영자에게만 보인다. 화면 주소는 build.py가 채우고, 비어 있으면(그 화면을 올리지 않은 배포)
  // 버튼이 없다. 운영자인지는 서버만 안다. 버튼은 길 안내일 뿐이고, 각 화면이 부르는 함수가 다시 확인해야 한다
  var OPS_URL = '';   // 사용자 통계
  var DECO_URL = '';  // 데코 관리
  var opsAdminUid = ''; // 서버가 운영자라고 답한 계정
  function isOpsAdmin(){ return !!(authSession && opsAdminUid === authSession.uid); }
  function devSectionHtml(){
    if(!AUTH_CONFIG || !(OPS_URL || DECO_URL) || !authSession) return '';
    var deco = DECO_URL ? authButton('deco', '데코 관리')
      : APP_MODE === 'beta' ? '<button type="button" class="set-btn" disabled>데코 관리 (준비 중)</button>' : '';
    return '<div class="set-sec" id="devSec"' + (isOpsAdmin() ? '' : ' hidden') + '><h4>개발자</h4><div class="set-row">' +
      deco + (OPS_URL ? authButton('ops', '사용자 통계') : '') + '</div></div>';
  }
  // 설정을 열 때마다 묻는다. 창을 다시 그리지 않고 칸만 보이거나 숨긴다(닉네임 입력이 끊기지 않게)
  function checkOpsAdmin(){
    if(!AUTH_CONFIG || !(OPS_URL || DECO_URL) || !authSession || !authSession.google) return;
    var uid = authSession.uid;
    rpc('is_admin').then(function(yes){
      opsAdminUid = yes === true ? uid : '';
      var sec = document.getElementById('devSec');
      if(sec) sec.hidden = !isOpsAdmin();
    }).catch(function(){}); // 함수가 없거나 연결이 없으면 숨긴 채로 둔다
  }
  // 운영자용 화면은 저장된 로그인을 읽기만 하므로, 토큰을 새로 받은 뒤에 연다
  function openDevPage(url){
    if(authSession) authSession.expiresAt = 0; // 새 토큰으로 열어야 그 화면에서 오래 쓸 수 있다
    authToken().then(function(){ location.href = url; }, authError);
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
      toast(when + (agreed ? '에 통계 활용에 동의했어요.' : '에 통계 활용 동의를 철회했어요.'));
    }, function(err){
      showStatsConsent();
      if(err.message === 'too_many_changes') toast('오늘은 더 바꿀 수 없어요. 내일 다시 해 주세요.');
      else authError(err);
    });
  }
  function toggleStatsInfo(button){
    var doc = button.parentNode.nextElementSibling;
    doc.hidden = !doc.hidden;
    button.setAttribute('aria-expanded', String(!doc.hidden));
  }
  function manageSectionHtml(){
    if(!AUTH_CONFIG || !authSession) return '';
    return '<div class="set-sec"><h4>계정 관리</h4>' +
      '<div class="login-id">' + (authSession.google ? '<span class="login-via">Google</span>' : '') +
        (authSession.password ? '<span class="login-via">이메일</span>' : '') + '<b>' + esc(authSession.email) + '</b></div>' +
      (authMember !== false && authSession.google && !authSession.password
        ? '<div class="set-row">' + authButton('addpw', '이메일 로그인 추가') + '</div>' : '') +
      (authMember === true
        ? '<div class="switch-row stats-row"><button type="button" class="stats-more" data-act="statsInfo" aria-expanded="false">' +
            '수집 기록 통계 활용 동의 (선택)<i aria-hidden="true"></i></button>' +
          '<input type="checkbox" role="switch" id="statsToggle" aria-label="수집 기록 통계 활용 동의"' +
            (statsAgreed() === null ? ' disabled' : statsAgreed() ? ' checked' : '') + '></div>' +
          '<div class="consent-doc stats-doc" hidden><ul class="terms">' + STATS.map(function(x){ return '<li>' + x + '</li>'; }).join('') + '</ul></div>'
        : '') +
      '<div class="set-row">' + authButton('leave', '회원 탈퇴', ' danger') + '</div></div>';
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
  // 탈퇴하면 서버의 계정과 함께 이 기기의 기록도 지운다
  function askLeave(back){
    var done = false;
    openModal('회원 탈퇴', '<div class="waiting-hint">탈퇴하면 <b>서버의 계정과 정보, 이 기기의 기록</b>을 모두 지워요. <b>되돌릴 수 없어요.</b>' +
      '<br><br>남겨 두려면 먼저 <b>내보내기</b>를 눌러 백업하세요.</div>', {
      okLabel: '탈퇴', okDanger: true, midLabel: '내보내기', midKeeps: true, onMid: exportBackup,
      back: function(){ if(!done && back) back(); },
      onSubmit: function(){
        var button = document.getElementById('mOk');
        button.disabled = true;
        deleteAccount().then(function(){
          done = true;
          removeLocalRecords();
          saveGate({mode: ''});
          
          try{ sessionStorage.setItem('pikminAccountDeleted', '1'); }catch(e){}
          location.reload();
        }, function(err){ button.disabled = false; authError(err); });
        return false;
      }
    });
  }
  function removeAndLogout(){
    signOut();
    removeLocalRecords();
    saveGate({mode: ''});
    
    try{ sessionStorage.setItem('pikminLoggedOut', '1'); }catch(e){}
    location.reload();
  }
  // 로그인 칸의 버튼이면 처리하고 true
  function loginAction(act, redraw, back){
    if(act === 'login') openLogin(back);
    else if(act === 'consent') openConsent();
    else if(act === 'addpw') openNewPassword(true, back);
    else if(act === 'ops') openDevPage(OPS_URL);
    else if(act === 'deco') openDevPage(DECO_URL);
    else if(act === 'logout') askLogout(back);
    else if(act === 'gate'){ closeModal(); showGate(); }
    else if(act === 'leave'){
      askLeave(back);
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
