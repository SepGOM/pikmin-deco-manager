  // ---------- 데코 관리 (deco.html, 설계_데코관리.md) ----------
  // 편집 화면은 관리자용과 같고, 고친 구성(초안)을 서버에 게시한다. 초안은 고치기 시작한 판(rev)을 함께 갖는다.
  // 앱이 저장한 로그인은 읽기만 한다. 여기서 토큰을 새로 받으면 앱의 로그인이 풀릴 수 있다.
  // 막는 일은 서버의 게시 함수가 하고, 이 화면의 가림막은 길 안내다.
  var DECO_CONFIG = null; // build.py가 deco.html에만 채운다: {url, key, authKey}. 베타는 prod {url, key}도
  var DECO_DONE_KEY = 'pikminDecoPublishedNow';
  var DECO_IMPORTED_KEY = 'pikminDecoImportedNow';
  var decoBusy = false;

  function decoSession(){
    var session = null;
    try{ session = JSON.parse(localStorage.getItem(DECO_CONFIG.authKey) || 'null'); }catch(e){}
    return session && session.access && session.expiresAt - Date.now() > 10000 ? session : null;
  }
  function decoCall(name, body){
    var session = decoSession();
    if(!session) return Promise.reject(new Error('expired'));
    return authFetch('/rest/v1/rpc/' + name, {body: body || {}, token: session.access});
  }
  function decoError(err){
    var text = String((err && err.message) || '');
    if(text === 'expired' || (err && err.status === 401)) return '로그인 시간이 지났어요. 앱을 한 번 열었다가 돌아와 주세요. 고친 내용은 남아 있어요.';
    if(text === 'not_admin') return '운영자 계정이 아니거나 Google 로그인이 아니에요.';
    if(text === 'rev_conflict') return '그 사이에 다른 판이 게시됐어요. 화면을 새로고침해 주세요.';
    if(text.indexOf('released_removed: ') === 0) return '공개한 데코는 지우거나 색·알 수를 줄일 수 없어요. 숨김을 써 주세요: ' + text.slice(18);
    if(text.indexOf('bad_catalog: ') === 0) return text.slice(13);
    if(err && err.status === 404) return '서버에 게시 함수가 아직 없어요(supabase/06_catalog_publish.sql).';
    if(err && err.status) return '서버 오류가 났어요: ' + text.slice(0, 120); // 원인을 알 수 있게 서버 문구를 보인다
    return '서버에 연결하지 못했어요.';
  }
  function decoBlock(text){
    document.getElementById('decoGateText').textContent = text;
    document.getElementById('decoGate').hidden = !text;
  }

  // 판 base에서 초안 draft까지 바뀐 것. 사람이 읽을 줄 목록으로 돌려준다
  function catalogChanges(base, draft){
    function index(c){
      var items = {}, groups = {}, order = [];
      c.locations.concat(c.specialGroups).forEach(function(g){
        var head = {};
        Object.keys(g).forEach(function(k){ if(k !== 'items') head[k] = g[k]; });
        groups[g.id] = {name: g.name, text: stableText(head)};
        order.push(g.id);
        g.items.forEach(function(it){
          items[it.id] = {item: it, group: g, text: stableText(it) + '|' + g.id};
          order.push(it.id);
        });
      });
      return {items: items, groups: groups, order: order};
    }
    function label(x){ return x.group.name + ' › ' + x.item.name; }
    function openText(x){
      var list = [x.group, x.item].filter(function(y){ return !isReleased(y); });
      if(!list.length) return '바로 공개';
      var days = list.map(function(y){ return y.openOn; });
      return days.every(Boolean) ? dayShort(days.sort().pop()) + ' 공개' : '숨김';
    }
    var a = index(base), b = index(draft), out = [];
    Object.keys(b.items).forEach(function(id){
      var x = b.items[id];
      if(!a.items[id]) out.push({kind: '추가', text: label(x) + ' · 색 ' + x.item.colors.length + ' · ' + openText(x), open: openText(x) === '바로 공개'});
      else if(a.items[id].text !== x.text) out.push({kind: '수정', text: label(x) + (isReleased(x.item) ? '' : ' · ' + openText(x))});
    });
    Object.keys(a.items).forEach(function(id){
      if(!b.items[id]) out.push({kind: '삭제', text: label(a.items[id])});
    });
    Object.keys(b.groups).forEach(function(id){
      if(a.groups[id] && a.groups[id].text !== b.groups[id].text) out.push({kind: '분류', text: b.groups[id].name + ' (이름·이벤트·숨김)'});
    });
    // 추가·삭제를 빼고도 늘어선 차례가 달라졌는가
    function common(x, other){ return x.order.filter(function(id){ return other.order.indexOf(id) >= 0; }).join(' '); }
    if(common(a, b) !== common(b, a)) out.push({kind: '순서', text: '분류나 데코의 순서'});
    return out;
  }
  function decoDraft(){
    var changes = catalogChanges(DEFAULT_CATALOG, CATALOG);
    return {changes: changes, stale: (CATALOG.rev || 0) !== (DEFAULT_CATALOG.rev || 0)};
  }
  function updateDecoBar(){
    if(!DECO_CONFIG) return;
    var draft = decoDraft(), n = draft.changes.length;
    document.getElementById('decoBarText').textContent = draft.stale && n
      ? '새 판이 게시돼서 이 초안은 게시할 수 없어요'
      : '판 ' + (DEFAULT_CATALOG.rev || 0) + ' · ' + (n ? '바뀐 것 ' + n + '개' : '바뀐 것 없음');
    document.getElementById('decoPublish').disabled = decoBusy || !n || draft.stale;
    document.getElementById('decoDiscard').disabled = decoBusy || !n;
    document.getElementById('decoImport').disabled = decoBusy;
  }
  // 베타: 운영 게시본을 초안으로 가져온다(운영 서버는 읽기만). 개발 서버에만 있는 데코는 숨겨서 남긴다.
  // 공개했던 데코를 빼면 서버가 게시를 거절하기 때문이다
  function mergeImported(mine, theirs){
    var next = deepClone(theirs);
    ['locations', 'specialGroups'].forEach(function(list){
      mine[list].forEach(function(g){
        var target = next[list].find(function(x){ return x.id === g.id; });
        if(!target){
          target = deepClone(g);
          target.hidden = true; delete target.openOn; delete target.pins; delete target.adminPinned;
          next[list].push(target);
          return;
        }
        g.items.forEach(function(it){
          if(target.items.some(function(x){ return x.id === it.id; })) return;
          var kept = deepClone(it);
          kept.hidden = true; delete kept.openOn;
          target.items.push(kept);
        });
      });
    });
    next.rev = DEFAULT_CATALOG.rev || 0; // 게시는 이 서버의 지금 판 위에 한다
    return next;
  }
  function importDraft(){
    var prod = DECO_CONFIG.prod;
    decoBusy = true; updateDecoBar();
    function done(text){ decoBusy = false; updateDecoBar(); if(text) toast(text); }
    fetch(prod.url + '/rest/v1/rpc/get_catalog', {method: 'POST',
      headers: {apikey: prod.key, 'Content-Type': 'application/json'}, body: JSON.stringify({p_have: 0})})
      .then(function(res){ if(!res.ok) throw new Error(res.status); return res.json(); })
      .then(function(res){
        var data = res && res.data;
        if(!validCatalog(data)){ done('운영에 게시한 구성이 없어요.'); return; }
        var next = mergeImported(DEFAULT_CATALOG, data);
        if(!catalogChanges(DEFAULT_CATALOG, next).length){
          if(decoDraft().changes.length) dropDraft(); else done('운영 게시본과 같아요.');
          return;
        }
        localStorage.setItem(CATALOG_KEY, JSON.stringify(next));
        try{ sessionStorage.setItem(DECO_IMPORTED_KEY, '1'); }catch(e){}
        location.reload();
      }).catch(function(){ done('운영 구성을 받지 못했어요.'); });
  }
  function dropDraft(){
    try{ localStorage.removeItem(CATALOG_KEY); }catch(e){}
    location.reload();
  }
  function publishDraft(){
    var draft = decoDraft();
    if(!draft.changes.length || draft.stale) return;
    var opens = draft.changes.some(function(c){ return c.open; });
    openModal('게시할까요?', '<ul class="deco-changes">' + draft.changes.map(function(c){
      return '<li><b>' + c.kind + '</b> ' + esc(c.text) + '</li>';
    }).join('') + '</ul>' + (opens ? '<p class="set-note">바로 공개되는 데코는 게시한 뒤에 지울 수 없고 숨길 수만 있어요.</p>' : ''), {
      okLabel: '게시', onSubmit: function(){
        var data = deepClone(CATALOG);
        decoBusy = true;
        updateDecoBar();
        decoCall('publish_catalog', {p_base: DEFAULT_CATALOG.rev || 0, p_data: data}).then(function(rev){
          data.rev = rev;
          keepCatalog(data);
          try{ sessionStorage.setItem(DECO_DONE_KEY, String(rev)); }catch(e){}
          dropDraft();
        }, function(err){
          decoBusy = false;
          updateDecoBar();
          toast(decoError(err));
        });
      }
    });
  }
  // 운영자인지 확인하고 최신 게시본을 불러온다
  function startDeco(){
    if(!DECO_CONFIG) return;
    document.body.classList.add('deco');
    editMode = true;
    render();
    document.getElementById('decoBar').hidden = false;
    // 앱 주소는 build.py가 가림막의 링크에 넣는다. 홈 화면 앱에는 뒤로 가기가 없어 상단에도 둔다
    document.getElementById('decoBack').href = document.querySelector('#decoGate a').getAttribute('href');
    document.getElementById('decoPublish').addEventListener('click', publishDraft);
    document.getElementById('decoDiscard').addEventListener('click', function(){
      askConfirm('초안을 버리고 게시된 구성으로 돌아갈까요?', dropDraft, {okLabel: '버리기'});
    });
    var importBtn = document.getElementById('decoImport');
    importBtn.hidden = !DECO_CONFIG.prod;
    importBtn.addEventListener('click', function(){
      if(decoDraft().changes.length) askConfirm('지금 초안을 버리고 운영 구성을 가져올까요?', importDraft, {okLabel: '가져오기'});
      else importDraft();
    });
    updateDecoBar();
    try{
      if(sessionStorage.getItem(DECO_IMPORTED_KEY)){
        sessionStorage.removeItem(DECO_IMPORTED_KEY);
        toast('운영 구성을 가져왔어요. 게시하면 베타에 반영돼요.');
      }
      var done = sessionStorage.getItem(DECO_DONE_KEY);
      if(done){ sessionStorage.removeItem(DECO_DONE_KEY); toast('게시했어요 (판 ' + done + ').'); }
    }catch(e){}
    var saved = null;
    try{ saved = localStorage.getItem(DECO_CONFIG.authKey); }catch(e){}
    if(!saved){ decoBlock('로그인이 필요해요. 앱에서 운영자 Google 계정으로 로그인해 주세요.'); return; }
    decoBlock('확인하는 중…');
    decoCall('is_admin').then(function(yes){
      if(yes !== true){ decoBlock(decoError(new Error('not_admin'))); return null; }
      return fetchCatalog(DEFAULT_CATALOG.rev || 0).then(function(data){
        // 새 판을 받았거나, 옛 판에서 남은 초안에 바뀐 것이 없으면 새 판으로 다시 연다
        var clean = !catalogChanges(DEFAULT_CATALOG, CATALOG).length;
        if(data && keepCatalog(data)){
          if(clean) dropDraft(); else location.reload();
          return;
        }
        if(clean && decoDraft().stale){ dropDraft(); return; }
        decoBlock('');
        updateDecoBar();
      });
    }).catch(function(err){ decoBlock(decoError(err)); });
  }
