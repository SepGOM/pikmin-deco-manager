  // ---------- 설정 ----------
  function switchAccount(id){
    accounts.current = id;
    saveAccounts();
    location.reload();
  }
  function addAccount(){
    var id = 2;
    while(accounts.list.some(function(a){ return a.id === id; })) id++;
    accounts.list.push({id:id, name:''});
    saveAccounts();
  }
  function removeAccount(id, after){
    var a = accounts.list.find(function(x){ return x.id === id; });
    if(!a || id === 1) return;
    askConfirm('"' + accountName(a) + '" 계정과 그 기록을 삭제할까요? 되돌릴 수 없어요.', function(){
      ['pikminDecoState_v2','pikminDecoWait_v1','pikminDecoBeforeFix'].forEach(function(k){
        try{ localStorage.removeItem(k + accountSuffix(id)); }catch(e){}
      });
      accounts.list.splice(accounts.list.indexOf(a), 1);
      if(accounts.list.length < 2) accounts.multi = false;
      if(accounts.current === id){ switchAccount(1); return; }
      saveAccounts();
      if(after) after();
    }, {okLabel: '삭제'});
  }
  function syncAccountUi(){
    document.getElementById('accountBtn').hidden = !accounts.multi || accounts.list.length < 2;
    updateAccountLine();
  }
  function openAccountPicker(){
    var body = '<div class="acc-pick">' + accounts.list.map(function(a){
      var on = a.id === accounts.current;
      return '<button type="button" class="set-btn' + (on ? ' on' : '') + '" data-acc="' + a.id + '"><span>' + esc(accountName(a)) +
        '</span><small>' + (on ? '사용 중' : '전환') + '</small></button>';
    }).join('') + '</div>';
    openModal('계정 전환', body, {okLabel: '닫기', onSubmit: function(){}, afterOpen: function(){
      document.getElementById('mCancel').style.display = 'none';
      document.querySelector('#modalBody .acc-pick').addEventListener('click', function(e){
        var btn = e.target.closest('[data-acc]');
        if(!btn) return;
        var id = Number(btn.getAttribute('data-acc'));
        if(id === accounts.current) closeModal(); else switchAccount(id);
      });
    }});
  }
  // 이 앱의 안내문. 내용은 상단 설명·도움말에 이미 적은 사실만 모았다
  var TERMS = [
    '데코 도감은 비공식 팬 도구이며, Nintendo 및 Scopely와 관련이 없습니다. Pikmin 관련 명칭과 캐릭터의 권리는 각 권리자에게 있습니다.',
    '입력한 기록은 사용 중인 기기의 브라우저(또는 앱) 안에만 저장되며, 서버로 전송되지 않습니다.',
    '방문 횟수를 파악하기 위해 쿠키 없는 익명 방문 통계(Cloudflare Web Analytics)를 사용합니다. 개인을 식별하는 정보는 수집하지 않으며, 입력한 기록은 통계에 포함되지 않습니다.',
    '브라우저 데이터를 지우거나 기기를 바꾸면 기록이 사라질 수 있습니다. <b>내보내기</b>로 백업해 주세요.',
    '데코 구성과 희귀 레벨 등의 계산은 게임과 다를 수 있습니다.',
    SUPPORT_EMAIL ? '<b>의견 보내기</b>에서 고른 방식에 따라 Google 설문 페이지나 메일 앱이 열립니다.'
      : '<b>의견 보내기</b>를 누르면 Google 설문 페이지가 열립니다.'
  ];
  // 메일 주소가 있으면 의견 보내기에서 방식을 고른다. 메일 앱이 없는 기기를 위해 주소를 보여 주고 복사도 되게 한다
  function openFeedback(back){
    function way(url, icon, name, desc, attrs){
      return '<a class="fb-way" href="' + esc(url) + '"' + (attrs || '') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icon +
        '"/></svg><span><b>' + name + '</b><small>' + desc + '</small></span></a>';
    }
    var body = '<div class="fb-list">' +
      (FEEDBACK_URL ? way(FEEDBACK_URL, 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', '오류 신고 및 제안', '서비스 이용 중 발견한 오류나 개선 의견을 보내 주세요.',
        ' target="_blank" rel="noopener noreferrer"') : '') +
      '<div class="fb-mail">' + way('mailto:' + SUPPORT_EMAIL, 'M3 6h18v12H3zM3 7l9 7 9-7', '이메일 문의', esc(SUPPORT_EMAIL)) +
      '<button type="button" class="set-btn" id="fbCopy">주소 복사</button></div></div>' +
      '<p class="set-note">답변이 필요하거나 스크린샷을 첨부할 경우 이메일로 문의해 주세요.</p>';
    openModal('의견 보내기', body, {
      okLabel: '닫기', onSubmit: function(){}, x: true, back: back,
      afterOpen: function(){
        document.getElementById('mCancel').style.display = 'none';
        // 링크가 열린 뒤에 창을 닫는다
        document.querySelector('.fb-list').addEventListener('click', function(e){
          if(e.target.closest('.fb-way')) setTimeout(closeModal, 0);
        });
        document.getElementById('fbCopy').addEventListener('click', function(){
          function fail(){ toast('복사하지 못했어요. ' + SUPPORT_EMAIL + '로 보내 주세요.'); }
          if(!navigator.clipboard){ fail(); return; }
          navigator.clipboard.writeText(SUPPORT_EMAIL).then(function(){ toast('메일 주소를 복사했어요.'); }, fail);
        });
      }
    });
  }
  function openTerms(back){
    openModal('이용 약관', '<ul class="terms">' + TERMS.map(function(t){ return '<li>' + t + '</li>'; }).join('') + '</ul>', {
      okLabel: '닫기', onSubmit: function(){}, x: true, back: back,
      afterOpen: function(){ document.getElementById('mCancel').style.display = 'none'; }
    });
  }
  function settingsHtml(){
    function btn(act, text, extra){ return '<button type="button" class="set-btn" data-act="' + act + '"' + (extra || '') + '>' + text + '</button>'; }
    function nameRow(a){
      var on = a.id === accounts.current;
      return '<div class="set-row"><input type="text" maxlength="12" class="accName" data-acc="' + a.id + '" value="' + esc(a.name) +
        '" placeholder="' + (accounts.multi ? accountDefaultName(a.id) : '닉네임 (선택)') + '" aria-label="' + accountDefaultName(a.id) + ' 닉네임">' +
        btn('saveName', '저장') +
        (accounts.multi ? btn('switch', on ? '사용 중' : '전환', ' data-acc="' + a.id + '"' + (on ? ' disabled' : '')) +
          (a.id === 1 ? '' : btn('remove', '삭제', ' data-acc="' + a.id + '"')) : '') + '</div>';
    }
    var shown = accounts.multi ? accounts.list : [accounts.list[0]];
    var themes = [['light','라이트'], ['dark','다크'], ['auto','자동']];
    return '<div class="set-sec"><h4>계정</h4>' + shown.map(nameRow).join('') +
        (accounts.multi ? '<div class="set-row">' + btn('add', '+ 부계정 추가') + '</div>' : '') +
        '<label class="customToggleRow"><input type="checkbox" class="multiToggle"' + (accounts.multi ? ' checked' : '') + '> 부계정 사용</label>' +
        '<p class="set-note">계정마다 기록을 따로 관리해요. 내보내기에는 모든 계정이 함께 담겨요. 끄면 본계정만 보이고, 부계정 기록은 남아 있어요.</p></div>' +
      '<div class="set-sec"><h4>화면 모드</h4><div class="set-row">' + themes.map(function(t){
        return '<button type="button" class="set-btn' + (themeMode === t[0] ? ' on' : '') + '" data-act="theme" data-mode="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="set-sec"><h4>초기 설정<button type="button" class="set-q" data-act="guide" aria-label="초기 설정 안내" title="초기 설정 안내">?</button></h4><div class="set-row">' + btn('setup', setupMode ? '초기 설정 끝내기' : '초기 설정 시작') + '</div></div>' +
      '<div class="set-sec"><h4>도움말</h4><div class="set-row">' + btn('intro', '사용 방법') + btn('help', '도움말') + '</div></div>' +
      '<div class="set-sec"><h4>알림</h4>' +
        '<label class="customToggleRow"><input type="checkbox" class="noticeOff"' + (isNoticeOff() ? ' checked' : '') + '> 업데이트 소식 보지 않기</label>' +
        '<label class="customToggleRow"><input type="checkbox" class="guideOff"' + (isGuideOff() ? ' checked' : '') + '> 초기 설정 안내 보지 않기</label></div>' +
      '<div class="set-sec"><h4>정보</h4><p class="set-note">버전 ' + esc(APP_VERSION) + '</p><div class="set-row">' +
        btn('log', '업데이트 기록') + btn('terms', '이용 약관') +
        (SUPPORT_EMAIL ? '<button type="button" class="set-btn" data-act="feedback">의견 보내기</button>'
          : FEEDBACK_URL ? '<a class="set-btn" href="' + esc(FEEDBACK_URL) + '" target="_blank" rel="noopener noreferrer">의견 보내기</a>' : '') + '</div></div>' +
      '<div class="set-sec"><h4>전체 초기화</h4><div class="set-row">' + btn('wipe', '모두 지우고 처음부터').replace('set-btn', 'set-btn danger') + '</div>' +
        '<p class="set-note">모든 계정의 기록과 설정을 지워요. 지금 계정의 기록만 지우려면 아래쪽의 <b>초기화</b>를 쓰세요.</p></div>';
  }
  // 이 앱이 저장한 것을 모두 지우고 새로 연다. 관리자·베타의 데코 구성(편집한 내용)은 남긴다
  function wipeAll(){
    var own = new RegExp('^pikminDeco[A-Za-z]+(_v\\d+)?' + KEY_SUFFIX + '(_acc\\d+)?$');
    try{
      Object.keys(localStorage).forEach(function(k){
        if(own.test(k) && !(k === CATALOG_KEY && !IS_USER)) localStorage.removeItem(k);
      });
      // 베타·관리자는 비어 있으면 같은 브라우저의 원본 기록을 복사해 오므로 빈 값을 남긴다
      if(KEY_SUFFIX) ['pikminDecoState_v2','pikminDecoWait_v1','pikminDecoDashView_v1'].forEach(function(k){
        localStorage.setItem(k + KEY_SUFFIX, '{}');
      });
      if(KEY_SUFFIX) localStorage.setItem('pikminDecoFold_v1' + KEY_SUFFIX, '0');
    }catch(e){}
    location.reload();
  }
  function openWipe(back){
    openModal('전체 초기화', '<div class="waiting-hint"><b>모든 계정의 기록, 닉네임, 설정</b>을 지우고 처음 상태로 되돌려요. ' +
      '<b>되돌리기로도 되살릴 수 없어요.</b><br><br>남겨 두고 싶다면 먼저 <b>내보내기</b>를 눌러 백업하세요.</div>', {
      okLabel: '모두 지우기', midLabel: '내보내기', midKeeps: true, onMid: exportBackup, back: back,
      onSubmit: function(){
        askConfirm('정말 모두 지울까요? 되돌릴 수 없어요.', wipeAll, {okLabel: '모두 지우기'});
        return false;
      }
    });
  }
  // top: 하위 창에서 돌아올 때 보던 위치
  function openSettings(top){
    openModal('설정', '<div id="settingsBox">' + settingsHtml() + '</div>', {okLabel: '닫기', onSubmit: function(){}, x: true, afterOpen: function(){
      document.getElementById('mCancel').style.display = 'none';
      var modal = document.querySelector('#ovl .modal');
      if(top) modal.scrollTop = top;
      var box = document.getElementById('settingsBox');
      function redraw(){ box.innerHTML = settingsHtml(); syncAccountUi(); }
      // 닉네임은 입력하는 대로 저장되고, 저장 버튼과 Enter는 저장됐다고 알려 준다(Enter로 창이 닫히지 않게 한다)
      function saved(row){
        var btn = row.querySelector('[data-act="saveName"]');
        row.querySelector('.accName').blur();
        btn.textContent = '저장됨';
        btn.classList.add('on');
      }
      box.addEventListener('keydown', function(e){
        if(e.key !== 'Enter' || !e.target.classList.contains('accName')) return;
        e.stopPropagation();
        if(e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        saved(e.target.closest('.set-row'));
      });
      box.addEventListener('input', function(e){
        if(!e.target.classList.contains('accName')) return;
        var id = Number(e.target.getAttribute('data-acc'));
        accounts.list.find(function(a){ return a.id === id; }).name = e.target.value.trim();
        saveAccounts();
        updateAccountLine();
        var btn = e.target.closest('.set-row').querySelector('[data-act="saveName"]');
        btn.textContent = '저장';
        btn.classList.remove('on');
      });
      box.addEventListener('change', function(e){
        if(e.target.classList.contains('guideOff')) setGuideOff(e.target.checked);
        if(!e.target.classList.contains('multiToggle')) return;
        accounts.multi = e.target.checked;
        if(accounts.multi && accounts.list.length < 2) addAccount();
        if(!accounts.multi && accounts.current !== 1){ switchAccount(1); return; }
        saveAccounts();
        redraw();
      });
      box.addEventListener('click', function(e){
        var el = e.target.closest('button[data-act]');
        if(!el) return;
        var act = el.getAttribute('data-act'), id = Number(el.getAttribute('data-acc'));
        var at = modal.scrollTop;
        function again(){ openSettings(at); }
        if(act === 'saveName') saved(el.closest('.set-row'));
        else if(act === 'wipe') openWipe(again);
        else if(act === 'switch') switchAccount(id);
        else if(act === 'add'){ addAccount(); redraw(); }
        else if(act === 'remove'){ removeAccount(id, redraw); }
        else if(act === 'theme'){ setTheme(el.getAttribute('data-mode')); redraw(); }
        else if(act === 'setup'){ closeModal(); if(setupMode) setSetupMode(false); else startSetup('start', at); }
        else if(act === 'guide'){ openSetupGuide('view', at); }
        else if(act === 'help'){ closeModal(); setHelp(true); helpBack = again; }
        else if(act === 'log'){ closeModal(); setHelp(true); showLog(true); helpBack = again; }
        else if(act === 'terms'){ openTerms(again); }
        else if(act === 'intro'){ openIntro(again, true); }
        else if(act === 'feedback'){ openFeedback(again); }
      });
    }});
  }
  document.getElementById('settingsBtn').addEventListener('click', function(){ this.blur(); openSettings(); });
  document.getElementById('accountBtn').addEventListener('click', function(){ this.blur(); openAccountPicker(); });
  document.getElementById('accountBtn').hidden = !accounts.multi || accounts.list.length < 2;

