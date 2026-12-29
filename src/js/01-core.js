(function(){
  "use strict";
  var BUILTIN_CATALOG = JSON.parse(document.getElementById('catalog-data').textContent);
  var DEFAULT_CATALOG = BUILTIN_CATALOG; // 받아 둔 게시본이 더 새것이면 아래에서 바꾼다
  // 이 파일의 종류. build.py가 index_beta.html로 관리자용/유저용 파일을 만들 때 바꾼다.
  //   beta: 개발용 사본(유저용과 같은 기능, 저장만 따로) / admin: 구성 편집과 관리자 고정 / user: 배포용(구성 고정, 편집 없음)
  //   deco: 데코 관리 화면(deco.html). 관리자처럼 편집하고 서버에 게시한다
  var APP_MODE = 'beta';
  // 아래 두 값은 build.py가 만들 때 채운다
  var APP_VERSION = 'dev';
  var FEEDBACK_URL = "https://forms.gle/fq5nugGGC56oWCoC9";
  var SUPPORT_EMAIL = "support@mybloomdeco.app";
  // 구성 편집 같은 관리자 기능은 관리자용 파일에서만 켠다. 베타는 유저용과 똑같이 동작한다.
  var IS_DECO = APP_MODE === 'deco';
  var IS_USER = APP_MODE !== 'admin' && !IS_DECO;
  // 유저용은 원래 저장 키를 그대로 써서 기존 기록이 이어진다. 나머지는 따로 저장하며,
  // 처음 열 때만(해당 키가 비어 있을 때) 같은 브라우저의 원본 데이터를 복사해 온다.
  var KEY_SUFFIX = APP_MODE === 'user' ? '' : '_' + APP_MODE;
  if(KEY_SUFFIX && !IS_DECO){ // 데코 관리 화면에는 개인 기록이 필요 없다
    var seedKeys = ['pikminDecoState_v2','pikminDecoWait_v1','pikminDecoDashView_v1','pikminDecoFold_v1'];
    seedKeys.forEach(function(k){
      try{
        if(localStorage.getItem(k + KEY_SUFFIX) === null){
          var v = localStorage.getItem(k);
          if(v !== null) localStorage.setItem(k + KEY_SUFFIX, v);
        }
      }catch(e){}
    });
  }
  var PUBLISHED_KEY = 'pikminDecoPublished_v1' + KEY_SUFFIX; // 받아 둔 게시본(11-catalog.js)
  DEFAULT_CATALOG = newestCatalog(BUILTIN_CATALOG);
  // ---------- 계정(부계정) ----------
  // 기록(데코·일반 피크민)은 계정마다 따로 두고, 백업·구성·화면 설정은 함께 쓴다.
  // 1번(본계정)은 원래 저장 키를 그대로 써서 기존 기록이 이어진다. 계정을 바꾸면 새로 연다(reload).
  var ACCOUNTS_KEY = 'pikminDecoAccounts_v1' + KEY_SUFFIX;
  var accounts = null;
  try { accounts = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || 'null'); } catch(e){}
  if(!accounts || !Array.isArray(accounts.list) || !accounts.list.length) accounts = {multi:false, current:1, list:[{id:1, name:''}]};
  if(accounts.list.length < 2) accounts.multi = false; // 남은 부계정이 없으면 부계정 사용을 끈다
  if(!accounts.multi || !accounts.list.some(function(a){ return a.id === accounts.current; })) accounts.current = 1;
  function saveAccounts(){ try{ localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts)); }catch(e){} syncSoon(); }
  function accountSuffix(id){ return KEY_SUFFIX + (id === 1 ? '' : '_acc' + id); }
  function accountDefaultName(id){ return id === 1 ? '본계정' : '계정 ' + (id - 1); }
  function accountName(a){ return a.name || accountDefaultName(a.id); }
  function currentAccount(){ return accounts.list.find(function(a){ return a.id === accounts.current; }); }
  var ACC_SUFFIX = accountSuffix(accounts.current);
  var CATALOG_KEY = 'pikminDecoCatalog_v2' + KEY_SUFFIX;
  var STATE_KEY = 'pikminDecoState_v2' + ACC_SUFFIX;

  function deepClone(o){ return JSON.parse(JSON.stringify(o)); }
  function uid(prefix){
    return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2,7);
  }
  // 스페셜 데코는 원래 "카테고리 이름 = 데코 이름"이었던 항목들이라 (마리오 모자,
  // 화투(볼륨1) 등), 위치 탭처럼 데코 하나당 카테고리 하나로 나눠준다. 다중 세트로
  // 쪼갠 항목(예: "화투(볼륨1) #1"...)은 " #N" 접미사를 떼고 원래 이름으로 다시 묶는다.
  function regroupSpecialByName(items){
    var order = [];
    var map = {};
    (items || []).forEach(function(it){
      var base = it.name.replace(/ #\d+$/, '');
      if(!map[base]){ map[base] = []; order.push(base); }
      map[base].push(it);
    });
    return order.map(function(name){ return {id: uid('sg'), name: name, items: map[name]}; });
  }

  var CATALOG, storedCatalog = null;
  try { storedCatalog = JSON.parse(localStorage.getItem(CATALOG_KEY) || 'null'); } catch(e){}
  // 유저용은 파일에 든 구성만 쓴다. 기기에 남은 예전 구성은 기록을 옮길 때만 참고한다
  CATALOG = (IS_USER || !storedCatalog) ? deepClone(DEFAULT_CATALOG) : storedCatalog;
  if(!CATALOG.goal) CATALOG.goal = 5;
  if(!CATALOG.colors) CATALOG.colors = deepClone(DEFAULT_CATALOG.colors);
  if(!CATALOG.specialGroups){
    // first-time migration from the very original flat array
    CATALOG.specialGroups = regroupSpecialByName(CATALOG.special || []);
  } else if(CATALOG.specialGroups.length === 1 && CATALOG.specialGroups[0].id === 'sg-1' && CATALOG.specialGroups[0].name === '스페셜'){
    // one-time fix: an earlier version of this app lumped every special deco
    // into a single "스페셜" bucket - split it back into one category per deco.
    CATALOG.specialGroups = regroupSpecialByName(CATALOG.specialGroups[0].items);
  }
  // 일회성 정리: 예전에 이미지 표시 기능을 만들다가 완전히 뺐는데, 아이템마다
  // 들고 있던 이미지 경로 맵(images)은 그대로 남아 있었다. 화면엔 전혀 안
  // 쓰이면서 용량만 차지하고 내보내기(백업)에도 그대로 실리니 완전히 지운다.
  // 가져오기로 예전 백업을 불러올 때도 다시 필요하므로 함수로 빼둔다.
  function stripCatalogImages(){
    var stripped = false;
    CATALOG.locations.concat(CATALOG.specialGroups).forEach(function(g){
      g.items.forEach(function(it){
        if('images' in it){ delete it.images; stripped = true; }
      });
    });
    return stripped;
  }
  // 베타에서 잠깐 쓰던 "공개일"(releaseFrom)은 숨김 + 공개일로 옮긴다
  function migrateReleaseDates(){
    var moved = false;
    (CATALOG.specialGroups || []).forEach(function(g){
      [g].concat(g.items).forEach(function(x){
        if(x.releaseFrom){ x.hidden = true; x.openOn = x.releaseFrom; delete x.releaseFrom; moved = true; }
      });
    });
    return moved;
  }
  // 저장해 둔 구성에 불확실한 일반 피크민 설정이 아직 없으면 기본 구성을 따른다(편집에서 끄면 false로 남는다)
  function defaultUnsure(){
    var set = false;
    CATALOG.locations.forEach(function(g){
      if(g.unsure === undefined && DEFAULT_CATALOG.locations.some(function(d){ return d.id === g.id && d.unsure; })){
        g.unsure = true; set = true;
      }
    });
    return set;
  }
  // 오타 정정: 기기에 저장된 구성(관리자)과 예전 백업에도 반영한다. 기록은 아이템 ID에 연결돼 그대로 남는다
  function fixCatalogTypos(){
    var fixed = false;
    (CATALOG.locations || []).forEach(function(g){
      if(g.name === '맥시코 레스토랑'){ g.name = '멕시코 레스토랑'; fixed = true; }
      (g.items || []).forEach(function(it){
        if(it.name === '공항 수화물 태그'){ it.name = '공항 수하물 태그'; fixed = true; }
      });
    });
    return fixed;
  }
  if([stripCatalogImages(), migrateReleaseDates(), defaultUnsure(), fixCatalogTypos()].indexOf(true) !== -1) saveCatalog();

  // 기록 값은 화면의 HTML에 들어가므로 숫자, 참/거짓, 문자 목록만 받는다. 가져온 백업이나 서버 기록에
  // 태그가 든 문자열이 있으면 버린다(실행되면 저장된 로그인을 읽을 수 있다)
  function cleanRecord(obj){
    var out = {};
    if(!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    Object.keys(obj).forEach(function(k){
      var v = obj[k];
      if(typeof v === 'string' && /^\d+$/.test(v)) v = Number(v);
      if(typeof v === 'boolean' || (typeof v === 'number' && isFinite(v))) out[k] = v;
      else if(Array.isArray(v)) out[k] = v.filter(function(x){ return typeof x === 'string' && !/[<>"'&]/.test(x); });
    });
    return out;
  }
  var state = {};
  try { state = cleanRecord(JSON.parse(localStorage.getItem(STATE_KEY) || '{}')); } catch(e){ state = {}; }
  // 예전(색상별 전역) 대기 피크민 기록은 아이템 단위 구조로 대체됐으니 정리한다
  (function(){
    var hadOld = false;
    Object.keys(state).forEach(function(k){ if(k.indexOf('waiting::')===0){ delete state[k]; hadOld = true; } });
    if(hadOld) try{ localStorage.setItem(STATE_KEY, JSON.stringify(state)); }catch(e){}
  })();
  // 일회성 마이그레이션: 색상별 클리어 조건(이제는 "분할 알 개수")이 지정된
  // 아이템은 예전엔 하나의 통합 카운트(0~조건×5)로 저장됐지만, 이제는 알마다
  // 별도 키(itemId::color::0, ::1 ...)로 나눠 관리한다. 기존 통합 값을 알
  // 하나당 최대 5개씩 순서대로 채워 옮겨준다. 앱 로드 시뿐 아니라 가져오기로
  // 예전 형식 백업을 불러올 때도 다시 필요하므로 함수로 빼둔다.
  function migrateSplitColorCombos(){
    var migrated = false;
    var goalUnit = CATALOG.goal || 5;
    allItemsFlat().forEach(function(it){
      if(!it.colorTargets) return;
      it.colors.forEach(function(c){
        var n = it.colorTargets[c] || 1;
        if(n <= 1) return;
        var oldKey = it.id + '::' + c;
        if(!(oldKey in state)) return;
        var oldVal = state[oldKey];
        delete state[oldKey];
        var remaining = oldVal;
        for(var i=0;i<n && remaining>0;i++){
          var put = Math.min(remaining, goalUnit);
          state[it.id + '::' + c + '::' + i] = put;
          remaining -= put;
        }
        migrated = true;
      });
    });
    if(migrated) saveState();
  }

  var curTab = 'loc';
  var onlyIncomplete = false;
  var searchTerm = '';
  var searchQuery = null; // parseSearchQuery(searchTerm)의 결과 - {ast, colors, displayMode} 또는 null
  // 카테고리 펼침 상태. 평소와 색상/미완료만 필터에서는 사용자가 직접 여닫은 값
  // (openGroupIds)을 그대로 쓴다. 검색어가 있을 때만 "결과가 있는 카테고리를 자동으로
  // 펼친" 임시 상태(filterOpenIds)를 쓰며, 검색어를 지우면 버려져 원래 상태로 돌아간다.
  // 임시 상태는 검색어/필터/탭이 바뀔 때(pendingFreshOpen)만 다시 계산한다 - 대기/데코를
  // 수정하느라 다시 그릴 때마다 접어둔 카테고리가 펼쳐지지 않게 하기 위함.
  var openGroupIds = {};
  var filterOpenIds = {};
  var pendingFreshOpen = false;
  function filterActive(){ return !!(searchTerm || onlyIncomplete || colorFilter); }
  function isGroupOpen(id){
    if(searchTerm && (id in filterOpenIds)) return filterOpenIds[id];
    return !!openGroupIds[id];
  }
  function setGroupOpenState(id, open){
    if(searchTerm) filterOpenIds[id] = open; else openGroupIds[id] = open;
  }
  var editMode = false;
  // 게임에서 이미 해금한 희귀를 표시/취소하는 버튼은 초기 설정 모드에서만 보인다.
  // 평소 화면에서 잘못 눌러 해금되는 일을 막는다. 열 때는 항상 꺼져 있다.
  var setupMode = false;
  var colorFilter = null;

  function saveCatalog(){
    if(!IS_USER) try{ localStorage.setItem(CATALOG_KEY, JSON.stringify(CATALOG)); }catch(e){}
    noteChange();
    if(IS_DECO) updateDecoBar();
  }
  function saveState(){ try{ localStorage.setItem(STATE_KEY, JSON.stringify(state)); }catch(e){} noteChange(); }

  function colorMeta(key){
    for(var i=0;i<CATALOG.colors.length;i++) if(CATALOG.colors[i].key === key) return CATALOG.colors[i];
    return {key:key, hex:'#999999'};
  }
  function getCount(key){ return state[key] || 0; }
  // "수집함"(도감 기록)은 보유 수와 따로 남는다: 한 번이라도 1마리가 되면 기록되고,
  // 돌려보내거나 희귀로 바뀌어 0마리가 돼도 지워지지 않는다. 종류 수·완료·해금 판정은
  // 수집 기록으로, 마릿수와 5마리 달성은 현재 보유 수로 센다. 키를 뒤에 붙이는 건
  // 색상 이름 변경/삭제가 키의 두 번째 칸(색상)을 그대로 따라가게 하기 위함.
  function seenKey(key){ return key + '::seen'; }
  function isCollected(key){ return getCount(key) > 0 || !!state[seenKey(key)]; }
  function setCollected(key, on){ if(on) state[seenKey(key)] = 1; else delete state[seenKey(key)]; }
  var UNSEE_LABEL = '수집함 해제';
  function setCount(key, val){
    val = Math.max(0, Math.min(9999, val|0));
    if(val > 0 || getCount(key) > 0) setCollected(key, true);
    if(val > 0) forgetRareMark(key); // 실제로 보유하게 된 종류는 해금 취소 때 되돌리지 않는다
    if(val === 0) delete state[key]; else state[key] = val;
    saveState();
  }
  function comboKey(itemId, color){ return itemId + '::' + color; }
  // "분할 알 개수": 이 색상을 서로 다른 디자인 여러 개로 따로 추적할지 (기본 1개).
  // 예: 마작패 노랑에 2를 지정하면 노랑 알이 2개 생겨서 각각 독립적으로 관리된다.
  function splitCountFor(item, color){
    return (item && item.colorTargets && item.colorTargets[color]) || 1;
  }
  // 아이템의 색상들을 실제 추적 단위(콤보)로 펼친다. 분할 안 된 색상은 기존 키
  // (itemId::color) 그대로 콤보 1개, 분할된 색상은 itemId::color::0, ::1 ... 로
  // 나뉜 콤보 여러 개가 된다. 콤보 하나는 항상 클리어 1개 · 목표(5세트) CATALOG.goal개다.
  function comboToken(cb){ return cb.idx==null ? cb.color : (cb.color + '::' + cb.idx); }
  function itemCombos(item){
    var natural = [];
    item.colors.forEach(function(c){
      var n = splitCountFor(item, c);
      if(n <= 1){
        natural.push({color:c, idx:null, key: comboKey(item.id, c)});
      } else {
        for(var i=0;i<n;i++){
          natural.push({color:c, idx:i, key: comboKey(item.id, c) + '::' + i});
        }
      }
    });
    if(!item.comboOrder || !item.comboOrder.length) return natural;
    // 사용자가 편집모드에서 알끼리 순서를 직접 바꿔놨다면(item.comboOrder), 색상별로
    // 뭉쳐있지 않고 마작패 실물 패 순서처럼 색이 섞여도 그 순서를 그대로 따른다.
    // 색상 삭제·알 개수 변경 등으로 더는 존재하지 않는 토큰은 무시하고, comboOrder에
    // 없는 새 콤보는 뒤에 그대로 붙여서 자동으로 맞춰준다.
    var byToken = {};
    natural.forEach(function(cb){ byToken[comboToken(cb)] = cb; });
    var ordered = [], used = {};
    item.comboOrder.forEach(function(token){
      var cb = byToken[token];
      if(cb && !used[token]){ ordered.push(cb); used[token] = true; }
    });
    natural.forEach(function(cb){
      var token = comboToken(cb);
      if(!used[token]) ordered.push(cb);
    });
    return ordered;
  }
  // 색상 하나에 딸린 콤보 기록(분할 여부와 무관하게)을 전부 지운다 - 아이템/색상/
  // 카테고리 삭제나, 분할 알 개수 자체가 바뀌어 예전 기록이 새 구조와 안 맞을 때 사용.
  function deleteCombosForN(itemId, color, n){
    if(n <= 1){
      delete state[comboKey(itemId, color)];
      setCollected(comboKey(itemId, color), false);
    } else {
      for(var i=0;i<n;i++){
        delete state[comboKey(itemId, color) + '::' + i];
        setCollected(comboKey(itemId, color) + '::' + i, false);
      }
    }
  }
  // 희귀 짝 연동처럼 "이 색상의 대표 콤보 하나"가 필요할 때 - 분할 안 됐으면 그대로,
  // 분할됐으면 첫 번째 알을 대표로 삼는다.
  function primaryComboKeyFor(item, color){
    var n = splitCountFor(item, color);
    return n <= 1 ? comboKey(item.id, color) : comboKey(item.id, color) + '::0';
  }
  // 대기 중인 피크민은 이미 "어떤 카테고리의 어떤 데코"로 태어날지 정해져 있으므로,
  // 색상 하나에 뭉뚱그리지 않고 그 아이템(콤보)에 바로 묶어서 관리한다.
  // 위치 데코 제작 재료 개념이라 위치 탭 아이템에서만 관리한다.
  var WAIT_KEY = 'pikminDecoWait_v1' + ACC_SUFFIX;
  var waitState = {};
  try { waitState = cleanRecord(JSON.parse(localStorage.getItem(WAIT_KEY) || '{}')); } catch(e){ waitState = {}; }
  function saveWaitState(){ try{ localStorage.setItem(WAIT_KEY, JSON.stringify(waitState)); }catch(e){} noteChange(); }
  // 일반 피크민은 칩(콤보)마다 따로 적고 키는 콤보 키와 같다. 한 색이 여러 칸이면
  // color 자리에 comboToken(색::번호)을 넣는다. 색 전체의 합은 itemWait.
  function getWait(itemId, color){ return waitState[comboKey(itemId,color)] || 0; }
  function itemWait(item, color){
    var n = splitCountFor(item, color);
    if(n <= 1) return getWait(item.id, color);
    var sum = 0;
    for(var i=0;i<n;i++) sum += getWait(item.id, color + '::' + i);
    return sum;
  }
  function deleteWaitsFor(itemId, color){
    var plain = comboKey(itemId, color);
    Object.keys(waitState).forEach(function(k){ if(k === plain || k.indexOf(plain + '::') === 0) delete waitState[k]; });
  }
  // 칸 구성과 맞지 않는 일반 피크민(예전의 색별 기록, 분할 알 개수를 바꾼 데코)을 옮긴다.
  // 어느 칸인지 알 수 없으므로 불확실을 쓰는 곳은 불확실한 일반 피크민으로, 아니면 첫 칸에 둔다.
  function normalizeSlotWaits(){
    var changed = false;
    CATALOG.locations.forEach(function(g){
      g.items.forEach(function(it){
        it.colors.forEach(function(c){
          var n = splitCountFor(it, c), plain = comboKey(it.id, c), extra = 0;
          Object.keys(waitState).forEach(function(k){
            if(k.indexOf(plain + '::') !== 0) return;
            if(n > 1 && Number(k.slice(plain.length + 2)) < n) return;
            extra += waitState[k]; delete waitState[k];
          });
          if(n > 1 && waitState[plain]){ extra += waitState[plain]; delete waitState[plain]; }
          if(!extra) return;
          var key = n <= 1 ? plain : g.unsure ? comboKey(unsureId(g), c) : plain + '::0';
          waitState[key] = (waitState[key] || 0) + extra;
          changed = true;
        });
      });
    });
    if(changed) saveWaitState();
  }

