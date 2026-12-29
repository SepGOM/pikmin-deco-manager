  // ---------- 데코 구성 게시본 (설계_데코관리.md) ----------
  // 운영자가 게시한 구성을 받아 기기에 두고 다음에 열 때부터 쓴다. 파일에 든 구성보다 판(rev)이 새것일 때만 쓴다.
  // 앱은 지금 가진 구성으로 바로 그리고, 네트워크를 기다리지 않는다.
  var CATALOG_CHECK_MS = 10 * 60 * 1000; // 홈 화면 앱은 오래 켜 두므로, 다시 볼 때 이 간격으로 확인한다
  var catalogCheckedAt = 0;

  function validCatalog(c){
    function text(v){ return typeof v === 'string' && !!v; }
    function filled(a){ return Array.isArray(a) && a.length > 0; }
    function group(g){
      return !!g && g.id !== undefined && text(g.name) && Array.isArray(g.items) && g.items.every(function(it){
        return !!it && text(it.id) && text(it.name) && filled(it.colors);
      });
    }
    return !!c && typeof c.rev === 'number' && c.goal > 0 && filled(c.colors) &&
      c.colors.every(function(x){ return x && text(x.key) && text(x.hex); }) &&
      filled(c.locations) && c.locations.every(group) && filled(c.specialGroups) && c.specialGroups.every(group);
  }
  // 01-core.js가 시작할 때 부른다. 파일 구성이 같거나 더 새것이면(새로 배포함) 받아 둔 것은 버린다
  function newestCatalog(builtin){
    var cached = null;
    try{ cached = JSON.parse(localStorage.getItem(PUBLISHED_KEY) || 'null'); }catch(e){}
    if(validCatalog(cached) && cached.rev > (builtin.rev || 0)) return cached;
    try{ localStorage.removeItem(PUBLISHED_KEY); }catch(e){}
    return builtin;
  }
  function keepCatalog(data){
    try{ localStorage.setItem(PUBLISHED_KEY, JSON.stringify(data)); return true; }catch(e){ return false; }
  }
  // have보다 새 판이 있으면 그 구성, 없으면 null
  function fetchCatalog(have){
    return authFetch('/rest/v1/rpc/get_catalog', {body: {p_have: have}}).then(function(res){
      var data = res && res.data;
      return validCatalog(data) && data.rev > have ? data : null;
    });
  }
  // 지금 화면에 보이는 것만 뽑는다. 숨겨 둔 데코만 더해진 판은 알리지 않는다
  function catalogView(c){
    var ids = {}, parts = [], today = todayKey();
    c.locations.concat(c.specialGroups).forEach(function(g){
      if(!isReleased(g)) return;
      // 시작 전인 복각도 "복각 예정"으로 보이므로 함께 본다
      var pins = (g.pins || []).filter(function(p){ return (p.from <= today || isRerunPin(p)) && (!p.to || p.to >= today); });
      parts.push([g.id, g.name, !!g.unsure, !!g.adminPinned, pins]);
      g.items.filter(isReleased).forEach(function(it){
        ids[it.id] = true;
        parts.push([it.id, it.name, it.colors, it.colorTargets, !!it.isRare, !!it.optional, it.rowLayout, it.comboOrder]);
      });
    });
    return {ids: ids, text: stableText(parts)}; // 서버를 거치면 객체의 키 순서가 바뀐다
  }
  function catalogNews(before, after){
    var a = catalogView(before), b = catalogView(after);
    if(Object.keys(b.ids).some(function(id){ return !a.ids[id]; })) return '새 데코가 추가됐어요';
    return a.text === b.text ? '' : '데코 목록이 바뀌었어요';
  }
  function showCatalogBar(news){
    document.getElementById('catalogBarText').textContent = news;
    document.getElementById('catalogBar').hidden = false;
  }
  function checkCatalog(){
    if(!AUTH_CONFIG || Date.now() - catalogCheckedAt < CATALOG_CHECK_MS) return;
    catalogCheckedAt = Date.now();
    fetchCatalog(DEFAULT_CATALOG.rev || 0).then(function(data){
      if(!data || !keepCatalog(data)) return;
      var news = catalogNews(DEFAULT_CATALOG, data);
      if(news) showCatalogBar(news);
    }).catch(function(){}); // 연결이 없거나 서버에 함수가 없으면 지금 구성을 그대로 쓴다
  }
  // 새 판 알림: 켜 둔 화면에는 새 코드가 적용되지 않으므로, 다시 볼 때 확인해 새로고침을 권한다(저절로 새로고침하지 않는다)
  var BUILD_ID = '';  // build.py가 넣는다. 관리자 파일처럼 비어 있으면 확인하지 않는다
  var buildCheckedAt = 0, buildFound = '', buildLater = '';
  function checkBuild(){
    if(!BUILD_ID || Date.now() - buildCheckedAt < CATALOG_CHECK_MS) return;
    buildCheckedAt = Date.now();
    fetch(APP_MODE === 'user' ? 'version.json' : 'version_beta.json', {cache: 'no-store'}).then(function(res){
      return res.ok ? res.json() : null;
    }).then(function(latest){
      if(!latest || !latest.build || latest.build === BUILD_ID || latest.build === buildLater) return;
      buildFound = latest.build;
      showCatalogBar('새 버전이 나왔어요');
    }).catch(function(){}); // 연결이 없으면 다음에 다시 본다
  }
  document.getElementById('catalogBarAct').addEventListener('click', function(){ location.reload(); });
  document.getElementById('catalogBarLater').addEventListener('click', function(){
    document.getElementById('catalogBar').hidden = true;
    buildLater = buildFound; // 이 판은 다시 묻지 않는다
  });
