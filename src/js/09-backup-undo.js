  // ---------- 백업 ----------
  // 기록은 이 기기에만 있으므로, 백업한 적이 없으면 3일 뒤, 있으면 14일 뒤에 알려준다
  var BACKUP_KEY = 'pikminDecoBackup_v1' + KEY_SUFFIX;
  var DAY_MS = 24 * 60 * 60 * 1000;
  var backupInfo = {};
  try { backupInfo = JSON.parse(localStorage.getItem(BACKUP_KEY) || '{}') || {}; } catch(e){ backupInfo = {}; }
  function saveBackupInfo(){ try{ localStorage.setItem(BACKUP_KEY, JSON.stringify(backupInfo)); }catch(e){} }
  // 계정 하나의 기록. 지금 계정은 메모리에서, 나머지는 저장소에서 읽는다
  function accountRecords(id){
    if(id === accounts.current) return {state:state, wait:waitState};
    function read(k){
      try{ return cleanRecord(JSON.parse(localStorage.getItem(k + accountSuffix(id)) || '{}')); }catch(e){ return {}; }
    }
    return {state:read('pikminDecoState_v2'), wait:read('pikminDecoWait_v1')};
  }
  function hasData(r){
    return Object.keys(r.wait).length > 0 || Object.keys(r.state).some(function(k){
      return k.indexOf('migrated::') !== 0 && k.indexOf('pin::') !== 0;
    });
  }
  function hasRecord(){ return accounts.list.some(function(a){ return hasData(accountRecords(a.id)); }); }
  function updateBackupBar(){
    var bar = document.getElementById('backupBar');
    if(!hasRecord() || syncCovers()){ bar.hidden = true; return; }
    var now = Date.now();
    if(!backupInfo.since){ backupInfo.since = now; saveBackupInfo(); }
    var days = Math.floor((now - (backupInfo.last || backupInfo.since)) / DAY_MS);
    bar.hidden = days < (backupInfo.last ? 14 : 3) || now < (backupInfo.snooze || 0);
    document.getElementById('backupText').textContent =
      backupInfo.last ? '백업한 지 ' + days + '일 지났어요' : '아직 백업한 적이 없어요';
  }
  // 백업한 뒤에 기록이 바뀌었는지는 내용 지문으로 본다(되돌려 놓으면 다시 "백업됨"이 된다)
  function recordSignature(){
    function flat(o){ return Object.keys(o).sort().map(function(k){ return k + '=' + JSON.stringify(o[k]); }).join(';'); }
    var main = accountRecords(1);
    var text = flat(main.state) + '|' + flat(main.wait);
    // 부계정은 기록이 있을 때만 넣는다(빈 계정을 만든 것만으로 "백업 필요"가 되지 않게)
    accounts.list.forEach(function(a){
      if(a.id === 1) return;
      var r = accountRecords(a.id);
      if(hasData(r)) text += '|#' + a.id + ':' + flat(r.state) + '|' + flat(r.wait);
    });
    if(!IS_USER) text += '|' + JSON.stringify(CATALOG);
    var h = 5381;
    for(var i=0;i<text.length;i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return text.length + ':' + h;
  }
  function stampText(time){
    var d = new Date(time);
    function two(n){ return ('0' + n).slice(-2); }
    return d.getFullYear() + '.' + two(d.getMonth()+1) + '.' + two(d.getDate()) + ' ' +
      two(d.getHours()) + ':' + two(d.getMinutes());
  }
  // 제목 아래 줄: 계정 이름 • 마지막 백업 시각. 백업한 뒤 기록이 바뀌면 시각 자리에 "백업 필요"가 뜬다.
  // 동기화가 잘 되는 동안에는 백업 시각이 필요 없어 이름만 보여 준다
  function updateAccountLine(){
    var me = currentAccount(), parts = [], right = '';
    if(accounts.multi || me.name) parts.push('<span class="al-name">' + esc(accountName(me)) + '</span>');
    var synced = syncCovers();
    if(!synced && (backupInfo.last || hasRecord()) && backupInfo.sig !== recordSignature()) right = '<span class="need">백업 필요</span>';
    else if(!synced && backupInfo.last) right = '<span>' + stampText(backupInfo.last).replace(/^(\d{4}\.)/, '<span class="yr">$1</span>') + '</span>';
    if(right) parts.push(right);
    document.getElementById('accountLine').innerHTML = parts.join('<span class="al-sep">•</span>');
  }
  function markBackup(time){
    backupInfo.last = typeof time === 'number' ? time : Date.now();
    backupInfo.sig = recordSignature();
    delete backupInfo.snooze;
    saveBackupInfo();
    updateBackupBar();
    updateAccountLine();
  }
  // 모든 계정을 한 파일에 담는다. 본계정은 예전과 같은 자리(state, wait)에, 부계정은 accounts 안에 둔다
  function backupPayload(){
    var main = accountRecords(1);
    return {savedAt: new Date().toISOString(), catalog: CATALOG, state: main.state, wait: main.wait,
      accounts: {multi: accounts.multi, list: accounts.list.map(function(a){
        var out = {id:a.id, name:a.name};
        if(a.id !== 1){ var r = accountRecords(a.id); out.state = r.state; out.wait = r.wait; }
        return out;
      })}};
  }
  function exportBackup(){
    var text = JSON.stringify(backupPayload(), null, 2);
    var name = '피크민데코_백업_' + new Date().toISOString().slice(0,10) + '.json';
    function download(){
      var url = URL.createObjectURL(new Blob([text], {type:'application/json'}));
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function(){ URL.revokeObjectURL(url); }, 2000);
      markBackup();
    }
    // iPhone 홈 화면 앱에서는 공유 창으로 "파일에 저장"을 고르게 한다
    var file = null;
    try{ file = new File([text], name, {type:'application/json'}); }catch(e){}
    if(navigator.standalone && file && navigator.canShare && navigator.canShare({files:[file]})){
      navigator.share({files:[file]}).then(function(){ markBackup(); }, function(err){
        if(!err || err.name !== 'AbortError') download();
      });
      return;
    }
    download();
  }
  document.getElementById('backupNow').addEventListener('click', exportBackup);
  // 지금 계정 이름(부계정을 쓸 때만). 덮어쓰거나 지우는 확인 창에서 어느 계정인지 알린다
  function accountLabel(){ return accounts.multi ? '[' + accountName(currentAccount()) + '] ' : ''; }
  document.getElementById('backupLater').addEventListener('click', function(){
    backupInfo.snooze = Date.now() + 3 * DAY_MS;
    saveBackupInfo();
    updateBackupBar();
  });
  document.addEventListener('visibilitychange', function(){ if(!document.hidden) updateBackupBar(); });

  // 파일에 있는 계정만 덮어쓰고, 파일에 없는 이 기기의 계정은 지우지 않는다. 저장한 뒤 새로 연다
  function restoreAllAccounts(data){
    var files = data.accounts.list.filter(function(a){ return a && a.id >= 1 && a.id % 1 === 0; });
    function labels(list){ return list.map(accountName).join(', '); }
    var kept = accounts.list.filter(function(a){ return !files.some(function(f){ return f.id === a.id; }); });
    var msg = '백업의 모든 계정(' + labels(files) + ') 기록을 덮어쓸까요?\n(' + (data.savedAt || '알 수 없는 시각') + ' 백업)';
    if(kept.length) msg += '\n\n백업에 없는 계정(' + labels(kept) + ')은 그대로 둬요.';
    askConfirm(msg, function(){
      try{
        var keptData = kept.some(function(a){ return hasData(accountRecords(a.id)); });
        function put(key, value){ localStorage.setItem(key, JSON.stringify(value || {})); }
        files.forEach(function(f){
          put('pikminDecoState_v2' + accountSuffix(f.id), cleanRecord(f.id === 1 ? data.state : f.state));
          put('pikminDecoWait_v1' + accountSuffix(f.id), cleanRecord(f.id === 1 ? data.wait : f.wait));
        });
        if(data.catalog && !IS_USER) put(CATALOG_KEY, data.catalog);
        accounts.list = files.map(function(f){ return {id:f.id, name:String(f.name || '').slice(0, 12)}; }).concat(kept)
          .sort(function(x, y){ return x.id - y.id; });
        accounts.multi = accounts.multi || !!data.accounts.multi;
        saveAccounts();
        // 방금 가져온 파일이 곧 백업이다(파일에 없는 계정 기록이 있으면 "백업 필요"로 둔다)
        backupInfo.last = Date.parse(data.savedAt) || backupInfo.last;
        backupInfo.fresh = !keptData;
        delete backupInfo.sig;
        saveBackupInfo();
        try{ sessionStorage.setItem('pikminImportDone', '1'); }catch(e){}
        location.reload();
      }catch(err){
        toast('가져오기에 실패했어요: ' + err.message + '\n(올바른 백업 JSON 파일인지 확인해주세요)', 7000);
      }
    }, {okLabel: '덮어쓰기'});
  }
  document.getElementById('importFile').addEventListener('change', function(e){
    var file = e.target.files[0];
    if(!file) return;
    var reader = new FileReader();
    reader.onload = function(){
      try{
        var data = JSON.parse(reader.result);
        // 계정이 하나뿐인 파일(예전 백업 포함)은 아래에서 지금 계정에 넣는다
        if(data.accounts && data.accounts.list && data.accounts.list.length > 1){ restoreAllAccounts(data); return; }
        var incomingState = data.state || data;
        var incomingCatalog = data.catalog || null;
        var incomingWait = data.wait || null;
        var msg = accountLabel() + '가져온 데이터로 현재 진행 상황을' + (incomingCatalog && !IS_USER ? '(카탈로그 포함) ' : ' ') +
          '덮어쓸까요?\n(' + (data.savedAt || '알 수 없는 시각') + ' 백업)';
        askConfirm(msg, function(){
          try{
          state = cleanRecord(incomingState);
          if(incomingWait) waitState = cleanRecord(incomingWait);
          // 유저용은 구성을 바꾸지 않고 기록만 가져온다
          if(incomingCatalog && !IS_USER) CATALOG = incomingCatalog;
          // migrate an older backup's flat/lumped special data into per-deco categories
          if(!CATALOG.specialGroups){
            CATALOG.specialGroups = regroupSpecialByName(CATALOG.special || []);
          } else if(CATALOG.specialGroups.length === 1 && CATALOG.specialGroups[0].id === 'sg-1' && CATALOG.specialGroups[0].name === '스페셜'){
            CATALOG.specialGroups = regroupSpecialByName(CATALOG.specialGroups[0].items);
          }
          if(!CATALOG.goal) CATALOG.goal = 5;
          if(!CATALOG.colors) CATALOG.colors = deepClone(DEFAULT_CATALOG.colors);
          // 예전(색상별 전역) 대기 피크민 기록은 새 구조와 호환되지 않아 정리한다
          Object.keys(state).forEach(function(k){ if(k.indexOf('waiting::')===0) delete state[k]; });
          migrateToFixedCatalog(IS_USER ? incomingCatalog : CATALOG);
          migrateSplitColorCombos();
          stripCatalogImages();
          migrateReleaseDates();
          defaultUnsure();
          fixCatalogTypos();
          normalizeSlotWaits();
          saveState(); saveCatalog(); saveWaitState();
          render();
          // 방금 가져온 파일이 곧 백업이다. 다른 계정에도 기록이 있으면 그 파일에는 없으므로 그대로 둔다
          var others = accounts.list.some(function(a){ return a.id !== accounts.current && hasData(accountRecords(a.id)); });
          if(!others && Date.parse(data.savedAt)) markBackup(Date.parse(data.savedAt));
            toast('가져오기를 완료했어요.');
          }catch(err){
            toast('가져오기에 실패했어요: ' + err.message + '\n(올바른 백업 JSON 파일인지 확인해주세요)', 7000);
          }
        }, {okLabel: '덮어쓰기'});
      }catch(err){
        toast('가져오기에 실패했어요: ' + err.message + '\n(올바른 백업 JSON 파일인지 확인해주세요)', 7000);
      }
    };
    reader.onerror = function(){
      toast('파일을 읽는 중 오류가 발생했어요. iCloud에서 파일이 아직 다운로드 중이면 잠시 후 다시 시도해주세요.', 7000);
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  // 고른 계정의 수집 기록만 지운다(설정의 "수집 기록 지우기"). 설정, 닉네임, 상단 고정은 남는다.
  // back: 취소했을 때 돌아갈 곳. after(message): 지운 뒤에 할 일
  function keptOnReset(records){
    var keep = {};
    Object.keys(records).forEach(function(k){ if(k.indexOf('pin::') === 0 || k === MIGRATED_KEY) keep[k] = records[k]; });
    return keep;
  }
  function resetRecords(back, after){
    var done = false;
    var picker = !accounts.multi ? '' : '<div class="reset-picks">' + accounts.list.map(function(a){
      return '<label class="sync-pick"><input type="checkbox" data-reset="' + a.id + '"' + (a.id === accounts.current ? ' checked' : '') + '><span><b>' +
        esc(accountName(a)) + (a.id === accounts.current ? ' (사용 중)' : '') + '</b><small>' + recordSummary(accountRecords(a.id)) + '</small></span></label>';
    }).join('') + '</div>';
    openModal('수집 기록 지우기', '<div class="waiting-hint">' + (picker ? '고른 계정의 ' : '') +
      '<b>수집 기록</b>을 지워요. 설정, 닉네임, 상단 고정은 남아요.' +
      (AUTH_CONFIG && authSession ? ' 로그인 중이라 서버의 기록도 비워져요.' : '') + '</div>' + picker +
      '<div class="waiting-hint">' + (picker ? '지금 사용 중인 계정은 직후에 ↩ 되돌리기로 취소할 수 있지만, <b>다른 계정은 되돌릴 수 없어요.</b>'
        : '<b>직후에는 ↩ 되돌리기로 취소할 수 있어요.</b>') +
      '<br><br>남겨 두고 싶다면 먼저 <b>내보내기</b>를 눌러 백업하세요.</div>', {
      okLabel: '지우기', okDanger: true, midLabel: '내보내기', midKeeps: true, onMid: exportBackup,
      back: function(){ if(!done && back) back(); },
      onSubmit: function(){
        var ids = !picker ? [accounts.current] : Array.from(document.querySelectorAll('[data-reset]:checked'))
          .map(function(box){ return Number(box.getAttribute('data-reset')); });
        if(!ids.length){ toast('지울 계정을 골라 주세요.'); return false; }
        done = true;
        ids.forEach(function(id){
          if(id === accounts.current) return;
          try{
            localStorage.setItem('pikminDecoState_v2' + accountSuffix(id), JSON.stringify(keptOnReset(accountRecords(id).state)));
            localStorage.setItem('pikminDecoWait_v1' + accountSuffix(id), '{}');
          }catch(e){}
        });
        var here = ids.indexOf(accounts.current) >= 0;
        if(here){
          state = keptOnReset(state);
          waitState = {};
          saveState();
          saveWaitState();
          render();
        }
        else syncSoon();
        if(after) setTimeout(function(){ after(here ? '수집 기록을 지웠어요. ↩ 버튼으로 되돌릴 수 있어요.' : '수집 기록을 지웠어요.'); }, 0);
      }
    });
  }

  // ---------- 되돌리기(최근 수정 10번까지) ----------
  // 저장 함수(saveState/saveCatalog/saveWaitState)가 불릴 때마다 "저장 직전의 전체
  // 상태"를 기억해 둔다. 한 번의 동작이 저장 함수를 여러 번 불러도(칩 탭 = 데코+대기+
  // 희귀 포인트) 같은 틱 안이면 하나의 수정으로 묶는다. 새로고침하면 사라진다.
  var UNDO_MAX = 10;
  var lastSnap, undoStack = [], pendingPre = null, restoringSnap = false;
  function snapshotAll(){ return JSON.stringify({state:state, wait:waitState, catalog:CATALOG}); }
  function noteChange(){
    syncSoon();
    if(lastSnap === undefined || restoringSnap || pendingPre !== null) return;
    pendingPre = lastSnap;
    setTimeout(function(){
      var now = snapshotAll();
      if(now !== pendingPre){
        undoStack.push(pendingPre);
        if(undoStack.length > UNDO_MAX) undoStack.shift();
        lastSnap = now;
      }
      pendingPre = null;
      syncUndoBtn();
    }, 0);
  }
  function syncUndoBtn(){
    var n = undoStack.length, count = n ? ' <b class="undo-count">' + n + '</b>' : '';
    var btn = document.getElementById('undoFab');
    btn.disabled = !n;
    btn.innerHTML = '↩&#xFE0E;' + count;
    btn.setAttribute('aria-label', n ? '되돌리기 (' + n + '번 남음)' : '되돌리기');
  }
  function undoLast(){
    if(!undoStack.length) return;
    var prev = undoStack.pop(), snap = JSON.parse(prev);
    restoringSnap = true;
    state = snap.state; waitState = snap.wait; CATALOG = snap.catalog;
    saveState(); saveWaitState(); saveCatalog();
    restoringSnap = false;
    lastSnap = prev;
    if(colorFilter && !CATALOG.colors.some(function(c){ return c.key === colorFilter; })) colorFilter = null;
    syncUndoBtn();
    render();
  }
  document.getElementById('undoFab').addEventListener('click', undoLast);
  // 저장된 데이터의 해금 상태를 먼저 확정해야, 열자마자 "되돌리기"가 켜지지 않는다
  CATALOG.locations.forEach(function(g){ if(groupHasRare(g)) isRareUnlocked(g); });
  syncRareLevels();
  lastSnap = snapshotAll();

