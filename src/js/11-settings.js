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
    askConfirm('"' + accountName(a) + '" 계정과 그 기록을 삭제할까요?' +
      (AUTH_CONFIG && authSession ? ' 서버에 저장된 이 계정의 기록도 함께 지워져요.' : '') + ' 되돌릴 수 없어요.', function(){
      markAccountRemoved(id);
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
    '브라우저 데이터를 지우거나 기기를 바꾸면 기록이 사라질 수 있습니다. <b>설정 → 백업 내보내기</b>로 백업해 주세요.',
    '데코 구성과 희귀 레벨 등의 계산은 게임과 다를 수 있습니다.',
    SUPPORT_EMAIL ? '<b>의견 보내기</b>에서 고른 방식에 따라 Google 설문 페이지나 메일 앱이 열립니다.'
      : '<b>의견 보내기</b>를 누르면 Google 설문 페이지가 열립니다.'
  ];
  // 로그인이 있는 빌드의 이용약관. 내용을 바꾸면 시행일과 CONSENT_VERSION도 함께 바꾼다
  var TERMS_DOC = [
    ['제1조 (목적)', '본 약관은 데코 도감(이하 “서비스”)의 이용과 관련하여 운영자와 이용자 간의 권리, 의무 및 책임 사항을 규정함을 목적으로 합니다.'],
    ['제2조 (서비스의 성격 및 저작권)',
      '① 본 서비스는 피크민 블룸(Pikmin Bloom) 이용자를 위해 제작된 비공식 팬 서비스로, Nintendo 및 Scopely와 공식적인 제휴 관계가 없습니다.',
      '② 서비스에 사용되는 게임 관련 명칭, 이미지, 캐릭터 및 기타 저작물에 대한 권리는 각 권리자에게 귀속됩니다.'],
    ['제3조 (서비스 이용 및 데이터 관리)',
      '① 이용자는 별도의 회원가입 없이 서비스를 이용할 수 있으며, 로그인 시 기기 간 데이터 동기화 기능을 이용할 수 있습니다.',
      '② 비로그인 상태에서 입력한 데이터는 이용자의 기기에 저장되며, 브라우저 데이터 삭제 또는 기기 변경 시 소실될 수 있습니다.',
      '③ 이용자는 서비스에서 제공하는 백업 기능을 통해 자신의 데이터를 관리할 수 있습니다.'],
    ['제4조 (개인정보 보호)', '운영자는 관련 법령에 따라 이용자의 개인정보를 보호하며, 개인정보의 수집 및 이용에 관한 사항은 별도의 개인정보 처리방침에 따릅니다.'],
    ['제5조 (이용자의 의무)', '이용자는 다음 각 호의 행위를 하여서는 안 됩니다.',
      ['서비스의 정상적인 운영을 방해하는 행위', '타인의 계정 또는 정보를 무단으로 이용하는 행위',
        '서비스의 시스템에 무단으로 접근하거나 데이터를 변조하는 행위', '기타 관련 법령을 위반하거나 타인의 권리를 침해하는 행위']],
    ['제6조 (서비스의 변경 및 중단)', '운영자는 서비스 개선, 시스템 점검, 기술적 문제 또는 운영상의 사유로 서비스의 일부 또는 전부를 변경하거나 중단할 수 있습니다. 중요한 변경 사항은 사전에 공지하는 것을 원칙으로 합니다.'],
    ['제7조 (책임의 제한)',
      '① 서비스에서 제공하는 도감 정보, 희귀 레벨 및 각종 계산 결과는 실제 게임 내 정보와 차이가 있을 수 있습니다.',
      '② 운영자는 이용자의 귀책사유로 발생한 데이터 손실 및 서비스 이용 장애에 대해 책임을 지지 않습니다.',
      '③ 본 조의 규정은 관련 법령에 따라 운영자가 부담하는 책임을 배제하지 않습니다.'],
    ['제8조 (약관의 변경)', '운영자는 관련 법령을 위반하지 않는 범위에서 본 약관을 변경할 수 있으며, 변경 시 적용일과 변경 내용을 서비스 내에 공지합니다.'],
    ['부칙', '본 약관은 2026년 12월 27일부터 시행합니다.']
  ];
  // 개인정보 처리방침. 모으는 것과 지우는 것은 supabase/의 SQL과 맞아야 한다(설계_DB.md)
  var POLICY_DOC = [
    ['', '데코 도감(이하 “서비스”) 운영자는 「개인정보 보호법」을 지키며, 이용자의 개인정보를 다음과 같이 처리합니다.',
      '로그인하지 않고 이용하면 입력한 기록은 이용자의 기기에만 저장되며 운영자에게 전송되지 않습니다.',
      '앱을 열 때 최신 데코 목록을 서버(Supabase, 서버 위치 서울)에서 받아 옵니다. 이때 로그인과 관계없이 접속 IP 주소와 브라우저 정보가 서버에 전달되며, 입력한 기록은 보내지 않습니다.'],
    ['1. 처리하는 개인정보와 목적',
      ['<b>회원 가입·로그인(필수)</b>: 이메일 주소, 비밀번호(암호화 저장). Google 계정으로 가입하면 이름과 프로필 사진 주소를 함께 받습니다. 목적: 본인 확인, 로그인, 계정 안내 메일 발송',
        '<b>가입 확인(필수)</b>: 만 14세 이상 확인, 동의 내역과 시각. 목적: 가입 자격과 동의 여부 확인',
        '<b>기록 보관(필수)</b>: 데코 수집 기록, 일반 피크민 수, 게임 계정 닉네임, 이전 기록(게임 계정마다 최근 5개, 날짜별 5개, 직접 저장 3개까지). 목적: 기기 간 동기화와 기록 복구',
        '<b>이용 정보(자동)</b>: 마지막 접속 시각, 접속 IP 주소와 기기·브라우저 정보. 목적: 서비스 운영, 부정 이용 방지, 미접속 계정 정리',
        '<b>수집 기록 통계 활용(선택)</b>: 본계정의 데코 수집 기록. 목적: 동의한 이용자의 데코별 보유율, 희귀 데코 획득률, 평균 미수집 종류 수 등을 매일 1회 산출해 서비스 개선 및 데코 수집 관련 정보 제공에 참고. 동의하지 않아도 모든 기능을 이용할 수 있습니다.']],
    ['2. 보유 기간',
      ['회원 정보와 기록: 탈퇴할 때까지. 탈퇴하면 서버의 정보와 탈퇴한 기기의 기록을 바로 삭제합니다. 다른 기기에 저장된 기록은 그 기기에서 초기화해 주세요.',
        '가입 동의를 마치지 않은 계정: 만든 지 24시간이 지나면 삭제합니다.',
        '1년 동안 접속하지 않은 계정: 30일 전에 메일로 알린 뒤 서버의 계정과 기록을 삭제합니다. 기기에 저장된 기록은 그대로입니다.',
        '개인을 알아볼 수 없는 합계 통계는 계속 보관할 수 있습니다.',
        '서비스 제공 업체가 남기는 접속 기록과 백업은 해당 업체의 정책에 따라 일정 기간 뒤 삭제됩니다.']],
    ['3. 제3자 제공', '운영자는 개인정보를 판매하거나 제3자에게 제공하지 않습니다. 법령에 근거가 있는 경우는 예외입니다. 통계는 운영자만 봅니다.'],
    ['4. 처리 위탁과 국외 이전', '서비스 제공을 위해 아래 업체에 처리를 맡깁니다. 정보는 이용할 때마다 암호화된 연결로 전달됩니다.',
      ['<b>Supabase Inc.</b>(미국): 계정·기록 저장과 로그인 처리. 1항의 정보. 서버 위치는 대한민국(서울). 탈퇴할 때까지 보관',
        '<b>Resend</b>(미국, 처리 지역 일본): 가입 확인·비밀번호 재설정 등 메일 발송. 이메일 주소와 메일 내용. 발송일로부터 30일 보관',
        '<b>GitHub, Inc.</b>(미국): 웹사이트 제공. 접속 IP 주소와 브라우저 정보. 업체 정책에 따라 보관',
        '<b>Cloudflare, Inc.</b>(미국): 방문 통계(Web Analytics)와 가입·로그인 봇 차단(Turnstile). 통계는 방문한 주소, 브라우저·기기 종류 등 개인을 식별하지 않는 정보, 봇 차단은 접속 IP 주소와 브라우저 정보. 업체 정책에 따라 보관'],
      '국외 이전을 원하지 않으면 가입하지 않고 이용할 수 있습니다. 가입한 뒤에는 탈퇴해 거부할 수 있습니다.',
      'Google 계정으로 로그인하면 Google이 자체 처리방침에 따라 본인 확인을 처리합니다.'],
    ['5. 이용자의 권리와 행사 방법',
      ['내 정보와 기록의 확인: 앱 화면과 <b>설정 → 백업 내보내기</b>',
        '기록 고치기와 지우기: 앱 화면과 <b>설정 → 초기화</b>. 서버의 이전 기록까지 바로 지우려면 <b>처음 상태로 되돌리기</b>를 사용해 주세요.',
        '통계 활용 동의 철회: <b>설정 → 계정 관리 → 수집 기록 통계 활용 동의</b> 끄기',
        '필수 동의 철회와 삭제: <b>설정 → 계정 관리 → 회원 탈퇴</b>',
        '그 밖의 열람·정정·삭제·처리정지 요청: <b>설정 → 의견 보내기</b>로 알려 주세요. 지체 없이 처리합니다.']],
    ['6. 파기 방법', '보유 기간이 끝나거나 탈퇴하면 데이터베이스에서 복구할 수 없게 삭제합니다.'],
    ['7. 안전성 확보 조치',
      ['모든 전송 구간 암호화(HTTPS)', '비밀번호는 복원할 수 없는 형태로 저장',
        '이용자는 자기 정보만 읽고 쓸 수 있게 데이터베이스 접근 제한', '관리 계정과 비밀 키는 운영자만 보유']],
    ['8. 브라우저 저장 공간과 쿠키',
      '기록, 설정, 로그인 상태는 브라우저 저장 공간(localStorage)에 저장합니다. 광고나 추적용을 포함해 쿠키는 쓰지 않습니다.',
      '브라우저 설정에서 저장 공간과 쿠키를 지우거나 막을 수 있으며, 이 경우 기록이 사라지거나 로그인이 유지되지 않을 수 있습니다.'],
    ['9. 만 14세 미만', '만 14세 미만은 가입할 수 없습니다. 확인되면 계정을 삭제합니다.'],
    ['10. 개인정보 보호책임자', '데코 도감 운영자. 문의: <a href="mailto:support@mybloomdeco.app">support@mybloomdeco.app</a> 또는 <b>설정 → 의견 보내기</b>'],
    ['11. 권익침해 구제', '아래 기관에 상담이나 분쟁 해결을 요청할 수 있습니다.',
      ['개인정보침해 신고센터: 118 (privacy.kisa.or.kr)', '개인정보 분쟁조정위원회: 1833-6972 (kopico.go.kr)',
        '대검찰청: 1301 (spo.go.kr)', '경찰청: 182 (ecrm.police.go.kr)']],
    ['12. 처리방침의 변경', '내용이 바뀌면 적용일과 변경 내용을 서비스 안에 알립니다.', '시행일: 2026년 12월 30일']
  ];
  function docHtml(doc){
    return '<div class="terms terms-doc">' + doc.map(function(part){
      return (part[0] ? '<h5>' + part[0] + '</h5>' : '') + part.slice(1).map(function(x){
        return Array.isArray(x) ? '<ol>' + x.map(function(li){ return '<li>' + li + '</li>'; }).join('') + '</ol>' : '<p>' + x + '</p>';
      }).join('');
    }).join('') + '</div>';
  }
  function openPolicy(back){
    openModal('개인정보 처리방침', docHtml(POLICY_DOC), {
      okLabel: '닫기', onSubmit: function(){}, x: true, back: back,
      afterOpen: function(){ document.getElementById('mCancel').style.display = 'none'; }
    });
  }
  function termsHtml(){
    if(!AUTH_CONFIG) return '<ul class="terms">' + TERMS.map(function(t){ return '<li>' + t + '</li>'; }).join('') + '</ul>';
    return docHtml(TERMS_DOC);
  }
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
    openModal('이용 약관', termsHtml(), {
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
    var canSync = AUTH_CONFIG && authSession && authMember !== false;
    // 로그인한 사람은 서버에 저장되므로 백업 시각 대신 동기화 시각만 제목 옆에 보여 준다
    var backupSection = '<div class="set-sec"><h4>' + (AUTH_CONFIG ? '백업·동기화' : '백업') +
      (canSync ? '<span class="sync-line" id="syncLine">' + esc(syncStatusText()) + '</span>' : '') + '</h4>' +
      (!canSync && AUTH_CONFIG ? '<p class="set-note">로그인하면 기록을 서버에도 저장해 다른 기기에서 이어 쓸 수 있어요.</p>' : '') +
      (canSync ? '<div class="set-row">' + btn('sync', syncStatus === 'choose' ? '🔄 기록 고르기' : '🔄 지금 동기화') +
        btn('history', '🕘 이전 기록 복원') + '</div>' : '') +
      '<div class="set-row">' + btn('export', '📤 백업 내보내기') + btn('import', '📥 백업 가져오기') + '</div>' +
      (canSync ? '' : '<p class="set-note">' + (backupInfo.last ? '마지막 백업 ' + stampText(backupInfo.last) : '아직 백업한 적이 없어요.') + '</p>') + '</div>';
    var themes = [['light','라이트'], ['dark','다크'], ['auto','자동']];
    return '<div class="set-sec"><h4>계정</h4>' + loginStatusHtml() + shown.map(nameRow).join('') +
        (accounts.multi ? '<div class="set-row">' + btn('add', '+ 부계정 추가') + '</div>' : '') +
        '<label class="customToggleRow"><input type="checkbox" class="multiToggle"' + (accounts.multi ? ' checked' : '') + '> 부계정 사용</label></div>' +
      devSectionHtml() +
      backupSection +
      '<div class="set-sec"><h4>화면 모드</h4><div class="set-row">' + themes.map(function(t){
        return '<button type="button" class="set-btn' + (themeMode === t[0] ? ' on' : '') + '" data-act="theme" data-mode="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="set-sec"><h4>초기 설정<button type="button" class="set-q" data-act="guide" aria-label="초기 설정 안내" title="초기 설정 안내">?</button></h4><div class="set-row">' + btn('setup', setupMode ? '초기 설정 끝내기' : '초기 설정 시작') + '</div></div>' +
      '<div class="set-sec"><h4>도움말</h4><div class="set-row">' + btn('intro', '사용 방법') + btn('help', '도움말') + '</div></div>' +
      '<div class="set-sec"><h4>알림</h4>' +
        '<label class="customToggleRow"><input type="checkbox" class="noticeOff"' + (isNoticeOff() ? ' checked' : '') + '> 업데이트 소식 보지 않기</label>' +
        '<label class="customToggleRow"><input type="checkbox" class="guideOff"' + (isGuideOff() ? ' checked' : '') + '> 초기 설정 안내 보지 않기</label></div>' +
      '<div class="set-sec"><h4>정보</h4><p class="set-note">버전 ' + esc(APP_VERSION) + '</p><div class="set-row">' +
        btn('log', '업데이트 기록') + btn('terms', '이용 약관') + (AUTH_CONFIG ? btn('policy', '개인정보 처리방침') : '') +
        (SUPPORT_EMAIL ? '<button type="button" class="set-btn" data-act="feedback">의견 보내기</button>'
          : FEEDBACK_URL ? '<a class="set-btn" href="' + esc(FEEDBACK_URL) + '" target="_blank" rel="noopener noreferrer">의견 보내기</a>' : '') + '</div></div>' +
      // 설명은 마우스를 올리면 보이고, 누른 뒤 확인 창에서 다시 알린다
      '<div class="set-sec"><h4>초기화</h4><div class="set-row">' +
        btn('reset', '수집 기록 지우기').replace('set-btn', 'set-btn danger" title="수집 기록만 지워요. 설정은 남아요') +
        btn('wipe', '처음 상태로 되돌리기').replace('set-btn', 'set-btn danger solid" title="모든 계정의 기록과 설정을 지워요') + '</div></div>' +
      manageSectionHtml();
  }
  // 이 앱이 저장한 것을 모두 지우고 새로 연다. 관리자·베타의 데코 구성(편집한 내용)은 남긴다
  function wipeAll(){
    var own = new RegExp('^pikminDeco[A-Za-z]+(_v\\d+)?' + KEY_SUFFIX + '(_acc\\d+)?$');
    try{
      Object.keys(localStorage).forEach(function(k){
        if(own.test(k) && !(k === CATALOG_KEY && !IS_USER)) localStorage.removeItem(k);
      });
      localStorage.setItem(PULLED_KEY, String(Date.now())); // 다른 탭도 새로 열어 지운 기록이 되살아나지 않게
      // 베타·관리자는 비어 있으면 같은 브라우저의 원본 기록을 복사해 오므로 빈 값을 남긴다
      if(KEY_SUFFIX) ['pikminDecoState_v2','pikminDecoWait_v1','pikminDecoDashView_v1'].forEach(function(k){
        localStorage.setItem(k + KEY_SUFFIX, '{}');
      });
      if(KEY_SUFFIX) localStorage.setItem('pikminDecoFold_v1' + KEY_SUFFIX, '0');
    }catch(e){}
    location.reload();
  }
  // 로그인 중이면 서버의 기록·닉네임·이전 기록까지 지운다(로그인 계정은 남는다). 서버에서 지우지 못하면 아무것도 지우지 않는다
  function serverHasRecords(){ return !!(AUTH_CONFIG && authSession && authSession.uid && authMember !== false); }
  function wipeEverything(){
    if(!serverHasRecords()){ wipeAll(); return; }
    clearTimeout(syncTimer);
    syncHeld = true; // 지우는 사이에 다시 올리지 않는다
    if(syncing){ setTimeout(wipeEverything, 300); return; }
    userFetch('/rest/v1/game_accounts?user_id=eq.' + authSession.uid, {method: 'DELETE'}).then(function(){
      signOut();
      wipeAll();
    }, function(){
      syncHeld = false;
      toast('서버의 기록을 지우지 못해 아무것도 지우지 않았어요. 연결을 확인해 주세요.');
    });
  }
  function openWipe(back){
    openModal('처음 상태로 되돌리기', '<div class="waiting-hint"><b>모든 계정의 기록, 닉네임, 설정</b>을 지우고 처음 상태로 되돌려요. ' +
      (serverHasRecords() ? '<b>서버에 저장된 기록도 함께 지우고</b> 로그아웃해요. 로그인 계정은 남아요. ' : '') +
      '<b>되돌리기로도 되살릴 수 없어요.</b><br><br>남겨 두고 싶다면 먼저 <b>내보내기</b>를 눌러 백업하세요.</div>', {
      okLabel: '모두 지우기', okDanger: true, midLabel: '내보내기', midKeeps: true, onMid: exportBackup, back: back,
      onSubmit: function(){
        askConfirm('정말 모두 지울까요? 되돌릴 수 없어요.', wipeEverything, {okLabel: '모두 지우기'});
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
      loadStatsConsent();
      checkOpsAdmin();
      box.addEventListener('change', function(e){ if(e.target.id === 'statsToggle') setStatsConsent(e.target.checked); });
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
        if(loginAction(act, redraw, again)) return;
        if(act === 'saveName') saved(el.closest('.set-row'));
        else if(act === 'wipe') openWipe(again);
        else if(act === 'sync') syncAgainNow();
        else if(act === 'statsInfo') toggleStatsInfo(el);
        else if(act === 'history') openHistory(again);
        else if(act === 'reset') resetRecords(again, function(message){ toast(message); });
        else if(act === 'export'){ exportBackup(); redraw(); }
        else if(act === 'import'){ closeModal(); document.getElementById('importFile').click(); }
        else if(act === 'switch') switchAccount(id);
        else if(act === 'add'){ addAccount(); redraw(); }
        else if(act === 'remove'){ removeAccount(id, redraw); }
        else if(act === 'theme'){ setTheme(el.getAttribute('data-mode')); redraw(); }
        else if(act === 'setup'){ closeModal(); if(setupMode) setSetupMode(false); else startSetup('start', at); }
        else if(act === 'guide'){ openSetupGuide('view', at); }
        else if(act === 'help'){ closeModal(); setHelp(true); helpBack = again; }
        else if(act === 'log'){ closeModal(); setHelp(true); showLog(true); helpBack = again; }
        else if(act === 'terms'){ openTerms(again); }
        else if(act === 'policy'){ openPolicy(again); }
        else if(act === 'intro'){ openIntro(again, true); }
        else if(act === 'feedback'){ openFeedback(again); }
      });
    }});
  }
  document.getElementById('settingsBtn').addEventListener('click', function(){ this.blur(); openSettings(); });
  document.getElementById('accountBtn').addEventListener('click', function(){ this.blur(); openAccountPicker(); });
  document.getElementById('accountBtn').hidden = !accounts.multi || accounts.list.length < 2;

