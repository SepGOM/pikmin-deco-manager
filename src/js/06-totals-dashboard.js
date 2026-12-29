  // ---------- totals ----------
  function allItemsFlat(){
    var out = [];
    CATALOG.locations.concat(CATALOG.specialGroups).forEach(function(g){
      g.items.forEach(function(it){ out.push(it); });
    });
    return out;
  }
  // 콤보(아이템×색상, 분할된 색상은 알 하나하나가 콤보 하나) 단위로 합산한다.
  // 콤보 하나의 클리어 분모는 항상 1, 목표(5세트) 분모는 CATALOG.goal이다.
  // "종류 보유"는 콤보당 1마리, "5마리 달성"은 콤보당 CATALOG.goal마리를 채워야
  // 카운트된다 - 1마리만 모아서는 5마리 달성에 안 잡힌다.
  function comboTotals(){
    var existOwned=0, existTotal=0, goalOwned=0, goalTotal=0;
    countableItems().forEach(function(it){
      itemCombos(it).forEach(function(cb){
        var n = getCount(cb.key);
        existOwned += isCollected(cb.key) ? 1 : 0; existTotal += 1;
        goalOwned += (n>=CATALOG.goal ? 1 : 0); goalTotal += 1;
      });
    });
    return {existOwned:existOwned, existTotal:existTotal, goalOwned:goalOwned, goalTotal:goalTotal};
  }
  function colorTotals(){
    var map = {};
    CATALOG.colors.forEach(function(c){ map[c.key] = {heads:0, deco:0, wait:0, met:0, total:0}; });
    countableItems().forEach(function(it){
      itemCombos(it).forEach(function(cb){
        var c = cb.color;
        if(!map[c]) map[c] = {heads:0, deco:0, wait:0, met:0, total:0};
        var n = getCount(cb.key);
        // 색 버튼에는 heads(데코+대기)만 표시한다.
        map[c].deco += n;
        map[c].met += isCollected(cb.key) ? 1 : 0;
        map[c].total += 1;
      });
      // 대기(wait)는 색상 기준 합계(itemWait)로 한 번만 더한다
      it.colors.forEach(function(c){
        if(!map[c]) map[c] = {heads:0, deco:0, wait:0, met:0, total:0};
        map[c].wait += itemWait(it, c);
      });
    });
    addUnsureTo(map);
    CATALOG.colors.forEach(function(c){ map[c.key].heads = map[c.key].deco + map[c.key].wait; });
    return map;
  }
  // 위치별/스페셜 탭 각각의 총 데코 수·활성화된 종류 수·(위치별만) 대기 수를 모은다.
  // 색상 필터가 걸려 있으면 그 색상만 집계한다(다른 표시들과 일관되게).
  function tabTotals(kind){
    var groups = kind === 'special' ? CATALOG.specialGroups : CATALOG.locations;
    var deco=0, wait=0, existOwned=0, existTotal=0;
    groups.forEach(function(g){
      releasedItems(g).forEach(function(it){
        itemCombos(it).forEach(function(cb){
          if(colorFilter && cb.color !== colorFilter) return;
          var n = getCount(cb.key);
          deco += n;
          existOwned += isCollected(cb.key) ? 1 : 0; existTotal += 1;
        });
        if(kind !== 'special'){
          it.colors.forEach(function(c){
            if(colorFilter && c !== colorFilter) return;
            wait += itemWait(it, c);
          });
        }
      });
    });
    return {deco:deco, wait:wait, existOwned:existOwned, existTotal:existTotal};
  }

  // ---------- 현황판 ----------
  // 예전에 엑셀로 관리하던 "색상 x 지표" 요약표를 그대로 앱 안에 재현한다.
  // 위치(비희귀)/위치 희귀/이벤트(스페셜)/전체 4개 구간을 색상별로 집계.
  function allLocItems(){
    var out = [];
    CATALOG.locations.forEach(function(g){ releasedItems(g).forEach(function(it){ out.push(it); }); });
    return out;
  }
  // "위치(희귀 포함)" 집계와는 별개로, 희귀 종류만 따로 떼서 참고용으로 보여주는
  // 섹션에 쓴다 - 전체 합계에는 중복으로 더하지 않는다(이미 위치 집계에 포함됨).
  function locRareItems(){
    var out = [];
    CATALOG.locations.forEach(function(g){ releasedItems(g).forEach(function(it){ if(it.isRare) out.push(it); }); });
    return out;
  }
  function specialAllItems(){
    var out = [];
    CATALOG.specialGroups.forEach(function(g){ releasedItems(g).forEach(function(it){ out.push(it); }); });
    return out;
  }
  function colorScopeTotals(items, includeWait){
    var map = {};
    CATALOG.colors.forEach(function(c){ map[c.key] = {deco:0, wait:0, met:0, total:0}; });
    items.forEach(function(it){
      itemCombos(it).forEach(function(cb){
        var c = cb.color;
        if(!map[c]) map[c] = {deco:0, wait:0, met:0, total:0};
        var n = getCount(cb.key);
        map[c].deco += n;
        map[c].met += isCollected(cb.key) ? 1 : 0;
        map[c].total += 1;
      });
      if(includeWait){
        it.colors.forEach(function(c){
          if(!map[c]) map[c] = {deco:0, wait:0, met:0, total:0};
          map[c].wait += itemWait(it, c);
        });
      }
    });
    return map;
  }
  function mergeColorMaps(maps){
    var out = {};
    CATALOG.colors.forEach(function(c){ out[c.key] = {deco:0, wait:0, met:0, total:0}; });
    maps.forEach(function(m){
      CATALOG.colors.forEach(function(c){
        var k = c.key, src = m[k] || {};
        out[k].deco += src.deco||0; out[k].wait += src.wait||0;
        out[k].met += src.met||0; out[k].total += src.total||0;
      });
    });
    return out;
  }
  function pctStr(n, d){ return d ? (Math.round(n/d*1000)/10) + '%' : '0%'; }
  function pctMarks(metArr, totalArr){
    // 표시되는 값(소수 첫째 자리)을 기준으로 최고/최저를 잡아야 같은 값이 한쪽만 강조되지 않는다.
    // 종류가 0개인 색은 비교에서 뺀다. 비교 대상이 2개 미만이거나 전부 같으면 강조하지 않는다.
    var vals = metArr.map(function(m,i){ return totalArr[i] ? Math.round(m/totalArr[i]*1000) : null; });
    var valid = vals.filter(function(v){ return v !== null; });
    var hi = Math.max.apply(null, valid), lo = Math.min.apply(null, valid);
    var mark = valid.length >= 2 && hi !== lo;
    return vals.map(function(v){
      return !mark || v === null ? '' : v === hi ? 'dash-hi' : v === lo ? 'dash-lo' : '';
    });
  }
  // 구역 제목: 보조 설명은 괄호 대신 작은 회색 글씨로 붙인다.
  function sectTitleHtml(title, note){
    return esc(title) + (note ? '<small class="dash-note">' + esc(note) + '</small>' : '');
  }
  // 색상 이름을 그냥 텍스트로 나열하면 밋밋하니, 실제 색상의 작은 알(원)로 보여준다.
  function colorDotHtml(color){
    var meta = colorMeta(color);
    return '<span class="dash-dot" style="background:' + meta.hex + '" title="' + esc(color) + '"></span>';
  }
  function itemMissingColors(item){
    // 화투·마작패처럼 색상 하나에 알이 여러 개(분할)인 아이템은 같은 색이 여러
    // 번 부족할 수 있는데, 여기서는 "어떤 색이 부족한지"만 보여주면 되니 중복은
    // 한 번으로 합친다 - 안 그러면 알이 우르르 나열돼 표가 지나치게 넓어진다.
    var missing = {};
    itemCombos(item).forEach(function(cb){ if(!isCollected(cb.key)) missing[cb.color] = true; });
    return Object.keys(missing);
  }
  // 카테고리별로 "아직 완료 안 된 종류"를 모은다 - 카테고리 단위로 뭉뚱그리지 않고
  // 어떤 종류의 어떤 색이 부족한지 바로 알 수 있게.
  function incompleteGroups(groups){
    return groups.map(function(g){
      var gap = groupClearGap(g);
      if(!(gap.total>0 && gap.owned<gap.total)) return null;
      var items = obtainableItems(g).filter(function(it){ return !it.optional && itemMissingColors(it).length > 0; });
      return items.length ? {id:g.id, name:g.name, items:items} : null;
    }).filter(Boolean);
  }
  function dashboardIncompleteCard(title, groups){
    // 카테고리명은 rowspan으로 한 번만 보여준다
    var rows = incompleteGroups(groups).map(function(g){
      return g.items.map(function(it, idx){
        // 카테고리 이름을 누르면 해당 탭의 그 카드로 이동한다(아이콘은 위치 카테고리만)
        var isLoc = groups === CATALOG.locations;
        return '<tr>' + (idx===0 ? '<td class="dash-cat" rowspan="' + g.items.length + '" data-group="' + esc(g.id) +
          '" data-kind="' + (isLoc ? 'loc' : 'special') + '" role="link" tabindex="0" title="' +
          (isLoc ? '위치별' : '스페셜') + ' 탭에서 보기">' +
          (isLoc ? locIconHtml(g, 'loc') : '') + '<span class="dash-cat-name">' + esc(g.name) + '</span></td>' : '') +
          '<td>' + esc(it.name) + '</td><td><span class="dash-dots">' + itemMissingColors(it).map(colorDotHtml).join('') + '</span></td></tr>';
      }).join('');
    }).join('');
    var body = rows ? '<div class="dash-listwrap"><table class="dash-list"><thead><tr><th>카테고리</th><th>종류</th><th>부족 색상</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' : '<div class="dash-empty">미완성 카테고리 없음 🎉</div>';
    return '<div class="dash-card"><div class="dash-card-head"><b>' + esc(title) + '</b></div>' + body + '</div>';
  }
  function dashboardIncompleteHtml(){
    return '<h2 class="dash-lists-title">미완성 카테고리</h2>' +
      '<div class="dash-lists">' + dashboardIncompleteCard('위치', CATALOG.locations) +
      dashboardIncompleteCard('스페셜', CATALOG.specialGroups) + '</div>';
  }
  // 구역별 타일: 색을 행, 항목을 열로 놓아 옆으로 넘기지 않고 본다. 넓은 화면은 네
  // 타일을 격자로, 좁은 화면은 선택한 구역(dashSection) 하나만 보여준다.
  var dashSection = 'all';
  // 표별로 마지막 열을 "남음"과 "전체" 중 무엇으로 볼지(표를 누르면 바뀜, 이 기기에만 저장)
  var DASHVIEW_KEY = 'pikminDecoDashView_v1' + KEY_SUFFIX;
  var dashTotalView = {};
  try { dashTotalView = JSON.parse(localStorage.getItem(DASHVIEW_KEY) || '{}') || {}; } catch(e){ dashTotalView = {}; }
  function toggleDashView(card){
    dashTotalView[card.getAttribute('data-card')] = card.classList.toggle('show-total');
    try{ localStorage.setItem(DASHVIEW_KEY, JSON.stringify(dashTotalView)); }catch(e){}
  }
  // 글자를 드래그해 선택하거나 더블/세 번 클릭할 때 표가 바뀌지 않게 한다:
  // 누른 곳에서 5px 이상 움직였으면 무시하고, 두 번째 클릭은 첫 번째 변경을 되돌린 뒤
  // 그 이후 연속 클릭은 무시한다.
  function bindDashViewToggle(card){
    var down = null, firstToggled = false;
    card.addEventListener('pointerdown', function(e){ down = {x:e.clientX, y:e.clientY}; });
    card.addEventListener('click', function(e){
      var start = down; down = null;
      if(e.detail > 1){
        if(e.detail === 2 && firstToggled) toggleDashView(card);
        firstToggled = false;
        return;
      }
      var dragged = !!start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 5;
      firstToggled = !dragged;
      if(!dragged) toggleDashView(card);
    });
  }
  function leftOrTotalHtml(left, total){
    return '<span class="v-left">' + left + '</span><span class="v-total">' + total + '</span>';
  }
  function dashboardCard(sect){
    var map = sect.map, showWait = sect.showWait;
    var keys = CATALOG.colors.map(function(c){ return c.key; });
    var pick = function(f){ return keys.map(function(k){ return (map[k]||{})[f]||0; }); };
    var deco = pick('deco'), wait = pick('wait'), met = pick('met'), total = pick('total');
    var sum = function(arr){ return arr.reduce(function(a,b){ return a+b; }, 0); };
    var marks = pctMarks(met, total);
    var row = function(label, d, w, m, t, cls, rowCls){
      return '<tr' + (rowCls ? ' class="' + rowCls + '"' : '') + '><td>' + label + '</td><td>' + d + '</td>' +
        (showWait ? '<td>' + w + '</td>' : '') + '<td class="dash-own">' + m + '</td><td class="dash-left">' + leftOrTotalHtml(t-m, t) + '</td>' +
        '<td' + (cls ? ' class="' + cls + '"' : '') + '>' + pctStr(m,t) + '</td></tr>';
    };
    var rows = keys.map(function(k,i){
      return row(colorDotHtml(k) + esc(k), deco[i], wait[i], met[i], total[i], marks[i]);
    }).join('') + row('합', sum(deco), sum(wait), sum(met), sum(total), '', 'dash-card-sum');
    var heads = '<span>총 <b>' + (sum(deco)+sum(wait)) + '</b>마리</span>';
    return '<div class="dash-card' + (sect.id === dashSection ? ' sel' : '') + (dashTotalView[sect.id] ? ' show-total' : '') +
      '" data-card="' + sect.id + '"><div class="dash-card-head"><b>' + sectTitleHtml(sect.title, sect.note) + '</b>' + heads + '</div>' +
      '<table class="dash-table"><thead><tr><th>색</th><th>데코</th>' + (showWait ? '<th>일반</th>' : '') +
      '<th>수집</th><th>' + '<i class="dash-swap" aria-hidden="true">⇄</i>' + leftOrTotalHtml('남음', '전체') + '</th><th>진행도</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function dashboardHtml(){
    var locMap = addUnsureTo(colorScopeTotals(allLocItems(), true));
    var rareMap = colorScopeTotals(locRareItems(), false);
    var specMap = colorScopeTotals(specialAllItems(), false);
    // 전체 합계는 위치(이미 희귀 포함)+스페셜만 더한다 - 희귀 참고 타일을 또
    // 더하면 희귀가 두 번 잡히니 여기엔 안 넣는다.
    var allMap = mergeColorMaps([locMap, specMap]);
    var sections = [
      {id:'all', title:'전체 합계', map:allMap, showWait:true},
      {id:'loc', title:'위치', note:'희귀 포함', map:locMap, showWait:true},
      {id:'rare', title:'위치', note:'희귀', map:rareMap, showWait:false},
      {id:'spec', title:'스페셜', map:specMap, showWait:false}
    ];
    return '<div class="dashboard"><p class="dash-hint">표를 누르면 <b>남음 ⇄ 전체</b>가 바뀌어요</p><div class="dash-grid">' + sections.map(dashboardCard).join('') + '</div>' +
      dashboardIncompleteHtml() + '</div>';
  }

  // 탭 위쪽 통계: 색상 필터, 검색어, 미완료만을 모두 반영한 지금 탭의 마릿수와 종류.
  // (맨 위의 "총 보유 피크민"과 색상 버튼은 필터와 상관없는 내 전체 기록이다)
  function filteredTabStats(){
    var kind = curTab === 'special' ? 'special' : 'loc';
    var groups = kind === 'special' ? CATALOG.specialGroups : CATALOG.locations;
    var st = {deco:0, wait:0, existOwned:0, existTotal:0, groups:0};
    groups.forEach(function(g){
      var any = false;
      (searchQuery || onlyIncomplete ? obtainableItems(g) : releasedItems(g)).forEach(function(it){
        if(searchQuery && !evalQueryAst(searchQuery.ast, it, g)) return;
        var combos = itemCombos(it);
        if(onlyIncomplete && combos.length > 0 && combos.every(function(cb){ return isCollected(cb.key); })) return;
        if(colorFilter && it.colors.indexOf(colorFilter) === -1) return;
        any = true;
        combos.forEach(function(cb){
          if(!colorPassesFilters(cb.color)) return;
          st.deco += getCount(cb.key);
          st.existOwned += isCollected(cb.key) ? 1 : 0;
          st.existTotal += 1;
        });
        if(kind !== 'special') st.wait += itemWaitTotal(it);
      });
      if(any){ st.groups += 1; st.wait += unsureTotal(g, true); }
    });
    return st;
  }
  function renderTabStats(){
    if(curTab === 'dashboard') return;
    var st = filteredTabStats();
    // 전체 → 데코 → 일반 순서, 활성화 종류는 구분선 뒤에 따로 두고, 필터 중에는 카테고리 수를 붙인다
    // ts-long은 좁아서 한 줄에 안 들어갈 때 감추고, ts-short는 그때만 보인다
    function long(text){ return '<span class="ts-long">' + text + '</span>'; }
    var el = document.getElementById('tabStats');
    el.innerHTML = (curTab === 'special' ?
      '<span>데코 <b class="ts-deco">' + st.deco + '</b>' + long('마리') + '</span>' :
      '<span>전체 <b>' + (st.deco + st.wait) + '</b>' + long('마리') + '</span>' +
      '<span>데코 <b class="ts-deco">' + st.deco + '</b></span>' +
      '<span>일반 <b class="ts-wait">' + st.wait + '</b></span>') +
      '<span class="ts-sep">' + long('활성화 ') + '종류 <b>' + st.existOwned + '/' + st.existTotal + '</b></span>' +
      (filterActive() ? '<span><b>' + st.groups + '</b>' + long('개 카테고리') + '<span class="ts-short">곳</span></span>' : '');
    fitTabStats();
  }
  // 요약 줄은 한 줄로 둔다: 넘치면 문구를 줄이고, 그래도 넘치면(큰 글자 설정 등) 글자를 줄인다
  function fitTabStats(){
    var el = document.getElementById('tabStats');
    el.classList.remove('short', 'wrap');
    el.style.fontSize = '';
    function over(){ return el.scrollWidth > el.clientWidth + 1; }
    if(!el.clientWidth || !over()) return;
    el.classList.add('short');
    for(var size = 11; over() && size >= 9.5; size -= 0.5) el.style.fontSize = size + 'px';
    if(over()) el.classList.add('wrap');
  }
  // 창 크기나 옆의 "클리어 예정" 칸 때문에 폭이 바뀌면 다시 맞춘다
  var tabStatsWidth = 0;
  new ResizeObserver(function(entries){
    var width = entries[0].contentRect.width;
    if(width === tabStatsWidth) return;
    tabStatsWidth = width;
    fitTabStats();
  }).observe(document.getElementById('tabStats'));
  // 클리어 예정: 수집을 시작했고 남은 종류가 10개 이하인 위치 카테고리 중 3곳.
  // 일반 피크민으로 바로 채울 수 있는 종류가 있는 곳이 먼저, 그다음은 남은 종류가 적은 순이다.
  var ALMOST_LIST_MAX = 10;
  function almostCategories(){
    var list = [];
    CATALOG.locations.forEach(function(g, order){
      var st = groupStatus(g);
      if(st.complete || st.owned === 0 || st.remaining > ALMOST_LIST_MAX) return;
      var missing = 0, ready = 0, unsettled = 0;
      obtainableItems(g).forEach(function(it){
        if(it.optional) return;
        itemCombos(it).forEach(function(cb){
          if(isCollected(cb.key)) return;
          missing += 1;
          if(!itemHasWait(it, 'loc')) return;
          if(getWait(it.id, comboToken(cb)) > 0) ready += 1; else unsettled += 1;
        });
      });
      // 불확실을 쓰는 곳은 남은 칸을 모두 확실한 일반 피크민으로 채울 수 있을 때만 올린다
      if(g.unsure && unsettled > 0) return;
      list.push({group:g, missing:missing, ready:ready, order:order});
    });
    list.sort(function(a, b){
      var ta = a.ready > 0 ? 0 : 1, tb = b.ready > 0 ? 0 : 1;
      if(ta !== tb) return ta - tb;
      if(ta === 0 && (a.missing - a.ready) !== (b.missing - b.ready)) return (a.missing - a.ready) - (b.missing - b.ready);
      if(a.missing !== b.missing) return a.missing - b.missing;
      return a.order - b.order;
    });
    return list.slice(0, 3);
  }
  function renderAlmostRail(){
    var rail = document.getElementById('almostRail'), track = document.getElementById('statsTrack');
    var dots = document.getElementById('statsDots');
    // 필터(색상, 검색, 미완료만) 중에는 필터 결과 통계만 보여 준다
    var list = curTab === 'loc' && !filterActive() ? almostCategories() : [];
    var wasHidden = rail.hidden;
    rail.hidden = !list.length;
    if(wasHidden && list.length) track.scrollLeft = 0;
    track.classList.toggle('single', !list.length);
    dots.hidden = !list.length;
    if(!list.length){ rail.innerHTML = ''; dots.innerHTML = ''; return; }
    rail.innerHTML = '<span class="al-label">클리어 예정</span>' + list.map(function(d){
      var now = d.ready >= d.missing;
      var tip = d.group.name + ' · ' + d.missing + '종 남음' +
        (d.ready ? ' (일반 피크민으로 ' + d.ready + '종을 바로 채울 수 있어요)' : '');
      return '<button type="button" class="al-chip' + (now ? ' now' : '') + '" data-group="' + esc(d.group.id) +
        '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' + locIconHtml(d.group, 'loc') +
        '<span class="al-name">' + esc(d.group.name) + '</span>' +
        '<span class="al-n">' + (now ? '완료 가능' : d.missing + '종') + '</span></button>';
    }).join('');
    dots.innerHTML = '<button type="button" data-i="0" aria-label="클리어 예정"></button><button type="button" data-i="1" aria-label="통계"></button>';
    syncStatsDots();
  }
  function syncStatsDots(){
    var track = document.getElementById('statsTrack'), first = track.firstElementChild;
    if(!first) return;
    var step = first.getBoundingClientRect().width + 8;
    var i = step > 8 ? Math.min(1, Math.round(track.scrollLeft / step)) : 0;
    Array.prototype.forEach.call(document.querySelectorAll('#statsDots button'), function(b, k){
      b.classList.toggle('on', k === i);
    });
  }
  function updateHeader(){
    updateAccountLine();
    var t = comboTotals();
    document.getElementById('existBar').style.width = (t.existTotal? t.existOwned/t.existTotal*100:0) + '%';
    document.getElementById('existPct').textContent = t.existOwned + '/' + t.existTotal;
    document.getElementById('goalBar').style.width = (t.goalTotal? t.goalOwned/t.goalTotal*100:0) + '%';
    document.getElementById('goalPct').textContent = t.goalOwned + '/' + t.goalTotal;

    var tp = totalPikminCount();
    document.getElementById('totalPikminText').textContent = tp.total + '마리 (데코 ' + tp.decorated + ' + 일반 ' + tp.waiting + ')';

    renderTabStats();
    renderAlmostRail();

    var cm = colorTotals();
    var html = CATALOG.colors.map(function(c){
      var s = cm[c.key] || {heads:0,deco:0,wait:0,met:0,total:0};
      var active = colorFilter === c.key;
      return '<div class="cs-pill' + (active?' active':'') + '" data-color="' + esc(c.key) + '">' +
        (editMode && !IS_DECO ? '<button class="csDel" data-color="' + esc(c.key) + '">×</button>' : '') +
        '<div class="sw" style="background:' + c.hex + '"></div>' +
        '<div class="n">' + s.heads + '</div>' +
        '<div class="k">' + esc(c.key) + '</div>' +
        '</div>';
    }).join('') + (editMode && !IS_DECO ? '<button class="cs-addpill" id="addColorBtn">+</button>' : '');
    document.getElementById('colorSummary').innerHTML = html;

    if(editMode && !IS_DECO){ // 색 목록은 데코 관리에서 바꾸지 않는다
      document.getElementById('addColorBtn').addEventListener('click', addColor);
      document.querySelectorAll('.csDel').forEach(function(btn){
        btn.addEventListener('click', function(e){
          e.stopPropagation();
          editOrDeleteColor(btn.getAttribute('data-color'));
        });
      });
      document.querySelectorAll('.cs-pill').forEach(function(p){
        p.addEventListener('click', function(){ editOrDeleteColor(p.getAttribute('data-color')); });
      });
    } else {
      document.querySelectorAll('.cs-pill').forEach(function(p){
        p.addEventListener('click', function(){
          var color = p.getAttribute('data-color');
          colorFilter = (colorFilter === color) ? null : color;
          pendingFreshOpen = true;
          // 대기/데코 마릿수 표시도 필터 색상 기준으로 다시 그려야 하니 통째로 다시 렌더
          render();
        });
      });
    }
  }


  // 대기 개념이 있는 칩(위치 탭의 비희귀 데코)은 목표 개수 대신 "데코/대기"로 보여준다 -
  // 목표(5마리)를 채우면 칩이 금색으로 바뀌니 분모에 따로 적을 필요가 없다.
  function chipShowsWait(combo, item, kind){
    return itemHasWait(item, kind);
  }
  function chipHtml(combo, item, kind){
    var key = combo.key;
    var n = getCount(key);
    var goal = CATALOG.goal;
    var showWait = chipShowsWait(combo, item, kind);
    var meta = colorMeta(combo.color);
    var owned = n>0, cleared = isCollected(key), met = n>=goal;
    var pct = Math.min(n/goal,1);
    var bg = 'color-mix(in srgb, ' + meta.hex + ' ' + Math.round(10+pct*80) + '%, var(--chip-off))';
    return '<div class="chip' + (owned?' owned':'') + (cleared?' cleared':'') + (met?' met':'') +
      '" data-key="' + key + '"' + (showWait ? ' data-wait="1"' : '') + ' title="' + esc(combo.color) + '">' +
      (cleared ? '<button class="chip-minus' + (owned ? '"' : ' unsee" aria-label="' + UNSEE_LABEL + '"') +
        ' data-key="' + key + '">' + (owned ? '−' : '×') + '</button>' : '') +
      '<button class="chip-plus" data-key="' + key + '">' +
      '<span class="inner" style="background:' + (owned ? bg : cleared ? 'var(--bg-elev)' : 'var(--chip-off)') + '">' +
      '<span class="dot" style="--dotcolor:' + meta.hex + '"></span></span></button>' +
      '<span class="n">' + (showWait ? n + '/' + getWait(item.id, comboToken(combo)) : n) + '</span></div>';
  }

  // 줄 배치: item.rowLayout = 줄마다 놓을 칩 수 (예: [3,4,3,4]). 없으면 자동 배치.
  var MAX_ROW_CHIPS = 12;
  function validRowLayout(layout){
    return Array.isArray(layout) && layout.length && layout.every(function(n){
      return n >= 1 && n <= MAX_ROW_CHIPS && n % 1 === 0;
    }) ? layout : null;
  }
  // 지정이 없을 때: 7칸은 인게임처럼 3·4, 한 줄(4칸)을 못 채우면 가운데, 나머지는 자동
  function defaultRowLayout(count){
    if(count === 7) return [3,4];
    return count < 4 ? [4] : null;
  }
  // 칩이 남으면 입력한 패턴을 처음부터 반복한다
  function chipRowsHtml(chips, layout){
    var html = '';
    for(var pos=0, i=0; pos<chips.length; i++){
      var n = layout[i % layout.length];
      html += '<div class="chip-row">' + chips.slice(pos, pos+n).map(function(c){
        return '<div class="chip-cell">' + c + '</div>';
      }).join('') + '</div>';
      pos += n;
    }
    return html;
  }

  function itemHtml(item, list, kind, group){
    var combos = itemCombos(item);
    var t = {owned:0,total:combos.length};
    combos.forEach(function(cb){ if(isCollected(cb.key)) t.owned++; });
    var allMet = combos.length>0 && combos.every(function(cb){ return getCount(cb.key)>=CATALOG.goal; });
    var complete = combos.length>0 && t.owned >= t.total;
    // 편집모드의 스페셜(이벤트) 탭에서는 칩마다 이전/다음 버튼(‹›)을 붙여서, 색상
    // 구분 없이 전체 칩 순서를 자유롭게 바꿀 수 있게 한다 - 마작패처럼 실물 패
    // 순서가 색상별로 뭉쳐 있지 않고 섞여 있을 때(빨강-노랑-보라-파랑-빨강 …) 그
    // 순서 그대로 맞추기 위함. 위치 탭은 버튼 없이 길게 눌러 끌어서만 바꾼다.
    var chips = combos.map(function(cb, pos){
      var chip = chipHtml(cb, item, kind);
      if(!editMode) return chip;
      if(kind !== 'special') return '<div class="chip-wrap">' + chip + '</div>';
      var canPrev = pos > 0, canNext = pos < combos.length-1;
      return '<div class="chip-wrap">' + chip + '<div class="chip-reorder">' +
        '<button class="chipMoveBtn" data-item-id="' + esc(item.id) + '" data-pos="' + pos + '" data-dir="-1" title="이전 칩과 순서 바꾸기"' + (canPrev?'':' disabled') + '>‹</button>' +
        '<button class="chipMoveBtn" data-item-id="' + esc(item.id) + '" data-pos="' + pos + '" data-dir="1" title="다음 칩과 순서 바꾸기"' + (canNext?'':' disabled') + '>›</button>' +
        '</div></div>';
    });
    var layout = validRowLayout(item.rowLayout) || defaultRowLayout(chips.length);
    var chipsHtml = layout ? chipRowsHtml(chips, layout) : chips.join('');
    var customBadge = item.colorTargets && !IS_USER ? '<span class="loc-badge" title="색상별 알 개수 지정됨">🎯</span>' : '';
    if(editMode && !isReleased(item)) customBadge += hiddenBadgeHtml(item);
    var optionalBadge = item.optional ? '<span class="loc-badge" title="획득 인정 안 함 - 없어도 카테고리 완료로 처리">🎫</span>' : '';
    var waitTotal = itemHasWait(item, kind) ? itemWaitTotal(item) : 0;
    var waitBtn = itemHasWait(item, kind) ? '<button class="waitItemBtn" data-item-id="' + item.id + '" title="일반 피크민">🥚' +
      (waitTotal>0 ? waitTotal : '') + '</button>' : '';
    var allPlusBtn = setupMode && !editMode && combos.length > 1 ?
      '<button type="button" class="allPlusBtn" title="보이는 색을 모두 1마리씩 늘리기">전체 +1</button>' : '';
    var editBtns =editMode ? '<div class="edit-btns"><button class="moveItemBtn" data-dir="-1">▲</button>' +
      '<button class="moveItemBtn" data-dir="1">▼</button><button class="editItemBtn">✏️</button>' +
      '<button class="dupItemBtn" title="복제">⧉</button>' +
      (kind==='special' ? '<button class="relocateItemBtn" title="다른 분류로 옮기기" aria-label="다른 분류로 옮기기">📂</button>' : '') +
      '</div>' : '';
    return '<div class="item' + (complete?' complete':'') + (allMet?' goalmet':'') + (item.isRare?' rare-item':'') + '" data-item-id="' + item.id + '" data-search="' +
      esc(item.name.toLowerCase()) + '" data-complete="' + (complete?'1':'0') + '" data-colors="' +
      esc(item.colors.join(' ')) + '">' +
      '<div class="item-head"><div class="item-name">' + esc(item.name) + customBadge + optionalBadge + '</div>' + allPlusBtn + waitBtn + editBtns + '</div>' +
      itemHeadcountHtml(item, kind) +
      '<div class="chips' + (layout?' rows':'') + '">' + chipsHtml + '</div></div>';
  }

  function groupSectionHtml(group, kind){
    var gap = groupClearGap(group);
    var owned = gap.owned, total = gap.total;
    var goalTotal=0, met=0;
    releasedItems(group).forEach(function(it){
      if(it.optional) return;
      itemCombos(it).forEach(function(cb){
        var n = getCount(cb.key);
        met += (n>=CATALOG.goal ? 1 : 0); goalTotal += 1;
      });
    });
    var pct = total? Math.round(owned/total*100):0;
    var complete = total>0 && owned>=total;
    var goalComplete = goalTotal>0 && met>=goalTotal;
    var badge = goalComplete ? '<span class="loc-badge completion-badge gold" title="전 조합 5마리 달성">🏅</span>'
      : (complete ? '<span class="loc-badge completion-badge" title="전 종류 수집">✅</span>' : '');
    var adminPin = kind==='special' && isEventPinned(group);
    var userPin = kind==='special' && isUserPinned(group);
    // 평소에는 카드 오른쪽에 이름표가 있고, 편집 화면은 그 자리에 버튼이 있어 제목 옆에 이름을 붙인다
    var pinBadge = (adminPin && editMode ? '<span class="loc-badge ev-name">🎉 ' + esc(eventPinLabel(group)) + '</span>' : '') +
      (userPin ? '<span class="loc-badge pin-badge" title="상단 고정됨">📌</span>' : '');
    var hasRare = kind==='loc' && groupHasRare(group) && isRareUnlocked(group);
    var rareBadge = hasRare ? rareBadgeHtml(group) : '';
    var almost = kind==='loc' ? almostBannerHtml(gap.missing, gap.locked) : '';
    // 편집 모드에서는 잠긴 희귀도 보여 구성을 고칠 수 있게 한다
    var hasLockUi = kind==='loc' && !editMode && groupHasRare(group);
    var hideRare = hasLockUi && rareLocked(group);
    var lockRow = '', setupBadge = '';
    if(hideRare){
      lockRow = '<div class="rare-lock"><span>🔒 희귀 데코 · 일반 데코를 모두 모으면 열려요' +
        (setupMode ? '' : '<small>게임에서 이미 해금했다면 "초기 설정"에서 표시하세요</small>') + '</span>' +
        (setupMode ? '<button type="button" class="rareUnlockBtn" data-group="' + group.id + '">이미 해금했어요</button>' : '') + '</div>';
    } else if(hasLockUi && setupMode){
      var earned = rareEarned(group);
      lockRow = '<div class="rare-lock open"><span>🔓 희귀 해금됨' +
        (earned ? '<small>일반 데코를 모두 수집해 열렸어요</small>' : '') + '</span>' +
        rareBoxEditHtml(group) +
        (earned ? '' : '<button type="button" class="rareCancelBtn" data-group="' + group.id + '">해금 취소</button>') + '</div>';
    }
    if(hasLockUi && setupMode) setupBadge = '<span class="loc-badge setup-badge">' + (hideRare ? '🔒' : '🔓') + '</span>';
    if(editMode && kind==='special'){
      // 편집에서는 아직 공개 전이거나 예약된 것을 알 수 있게 표시한다
      var upcoming = upcomingPin(group);
      if(!isReleased(group)) setupBadge += hiddenBadgeHtml(group);
      if(upcoming && !adminPin) setupBadge += '<span class="loc-badge sched-badge">🎉 ' + dayShort(upcoming.from) +
        (isRerunPin(upcoming) ? ' 복각 예정' : ' 예약') + '</span>';
    }
    var itemsHtml = lockRow + group.items.filter(function(it){ return !(hideRare && it.isRare) && (editMode || isReleased(it)); })
      .map(function(it){ return itemHtml(it, group.items, kind, group); }).join('');
    var addBtn = editMode ? '<button class="addItemBtn" data-group="' + group.id + '" data-kind="' + kind + '" style="margin:4px 10px 8px;padding:8px;border-radius:10px;border:1px dashed var(--border);background:transparent;color:var(--text-dim);font-size:12px;width:calc(100% - 20px);">+ 아이템 추가</button>' : '';
    var pinBtn = (editMode && kind==='special') ? '<button class="adminPinBtn' + (adminPin?' on':'') + '" data-group="' + group.id +
      '" title="이벤트 고정 · 공개 예약" aria-pressed="' + adminPin + '">🎉</button>' : '';
    // 사용자 고정 버튼은 펼친 카드에만, 이벤트 이름표는 접은 카드에도 보인다
    var userPinBtn = (editMode || kind!=='special') ? '' : adminPin ? '<span class="userPinBtn admin">🎉 ' + esc(eventPinLabel(group)) + '</span>' :
      '<button type="button" class="userPinBtn' + (userPin?' on':'') + '" data-group="' + group.id + '" aria-pressed="' + userPin + '">' +
      (userPin ? '📌 고정됨' : '📌 고정') + '</button>';
    // 자동 판정(비희귀 종류 전부 완료)과 무관하게 희귀 해금 표시를 수동으로 켜고 끌 수 있는
    // 버튼 - 게임사가 나중에 색상을 추가해서 예전엔 완료됐던 카테고리가 자동 판정상
    // 다시 미완료로 보일 때(신규 색상을 아직 못 모았을 때) 등의 예외 상황을 위한 보험.
    var rareToggleBtn = (editMode && !IS_DECO && kind==='loc' && groupHasRare(group)) ? // 데코 관리에는 개인 기록(해금)이 없다
      '<button class="rareUnlockToggleBtn' + (isRareUnlocked(group)?' on':'') + '" data-group="' + group.id + '" title="희귀 해금 상태 수동 전환">' +
      (isRareUnlocked(group) ? '🎁 해금됨' : '🎁 해금 안됨') + '</button>' : '';
    // 복각 예정 표시: 지금 이벤트가 아니고 다음 예약이 복각일 때, 접은 카드에도 보인다
    var soon = !editMode && kind==='special' && !adminPin ? upcomingPin(group) : null;
    var soonTag = soon && isRerunPin(soon) ? '<span class="soonTag">복각 예정</span>' : '';
    var editGroupBtn = editMode ? '<div class="edit-btns">' + pinBtn + rareToggleBtn + '<button class="moveGroupBtn" data-group="' + group.id + '" data-kind="' + kind + '" data-dir="-1">▲</button>' +
      '<button class="moveGroupBtn" data-group="' + group.id + '" data-kind="' + kind + '" data-dir="1">▼</button>' +
      '<button class="editGroupBtn" data-group="' + group.id + '" data-kind="' + kind + '">✏️</button></div>' : '';
    var rank = kind==='special' ? pinRank(group) : 0;
    return '<details class="loc' + (complete?' loc-complete':'') + (goalComplete?' loc-goalmet':'') + (rank===2?' loc-admin':rank===1?' loc-pinned':'') + '" data-group-id="' + group.id + '" data-kind="' + kind + '" data-pin-rank="' + rank + '"' + (isGroupOpen(group.id)?' open':'') + '>' +
      '<summary><div class="loc-row"><div class="loc-title">' + locIconHtml(group, kind) + esc(group.name) + pinBadge + badge + rareBadge + setupBadge + '</div>' +
      '<div class="loc-meta">' + editGroupBtn + soonTag + userPinBtn + '<span class="loc-count">' + owned + '/' + total + '</span><span class="chev"></span></div>' +
      '</div>' + groupHeadcountHtml(group, kind) + almost + '<div class="loc-progress"><div style="width:' + pct + '%"></div></div></summary>' + almost +
      '<div class="items">' + (kind==='loc' && group.unsure ? unsureRowHtml(group) : '') + itemsHtml + '</div>' + addBtn + '</details>';
  }

  function render(){
    syncRareLevels();
    var main = document.getElementById('main');
    shownDay = todayKey();
    document.getElementById('previewBar').hidden = !previewDay;
    if(previewDay) document.getElementById('previewText').textContent = previewDay.slice(0,4) + '년 ' + dayShort(previewDay) + ' 화면 미리보기 중';
    document.getElementById('editToggle').classList.toggle('on', editMode);
    main.classList.toggle('editing', editMode);
    document.getElementById('catFab').hidden = !(curTab === 'loc' && !editMode);
    // 현황판 탭은 검색/필터가 적용되는 목록이 아니라 통계 요약이라, 그 UI들을
    // 숨기고 별도 렌더 경로로 빠진다.
    document.getElementById('toolbarRow').style.display = curTab === 'dashboard' ? 'none' : '';
    document.getElementById('statsPager').style.display = curTab === 'dashboard' ? 'none' : '';
    document.getElementById('dashSel').hidden = curTab !== 'dashboard';
    if(curTab === 'dashboard'){
      main.innerHTML = dashboardHtml();
      // iOS에서도 눌림이 전달되도록 카드마다 직접 연결한다
      Array.prototype.forEach.call(main.querySelectorAll('.dash-grid .dash-card'), bindDashViewToggle);
      updateHeader();
      return;
    }
    var kind = curTab === 'loc' ? 'loc' : 'special';
    var groups = groupsFor(kind);
    if(kind === 'special'){
      // 관리자 고정, 사용자 고정 순으로 맨 위에(각각 원래 순서 유지)
      groups = groups.slice().sort(function(a,b){ return pinRank(b) - pinRank(a) || (pinRank(a) === 2 ? compareEventPins(a,b) : 0); });
      if(!editMode) groups = groups.filter(isGroupShown);
    }
    var html = groups.map(function(g){ return groupSectionHtml(g, kind); }).join('');
    if(editMode && kind === 'special') html = eventPanelHtml() + html;
    if(editMode){
      var addLabel = kind === 'special' ? '+ 스페셜 카테고리 추가' : '+ 위치(카테고리) 추가';
      html += '<button class="addLocBtn" id="addGroupBtn">' + addLabel + '</button>';
    }
    main.innerHTML = html || '<div class="empty">항목이 없습니다.</div>';
    if(document.getElementById('planBtn')){
      document.getElementById('planBtn').addEventListener('click', openMonthPlan);
      document.getElementById('specialEventBtn').addEventListener('click', openSpecialEvent);
      var previewDate = document.getElementById('previewDate');
      previewDate.addEventListener('change', function(){ previewDay = previewDate.value; render(); });
      document.getElementById('previewReset').addEventListener('click', function(){ previewDay = ''; render(); });
      main.querySelectorAll('.epLooseItem').forEach(function(btn){
        btn.addEventListener('click', function(){
          var g = specialById(btn.getAttribute('data-group')), id = btn.getAttribute('data-item');
          if(!g) return;
          var item = id && g.items.find(function(it){ return String(it.id) === id; });
          if(item) editOrDeleteItem(item, g.items, 'special'); else openEventModal(g);
        });
      });
      main.querySelectorAll('.epItem').forEach(function(btn){
        btn.addEventListener('click', function(){
          var g = specialById(btn.getAttribute('data-group'));
          if(g) openEventModal(g);
        });
      });
    }
    if(editMode){
      var addGroupBtn = document.getElementById('addGroupBtn');
      if(addGroupBtn) addGroupBtn.addEventListener('click', function(){ addGroup(kind); });
      main.querySelectorAll('.dupItemBtn').forEach(function(btn){
        btn.addEventListener('click', function(e){
          e.preventDefault(); e.stopPropagation();
          var id = btn.closest('.item').getAttribute('data-item-id');
          var found = findItemAndList(id);
          if(found) duplicateItem(found.item, found.list);
        });
      });
      main.querySelectorAll('.addItemBtn').forEach(function(btn){
        btn.addEventListener('click', function(){
          var k = btn.getAttribute('data-kind');
          var arr = groupsFor(k);
          var group = arr.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
          addItem(group.items, k);
        });
      });
      main.querySelectorAll('.editGroupBtn').forEach(function(btn){
        btn.addEventListener('click', function(e){
          e.preventDefault(); e.stopPropagation();
          var k = btn.getAttribute('data-kind');
          var arr = groupsFor(k);
          var group = arr.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
          editOrDeleteGroup(k, group);
        });
      });
      main.querySelectorAll('.adminPinBtn').forEach(function(btn){
        btn.addEventListener('click', function(e){
          e.preventDefault(); e.stopPropagation();
          var group = CATALOG.specialGroups.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
          if(group) openEventModal(group);
        });
      });
      main.querySelectorAll('.rareUnlockToggleBtn').forEach(function(btn){
        btn.addEventListener('click', function(e){
          e.preventDefault(); e.stopPropagation();
          var group = CATALOG.locations.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
          if(group) toggleRareUnlock(group);
        });
      });
      markMoveEnds(main);
      main.querySelectorAll('.moveGroupBtn').forEach(function(btn){
        btn.addEventListener('click', function(e){
          e.preventDefault(); e.stopPropagation();
          if(btn.getAttribute('aria-disabled')) return;
          var k = btn.getAttribute('data-kind');
          var arr = groupsFor(k);
          var group = arr.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
          moveGroup(k, group, parseInt(btn.getAttribute('data-dir'),10));
        });
      });
      main.querySelectorAll('.editItemBtn').forEach(function(btn){
        btn.addEventListener('click', function(e){
          e.preventDefault(); e.stopPropagation();
          var id = btn.closest('.item').getAttribute('data-item-id');
          var found = findItemAndList(id);
          if(found) editOrDeleteItem(found.item, found.list, found.kind);
        });
      });
      main.querySelectorAll('.relocateItemBtn').forEach(function(btn){
        btn.addEventListener('click', function(e){
          e.preventDefault(); e.stopPropagation();
          var id = btn.closest('.item').getAttribute('data-item-id');
          var found = findItemAndList(id);
          if(found) openMoveItemModal(found.item, found.group);
        });
      });
      main.querySelectorAll('.moveItemBtn').forEach(function(btn){
        btn.addEventListener('click', function(e){
          e.preventDefault(); e.stopPropagation();
          if(btn.getAttribute('aria-disabled')) return;
          var id = btn.closest('.item').getAttribute('data-item-id');
          var found = findItemAndList(id);
          if(found) moveItem(found.item, found.list, parseInt(btn.getAttribute('data-dir'),10));
        });
      });
    }
    main.querySelectorAll('button.userPinBtn').forEach(function(btn){
      btn.addEventListener('click', function(e){
        e.preventDefault(); e.stopPropagation();
        var group = CATALOG.specialGroups.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
        if(group) toggleUserPin(group);
      });
    });
    main.querySelectorAll('.waitItemBtn').forEach(function(btn){
      btn.addEventListener('click', function(e){
        e.preventDefault(); e.stopPropagation();
        var found = findItemAndList(btn.getAttribute('data-item-id'));
        if(found) openItemWaitModal(found.item);
      });
    });
    main.querySelectorAll('.unsureBtn').forEach(function(btn){
      btn.addEventListener('click', function(){
        var group = CATALOG.locations.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
        if(group) openUnsureModal(group);
      });
    });
    main.querySelectorAll('.unsureHelpBtn').forEach(function(btn){ btn.addEventListener('click', openUnsureGuide); });
    main.querySelectorAll('.rareUnlockBtn').forEach(function(btn){
      btn.addEventListener('click', function(){
        var group = CATALOG.locations.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
        if(group) openRareUnlockModal(group);
      });
    });
    main.querySelectorAll('.rareBoxInput').forEach(function(inp){
      inp.addEventListener('click', function(e){ e.stopPropagation(); });
      inp.addEventListener('change', function(){
        var group = CATALOG.locations.find(function(g){ return String(g.id) === inp.getAttribute('data-group'); });
        if(!group) return;
        var want = parseInt(inp.value, 10) || 0, max = rareBoxesMax(group);
        if(want > max) toast('최대 ' + max + '개까지 입력할 수 있어요.\n누적 상자 ' + rareBoxesEarned(group) + '개 중 희귀 ' + rareHeadcount(group) + '마리를 이미 가지고 있어요.');
        setRareBoxes(group, want);
        render();
      });
    });
    main.querySelectorAll('.rbBtn').forEach(function(btn){
      btn.addEventListener('click', function(){
        var group = CATALOG.locations.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
        if(!group) return;
        setRareBoxes(group, rareBoxesPending(group) + Number(btn.getAttribute('data-d')));
        render();
      });
    });
    main.querySelectorAll('.rareCancelBtn').forEach(function(btn){
      btn.addEventListener('click', function(){
        var group = CATALOG.locations.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
        if(group) cancelRareUnlock(group);
      });
    });
    main.querySelectorAll('.rare-badge').forEach(function(btn){
      btn.addEventListener('click', function(e){
        e.preventDefault(); e.stopPropagation();
        var group = CATALOG.locations.find(function(g){ return String(g.id) === btn.getAttribute('data-group'); });
        if(group) openRarePointsModal(group);
      });
    });
    applyFilters();
    updateHeader();
  }

