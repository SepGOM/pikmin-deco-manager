  // ---------- 검색어 질의 언어 ----------
  // 연산자: & AND, ; OR, ! NOT, ( ) 그룹(우선연산), = 앞에 붙이면 그 항목을 완전일치로.
  // 우선순위는 일반적인 불리언 표기와 같이 NOT > AND > OR - 괄호로 얼마든지 뒤집을 수 있다.
  // 키워드: 카테고리명/데코명은 부분일치, 색상 이름은 카탈로그 색상과 완전일치일 때만
  // 색상으로 인식, "데코"/"일반"(예전 이름 "대기")은 예약어로 각각 데코·일반 피크민 유무를 뜻한다.
  // 검색 대상 이름: 위치·스페셜의 카테고리 이름과 데코 이름
  function searchNames(){
    var names = [];
    CATALOG.locations.concat(CATALOG.specialGroups).forEach(function(g){
      names.push(g.name);
      g.items.forEach(function(it){ names.push(it.name); });
    });
    return names;
  }
  // "셰프 모자(희귀)", "대학 & 전문대학"처럼 연산자 글자가 든 이름
  function operatorNames(){
    return searchNames().filter(function(n){ return /[&;!()]/.test(n); });
  }
  // str의 i 자리에서 그런 이름이 통째로 시작하면 끝 위치를, 아니면 0을 돌려준다
  function operatorNameEnd(str, i, names){
    var lead = str.slice(i).match(/^\s*=?\s*/)[0].length, start = i + lead, best = 0;
    var body = str.slice(start).toLowerCase();
    names.forEach(function(n){
      var end = start + n.length;
      if(end > best && body.indexOf(n.toLowerCase()) === 0 && /^\s*([&;!()]|$)/.test(str.slice(end))) best = end;
    });
    return best;
  }
  function tokenizeQuery(str){
    var tokens = [];
    var names = operatorNames();
    var i = 0;
    while(i < str.length){
      var c = str[i];
      if(c === '&' || c === ';' || c === '!' || c === '(' || c === ')'){
        tokens.push({type:c});
        i++;
      } else {
        var j = operatorNameEnd(str, i, names);
        if(!j){ j = i; while(j < str.length && '&;!()'.indexOf(str[j]) === -1) j++; }
        var raw = str.slice(i,j).trim();
        if(raw) tokens.push({type:'TERM', value:raw});
        i = j;
      }
    }
    return tokens;
  }
  function parseQueryAst(str){
    var tokens = tokenizeQuery(str);
    var pos = 0;
    function peek(){ return tokens[pos]; }
    function next(){ return tokens[pos++]; }
    function parseOr(){
      var node = parseAnd();
      while(peek() && peek().type === ';'){ next(); node = {op:'OR', left:node, right:parseAnd()}; }
      return node;
    }
    function parseAnd(){
      var node = parseNot();
      while(peek() && peek().type === '&'){ next(); node = {op:'AND', left:node, right:parseNot()}; }
      return node;
    }
    function parseNot(){
      if(peek() && peek().type === '!'){ next(); return {op:'NOT', operand:parseNot()}; }
      return parseAtom();
    }
    function parseAtom(){
      var tok = peek();
      if(!tok) return {op:'TERM', value:'', exact:false};
      if(tok.type === '('){
        next();
        var inner = parseOr();
        if(peek() && peek().type === ')') next();
        return inner;
      }
      if(tok.type === 'TERM'){
        next();
        var v = tok.value, exact = false;
        if(v.charAt(0) === '='){ exact = true; v = v.slice(1).trim(); }
        // "일반"(일반 피크민)은 예약어. 예전에 쓰던 "대기"도 같은 뜻으로 계속 받는다
        if(/^일반( ?피크민)?$/.test(v)) v = '대기';
        return {op:'TERM', value:v, exact:exact};
      }
      next(); // 피연산자 없는 연산자 - 그냥 건너뛴다
      return {op:'TERM', value:'', exact:false};
    }
    return parseOr();
  }
  function isColorTermValue(v){ return CATALOG.colors.some(function(c){ return c.key === v; }); }
  // node가 색상 항목들로만 이루어진 AND/OR 트리(예: 노랑, 노랑;빨강, (노랑&빨강))면
  // 그 색상 배열을 반환하고, 색상이 아닌 다른 항목이 하나라도 섞여 있으면 null을
  // 반환한다 - "!(노랑;빨강)"처럼 괄호로 묶인 색상 여러 개의 부정도 "이 색들만
  // 빼고 보여달라"는 뜻으로 알아채기 위한 판별기.
  function pureColorTermsIn(node){
    if(!node) return null;
    if(node.op === 'TERM') return isColorTermValue(node.value) ? [node.value] : null;
    if(node.op === 'AND' || node.op === 'OR'){
      var l = pureColorTermsIn(node.left), r = pureColorTermsIn(node.right);
      if(l === null || r === null) return null;
      return l.concat(r);
    }
    return null; // NOT나 그 외는 순수 색상 트리로 치지 않는다
  }
  // "!데코"는 "대기"와, "!대기"는 "데코"와 완전히 같은 뜻으로 쓰기로 했으므로
  // 평가/힌트 수집 전에 미리 그 형태로 통째로 바꿔둔다(중첩된 괄호 안에 있어도
  // 자식부터 정규화하면 자연히 걸러진다).
  function normalizeQueryAst(node){
    if(!node) return node;
    if(node.op === 'NOT'){
      var operand = normalizeQueryAst(node.operand);
      if(operand.op === 'TERM' && operand.value === '데코') return {op:'TERM', value:'대기', exact:false};
      if(operand.op === 'TERM' && operand.value === '대기') return {op:'TERM', value:'데코', exact:false};
      return {op:'NOT', operand:operand};
    }
    if(node.op === 'AND' || node.op === 'OR'){
      return {op:node.op, left:normalizeQueryAst(node.left), right:normalizeQueryAst(node.right)};
    }
    return node;
  }
  // 검색어 "동굴"이 가리키는 카테고리(이름이 정확히 같은 것만, "카레 레스토랑" 등은 빠진다)
  var CAVE_PLACES = ['레스토랑','카페','숲','물가','공원','길거리'];
  function queryTermMatches(term, item, group){
    var v = term.value;
    if(!v) return true;
    if(v === '데코') return itemDecoTotalForKeyword(item) > 0;
    if(v === '대기') return itemWaitTotalForKeyword(item) > 0 || itemMayBeUnsure(item, group);
    if(v === '동굴') return CAVE_PLACES.indexOf(group.name) !== -1;
    // "희귀"는 이름에 (희귀)가 붙은 데코가 아니라, 희귀를 해금한 카테고리 전체를 가리킨다
    if(v === '희귀') return groupHasRare(group) && isRareUnlocked(group);
    if(isColorTermValue(v)){
      return item.colors.indexOf(v) !== -1;
    }
    var vLower = v.toLowerCase();
    var groupName = (group.name || '').toLowerCase();
    var itemName = (item.name || '').toLowerCase();
    if(term.exact) return groupName === vLower || itemName === vLower;
    return groupName.indexOf(vLower) !== -1 || itemName.indexOf(vLower) !== -1;
  }
  function evalQueryAst(node, item, group){
    if(!node) return true;
    switch(node.op){
      case 'AND': return evalQueryAst(node.left,item,group) && evalQueryAst(node.right,item,group);
      case 'OR': return evalQueryAst(node.left,item,group) || evalQueryAst(node.right,item,group);
      case 'NOT':
        // "!색상" 및 "!(색상;색상&...)"은 필터링에는 영향을 주지 않는다 - 그
        // 색(들)만 빼고 다른 색 칩들을 보여달라는 "표시 범위" 지정일 뿐, "이
        // 색이 없는 카테고리를 보여달라"는 뜻이 아니기 때문(데코/대기는 위에서
        // 이미 반대 키워드로 치환돼 여기 안 옴).
        if(pureColorTermsIn(node.operand) !== null) return true;
        return !evalQueryAst(node.operand, item, group);
      default: return queryTermMatches(node, item, group);
    }
  }
  // 질의문에 등장한 색상(긍정/부정 따로)과 데코/대기 키워드를 모아서 칩 표시
  // 범위 좁히기와 마릿수 표기 모드 결정에 쓴다.
  function collectQueryHints(node, includeColors, excludeColors, modes){
    if(!node) return;
    if(node.op === 'NOT'){
      var negColors = pureColorTermsIn(node.operand);
      if(negColors) negColors.forEach(function(c){ excludeColors[c] = true; });
      // 그 외(카테고리명 등)의 부정은 칩/표기 힌트에 영향 없음
      return;
    }
    if(node.op === 'AND' || node.op === 'OR'){
      collectQueryHints(node.left, includeColors, excludeColors, modes);
      collectQueryHints(node.right, includeColors, excludeColors, modes);
      return;
    }
    if(node.value === '데코') modes.deco = true;
    else if(node.value === '대기') modes.wait = true;
    else if(isColorTermValue(node.value)) includeColors[node.value] = true;
  }
  function parseSearchQuery(str){
    str = (str || '').trim();
    if(!str) return null;
    var ast;
    try { ast = normalizeQueryAst(parseQueryAst(str)); } catch(e){ return null; }
    var includeColors = {}, excludeColors = {}, modes = {deco:false, wait:false};
    collectQueryHints(ast, includeColors, excludeColors, modes);
    var displayMode = (modes.deco && !modes.wait) ? 'deco' : (modes.wait && !modes.deco ? 'wait' : null);
    return {ast:ast, includeColors:includeColors, excludeColors:excludeColors, displayMode:displayMode};
  }
  // 색상 필터(카드 클릭)와 검색어 안의 색상 키워드(긍정/부정)를 모두 반영해
  // 특정 색이 지금 "보여줄 대상"인지 판단한다 - 칩 표시 좁히기와 필터링된
  // 마릿수 집계 양쪽에서 같이 쓴다.
  function colorPassesFilters(color){
    if(colorFilter && color !== colorFilter) return false;
    if(searchQuery){
      if(Object.keys(searchQuery.includeColors).length && !searchQuery.includeColors[color]) return false;
      if(searchQuery.excludeColors[color]) return false;
    }
    return true;
  }

  // 카테고리 카드의 "모은 종류/전체"와 막대는 색 필터를 켜면 그 색만 센다(✅·🏅와 테두리는 전체 기준)
  function updateLocCount(locEl, group){
    var owned = 0, total = 0;
    releasedItems(group).forEach(function(it){
      if(it.optional) return;
      itemCombos(it).forEach(function(cb){
        if(!colorPassesFilters(cb.color)) return;
        total += 1;
        if(isCollected(cb.key)) owned += 1;
      });
    });
    locEl.querySelector('.loc-count').textContent = owned + '/' + total;
    locEl.querySelector('.loc-progress > div').style.width = (total ? Math.round(owned / total * 100) : 0) + '%';
  }
  // "완료까지" 띠도 색 필터를 켜면 그 색의 남은 데코만 보여 준다. 띠가 뜨는 기준은 카테고리 전체다.
  function updateLocAlmost(locEl, group, kind){
    Array.prototype.forEach.call(locEl.querySelectorAll('.loc-almost'), function(el){ el.remove(); });
    if(kind !== 'loc') return;
    var gap = groupClearGap(group);
    var include = searchQuery ? Object.keys(searchQuery.includeColors) : [];
    var narrowed = !!(colorFilter || include.length || (searchQuery && Object.keys(searchQuery.excludeColors).length));
    var label = narrowed ? (colorFilter || (include.length === 1 ? include[0] : '고른 색')) : '';
    var missing = (gap.missing || []).filter(function(m){ return colorPassesFilters(m.color); });
    var wrap = document.createElement('div');
    wrap.innerHTML = almostBannerHtml(missing, gap.locked, label);
    if(!wrap.firstChild) return;
    locEl.insertBefore(wrap.firstChild.cloneNode(true), locEl.querySelector('.items'));
    locEl.querySelector('summary').insertBefore(wrap.firstChild, locEl.querySelector('.loc-progress'));
  }
  function applyFilters(){
    var main = document.getElementById('main');
    searchQuery = parseSearchQuery(searchTerm);
    var anyFilterActive = filterActive();
    var freshOpen = pendingFreshOpen; pendingFreshOpen = false;
    if(!searchTerm || freshOpen) filterOpenIds = {};
    var matchedGroupCount = 0, filteredDeco = 0, filteredWait = 0;
    main.querySelectorAll('.item').forEach(function(el){
      var found = findItemAndList(el.getAttribute('data-item-id'));
      var matchesSearch = !searchQuery || (found && evalQueryAst(searchQuery.ast, found.item, found.group));
      var matchesIncomplete = !onlyIncomplete || el.getAttribute('data-complete') === '0';
      var colors = el.getAttribute('data-colors') || '';
      var matchesColor = !colorFilter || (' ' + colors + ' ').indexOf(' ' + colorFilter + ' ') !== -1;
      var visible = matchesSearch && matchesIncomplete && matchesColor;
      el.style.display = visible ? '' : 'none';
      // 색상 필터(카드 클릭) 및 검색어 안의 색상 키워드(긍정=이 색만, 부정=이
      // 색만 빼고) - 그 아이템 안에서 어떤 색 칩을 보여줄지 결정한다
      var hiddenChips = 0;
      el.querySelectorAll('.chip').forEach(function(chip){
        var show = colorPassesFilters(chip.getAttribute('title'));
        chip.style.display = show ? '' : 'none';
        // 줄 배치의 칸도 함께 숨겨, 남은 칩이 원래 자리에 홀로 남지 않게 한다
        var cell = chip.closest('.chip-cell');
        if(cell) cell.style.display = show ? '' : 'none';
        if(!show) hiddenChips += 1;
      });
      // 칩이 걸러진 데코는 남은 칩을 가운데로 모아 보여 준다(편집 모드 제외)
      var chipsBox = el.querySelector('.chips');
      if(chipsBox) chipsBox.classList.toggle('filtered', hiddenChips > 0 && !editMode);
      // itemDecoTotal/itemWaitTotal도 이제 같은 colorPassesFilters를 쓰므로,
      // 카드 표기(headcount)와 전체 집계(filteredDeco/Wait)가 항상 같은 숫자를
      // 본다 - 필터가 없으면 자동으로 원래(전체) 합으로 돌아간다.
      if(found && visible){
        var hcEl = el.querySelector('.headcount-line');
        if(hcEl) hcEl.outerHTML = itemHeadcountHtml(found.item, found.kind);
        filteredDeco += itemDecoTotal(found.item);
        if(found.kind !== 'special') filteredWait += itemWaitTotal(found.item);
      }
    });
    var locs = main.querySelectorAll('details.loc');
    locs.forEach(function(loc){
      var visible = loc.querySelectorAll('.item:not([style*="display: none"])').length;
      var locId = loc.getAttribute('data-group-id');
      if(anyFilterActive){
        loc.style.display = visible ? '' : 'none';
        if(visible && freshOpen && searchTerm) filterOpenIds[locId] = true;
      } else {
        loc.style.display = '';
      }
      loc.open = isGroupOpen(locId);
      if(visible){
        matchedGroupCount++;
        var group = groupsFor(loc.getAttribute('data-kind')).find(function(g){ return String(g.id) === loc.getAttribute('data-group-id'); });
        if(group){
          var locHcEl = loc.querySelector('summary > .headcount-line');
          if(locHcEl) locHcEl.outerHTML = groupHeadcountHtml(group, loc.getAttribute('data-kind'));
          updateLocCount(loc, group);
          updateLocAlmost(loc, group, loc.getAttribute('data-kind'));
        }
      }
    });
    renderTabStats();
    renderAlmostRail();
    syncExpandBtn();
  }

  function visibleLocs(){
    return Array.prototype.filter.call(document.querySelectorAll('#main details.loc'), function(d){
      return d.style.display !== 'none';
    });
  }
  function syncExpandBtn(){
    var v = visibleLocs();
    var allOpen = v.length > 0 && v.every(function(d){ return d.open; });
    document.getElementById('expandBtn').textContent = allOpen ? '모두 접기' : '모두 펼치기';
  }

  function refreshChip(key){
    document.querySelectorAll('.chip[data-key="' + CSS.escape(key) + '"]').forEach(function(chip){
      var n = getCount(key);
      var color = key.split('::')[1];
      var goal = CATALOG.goal;
      var meta = colorMeta(color);
      var owned = n>0, cleared = isCollected(key), met = n>=goal;
      chip.classList.toggle('owned', owned);
      chip.classList.toggle('cleared', cleared);
      chip.classList.toggle('met', met);
      var pct = Math.min(n/goal,1);
      var bg = 'color-mix(in srgb, ' + meta.hex + ' ' + Math.round(10+pct*80) + '%, var(--chip-off))';
      chip.querySelector('.inner').style.background = owned ? bg : cleared ? 'var(--bg-elev)' : 'var(--chip-off)';
      chip.querySelector('.n').textContent = chip.hasAttribute('data-wait') ? n + '/' + (waitState[key] || 0) : String(n);
      var minusBtn = chip.querySelector('.chip-minus');
      if(cleared && !minusBtn){
        minusBtn = document.createElement('button');
        minusBtn.setAttribute('data-key', key);
        chip.insertBefore(minusBtn, chip.firstChild);
      } else if(!cleared && minusBtn){
        minusBtn.remove();
      }
      if(cleared){
        minusBtn.className = 'chip-minus' + (owned ? '' : ' unsee');
        minusBtn.textContent = owned ? '−' : '×';
        if(owned) minusBtn.removeAttribute('aria-label'); else minusBtn.setAttribute('aria-label', UNSEE_LABEL);
      }
    });
  }

  // 칩 전체의 표시 순서(색상 구분 없이)를 바꾼다 - 마작패처럼 실물 패 순서가 색상별로
  // 뭉쳐있지 않을 때, 원하는 순서 그대로 나열할 수 있게 한다. 실제 마릿수 기록은
  // 색상(+알 번호)에 그대로 묶여 있고, item.comboOrder(칩 표시 순서만 담은 배열)만
  // 바뀐다 - 값을 맞바꾸는 게 아니라 "이 칩을 어디에 보여줄지"만 바꾸는 것.
  document.getElementById('main').addEventListener('click', function(e){
    var btn = e.target.closest('.chipMoveBtn');
    if(!btn || btn.disabled) return;
    var itemId = btn.getAttribute('data-item-id');
    var pos = parseInt(btn.getAttribute('data-pos'), 10);
    var otherPos = pos + parseInt(btn.getAttribute('data-dir'), 10);
    var found = findItemAndList(itemId);
    if(!found) return;
    var item = found.item;
    var combos = itemCombos(item);
    if(otherPos < 0 || otherPos >= combos.length) return;
    var tokens = combos.map(comboToken);
    var tmp = tokens[pos]; tokens[pos] = tokens[otherPos]; tokens[otherPos] = tmp;
    item.comboOrder = tokens;
    saveCatalog();
    render();
  });

  // 수집함 해제는 돌려보내기가 아니라서 희귀 포인트·상자·일반 피크민을 건드리지 않는다.
  // 초기 설정(옮겨 적은 것을 고치는 중)에는 묻지 않는다.
  function askUnsee(key, item, color){
    function unsee(){ setCollected(key, false); saveState(); render(); }
    if(setupMode){ unsee(); return; }
    openModal('수집함을 해제할까요?', '<div class="waiting-hint"><b>' + esc((item ? item.name + ' · ' : '') + color) + '</b>' +
      '<br><br>수집 기록이 지워지고, 종류 수와 완료 표시에서도 빠져요.</div>', {okLabel: '해제', onSubmit: unsee});
  }

  var noWaitOkKey = null; // 확인 창에서 "입력"을 고른 칩은 한 번 그냥 통과시킨다
  function showNoWaitPopup(item, color, onAdd){
    var body = '<div class="waiting-hint"><b>' + esc(item.name) + ' · ' + esc(color) + '</b> 일반 피크민이 없어요.' +
      '<br><br>잘못 눌렀다면 취소하세요. 큰 모종처럼 바로 데코가 된 경우라면 입력하면 돼요.' +
      '<br><br>가지고 있던 피크민을 옮겨 적거나 기록을 고치는 중이라면 <b>초기 설정</b>을 켜세요. 켜져 있는 동안에는 이 창이 뜨지 않아요.</div>';
    // 가운데 "초기 설정"은 켜기만 하고 누른 칩은 올리지 않는다
    openModal('일반 피크민이 없어요', body, {okLabel: '입력', cancelLabel: '입력 취소', onSubmit: onAdd,
      midLabel: '초기 설정', onMid: startSetup});
  }
  // 초기 설정의 "전체 +1": 데코 하나의 색(색상 필터 중이면 보이는 색)을 모두 1마리씩 늘린다.
  // 같은 틱의 저장은 묶이므로 되돌리기 한 번에 함께 취소된다.
  document.getElementById('main').addEventListener('click', function(e){
    var btn = e.target.closest('.allPlusBtn');
    if(!btn || !setupMode) return;
    var found = findItemAndList(btn.closest('.item').getAttribute('data-item-id'));
    if(!found) return;
    itemCombos(found.item).forEach(function(cb){
      if(colorPassesFilters(cb.color)) setCount(cb.key, getCount(cb.key) + 1);
    });
    render();
  });
  document.getElementById('main').addEventListener('click', function(e){
    var minusBtn = e.target.closest('.chip-minus');
    var plusBtn = e.target.closest('.chip-plus');
    if(!minusBtn && !plusBtn) return;
    var target = minusBtn || plusBtn;
    var chip = target.closest('.chip');
    var key = target.getAttribute('data-key');
    var clickedColor = key.split('::')[1];
    var clickedSlot = key.slice(key.indexOf('::') + 2); // 색 또는 색::칸 번호
    var preFound = findItemAndList(chip.closest('.item').getAttribute('data-item-id'));
    // 0마리인데 수집함만 남은 칩의 ×
    if(minusBtn && getCount(key) === 0){ askUnsee(key, preFound && preFound.item, clickedColor); return; }
    var lockedGroup = preFound && preFound.kind === 'loc' && rareLocked(preFound.group) ? preFound.group : null;
    // 데코는 보통 일반 피크민이 자라서 생긴다. 같은 색 일반 피크민이 없으면 잘못 누른 것일 수 있어 한 번 묻는다.
    // 큰 모종은 바로 데코가 되므로 "입력"을 고르면 그대로 올린다. 초기 설정(옮겨 적는 중)에서는 묻지 않는다.
    // 그 데코에는 없어도 불확실한 일반 피크민에 같은 색이 있으면 그 피크민이 데코를 입은 것으로 본다(초기 설정 제외)
    var unsureFrom = !setupMode && preFound && itemHasWait(preFound.item, preFound.kind) && preFound.group.unsure &&
      getWait(unsureId(preFound.group), clickedColor) > 0 ? preFound.group : null;
    if(plusBtn && !setupMode && !unsureFrom && noWaitOkKey !== key && preFound && itemHasWait(preFound.item, preFound.kind) &&
       getWait(preFound.item.id, clickedSlot) === 0){
      showNoWaitPopup(preFound.item, clickedColor, function(){
        noWaitOkKey = key; target.click(); noWaitOkKey = null;
      });
      return;
    }
    // 희귀 칩 +는 선물상자를 하나 연 것이다. 상자가 없으면 팝업으로 알리고 입력하지 않는다.
    if(plusBtn && rareAddBlocked(preFound, 1)){ showNoBoxPopup(preFound.group); return; }
    var openBox = false;
    if(!setupMode && preFound && preFound.kind === 'loc' && preFound.item.isRare){
      freezeRareOpened(preFound.group);
      openBox = !!plusBtn && rareBoxesPending(preFound.group) > 0;
    }
    setCount(key, getCount(key) + (minusBtn ? -1 : 1));
    if(openBox){ state[rareOpenedKey(preFound.group)] += 1; saveState(); }

    var itemEl = chip.closest('.item');
    var id = itemEl.getAttribute('data-item-id');
    var found0 = findItemAndList(id);
    var item = found0 ? found0.item : null;

    // 칩 −는 "데코 피크민 돌려보내기"다: 마릿수만 줄고(대기·짝 아이템은 그대로) 희귀가
    // 해금된 카테고리면 포인트가 쌓인다. 잘못 입력한 것을 취소할 때는 "되돌리기"를 쓴다.
    if(item && item.isRare && found0.kind === 'loc'){
      if(minusBtn){
        addReleasePoints(found0.group);
      } else if(!setupMode){
        // 희귀 칩 +: 일반 데코가 희귀로 바뀐 것이므로 같은 이름의 일반 데코를 하나 줄인다.
        // 이 변화 자체는 포인트를 만들지 않는다. 초기 설정(옮겨 적는 중)에는 누른 칩만 올린다.
        var pair = findRarePair(item, found0.group);
        if(pair){
          var pkey = primaryComboKeyFor(pair, clickedColor);
          setCount(pkey, getCount(pkey) - 1);
        }
      }
      render();
      return;
    }

    if(item && found0.kind === 'loc' && minusBtn){
      addReleasePoints(found0.group);
    } else if(item && !setupMode && itemHasWait(item, found0.kind)){
      // 초기 설정에는 일반 피크민과 포인트를 건드리지 않는다.
      // 색상 칩을 등록하면 대기 중이던 피크민 하나가 데코로 자란 걸로 보고 대기 수를
      // 그만큼 줄인다(0 밑으로는 안 내려감 - 큰 모종으로 대기 없이 바로 데코가 된
      // 경우엔 그냥 무시됨).
      var w = getWait(item.id, clickedSlot);
      if(w > 0) setWait(item.id, clickedSlot, w - 1);
      else if(unsureFrom) setWait(unsureId(unsureFrom), clickedColor, getWait(unsureId(unsureFrom), clickedColor) - 1);
      saveWaitState();
      var unsureBtnEl = unsureFrom && chip.closest('details.loc').querySelector('.unsureBtn');
      if(unsureBtnEl) unsureBtnEl.textContent = unsureEggText(unsureFrom);
      var waitBtnEl = itemEl.querySelector('.waitItemBtn');
      if(waitBtnEl){
        var newWaitTotal = itemWaitTotal(item);
        waitBtnEl.textContent = '🥚' + (newWaitTotal>0 ? newWaitTotal : '');
      }
      // 카테고리에 희귀 시스템이 해금돼 있으면, 희귀 짝 유무와 상관없이 "대기→데코"로
      // 자란 모든 등록이 포인트를 만든다(희귀와 상응하는 종류가 아니어도 마찬가지).
      if(groupHasRare(found0.group) && isRareUnlocked(found0.group)){
        setRarePoints(found0.group, getRarePoints(found0.group) + RARE_POINT_PER_UNIT);
      }
    }
    refreshChip(key);
    if(item){
      var combos = itemCombos(item);
      var owned=0, met=true;
      combos.forEach(function(cb){ if(isCollected(cb.key)) owned++; if(getCount(cb.key)<CATALOG.goal) met=false; });
      var complete = combos.length>0 && owned>=combos.length;
      itemEl.classList.toggle('complete', complete);
      itemEl.classList.toggle('goalmet', met && combos.length>0);
      itemEl.setAttribute('data-complete', complete?'1':'0');
      var itemHcEl = itemEl.querySelector('.headcount-line');
      if(itemHcEl) itemHcEl.outerHTML = itemHeadcountHtml(item, found0.kind);
    }
    var locEl = chip.closest('details.loc');
    if(locEl){
      var loId = locEl.getAttribute('data-group-id');
      var loKind = locEl.getAttribute('data-kind');
      var loc = groupsFor(loKind).find(function(l){ return String(l.id)===loId; });
      var locHcEl = locEl.querySelector('summary > .headcount-line');
      if(locHcEl) locHcEl.outerHTML = groupHeadcountHtml(loc, loKind);
      var gap = groupClearGap(loc);
      var lOwned = gap.owned, lTotal = gap.total, lMet=0, lGoalTotal=0;
      releasedItems(loc).forEach(function(it){ if(it.optional) return; itemCombos(it).forEach(function(cb){
        var n = getCount(cb.key);
        lMet += (n>=CATALOG.goal ? 1 : 0); lGoalTotal += 1;
      }); });
      updateLocCount(locEl, loc);
      var lComplete = lTotal>0 && lOwned>=lTotal;
      var lGoalComplete = lGoalTotal>0 && lMet>=lGoalTotal;
      locEl.classList.toggle('loc-complete', lComplete);
      locEl.classList.toggle('loc-goalmet', lGoalComplete);
      var badgeEl = locEl.querySelector('summary .loc-title > .loc-badge.completion-badge');
      if(badgeEl) badgeEl.remove();
      if(lGoalComplete || lComplete){
        var span = document.createElement('span');
        span.className = 'loc-badge completion-badge' + (lGoalComplete ? ' gold' : '');
        span.title = lGoalComplete ? '전 조합 5마리 달성' : '전 종류 수집';
        span.textContent = lGoalComplete ? '🏅' : '✅';
        locEl.querySelector('.loc-title').appendChild(span);
      }
      updateLocAlmost(locEl, loc, loKind);
      // 일반 데코 완성/대기 마릿수 변화로 희귀 레벨 배지(잔여 포인트·예상 레벨)가
      // 바뀌었을 수 있으니 다시 그린다
      var rareEl = locEl.querySelector('summary .loc-title > .rare-badge');
      if(rareEl) rareEl.remove();
      if(loKind === 'loc' && groupHasRare(loc) && isRareUnlocked(loc)){
        var rwrap = document.createElement('div');
        rwrap.innerHTML = rareBadgeHtml(loc);
        var rbtn = rwrap.firstChild;
        rbtn.addEventListener('click', function(e){
          e.preventDefault(); e.stopPropagation();
          openRarePointsModal(loc);
        });
        locEl.querySelector('.loc-title').appendChild(rbtn);
      }
    }
    // 이번 등록으로 희귀가 해금됐으면 숨겨둔 희귀 종류가 보이도록 다시 그린다
    if((lockedGroup && !rareLocked(lockedGroup)) || (setupMode && curTab === 'loc')){ render(); return; }
    if(onlyIncomplete) applyFilters();
    updateHeader();
  });

  document.getElementById('main').addEventListener('contextmenu', function(e){
    var chip = e.target.closest('.chip');
    if(!chip) return;
    e.preventDefault();
  });
  var pressTimer = null;
  document.getElementById('main').addEventListener('touchstart', function(e){
    var chip = e.target.closest('.chip');
    if(!chip || chipSortable()) return;
    // 손가락을 뗄 때까지는 화면 어디의 글자도 선택되지 않게 한다
    document.body.classList.add('pressing');
    pressTimer = setTimeout(function(){ promptExact(chip); pressTimer = null; }, 550);
  }, {passive:true});
  ['touchend','touchcancel'].forEach(function(ev){
    document.addEventListener(ev, function(){
      setTimeout(function(){ document.body.classList.remove('pressing'); }, 300);
    }, true);
  });
  ['touchend','touchmove','touchcancel'].forEach(function(ev){
    document.getElementById('main').addEventListener(ev, function(){ if(pressTimer){ clearTimeout(pressTimer); pressTimer=null; } });
  });
  var mouseTimer = null;
  document.getElementById('main').addEventListener('mousedown', function(e){
    var chip = e.target.closest('.chip');
    if(!chip || chipSortable()) return;
    mouseTimer = setTimeout(function(){ promptExact(chip); mouseTimer=null; }, 550);
  });
  ['mouseup','mouseleave'].forEach(function(ev){
    document.getElementById('main').addEventListener(ev, function(){ if(mouseTimer){ clearTimeout(mouseTimer); mouseTimer=null; } });
  });
  // 길게 누른 손/버튼을 뗄 때 생기는 클릭이 새로 뜬 창을 바로 닫지 않게 한 번만 삼킨다
  function swallowReleaseClick(){
    var ends = ['pointerup','touchend','pointercancel','touchcancel'];
    function block(e){ e.stopPropagation(); e.preventDefault(); }
    function done(){
      ends.forEach(function(ev){ document.removeEventListener(ev, done, true); });
      setTimeout(function(){ document.removeEventListener('click', block, true); }, 60);
    }
    document.addEventListener('click', block, true);
    ends.forEach(function(ev){ document.addEventListener(ev, done, true); });
  }
  function promptExact(chip){
    var key = chip.getAttribute('data-key');
    var cur = getCount(key);
    var seen = isCollected(key);
    var found = findItemAndList(key.split('::')[0]);
    var title = (found ? found.item.name + ' · ' : '') + key.split('::')[1];
    var body = '<label>보유 마릿수 (5세트 목표 ' + CATALOG.goal + '마리)</label>' +
      '<div class="row">' + stepperHtml('<input type="number" min="0" inputmode="numeric" id="fExactCount" value="' + cur + '">', '보유 마릿수') + '</div>' +
      '<label class="seenRow"><input type="checkbox" id="fExactSeen"' + (seen ? ' checked' : '') + '> 수집함</label>' +
      '<div class="waiting-hint">수집함은 돌려보내서 0마리가 돼도 남아요. 보유가 1마리 이상이면 항상 수집함이에요. 잘못 표시했다면 마릿수를 0으로 두고 체크를 해제하거나, 칩의 ×를 누르세요.</div>';
    swallowReleaseClick();
    if(window.getSelection) window.getSelection().removeAllRanges();
    openModal(title, body, {
      okLabel: '저장',
      afterOpen: function(){
        var input = document.getElementById('fExactCount'), box = document.getElementById('fExactSeen');
        function sync(){
          var has = (parseInt(input.value, 10) || 0) > 0;
          if(has) box.checked = true;
          box.disabled = has;
        }
        input.addEventListener('input', sync);
        sync();
      },
      onSubmit: function(){
        var n = parseInt(document.getElementById('fExactCount').value, 10);
        if(isNaN(n) || n < 0) return false;
        var keep = document.getElementById('fExactSeen').checked;
        var exFound = findItemAndList(key.split('::')[0]);
        var added = n - getCount(key);
        if(added > 0 && rareAddBlocked(exFound, added)){ showNoBoxPopup(exFound.group); return false; }
        var openedBoxes = 0;
        if(!setupMode && exFound && exFound.kind === 'loc' && exFound.item.isRare){
          freezeRareOpened(exFound.group);
          if(added > 0 && rareBoxesPending(exFound.group) > 0) openedBoxes = added;
        }
        setCount(key, n);
        if(openedBoxes) state[rareOpenedKey(exFound.group)] += openedBoxes;
        if(n === 0) setCollected(key, keep);
        saveState();
        render();
      }
    });
  }

  // 화면 모드: 상단 버튼을 누를 때마다 라이트 → 다크 → 자동(A, 기기 설정 따라감) 순으로 바뀌고,
  // 설정에서도 고를 수 있다. 기기에 저장하며 기본은 라이트. 처음 적용은 head의 theme-boot가 한다.
  var THEME_KEY = 'pikminDecoTheme_v1' + KEY_SUFFIX;
  var themeBtn = document.getElementById('themeToggle');
  var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  var themeMode = 'light';
  try { var savedTheme = localStorage.getItem(THEME_KEY); if(savedTheme === 'dark' || savedTheme === 'auto') themeMode = savedTheme; } catch(e){}
  var MOON_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var SUN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/>' +
    '<path d="M12 2v2M12 20v2M4.9 4.9l1.5 1.5M17.6 17.6l1.5 1.5M2 12h2M20 12h2M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5"/></svg>';
  var AUTO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 19.5 12 4.5l6.5 15M8.2 14h7.6"/></svg>';
  var THEME_NEXT = {light:'dark', dark:'auto', auto:'light'};
  var THEME_LABEL = {light:'다크 모드로 바꾸기', dark:'자동 모드(기기 설정)로 바꾸기', auto:'자동 모드 사용 중 · 라이트 모드로 바꾸기'};
  function applyTheme(){
    var dark = themeMode === 'dark' || (themeMode === 'auto' && darkQuery.matches);
    if(dark) document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    themeBtn.innerHTML = themeMode === 'auto' ? AUTO_ICON : themeMode === 'dark' ? SUN_ICON : MOON_ICON;
    themeBtn.title = THEME_LABEL[themeMode];
    themeBtn.setAttribute('aria-label', THEME_LABEL[themeMode]);
    var gateBtn = document.getElementById('gateTheme'); // 대문의 같은 버튼
    gateBtn.innerHTML = themeBtn.innerHTML;
    gateBtn.title = themeBtn.title;
    gateBtn.setAttribute('aria-label', THEME_LABEL[themeMode]);
  }
  function setTheme(mode){
    themeMode = mode;
    try { localStorage.setItem(THEME_KEY, themeMode); } catch(e){}
    applyTheme();
  }
  function nextTheme(){ setTheme(THEME_NEXT[themeMode]); this.blur(); }
  themeBtn.addEventListener('click', nextTheme);
  document.getElementById('gateTheme').addEventListener('click', nextTheme);
  // 자동 모드에서는 기기 설정이 바뀌면 바로 따라간다
  if(darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);
  else darkQuery.addListener(applyTheme);
  applyTheme();

  if(IS_USER) document.getElementById('editToggle').style.display = 'none';
  document.getElementById('editToggle').addEventListener('click', function(){
    if(IS_USER) return;
    editMode = !editMode;
    render();
  });
  function switchTab(tab, btn){
    curTab = tab;
    pendingFreshOpen = true;
    ['tabLoc','tabSpecial','tabDashboard'].forEach(function(id){
      document.getElementById(id).classList.toggle('active', document.getElementById(id) === btn);
    });
    render();
  }
  document.getElementById('tabLoc').addEventListener('click', function(){ switchTab('loc', this); });
  document.getElementById('tabSpecial').addEventListener('click', function(){ switchTab('special', this); });
  document.getElementById('tabDashboard').addEventListener('click', function(){ switchTab('dashboard', this); });
  Array.prototype.forEach.call(document.querySelectorAll('#dashSel .tab-btn'), function(btn){
    btn.addEventListener('click', function(){
      dashSection = btn.getAttribute('data-sect');
      Array.prototype.forEach.call(btn.parentNode.children, function(b){ b.classList.toggle('active', b === btn); });
      render();
      window.scrollTo(0, 0);
    });
  });
  // ---------- 검색 도우미: 최근·추천 검색어와 자동완성 ----------
  // 빈 검색창: 최근 검색(직접 입력을 마쳤거나 고른 것 3개)과 추천 검색어.
  // 글자를 치면: 마지막 검색어(연산자 뒤)에 맞는 키워드·색상·카테고리·데코를 세부 내용과 함께 보여 준다.
  // 연산자(& ; ! ()로 끝나면: 이어서 붙일 검색어를 보여 준다.
  var RECENT_KEY = 'pikminDecoRecentSearch_v1' + KEY_SUFFIX;
  var RECENT_MAX = 3, SUGGEST_MAX = 30;
  var searchInput = document.getElementById('search');
  var searchPop = document.getElementById('searchPop');
  var typedTerm = ''; // 지우기 버튼(×)으로 비워도 방금 검색한 말을 남기려고 기억해 둔다
  var activeRow = -1; // 방향키로 고른 자동완성 줄
  function recentSearches(){
    try {
      var list = JSON.parse(localStorage.getItem(RECENT_KEY));
      return Array.isArray(list) ? list.slice(0, RECENT_MAX) : [];
    } catch(e){ return []; }
  }
  function addRecentSearch(term){
    term = term.trim();
    if(!term) return;
    var list = [term].concat(recentSearches().filter(function(t){ return t !== term; })).slice(0, RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch(e){}
  }

  // 검색 데이터: 지금 탭에서 결과가 나오는 값만 모은다. 순서는 키워드 → 색상 → 카테고리 → 데코(도감 순서)
  function searchGroups(){
    var list = curTab === 'special' ? CATALOG.specialGroups : curTab === 'loc' ? CATALOG.locations
      : CATALOG.locations.concat(CATALOG.specialGroups);
    return list.filter(isReleased);
  }
  function searchKeywords(){
    var list = [{name:'데코', info:'보유한 데코 피크민'}];
    if(curTab === 'special') return list; // 스페셜에는 일반 피크민·희귀·동굴이 없다
    list.push({name:'일반', info:'보유한 데코를 입지 않은 피크민'});
    if(CATALOG.locations.some(function(g){ return isReleased(g) && groupHasRare(g) && isRareUnlocked(g); }))
      list.push({name:'희귀', info:'해금한 희귀 카테고리'});
    list.push({name:'동굴', info:CAVE_PLACES.join(' · ')});
    return list;
  }
  // 이름이 다른 이름에도 들어 있으면(레스토랑 → 카레 레스토랑) 완전일치로 검색한다
  function exactTerm(name, names){
    return (names.some(function(n){ return n !== name && n.indexOf(name) !== -1; }) ? '=' : '') + name;
  }
  function searchIndex(){
    var names = searchNames(), colors = colorTotals(), categories = [], items = [];
    searchGroups().forEach(function(g){
      var st = groupStatus(g), special = CATALOG.specialGroups.indexOf(g) !== -1;
      categories.push({name:g.name, term:exactTerm(g.name, names),
        info:(special ? '스페셜' : '카테고리') + ' · ' + st.owned + '/' + st.total});
      obtainableItems(g).forEach(function(it){
        if(it.name === g.name) return;
        var combos = itemCombos(it);
        items.push({name:it.name, term:exactTerm(it.name, names), path:g.name,
          info:combos.filter(function(cb){ return isCollected(cb.key); }).length + '/' + combos.length});
      });
    });
    return searchKeywords().map(function(k){ return {name:k.name, term:k.name, info:k.info}; })
      .concat(CATALOG.colors.map(function(c){
        var t = colors[c.key];
        return {name:c.key, term:c.key, hex:c.hex, info:'색상 · ' + t.met + '/' + t.total};
      }), categories, items);
  }
  // 입력값을 마지막 검색어와 그 앞부분으로 나눈다
  function splitLastTerm(value){
    var starts = [0], i;
    for(i = 0; i < value.length; i++) if('&;!()'.indexOf(value[i]) !== -1) starts.push(i + 1);
    function body(from){ return value.slice(from).replace(/^\s*=?\s*/, ''); }
    var names = operatorNames();
    for(i = 0; i < starts.length; i++){
      var rest = body(starts[i]);
      if(!/[&;!()]/.test(rest)) continue;
      var low = rest.toLowerCase();
      if(names.some(function(n){ return n.toLowerCase().indexOf(low) === 0; })) return {head:value.slice(0, starts[i]), term:rest};
    }
    var last = starts[starts.length - 1];
    return {head:value.slice(0, last), term:body(last).trim()};
  }

  function suggestedSearches(){
    var list = searchKeywords().map(function(k){ return {label:k.name, term:k.name}; });
    if(curTab === 'special') return list;
    var names = searchNames();
    return list.concat(almostCategories().slice(0, 2).map(function(a){
      return {label:a.group.name, term:exactTerm(a.group.name, names)};
    }));
  }
  function searchPopSection(title, chips){
    if(!chips.length) return '';
    return '<div class="sp-sec"><span class="sp-title">' + title + '</span><div class="sp-chips">' + chips.map(function(x){
      return '<button type="button" class="sp-chip sp-pick" data-value="' + esc(x.value || x.term) + '">' +
        (x.hex ? '<i class="sp-dot" style="background:' + x.hex + '"></i>' : '') + esc(x.label) + '</button>';
    }).join('') + '</div></div>';
  }
  function markMatch(name, q){
    var at = name.toLowerCase().indexOf(q.toLowerCase());
    if(at === -1) return esc(name);
    return esc(name.slice(0, at)) + '<mark>' + esc(name.slice(at, at + q.length)) + '</mark>' + esc(name.slice(at + q.length));
  }
  function searchRows(head, q){
    var low = q.toLowerCase();
    var found = searchIndex().filter(function(e){ return e.name.toLowerCase().indexOf(low) !== -1; });
    // 이름이 완전히 같은 것을 맨 위에, 나머지는 데이터 순서 그대로
    var exact = found.filter(function(e){ return e.name.toLowerCase() === low; });
    var partial = found.filter(function(e){ return e.name.toLowerCase() !== low; });
    return exact.concat(partial).slice(0, SUGGEST_MAX).map(function(e){
      return '<button type="button" class="sp-row sp-pick" data-value="' + esc(head + e.term) + '">' +
        (e.hex ? '<i class="sp-dot" style="background:' + e.hex + '"></i>' : '') +
        '<span class="sp-name">' + markMatch(e.name, q) + '</span>' +
        '<span class="sp-info">' + (e.path ? esc(e.path) + ' &gt; ' + markMatch(e.name, q) + ' · ' : '') + esc(e.info) + '</span></button>';
    }).join('');
  }
  // 검색어를 다 쓴 뒤에 이어 붙일 기호. !는 검색어 앞에 붙는 기호라 &!(그리고 제외)로 붙인다
  var SEARCH_OPS = [['&', '그리고', '모두 만족'], [';', '또는', '하나라도 만족'], ['&!', '제외', '뒤의 검색어를 뺌']];
  function searchOpsHtml(){
    return '<div class="sp-ops">' + SEARCH_OPS.map(function(o){
      return '<button type="button" class="sp-chip sp-op" data-op="' + esc(o[0]) + '" title="' + esc(o[2]) + '"><b>' + esc(o[0]) + '</b> ' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function searchPopHtml(value){
    if(!value.trim()){
      return searchPopSection('최근 검색', recentSearches().map(function(t){ return {label:t, term:t}; })) +
        searchPopSection('추천 검색어', suggestedSearches());
    }
    var last = splitLastTerm(value);
    if(last.term){
      var found = searchRows(last.head, last.term);
      return found ? searchOpsHtml() + found : '';
    }
    if(/\)\s*$/.test(value)) return searchOpsHtml();
    if(!/[&;!(]\s*=?\s*$/.test(value)) return '';
    var colors = CATALOG.colors.map(function(c){ return {label:c.key, term:c.key, hex:c.hex}; });
    return searchPopSection('이어서 검색', suggestedSearches().concat(colors).map(function(x){
      return {label:x.label, hex:x.hex, value:last.head + x.term};
    }));
  }
  // 검색창 아래, 화면 키보드에 가리지 않는 높이까지
  function placeSearchPop(){
    var bar = document.getElementById('toolbarRow').getBoundingClientRect();
    var box = searchInput.getBoundingClientRect(), head = searchPop.parentNode.getBoundingClientRect();
    var view = window.visualViewport;
    var bottom = view ? view.offsetTop + view.height : window.innerHeight;
    searchPop.style.top = (box.bottom - head.top + 4) + 'px';
    searchPop.style.left = (bar.left - head.left) + 'px';
    searchPop.style.width = Math.min(bar.width, 520) + 'px';
    searchPop.style.maxHeight = Math.max(150, bottom - box.bottom - 12) + 'px';
  }
  function showSearchPop(){
    var html = searchPopHtml(searchInput.value);
    activeRow = -1;
    searchPop.innerHTML = html;
    searchPop.hidden = !html;
    searchPop.scrollTop = 0;
    if(html) placeSearchPop();
  }
  function hideSearchPop(){ searchPop.hidden = true; activeRow = -1; }
  function applySearchTerm(value){
    // 대소문자는 매칭 시 내부에서 처리하고, 연산자(&;!()=)는 원문 그대로 유지해야
    // 하니 여기서는 앞뒤 공백만 정리한다.
    searchTerm = value.trim();
    pendingFreshOpen = true;
    applyFilters();
  }
  function pickSearch(value){
    searchInput.value = value;
    typedTerm = value;
    addRecentSearch(value);
    applySearchTerm(value);
    hideSearchPop();
    searchInput.blur();
  }
  searchInput.addEventListener('input', function(e){
    var value = this.value.trim();
    if(!value && typedTerm.length > 1 && !/^delete/.test(e.inputType || '')) addRecentSearch(typedTerm);
    typedTerm = value;
    applySearchTerm(value);
    showSearchPop();
  });
  searchInput.addEventListener('change', function(){ addRecentSearch(this.value); });
  searchInput.addEventListener('focus', showSearchPop);
  searchInput.addEventListener('click', function(){ if(searchPop.hidden) showSearchPop(); });
  searchInput.addEventListener('blur', hideSearchPop);
  // PC: 방향키로 자동완성 줄을 고르고 Enter로 검색한다
  searchInput.addEventListener('keydown', function(e){
    var rows = searchPop.hidden ? [] : searchPop.querySelectorAll('.sp-row');
    if(!rows.length || e.isComposing) return;
    if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){
      e.preventDefault();
      activeRow = e.key === 'ArrowDown' ? (activeRow + 1) % rows.length : (activeRow <= 0 ? rows.length : activeRow) - 1;
      Array.prototype.forEach.call(rows, function(r, i){ r.classList.toggle('on', i === activeRow); });
      rows[activeRow].scrollIntoView({block:'nearest'});
    } else if(e.key === 'Enter' && activeRow >= 0){
      e.preventDefault(); e.stopPropagation();
      pickSearch(rows[activeRow].getAttribute('data-value'));
    }
  });
  if(window.visualViewport) window.visualViewport.addEventListener('resize', function(){ if(!searchPop.hidden) placeSearchPop(); });
  // 목록을 누르는 동안 검색창의 포커스가 빠지면 누르기 전에 목록이 닫힌다
  searchPop.addEventListener('mousedown', function(e){ e.preventDefault(); });
  searchPop.addEventListener('click', function(e){
    var op = e.target.closest('.sp-op');
    if(op){
      // 기호는 입력창을 닫지 않고 이어 쓰게 한다
      var value = searchInput.value.replace(/\s+$/, '') + op.getAttribute('data-op');
      searchInput.value = value;
      typedTerm = value;
      applySearchTerm(value);
      showSearchPop();
      return;
    }
    var pick = e.target.closest('.sp-pick');
    if(pick) pickSearch(pick.getAttribute('data-value'));
  });
  document.getElementById('filterBtn').addEventListener('click', function(){
    onlyIncomplete = !onlyIncomplete;
    this.classList.toggle('on', onlyIncomplete);
    pendingFreshOpen = true;
    applyFilters();
  });
  document.getElementById('expandBtn').addEventListener('click', function(){
    // 지금 보이는 카테고리가 전부 펼쳐져 있으면 접고, 하나라도 접혀 있으면 전부 펼친다
    var v = visibleLocs();
    var next = !(v.length > 0 && v.every(function(d){ return d.open; }));
    v.forEach(function(d){
      d.open = next;
      setGroupOpenState(d.getAttribute('data-group-id'), next);
    });
    syncExpandBtn();
  });
  // 사용자가 카테고리 제목을 눌러 직접 여닫은 것만 상태로 기록한다(자동 펼침과 구분).
  document.getElementById('main').addEventListener('click', function(e){
    var sum = e.target.closest ? e.target.closest('details.loc > summary') : null;
    if(!sum || e.defaultPrevented) return;
    var d = sum.parentNode;
    setGroupOpenState(d.getAttribute('data-group-id'), !d.open);
    if(d.open) keepClosedCardInView(d);
  });
  // 위에 고정된 제목을 눌러 접으면, 접힌 카드가 화면 밖에 남지 않게 그 위치로 맞춘다.
  function keepClosedCardInView(card){
    var hdrEl = document.querySelector('header');
    if(card.getBoundingClientRect().top >= hdrEl.offsetHeight - 2) return; // 제목이 고정된 상태가 아님
    ignoreScrollUntil = Date.now() + 400; // 이 자동 이동으로 상단이 접히거나 펴지지 않게
    setTimeout(function(){
      var docTop = card.getBoundingClientRect().top + window.scrollY;
      var target = docTop - hdrEl.offsetHeight - 10;
      if(compactQuery.matches && !foldLocked && target <= hdrFullH - 100){ setCompact(false); target = docTop - hdrFullH - 10; }
      window.scrollTo(0, Math.max(0, target));
    }, 0);
  }
  document.getElementById('main').addEventListener('toggle', syncExpandBtn, true);

