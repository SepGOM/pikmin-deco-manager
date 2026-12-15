  // ---------- 구성 고정(2026-12)에 따른 기록 옮기기 ----------
  // 합치거나 다시 만든 데코의 예전 기록을 새 자리로 옮긴다. 새 아이템 ID마다
  // [예전 아이템 ID, {색: 알 수}]를 놓일 순서대로 적었고, 같은 색은 화면 순서대로 채운다.
  var MERGED_ITEMS = {"L26-0":[["L26-0",{"파랑":1}],["U-mthgyxotklv6g",{"파랑":1}],["U-mthgyxggjjvm0",{"파랑":1}]],"L28-0":[["L28-0",{"빨강":1,"노랑":1,"파랑":1}],["U-mthgyo5hcty35",{"빨강":1,"노랑":1,"파랑":1}]],"L36-0":[["L36-0",{"노랑":1}],["L36-1",{"노랑":1}],["U-mthdvp4w0hxce",{"노랑":1}],["U-mthdvsl2du6kb",{"노랑":1}],["U-mthdvw4wjy8ge",{"노랑":1}],["U-mthdvzt9hsynf",{"노랑":1}]],"U-mthdw6m9a38sf":[["U-mthdw6m9a38sf",{"노랑":1}],["U-mthdw9zadrqso",{"노랑":1}]],"S-3":[["S-3",{"빨강":1,"노랑":1,"파랑":1,"보라":1,"하양":1,"날개":1,"바위":1}],["U-mthf1zhgd49nu",{"빨강":1,"노랑":1,"파랑":1,"보라":1,"하양":1,"날개":1,"바위":1}]],"S-23":[["S-23",{"빨강":1,"노랑":1,"파랑":1,"보라":2,"하양":2,"날개":1,"바위":1}],["U-mtif10awtugkp",{"파랑":1,"날개":1}],["U-mtif1n1qt2r7q",{"노랑":2,"파랑":1,"보라":1,"하양":2,"날개":1,"바위":2}],["U-mtif4iuxwvta6",{"보라":1,"하양":1,"날개":1,"바위":1}],["U-mtif4rczulsg1",{"빨강":1,"노랑":1,"파랑":1}]],"U-mx4qnsaqu9gwo":[["U-mthg39fefienn",{"빨강":2,"노랑":2,"파랑":2,"보라":2,"하양":1,"날개":2,"바위":2}],["U-mthg463wsnm88",{"빨강":2,"노랑":2,"파랑":2,"보라":1,"하양":2,"날개":2,"바위":2}],["U-mthg4jkk2np1l",{"보라":1}]],"S-39":[["S-39",{"빨강":1}],["U-mthg76hfs6mcr",{"노랑":1}],["U-mx2bptlmivaiw",{"파랑":1}],["U-mthg7fv14kvw2",{"보라":1}]],"U-mx4r88vwhrvh6":[["U-mx4gir4gb99qo",{"빨강":1,"노랑":1,"파랑":1,"보라":1,"하양":1,"날개":1,"바위":1,"얼음":1}]]};
  var MOVED_GROUPS = {'sg-mx4gi4lhhhovo':'sg-mx4r80ipaj1mm'}; // 다시 만든 스페셜 분류(핸드벨)
  var MIGRATED_KEY = 'migrated::2026-12';
  function pinKey(groupId){ return 'pin::' + groupId; }
  // 반환: false = 아직 합치기 전 구성을 쓰는 중이라 옮기지 않은 데코가 있음
  function migrateMergedItems(){
    var allCurrent = true;
    Object.keys(MERGED_ITEMS).forEach(function(targetId){
      var found = findItemAndList(targetId);
      if(!found) return;
      var sources = MERGED_ITEMS[targetId];
      if(sources.some(function(s){ return s[0] !== targetId && findItemAndList(s[0]); })){ allCurrent = false; return; }
      var item = found.item, slots = {}, current = {};
      itemCombos(item).forEach(function(cb){
        (slots[cb.color] = slots[cb.color] || []).push(cb.key);
        current[cb.key] = true;
      });
      // 예전 구성의 기록이 남아 있을 때만 옮긴다
      var hasOld = sources.some(function(s){
        var prefix = s[0] + '::', self = s[0] === targetId;
        return Object.keys(state).some(function(k){
          return k.indexOf(prefix) === 0 && (!self || !current[k.replace(/::seen$/, '')]);
        }) || (!self && Object.keys(waitState).some(function(k){ return k.indexOf(prefix) === 0; }));
      });
      if(!hasOld) return;
      var moves = [], used = {}, waits = {};
      sources.forEach(function(s){
        var id = s[0], colors = s[1];
        Object.keys(colors).forEach(function(c){
          for(var i=0;i<colors[c];i++){
            var from = comboKey(id, c) + (colors[c] > 1 ? '::' + i : '');
            var to = (slots[c] || [])[used[c] || 0];
            used[c] = (used[c] || 0) + 1;
            if(to) moves.push({from:from, to:to, count:state[from], seen:state[seenKey(from)]});
          }
          var w = waitState[comboKey(id, c)];
          if(w) waits[c] = (waits[c] || 0) + w;
          delete waitState[comboKey(id, c)];
        });
      });
      moves.forEach(function(m){ delete state[m.from]; delete state[seenKey(m.from)]; });
      moves.forEach(function(m){
        if(m.count) state[m.to] = m.count;
        if(m.seen) state[seenKey(m.to)] = m.seen;
      });
      Object.keys(waits).forEach(function(c){ waitState[comboKey(targetId, c)] = waits[c]; });
    });
    return allCurrent;
  }
  // 사용자가 직접 추가했던 데코(파일 구성에 없는 ID)는 분류와 이름·색이 분명히 맞을 때만 옮긴다
  function adoptCustomRecords(oldCatalog){
    function plain(name){ return String(name || '').replace(/\s/g, ''); }
    var mergedIds = {};
    Object.keys(MERGED_ITEMS).forEach(function(t){ MERGED_ITEMS[t].forEach(function(s){ mergedIds[s[0]] = true; }); });
    ['locations','specialGroups'].forEach(function(section){
      (oldCatalog[section] || []).forEach(function(g){
        (g.items || []).forEach(function(it){
          if(mergedIds[it.id] || findItemAndList(it.id)) return;
          (it.colors || []).forEach(function(c){
            if(splitCountFor(it, c) > 1) return;
            var from = comboKey(it.id, c);
            if(!state[from] && !state[seenKey(from)] && !waitState[from]) return;
            function fits(x){ return x.colors.indexOf(c) !== -1 && splitCountFor(x, c) <= 1; }
            var sameGroup = [], sameName = [];
            CATALOG[section].forEach(function(ng){
              ng.items.filter(fits).forEach(function(x){
                if(plain(ng.name) === plain(g.name)) sameGroup.push(x);
                if(plain(x.name) === plain(it.name)) sameName.push(x);
              });
            });
            var both = sameGroup.filter(function(x){ return sameName.indexOf(x) !== -1; });
            var pick = both.length === 1 ? both[0] : sameGroup.length === 1 ? sameGroup[0] :
              sameName.length === 1 ? sameName[0] : null;
            if(!pick) return;
            var to = comboKey(pick.id, c);
            if(state[to] || state[seenKey(to)] || waitState[to]) return;
            if(state[from]) state[to] = state[from];
            if(state[seenKey(from)]) state[seenKey(to)] = 1;
            if(waitState[from]) waitState[to] = waitState[from];
            delete state[from]; delete state[seenKey(from)]; delete waitState[from];
          });
        });
      });
    });
  }
  // 예전에는 구성에 저장하던 사용자 고정(group.pinned)을 기록으로 옮긴다
  function adoptOldPins(oldCatalog){
    var moved = false;
    (oldCatalog.specialGroups || []).forEach(function(g){
      if(!g.pinned) return;
      state[pinKey(MOVED_GROUPS[g.id] || g.id)] = 1;
      delete g.pinned;
      moved = true;
    });
    return moved;
  }
  // 한 번만 실행한다(표시는 기록에 남아 백업에도 따라간다)
  function migrateToFixedCatalog(oldCatalog){
    if(state[MIGRATED_KEY]) return false;
    // 되살릴 수 있게 옮기기 전 기록을 한 번 보관한다
    try{
      var safeKey = 'pikminDecoBeforeFix' + ACC_SUFFIX;
      if(Object.keys(state).length && localStorage.getItem(safeKey) === null)
        localStorage.setItem(safeKey, JSON.stringify({state:state, wait:waitState}));
    }catch(e){}
    var allCurrent = migrateMergedItems(), pinsMoved = false;
    if(oldCatalog){
      adoptCustomRecords(oldCatalog);
      pinsMoved = adoptOldPins(oldCatalog);
    }
    if(allCurrent) state[MIGRATED_KEY] = 1;
    saveState(); saveWaitState();
    return pinsMoved;
  }
  if(migrateToFixedCatalog(IS_USER ? storedCatalog : CATALOG)) saveCatalog();
  migrateSplitColorCombos();
  normalizeSlotWaits();
  function setWait(itemId, color, val){
    val = Math.max(0, Math.min(9999, val|0));
    var key = comboKey(itemId, color);
    if(val === 0) delete waitState[key]; else waitState[key] = val;
  }
  // 필터와 무관한 "진짜" 총합 - "데코"/"대기" 키워드가 이 아이템에 해당하는지
  // 판정할 때는 반드시 이 값을 써야 한다. 예를 들어 "!데코;빨강"(=대기;빨강)처럼
  // OR로 다른 색상과 묶였을 때, "빨강"쪽 색상 제한이 "대기" 판정에까지 새어들어가
  // (빨강이 없는 아이템은 대기가 있어도 걸러지는) 서로 다른 OR 가지끼리 엉키는
  // 문제를 막기 위함 - 판정은 항상 아이템의 실제 상태 기준이어야 한다.
  function itemWaitTotalRaw(item){
    return item.colors.reduce(function(s,c){ return s + itemWait(item,c); }, 0);
  }
  function itemDecoTotalRaw(item){
    return itemCombos(item).reduce(function(s,cb){ return s + getCount(cb.key); }, 0);
  }
  // "데코"/"대기" 키워드 판정 전용 - 색상 카드 클릭(colorFilter)은 "화면 전체를
  // 이 색으로만 볼래"라는 전역 지정이라 판정에도 그대로 반영하지만, 검색어 자체
  // 안의 색상 키워드(예: "대기;빨강"의 "빨강")는 반영하지 않는다 - 안 그러면
  // OR로 묶인 서로 다른 가지끼리 판정이 새어들어간다(예: 빨강이 없는 아이템은
  // 대기가 있어도 걸러지는 문제).
  function itemWaitTotalForKeyword(item){
    if(colorFilter) return itemWait(item, colorFilter);
    return itemWaitTotalRaw(item);
  }
  function itemDecoTotalForKeyword(item){
    var combos = itemCombos(item);
    if(colorFilter) combos = combos.filter(function(cb){ return cb.color === colorFilter; });
    return combos.reduce(function(s,cb){ return s + getCount(cb.key); }, 0);
  }
  // 색상 필터가 걸려 있으면 대기/데코 마릿수도 그 색만 세어준다 - 색상 카드를
  // 눌러서 필터링할 때 총 마릿수·대기 표시가 전체가 아니라 그 색 기준으로 보이도록.
  // 색상 카드 클릭(colorFilter)뿐 아니라 검색어 안의 색상 키워드(빨강;하양 등)로
  // 좁혀졌을 때도 카테고리·데코 카드에 찍히는 마릿수가 그 색들만의 합으로 보이게
  // colorPassesFilters로 판단한다. 아무 필터도 없으면 항상 통과라 원래(전체 합)
  // 그대로 - 검색이 끝나면 자동으로 원래 숫자로 돌아온다. (이건 "표시용" 숫자다 -
  // "데코"/"대기" 키워드 판정에는 위의 Raw 버전을 쓴다.)
  function itemWaitTotal(item){
    return item.colors.reduce(function(s,c){ return colorPassesFilters(c) ? s + itemWait(item,c) : s; }, 0);
  }
  function itemDecoTotal(item){
    var combos = itemCombos(item).filter(function(cb){ return colorPassesFilters(cb.color); });
    return combos.reduce(function(s,cb){ return s + getCount(cb.key); }, 0);
  }
  // 스페셜(이벤트) 데코는 "대기" 개념이 없으니 총 마릿수만 보여준다. 검색어에
  // "데코"/"대기" 키워드가 쓰였으면(searchQuery.displayMode) 그 쪽만 표기한다.
  // 대기 개념이 있는 아이템: 위치 탭의 일반 데코만. 스페셜·희귀·획득 인정 안 하는
  // 아이템(골드 티켓 등)은 대기 피크민이 없으니 대기 표시/입력을 모두 건너뛴다.
  function itemHasWait(item, kind){
    return kind === 'loc' && !item.isRare && !item.optional;
  }
  function itemHeadcountHtml(item, kind){
    var deco = itemDecoTotal(item);
    // 희귀 종류는 스페셜(이벤트)과 마찬가지로 "대기" 개념 자체가 없으니(항상 0)
    // 총 마릿수만 보여준다 - 의미 없는 "대기 0"을 굳이 표시하지 않는다.
    if(!itemHasWait(item, kind)){
      return '<div class="headcount-line">총 <span class="hc-deco">' + deco + '</span>마리</div>';
    }
    var wait = itemWaitTotal(item);
    var mode = searchQuery && searchQuery.displayMode;
    if(mode === 'deco') return '<div class="headcount-line">총 ' + (deco+wait) + '마리 <span class="hc-deco">데코 ' + deco + '</span></div>';
    if(mode === 'wait') return '<div class="headcount-line">총 ' + (deco+wait) + '마리 <span class="hc-wait">일반 ' + wait + '</span></div>';
    return '<div class="headcount-line">총 ' + (deco+wait) + '마리 <span class="hc-deco">데코 ' + deco + '</span> · <span class="hc-wait">일반 ' + wait + '</span></div>';
  }
