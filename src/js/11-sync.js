  // ---------- 동기화 ----------
  // 기록은 지금처럼 기기에 먼저 저장하고, 로그인·가입을 마친 사람만 서버와 맞춘다.
  // 계정(슬롯)마다 "마지막으로 맞춘 rev와 내용 지문"을 기억해, 어느 쪽이 바뀌었는지 가린다.
  // 둘 다 바뀌었으면 마음대로 덮어쓰지 않고 사용자에게 묻는다.
  var SYNC_KEY = 'pikminDecoSync_v1' + KEY_SUFFIX;
  var PULLED_KEY = 'pikminDecoPulled_v1' + KEY_SUFFIX;       // 다른 탭에 "내려받았으니 새로 열기"를 알린다
  var BEFORE_SYNC_KEY = 'pikminDecoBeforeSync_v1' + KEY_SUFFIX; // 내려받기 직전 기기 기록(백업 파일 형식)
  var SCHEMA_VERSION = 1; // 데코를 합치거나 지워 기록 형식이 바뀌면 올린다
  var SYNC_DELAY = 3000;
  var COLOR_CODES = {'빨강':'red', '노랑':'yellow', '파랑':'blue', '보라':'purple', '하양':'white', '날개':'wing', '바위':'rock', '얼음':'ice'};
  var COLOR_NAMES = {};
  Object.keys(COLOR_CODES).forEach(function(k){ COLOR_NAMES[COLOR_CODES[k]] = k; });
  var syncTimer = null, syncing = false, syncAgain = false;
  var syncStatus = '';  // '', busy, ok, error, choose, old
  var syncHeld = false; // 고르는 창에서 "나중에"를 누르면 다시 고를 때까지 멈춘다

  // 서버에는 색 이름 대신 코드를 쓴다. '::'가 없는 옛 키는 올리지 않는다
  function renameKey(key, map){
    return key.split('::').map(function(part, i){
      return i && Object.prototype.hasOwnProperty.call(map, part) ? map[part] : part;
    }).join('::');
  }
  function convertRecord(obj, map){
    var out = {};
    Object.keys(obj || {}).forEach(function(k){
      if(k.indexOf('::') < 0) return;
      var v = obj[k];
      out[renameKey(k, map)] = Array.isArray(v) ? v.map(function(x){ return typeof x === 'string' ? renameKey(x, map) : x; }) : v;
    });
    return out;
  }
  function stableText(v){
    if(Array.isArray(v)) return '[' + v.map(stableText).join(',') + ']';
    if(v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function(k){ return JSON.stringify(k) + ':' + stableText(v[k]); }).join(',') + '}';
    return JSON.stringify(v);
  }
  function hashText(text){
    var h = 5381;
    for(var i=0;i<text.length;i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return text.length + ':' + h;
  }
  function toServer(r){ return {state: convertRecord(r.state, COLOR_CODES), wait: convertRecord(r.wait, COLOR_CODES)}; }
  function serverHash(r){ return hashText(stableText(r.state) + '|' + stableText(r.wait)); }
  function localHash(id){ return serverHash(toServer(accountRecords(id))); }

  function loadMeta(){
    var m = null;
    try{ m = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); }catch(e){}
    return m && m.slots ? m : {user: '', slots: {}, removed: []};
  }
  function saveMeta(m){ try{ localStorage.setItem(SYNC_KEY, JSON.stringify(m)); }catch(e){} }
  function clearSync(){
    clearTimeout(syncTimer);
    syncStatus = ''; syncHeld = false;
    try{ localStorage.removeItem(SYNC_KEY); }catch(e){}
  }
  // 부계정을 직접 지운 것만 서버에서도 지운다(저장소가 망가진 것과 구별한다)
  function markAccountRemoved(id){
    var meta = loadMeta();
    if(!meta.slots[id]) return;
    if(meta.removed.indexOf(id) < 0) meta.removed.push(id);
    saveMeta(meta);
  }

  // ---------- 알림 ----------
  var SYNC_LATER_KEY = 'pikminDecoSyncLater_v1' + KEY_SUFFIX; // 알림의 "나중에"를 누른 뒤 다시 보일 시각
  var SYNC_FAIL_MS = 24 * 60 * 60 * 1000; // 이만큼 계속 실패하면 알린다
  function markSyncFail(){
    if(!authSession) return;
    var meta = loadMeta();
    if(!meta.failSince){ meta.failSince = Date.now(); saveMeta(meta); }
    refreshNotices();
  }
  function failingDays(){
    var since = authSession && loadMeta().failSince;
    return since && Date.now() - since >= SYNC_FAIL_MS ? Math.floor((Date.now() - since) / SYNC_FAIL_MS) : 0;
  }
  // 서버에 잘 저장되고 있으면 백업을 따로 재촉하지 않는다
  function syncCovers(){
    if(!AUTH_CONFIG || !authSession || authMember === false) return false;
    var meta = loadMeta();
    return meta.user === authSession.uid && !!meta.at && !failingDays() && syncStatus !== 'choose' && syncStatus !== 'old';
  }
  function syncProblem(){
    var expired = false;
    try{ expired = localStorage.getItem(EXPIRED_KEY) === '1'; }catch(e){}
    if(!authSession) return expired ? {text: '로그인이 풀렸어요. 지금은 이 기기에만 저장돼요', act: '로그인', run: function(){ openLogin(); }} : null;
    if(syncStatus === 'choose') return {text: '기기와 서버의 기록이 달라 동기화를 멈췄어요', act: '기록 고르기', run: syncAgainNow};
    if(syncStatus === 'old') return {text: '서버 기록이 더 새 버전이라 동기화를 멈췄어요', act: '새로고침', run: function(){ location.reload(); }};
    var days = failingDays();
    return days ? {text: days + '일째 동기화하지 못했어요', act: '다시 시도', run: function(){
      if(authMember === true) syncAgainNow(); else checkMember(false).catch(markSyncFail);
    }} : null;
  }
  function updateSyncBar(){
    var bar = document.getElementById('syncBar'), problem = syncProblem(), later = 0;
    try{ later = Number(localStorage.getItem(SYNC_LATER_KEY)) || 0; }catch(e){}
    bar.hidden = !problem || Date.now() < later;
    if(!problem) return;
    document.getElementById('syncBarText').textContent = problem.text;
    document.getElementById('syncBarAct').textContent = problem.act;
  }
  function refreshNotices(){
    if(!AUTH_CONFIG) return;
    updateSyncBar();
    updateBackupBar();
    updateAccountLine();
  }
  document.getElementById('syncBarAct').addEventListener('click', function(){
    var problem = syncProblem();
    if(problem) problem.run();
  });
  document.getElementById('syncBarLater').addEventListener('click', function(){
    try{ localStorage.setItem(SYNC_LATER_KEY, String(Date.now() + SYNC_FAIL_MS)); }catch(e){}
    updateSyncBar();
  });

  function syncReady(){ return !!(AUTH_CONFIG && authSession && authSession.uid && authMember === true); }
  // 기록이 바뀔 때마다 불린다. 잠깐 모았다가 올린다
  function syncSoon(){
    if(!AUTH_CONFIG || !syncReady()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function(){ syncNow(); }, SYNC_DELAY);
  }
  function setSyncStatus(status){
    syncStatus = status;
    var line = document.getElementById('syncLine');
    if(line) line.textContent = syncStatusText();
    refreshNotices();
  }
  function syncStatusText(){
    var at = loadMeta().at;
    if(syncStatus === 'busy') return '동기화 중…';
    if(syncStatus === 'choose') return '기기와 서버의 기록이 달라요. 어느 쪽을 쓸지 골라 주세요.';
    if(syncStatus === 'error') return '동기화하지 못했어요. 연결되면 다시 시도해요.';
    if(syncStatus === 'old') return '서버 기록이 더 새 버전이에요. 앱을 새로고침해 주세요.';
    return at ? '마지막 동기화 ' + stampText(at) : '아직 동기화하지 않았어요.';
  }
  function syncNow(choices){
    clearTimeout(syncTimer);
    syncTimer = null;
    if(!syncReady() || (syncHeld && !choices)) return Promise.resolve();
    if(syncing){ syncAgain = true; return Promise.resolve(); }
    syncing = true;
    setSyncStatus('busy');
    return runSync(choices || {}).then(function(status){
      if(status === 'ok'){
        var meta = loadMeta();
        delete meta.failSince;
        saveMeta(meta);
        try{ localStorage.removeItem(SYNC_LATER_KEY); }catch(e){}
      }
      setSyncStatus(status);
    }, function(err){
      if(err.message === 'rev_conflict'){ syncAgain = true; setSyncStatus(''); }
      else { markSyncFail(); setSyncStatus('error'); }
    }).then(function(){
      syncing = false;
      if(syncAgain){ syncAgain = false; syncSoon(); }
    });
  }

  function runSync(choices){
    var uid = authSession.uid, meta = loadMeta();
    if(meta.user && meta.user !== uid){
      if(hasRecord()){ syncHeld = true; askOwner(); return Promise.resolve('choose'); }
      meta = {user: '', slots: {}, removed: []};
    }
    meta.user = uid;
    // 여기서 지운 부계정을 먼저 서버에서 지운다
    var chain = Promise.resolve();
    meta.removed.slice().forEach(function(id){
      chain = chain.then(function(){
        return userFetch('/rest/v1/game_accounts?user_id=eq.' + uid + '&slot=eq.' + id, {method: 'DELETE'}).then(function(){
          delete meta.slots[id];
          meta.removed.splice(meta.removed.indexOf(id), 1);
          saveMeta(meta);
        });
      });
    });
    return chain.then(function(){
      return Promise.all([
        userFetch('/rest/v1/records?select=slot,state,wait,rev,schema_version,updated_at', {method: 'GET'}),
        userFetch('/rest/v1/game_accounts?select=slot,name,multi', {method: 'GET'})
      ]);
    }).then(function(got){
      if(!authSession || authSession.uid !== uid) return '';
      if(got[0].some(hasData)) skipFirstGuide();
      return applySync(meta, got[0], got[1], choices);
    });
  }

  function applySync(meta, records, accountRows, choices){
    var server = {}, rows = {}, ids = {};
    records.forEach(function(r){ server[r.slot] = r; ids[r.slot] = true; });
    accountRows.forEach(function(a){ rows[a.slot] = a; ids[a.slot] = true; });
    accounts.list.forEach(function(a){ ids[a.id] = true; });
    if(records.some(function(r){ return r.schema_version > SCHEMA_VERSION; })) return 'old';

    var uploads = [], downloads = [], drops = [], conflicts = [];
    Object.keys(ids).map(Number).sort(function(a, b){ return a - b; }).forEach(function(id){
      var local = accounts.list.some(function(a){ return a.id === id; });
      var srv = server[id], base = meta.slots[id], choice = choices[id];
      if(!local){ downloads.push(id); return; }
      var mine = accountRecords(id);
      // 올리지 않는 옛 키만 있는 기기는 빈 것으로 본다
      var mineHas = hasData(toServer(mine));
      if(!srv){
        // 다른 기기에서 지운 것(부계정 삭제, 처음 상태로 되돌리기)은 다시 올리지 않고 묻는다
        if(base && base.rev && !rows[id] && (mineHas || id !== 1)){
          if(choice === 'server') drops.push(id);
          else if(choice === 'local') uploads.push({id: id, rev: 0});
          else conflicts.push({id: id, mine: mine});
        } else if(mineHas) uploads.push({id: id, rev: 0});
        else if(!rows[id]) delete meta.slots[id];
        return;
      }
      var mineHash = localHash(id), theirHash = serverHash(srv);
      if(mineHash === theirHash){ meta.slots[id] = Object.assign(base || {}, {rev: srv.rev, hash: theirHash}); return; }
      var serverChanged = !base || !base.rev || srv.rev !== base.rev;
      var localChanged = !base || !base.rev || mineHash !== base.hash;
      var fresh = !base || !base.rev;
      if(!serverChanged || (fresh && !hasData(srv))) uploads.push({id: id, rev: srv.rev});
      else if(!localChanged || (fresh && !mineHas)) downloads.push(id);
      else if(choice === 'local') uploads.push({id: id, rev: srv.rev});
      else if(choice === 'server') downloads.push(id);
      else conflicts.push({id: id, mine: mine, theirs: srv});
    });
    if(conflicts.length){
      syncHeld = true;
      askConflicts(conflicts);
      return 'choose';
    }

    var changedHere = downloads.length > 0 || drops.length > 0;
    if(changedHere){
      // 창에서 뭔가 입력하는 중이면 화면을 새로 열지 않고 조금 뒤에 다시 한다
      if(document.getElementById('ovl') && !Object.keys(choices).length){ syncSoon(); return ''; }
      applyDownloads(meta, server, rows, downloads, drops);
    }

    var chain = Promise.resolve();
    uploads.forEach(function(u){
      chain = chain.then(function(){
        var body = toServer(accountRecords(u.id));
        return rpc('save_record', {p_slot: u.id, p_state: body.state, p_wait: body.wait, p_expected_rev: u.rev,
          p_schema_version: SCHEMA_VERSION}).then(function(rev){
          meta.slots[u.id] = Object.assign(meta.slots[u.id] || {}, {rev: rev, hash: serverHash(body)});
          saveMeta(meta);
        });
      });
    });
    return chain.then(function(){ return syncNames(meta, rows); }).then(function(){
      meta.at = Date.now();
      saveMeta(meta);
      if(changedHere || meta.reload){
        delete meta.reload;
        saveMeta(meta);
        try{
          localStorage.setItem(PULLED_KEY, String(Date.now()));
          sessionStorage.setItem('pikminSynced', '1');
        }catch(e){}
        location.reload();
      }
      return 'ok';
    });
  }

  // 서버 기록을 기기에 쓴다. 쓰기 전에 지금 기기 기록을 통째로 남긴다(실패하면 아무것도 안 바꾼다)
  function applyDownloads(meta, server, rows, downloads, drops){
    localStorage.setItem(BEFORE_SYNC_KEY, JSON.stringify(backupPayload()));
    downloads.forEach(function(id){
      var srv = server[id], row = rows[id];
      if(!accounts.list.some(function(a){ return a.id === id; })){
        accounts.list.push({id: id, name: (row && row.name) || ''});
        accounts.list.sort(function(a, b){ return a.id - b.id; });
        if(row && row.multi) accounts.multi = true;
        meta.slots[id] = {name: (row && row.name) || ''};
      }
      if(!srv) return;
      var mine = accountRecords(id);
      [['pikminDecoState_v2', 'state'], ['pikminDecoWait_v1', 'wait']].forEach(function(x){
        var next = {};
        Object.keys(mine[x[1]]).forEach(function(k){ if(k.indexOf('::') < 0) next[k] = mine[x[1]][k]; });
        Object.assign(next, cleanRecord(convertRecord(srv[x[1]], COLOR_NAMES)));
        localStorage.setItem(x[0] + accountSuffix(id), JSON.stringify(next));
        // 지금 계정은 메모리의 값도 바꿔야 새로 열기 전에 옛 값이 다시 저장되지 않는다
        if(id === accounts.current){ if(x[1] === 'state') state = next; else waitState = next; }
      });
      meta.slots[id] = Object.assign(meta.slots[id] || {}, {rev: srv.rev, hash: serverHash(srv)});
    });
    drops.forEach(function(id){
      if(id === 1){ // 본계정은 남기고 기록만 비운다
        ['pikminDecoState_v2', 'pikminDecoWait_v1'].forEach(function(k){ localStorage.setItem(k + accountSuffix(1), '{}'); });
        if(accounts.current === 1){ state = {}; waitState = {}; }
        delete meta.slots[id];
        return;
      }
      ['pikminDecoState_v2', 'pikminDecoWait_v1'].forEach(function(k){ localStorage.removeItem(k + accountSuffix(id)); });
      accounts.list = accounts.list.filter(function(a){ return a.id !== id; });
      if(accounts.current === id) accounts.current = 1;
      delete meta.slots[id];
    });
    saveAccounts();
  }

  // 계정 이름과 부계정 사용 여부: 이 기기에서 바꾼 것은 올리고, 아니면 서버 것을 받는다
  function syncNames(meta, rows){
    var push = [], adopted = false;
    var serverMulti = Object.keys(rows).some(function(k){ return rows[k].multi; });
    var multiChanged = meta.multi !== undefined && accounts.multi !== meta.multi;
    if(!multiChanged && serverMulti !== accounts.multi && (meta.multi !== undefined || serverMulti) && Object.keys(rows).length){
      accounts.multi = serverMulti;
      if(!serverMulti && accounts.current !== 1){ accounts.current = 1; meta.reload = true; }
      adopted = true;
    }
    accounts.list.forEach(function(a){
      var row = rows[a.id], slot = meta.slots[a.id] || (meta.slots[a.id] = {});
      var renamed = slot.name !== undefined ? a.name !== slot.name : !!a.name;
      if(row && !renamed && row.name !== a.name){ a.name = row.name; adopted = true; }
      if(renamed || multiChanged || (!row && (a.name || accounts.multi)) || (row && row.multi !== accounts.multi))
        push.push({user_id: authSession.uid, slot: a.id, name: a.name, multi: accounts.multi});
      slot.name = a.name;
    });
    meta.multi = accounts.multi;
    if(adopted){ saveAccounts(); syncAccountUi(); }
    if(!push.length) return Promise.resolve();
    return userFetch('/rest/v1/game_accounts?on_conflict=user_id,slot', {body: push, prefer: 'resolution=merge-duplicates'});
  }

  // 이 기기의 내용이 서버에 모두 올라갔는지 확인한다(로그아웃하며 지우기 전에)
  function savedOnServer(){
    if(!syncReady()) return Promise.resolve(false);
    syncHeld = false;
    return new Promise(function(done){
      (function start(){
        if(syncing){ setTimeout(start, 300); return; } // 돌고 있는 동기화가 끝난 뒤에 한 번 더 맞춘다
        syncNow({force: true}).then(function(){
          var meta = loadMeta();
          done(syncStatus === 'ok' && meta.user === authSession.uid && !meta.removed.length && accounts.list.every(function(a){
            var slot = meta.slots[a.id] || {};
            if(slot.name !== undefined && slot.name !== a.name) return false;
            return !hasData(toServer(accountRecords(a.id))) || slot.hash === localHash(a.id);
          }));
        });
      })();
    });
  }
  // 이 기기의 기록만 지운다. 화면 설정은 남긴다
  function removeLocalRecords(){
    var own = new RegExp('^pikminDeco(State|Wait|Accounts|Backup|BeforeSync|BeforeFix|Sync|SyncLater|RecentSearch)(_v\\d+)?' +
      KEY_SUFFIX + '(_acc\\d+)?$');
    clearSync();
    try{
      Object.keys(localStorage).forEach(function(k){ if(own.test(k)) localStorage.removeItem(k); });
      // 베타·관리자는 비어 있으면 원본 기록을 복사해 오므로 빈 값을 남긴다
      if(KEY_SUFFIX) ['pikminDecoState_v2', 'pikminDecoWait_v1'].forEach(function(k){ localStorage.setItem(k + KEY_SUFFIX, '{}'); });
      localStorage.setItem(PULLED_KEY, String(Date.now())); // 다른 탭도 새로 열어 지운 기록이 되살아나지 않게
    }catch(e){}
  }

  // 획득 데코: 수집함으로 남은 종류(지금 0마리여도 센다). 획득 마릿수: 지금 가진 데코 피크민
  function recordSummary(r){
    var got = {}, total = 0;
    Object.keys(r.state).forEach(function(k){
      var v = r.state[k];
      if(/^(rare|pin::|migrated::)/.test(k)) return;
      if(/::seen$/.test(k)){ if(v) got[k.slice(0, -6)] = true; return; }
      if(typeof v !== 'number' || v <= 0) return;
      got[k] = true; total += v;
    });
    return '획득 데코 ' + Object.keys(got).length + '종 · 획득 마릿수 ' + total + '마리';
  }
  function askConflicts(list){
    var body = '<p class="set-note">기기와 서버의 기록이 달라요. 계정마다 쓸 쪽을 골라 주세요. 고르지 않은 쪽은 덮어써져요.</p>' +
      list.map(function(c){
        var a = accounts.list.find(function(x){ return x.id === c.id; });
        function pick(value, title, desc){
          return '<label class="sync-pick"><input type="radio" name="sync' + c.id + '" value="' + value + '"><span><b>' + title +
            '</b><small>' + desc + '</small></span></label>';
        }
        return '<div class="sync-acc"><h4>' + esc(accountName(a)) + '</h4>' +
          pick('local', '이 기기 기록', recordSummary(toServer(c.mine))) +
          (c.theirs ? pick('server', '서버 기록', recordSummary(c.theirs) + ' · ' + stampText(Date.parse(c.theirs.updated_at)) + ' 저장')
            : pick('server', '여기서도 삭제', '다른 기기에서 지웠어요')) + '</div>';
      }).join('');
    openModal('기록 고르기', body, {
      locked: true, okLabel: '적용', cancelLabel: '나중에',
      onCancel: function(){ setSyncStatus('choose'); },
      onSubmit: function(){
        var choices = {};
        var missing = list.some(function(c){
          var on = document.querySelector('input[name="sync' + c.id + '"]:checked');
          if(on) choices[c.id] = on.value;
          return !on;
        });
        if(missing){ toast('계정마다 하나씩 골라 주세요.'); return false; }
        closeModal();
        syncHeld = false;
        syncNow(choices);
        return false;
      }
    });
  }
  // 이 기기 기록을 다른 로그인 계정으로 맞췄던 경우
  function askOwner(){
    openModal('다른 계정의 기록', '<div class="waiting-hint">이 기기의 기록은 <b>다른 로그인 계정</b>과 맞춰 둔 것이에요. ' +
      '지금 계정(' + esc(authSession.email) + ')에도 이 기록을 쓸까요?</div>', {
      locked: true, okLabel: '이 계정에 쓰기', cancelLabel: '로그아웃',
      onCancel: function(){ signOut(); },
      onSubmit: function(){
        closeModal();
        saveMeta({user: authSession.uid, slots: {}, removed: []});
        syncHeld = false;
        syncNow();
        return false;
      }
    });
  }
  // 고르기를 미뤘거나 직접 누른 경우
  // force: 창(설정)이 열려 있어도 바로 내려받는다
  function syncAgainNow(){ syncHeld = false; syncNow({force: true}); }

  document.addEventListener('visibilitychange', function(){
    if(!document.hidden) syncNow();
    else if(syncTimer) syncNow();
  });
  window.addEventListener('online', function(){
    if(AUTH_CONFIG && authSession && authMember === null) checkMember(false).catch(function(){});
    else syncNow();
  });
  window.addEventListener('storage', function(e){ if(e.key === PULLED_KEY) location.reload(); });
