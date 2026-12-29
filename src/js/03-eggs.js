  // ---------- 불확실한 일반 피크민 ----------
  // 어느 분류인지 가리기 어려운 일반 피크민을 카테고리(group.unsure)에 임시로 적어 둔다. 일반 피크민과
  // 같은 저장소에 'unsure-카테고리::색'으로 두어 백업·초기화·되돌리기에 함께 담긴다.
  // 마릿수에는 넣지만, 어느 데코가 될지 모르므로 클리어 예정과 희귀 예상 레벨에서는 뺀다.
  function unsureId(group){ return 'unsure-' + group.id; }
  function unsureColors(group){
    if(!group.unsure) return [];
    var used = {};
    group.items.forEach(function(it){ if(itemHasWait(it, 'loc')) it.colors.forEach(function(c){ used[c] = true; }); });
    return CATALOG.colors.map(function(c){ return c.key; }).filter(function(c){ return used[c]; });
  }
  function unsureTotal(group, filtered){
    return unsureColors(group).reduce(function(s,c){
      return filtered && !colorPassesFilters(c) ? s : s + getWait(unsureId(group), c);
    }, 0);
  }
  // 불확실한 일반 피크민은 어느 데코가 될지 모르므로, "일반" 검색에서는 그 색을 가진 데코를 모두 후보로 친다
  function itemMayBeUnsure(item, group){
    if(!group.unsure || !itemHasWait(item, 'loc')) return false;
    return item.colors.some(function(c){
      return (!colorFilter || c === colorFilter) && getWait(unsureId(group), c) > 0;
    });
  }
  function addUnsureTo(map){
    CATALOG.locations.forEach(function(g){
      unsureColors(g).forEach(function(c){ if(map[c]) map[c].wait += getWait(unsureId(g), c); });
    });
    return map;
  }
  // 공개된 아이템만. 숨긴 데코는 공개일 전까지 마릿수와 종류 어디에도 세지 않는다
  function releasedItems(group){ return isReleased(group) ? group.items.filter(isReleased) : []; }
  function groupHeadcountTotals(group){
    var deco=0, wait=0;
    releasedItems(group).forEach(function(it){
      deco += itemDecoTotal(it);
      wait += itemWaitTotal(it);
    });
    wait += unsureTotal(group, true);
    return {deco:deco, wait:wait, total:deco+wait};
  }
  function groupHeadcountHtml(group, kind){
    var t = groupHeadcountTotals(group);
    if(kind === 'special'){
      return '<div class="headcount-line">총 <span class="hc-deco">' + t.deco + '</span>마리</div>';
    }
    var mode = searchQuery && searchQuery.displayMode;
    // 희귀 선물상자는 카테고리에 하나씩 쌓이므로 희귀 카드마다 붙이지 않고 이 줄에만 보여 준다
    var boxes = rareBoxesPending(group);
    var box = boxes > 0 ? ' · <span class="hc-box" title="열지 않은 희귀 선물상자 ' + boxes + '개 · 희귀 칩을 +로 누르면 하나씩 줄어요">🎁 상자 ' + boxes + '</span>' : '';
    if(mode === 'deco') return '<div class="headcount-line">총 ' + t.total + '마리 <span class="hc-deco">데코 ' + t.deco + '</span>' + box + '</div>';
    if(mode === 'wait') return '<div class="headcount-line">총 ' + t.total + '마리 <span class="hc-wait">일반 ' + t.wait + '</span>' + box + '</div>';
    return '<div class="headcount-line">총 ' + t.total + '마리 <span class="hc-deco">데코 ' + t.deco + '</span> · <span class="hc-wait">일반 ' + t.wait + '</span>' + box + '</div>';
  }
  function totalPikminCount(){
    var decorated = 0, waiting = 0;
    CATALOG.locations.forEach(function(l){
      l.items.forEach(function(it){
        itemCombos(it).forEach(function(cb){ decorated += getCount(cb.key); });
        it.colors.forEach(function(c){ waiting += itemWait(it,c); });
      });
      waiting += unsureTotal(l);
    });
    CATALOG.specialGroups.forEach(function(g){
      releasedItems(g).forEach(function(it){
        itemCombos(it).forEach(function(cb){ decorated += getCount(cb.key); });
      });
    });
    return {decorated:decorated, waiting:waiting, total:decorated+waiting};
  }
  // 일반 피크민 입력창: 카드의 칩 배치를 그대로 쓰고, 색 원 옆에 알을 그린 칩을 누른다.
  // 누르면 1마리씩 늘고 −로 줄이며, 길게 누르면 숫자로 입력한다. 누를 때마다 바로 저장한다.
  function eggChipHtml(cb){
    var n = waitState[cb.key] || 0, hex = colorMeta(cb.color).hex;
    var bg = n ? 'color-mix(in srgb, ' + hex + ' ' + Math.round(10 + Math.min(n / CATALOG.goal, 1) * 55) + '%, var(--chip-off))' : 'var(--chip-off)';
    return '<div class="chip egg' + (n ? ' owned' : '') + '" data-key="' + esc(cb.key) + '" title="' + esc(cb.color) + '">' +
      (n ? '<button type="button" class="chip-minus" aria-label="' + esc(cb.color) + ' 줄이기">−</button>' : '') +
      '<button type="button" class="chip-plus" aria-label="' + esc(cb.color) + ' ' + n + '마리, 늘리기">' +
      '<span class="inner" style="background:' + bg + '"><span class="dot" style="--dotcolor:' + hex + '"><i></i></span></span></button>' +
      '<span class="n">' + n + '</span></div>';
  }
  // from: 늘린 만큼 빼 올 불확실한 일반 피크민의 카테고리. session.borrowed에 이 창에서 빼 온 수를 적어,
  // 줄일 때는 그만큼 돌려놓는다(잘못 눌러도 불확실한 일반 피크민이 줄지 않게).
  function setEggCount(cb, val, from, session){
    var id = cb.key.split('::')[0], slot = comboToken(cb), before = getWait(id, slot);
    setWait(id, slot, val);
    var delta = getWait(id, slot) - before;
    if(!delta) return;
    if(from){
      var left = getWait(unsureId(from), cb.color);
      var move = delta > 0 ? Math.min(delta, left) : -Math.min(-delta, session.borrowed[cb.key] || 0);
      setWait(unsureId(from), cb.color, left - move);
      session.borrowed[cb.key] = (session.borrowed[cb.key] || 0) + move;
    }
    saveWaitState();
    render();
  }
  // o: {title, combos, rowLayout, from, hint}
  function openEggModal(o, session){
    session = session || {borrowed:{}};
    // 색상 필터나 검색 색 조건이 걸려 있으면 카드와 같이 보이는 색만 보여 준다
    var combos = o.combos.filter(function(cb){ return colorPassesFilters(cb.color); });
    if(!combos.length) combos = o.combos;
    var narrowed = combos.length < o.combos.length;
    var layout = (narrowed ? null : validRowLayout(o.rowLayout)) || defaultRowLayout(combos.length);
    function comboOf(el){
      var chip = el.closest('.chip');
      return chip && combos.find(function(cb){ return cb.key === chip.getAttribute('data-key'); });
    }
    function exact(cb){
      swallowReleaseClick();
      openModal(o.title + ' · ' + cb.color, '<label>일반 피크민 마릿수</label><div class="row">' +
        stepperHtml('<input type="number" min="0" inputmode="numeric" id="fEggCount" value="' + (waitState[cb.key] || 0) + '">', '일반 피크민') + '</div>', {
        okLabel: '저장',
        back: function(){ openEggModal(o, session); },
        onSubmit: function(){
          var n = parseInt(document.getElementById('fEggCount').value, 10);
          if(isNaN(n) || n < 0) return false;
          setEggCount(cb, n, o.from, session);
        }
      });
    }
    openModal(o.title, '<div id="eggBox"></div><div class="waiting-hint" id="eggLeft"></div><div class="waiting-hint">' + o.hint +
      '<br>누르면 1마리씩 늘고 −로 줄여요. 길게 누르면 숫자로 입력해요.' +
      (narrowed ? '<br>필터 중이라 해당하는 색만 보여요.' : '') + '</div>', {
      okLabel: '닫기', onSubmit: function(){}, x: true,
      afterOpen: function(){
        document.getElementById('mCancel').style.display = 'none';
        var box = document.getElementById('eggBox'), timer = null, startX = 0, startY = 0;
        function draw(){
          var chips = combos.map(eggChipHtml);
          box.innerHTML = '<div class="chips egg-chips' + (layout ? ' rows' : '') + '">' +
            (layout ? chipRowsHtml(chips, layout) : chips.join('')) + '</div>';
          var left = !o.from ? [] : unsureColors(o.from).filter(function(c){
            return getWait(unsureId(o.from), c) && combos.some(function(cb){ return cb.color === c; });
          }).map(function(c){ return esc(c) + ' ' + getWait(unsureId(o.from), c); });
          var line = document.getElementById('eggLeft');
          line.hidden = !left.length;
          line.innerHTML = '불확실에 남은 수: <b>' + left.join(' · ') + '</b>';
        }
        function cancel(){ clearTimeout(timer); timer = null; }
        draw();
        box.addEventListener('click', function(e){
          var btn = e.target.closest('.chip-plus, .chip-minus');
          var cb = btn && comboOf(btn);
          if(!cb) return;
          setEggCount(cb, (waitState[cb.key] || 0) + (btn.classList.contains('chip-minus') ? -1 : 1), o.from, session);
          draw();
        });
        box.addEventListener('pointerdown', function(e){
          cancel();
          var cb = !e.button && e.target.closest('.chip-plus') && comboOf(e.target);
          if(!cb) return;
          startX = e.clientX; startY = e.clientY;
          timer = setTimeout(function(){ timer = null; exact(cb); }, 550);
        });
        box.addEventListener('pointermove', function(e){
          if(timer && Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) > 10) cancel();
        });
        ['pointerup','pointercancel','pointerleave'].forEach(function(ev){ box.addEventListener(ev, cancel); });
        box.addEventListener('contextmenu', function(e){ e.preventDefault(); });
      }
    });
  }
  function openItemWaitModal(item){
    var found = findItemAndList(item.id);
    // 초기 설정(옮겨 적는 중)에는 불확실한 일반 피크민에서 빼지 않는다
    var from = !setupMode && found && found.kind === 'loc' && found.group.unsure ? found.group : null;
    openEggModal({title: '일반 피크민 · ' + item.name, combos: itemCombos(item), rowLayout: item.rowLayout, from: from,
      hint: '이 데코로 태어나기로 정해졌지만 아직 데코를 입지 않은 일반 피크민이에요.' +
        (from ? ' <b>늘린 만큼 불확실에서 빠져요.</b>' : '')});
  }
  function openUnsureModal(group){
    openEggModal({title: '불확실 · ' + group.name,
      combos: unsureColors(group).map(function(c){ return {color:c, idx:null, key:comboKey(unsureId(group), c)}; }),
      hint: '아직 어느 데코인지 가리기 어려운 일반 피크민을 임시로 적어 두는 곳이에요. ' +
        '확실해지면 그 데코의 🥚에서 눌러 주세요. 늘린 만큼 여기서 빠져요. 바로 데코가 됐다면 데코 칩을 눌러도 빠져요.'});
  }
  // 구분하는 법은 도움말.md의 같은 제목 아래 글과 그림을 그대로 보여 준다
  var UNSURE_GUIDE_TITLE = '일반 피크민 구분하기';
  function openUnsureGuide(){
    var heading = Array.from(document.getElementById('help-content').content.querySelectorAll('h3'))
      .find(function(h){ return h.textContent === UNSURE_GUIDE_TITLE; });
    var html = '';
    for(var el = heading && heading.nextElementSibling; el && !/^(H[23]|NAV)$/.test(el.tagName); el = el.nextElementSibling) html += el.outerHTML;
    openModal(UNSURE_GUIDE_TITLE, '<div class="help-body home-guide unsure-guide">' + html + '</div>', {
      onSubmit: function(){},
      afterOpen: function(){ document.getElementById('mCancel').style.display = 'none'; }
    });
  }
  function unsureEggText(group){ return '🥚' + (unsureTotal(group, true) || ''); }
  function unsureRowHtml(group){
    return '<div class="unsure-row"><span class="unsure-name">불확실</span>' +
      '<button type="button" class="unsureBtn" data-group="' + group.id + '" title="불확실한 일반 피크민" aria-label="불확실한 일반 피크민">' + unsureEggText(group) + '</button>' +
      '<button type="button" class="unsureHelpBtn" title="' + UNSURE_GUIDE_TITLE + '" aria-label="' + UNSURE_GUIDE_TITLE + '">?</button></div>';
  }

  // ---------- 희귀 데코 피크민 (rare deco level) ----------
  // 카테고리(위치)별로 포인트가 쌓여 레벨이 오르는 인게임 시스템을 흉내낸다.
  // 레벨 2~4는 표에 나온 값, 5레벨부터는 매 레벨 5000P로 고정.
  var RARE_LEVEL_COSTS = {2:800, 3:1200, 4:3000};
  var RARE_LEVEL_DEFAULT_COST = 5000;
  // 일반 데코 칩 +(대기 → 데코 성장) 한 번에 쌓는 어림 포인트(큰 모종에 준함).
  // 모종 종류 등 다른 점수는 반영 못 하니, 필요하면 배지를 눌러 직접 보정한다.
  var RARE_POINT_PER_UNIT = 200;
  // 칩 −(데코를 입은 피크민 돌려보내기) 한 번에 쌓이는 인게임 포인트
  var RARE_RELEASE_POINT = 20;
  function addReleasePoints(group){
    if(setupMode) return; // 초기 설정의 −는 잘못 옮겨 적은 것을 고치는 것이라 포인트가 없다
    if(groupHasRare(group) && isRareUnlocked(group)) setRarePoints(group, getRarePoints(group) + RARE_RELEASE_POINT);
  }

  function rareCostForLevel(level){ return RARE_LEVEL_COSTS[level] || RARE_LEVEL_DEFAULT_COST; }
  function rareCumulativePoints(level){
    var total = 0;
    for(var l=2; l<=level; l++) total += rareCostForLevel(l);
    return total;
  }
  function rareLevelInfo(points){
    points = Math.max(0, points|0);
    var level = 1, remaining = points;
    while(true){
      var cost = rareCostForLevel(level+1);
      if(remaining >= cost){ remaining -= cost; level++; } else { break; }
    }
    var nextCost = rareCostForLevel(level+1);
    return {level:level, points:points, intoLevel:remaining, nextCost:nextCost, toNext: nextCost-remaining};
  }
  function rareKey(group){ return 'rare::' + group.id; }
  function getRarePoints(group){ return state[rareKey(group)] || 0; }
  function setRarePoints(group, val){
    val = Math.max(0, Math.min(999999, val|0));
    var key = rareKey(group);
    if(val === 0) delete state[key]; else state[key] = val;
    saveState();
  }
  // "다음 레벨까지 남은 포인트"를 사용자가 직접 편집했을 때, 내부적으로 계속 들고
  // 있는 누적 포인트로 역산한다. 0 이하로 내려가면(포인트를 다 채웠으면) 레벨업을
  // 몇 번이고 반영한다.
  function rarePointsFromRemaining(currentLevel, remaining){
    var level = currentLevel;
    var nextCost = rareCostForLevel(level+1);
    var into = nextCost - remaining;
    while(into >= nextCost){
      into -= nextCost;
      level++;
      nextCost = rareCostForLevel(level+1);
    }
    if(into < 0) into = 0;
    return rareCumulativePoints(level) + into;
  }
  // 대기 중인 피크민(비희귀 아이템만) 하나가 데코로 자라면 "큰 모종" 획득에 준하는
  // +200P로 어림잡아, 지금 대기 중인 걸 전부 소진하면 최대 몇 레벨까지 갈 수
  // 있는지 카드에서 미리 보여준다.
  var RARE_WAITING_POINT_ESTIMATE = 200;
  function groupWaitingTotal(group){
    var total = 0;
    group.items.forEach(function(it){
      if(it.isRare) return;
      it.colors.forEach(function(c){ total += itemWait(it, c); });
    });
    return total;
  }
  function projectedRareInfo(group){
    var waitingCount = groupWaitingTotal(group);
    var bonus = waitingCount * RARE_WAITING_POINT_ESTIMATE;
    var projected = rareLevelInfo(getRarePoints(group) + bonus);
    return {waitingCount:waitingCount, bonus:bonus, level:projected.level, toNext:projected.toNext};
  }
  function rareBadgeHtml(group){
    var info = rareLevelInfo(getRarePoints(group));
    var proj = projectedRareInfo(group);
    var text = '🎁 Lv' + info.level + ' · ' + info.toNext + 'P';
    if(proj.level > info.level) text += ' (최소 Lv' + proj.level + ')';
    return '<button class="loc-badge rare-badge" data-group="' + group.id + '" title="다음 레벨까지 남은 포인트 · 탭해서 수정">' + text + '</button>';
  }
  function groupHasRare(group){ return group.items.some(function(it){ return it.isRare; }); }

  // ---------- 희귀 선물상자 ----------
  // 희귀 레벨이 1 오를 때마다 선물상자를 1개 받는다(Lv1 → Lv2에서 첫 상자). 상자는 바로 열어도 되고
  // 쌓아 둬도 된다. 희귀 칩을 +로 누르면 상자 하나를 연 것으로 보고, 희귀 데코를 −로 돌려보내도
  // 이미 연 상자는 되살아나지 않는다(연 횟수는 따로 센다). 남은 상자 = 받은 수 − 연 수.
  // 지금 가진 희귀 마릿수는 모두 상자에서 나온 것이라, 연 수는 항상 보유 마릿수 이상이다.
  var RARE_BOX_PER_LEVEL = 1;
  function rareOpenedKey(group){ return 'rareOpened::' + group.id; }
  function rareHeadcount(group){
    var n = 0;
    group.items.forEach(function(it){ if(it.isRare) itemCombos(it).forEach(function(cb){ n += getCount(cb.key); }); });
    return n;
  }
  function rareBoxesEarned(group){
    return (rareLevelInfo(getRarePoints(group)).level - 1) * RARE_BOX_PER_LEVEL;
  }
  // 희귀는 상자에서만 나오고 상자는 레벨당 1개라, N마리를 갖고 있으면 적어도 Lv N+1이다.
  // 초기 설정처럼 마릿수를 먼저 적으면 레벨을 그만큼 올려 준다(줄여도 레벨은 내리지 않는다).
  function syncRareLevels(){
    CATALOG.locations.forEach(function(g){
      if(!groupHasRare(g)) return;
      var need = Math.ceil(rareHeadcount(g) / RARE_BOX_PER_LEVEL) + 1;
      if(rareLevelInfo(getRarePoints(g)).level < need) setRarePoints(g, rareCumulativePoints(need));
    });
  }
  // 연 횟수를 아직 센 적이 없으면(이전 기록) 지금 가진 희귀 마릿수를 연 수로 본다
  function rareBoxesOpened(group){
    var v = state[rareOpenedKey(group)];
    return Math.max(v == null ? 0 : v, rareHeadcount(group));
  }
  function rareBoxesPending(group){
    if(!groupHasRare(group) || !isRareUnlocked(group)) return 0;
    return Math.max(0, rareBoxesEarned(group) - rareBoxesOpened(group));
  }
  // 희귀 마릿수가 바뀌기 전에 불러서, 그때까지의 연 수를 고정해 둔다
  function freezeRareOpened(group){
    if(state[rareOpenedKey(group)] == null) state[rareOpenedKey(group)] = rareHeadcount(group);
  }
  // 초기 설정에서 입력할 수 있는 열지 않은 상자의 최대치: 누적 상자 − 이미 가진 희귀 마릿수
  function rareBoxesMax(group){
    return Math.max(0, rareBoxesEarned(group) - rareHeadcount(group));
  }
  // 초기 설정: 지금 열지 않은 상자가 n개가 되도록 맞춘다(최대치를 넘길 수 없다)
  function setRareBoxes(group, n){
    n = Math.max(0, Math.min(rareBoxesMax(group), n|0));
    state[rareOpenedKey(group)] = rareBoxesEarned(group) - n;
    saveState();
    return n;
  }
  // 초기 설정의 상자 입력칸: 레벨과 보유 희귀 마릿수로 자동 계산한 값을 보여 주고, 최대치를 넘지 못하게 한다
  function rareBoxEditHtml(group){
    var earned = rareBoxesEarned(group), held = rareHeadcount(group), max = rareBoxesMax(group), val = rareBoxesPending(group);
    var note = earned === 0 ? '희귀 Lv2부터 1개씩 생겨요'
      : '누적 상자 ' + earned + ' · 보유 희귀 ' + held + ' · ' + (max > 0 ? '최대 ' + max + '개' : '남은 상자 없음');
    function btn(d, text, label, off){
      return '<button type="button" class="rbBtn" data-group="' + group.id + '" data-d="' + d + '" aria-label="' + label + '"' + (off ? ' disabled' : '') + '>' + text + '</button>';
    }
    return '<div class="rareBoxEdit"><span class="rbText"><b>🎁 선물상자</b><small>' + esc(note) + '</small></span>' +
      '<span class="rbStep">' + btn(-1, '−', '선물상자 줄이기', val <= 0) +
      '<input type="number" min="0" max="' + max + '" inputmode="numeric" class="rareBoxInput" aria-label="열지 않은 선물상자 수" data-group="' + group.id +
      '" value="' + val + '"' + (max === 0 ? ' disabled' : '') + '>' + btn(1, '+', '선물상자 늘리기', val >= max) + '</span></div>';
  }
  // 평소에는 선물상자 수만큼만 희귀를 늘릴 수 있다. 초기 설정(이미 가진 것을 옮겨 적는 중)에서는 막지 않는다.
  function rareAddBlocked(found, amount){
    if(setupMode || !found || found.kind !== 'loc' || !found.item.isRare || !isRareUnlocked(found.group)) return false;
    return amount > rareBoxesPending(found.group);
  }
  function showNoBoxPopup(group){
    var left = rareBoxesPending(group);
    var body = '<div class="waiting-hint">' +
      (left > 0 ? '열지 않은 선물상자가 ' + left + '개라서 희귀 데코를 ' + left + '마리까지만 더 입력할 수 있어요.'
                : '열지 않은 선물상자가 없어서 희귀 데코를 입력할 수 없어요.') +
      '<br><br>' + esc(group.name) + ' · 희귀 Lv' + rareLevelInfo(getRarePoints(group)).level +
      ' · 누적 상자 ' + rareBoxesEarned(group) + '개 · 연 상자 ' + rareBoxesOpened(group) + '개' +
      '<br><br>게임에서 레벨이 이미 올랐다면 카테고리 제목 옆의 🎁 Lv 표시를 눌러 맞춰 주세요. 이미 가지고 있던 희귀 데코를 옮겨 적는 거라면 "초기 설정"에서 입력해 주세요.</div>';
    openModal('희귀 선물상자가 ' + (left > 0 ? '부족해요' : '없어요'), body, {onSubmit: function(){}});
    document.getElementById('mCancel').style.display = 'none';
  }
  // 희귀 레벨은 "일반(비희귀) 데코 카테고리 완성" 후에만 해금된다 - 희귀 아이템
  // 자체는 이 판정에서 제외한다 (닭이 먼저냐 달걀이 먼저냐 문제 방지).
  function groupBaseComplete(group){
    // 희귀 짝이 없는 종류까지, 카테고리 완료에 필요한 일반 데코를 모두 모아야 한다.
    // "완료에 포함하지 않음"(골드 티켓 등)은 조건에서 뺀다.
    var owned=0, total=0;
    group.items.forEach(function(it){
      if(it.isRare || it.optional) return;
      itemCombos(it).forEach(function(cb){
        owned += isCollected(cb.key) ? 1 : 0; total += 1;
      });
    });
    return total>0 && owned>=total;
  }
  // 희귀 등록으로 일반 데코 마릿수가 도로 줄어도(연동 감소) 한 번 해금된 희귀
  // 시스템은 계속 유지되도록 - 처음 완성됐을 때 한 번 켜지면 꺼지지 않는 플래그.
  function rareUnlockedKey(group){ return 'rareUnlocked::' + group.id; }
  function isRareUnlocked(group){
    if(state[rareUnlockedKey(group)]) return true;
    // 희귀를 이미 입력해둔 경우도 해금된 것으로 본다(게임에서 해금해야 얻을 수 있으므로)
    if(groupBaseComplete(group) || groupRareOwned(group)){ state[rareUnlockedKey(group)] = true; saveState(); return true; }
    return false;
  }
  function groupRareOwned(group){
    return group.items.some(function(it){
      return it.isRare && itemCombos(it).some(function(cb){ return isCollected(cb.key); });
    });
  }
  // 해금 전 희귀는 게임처럼 화면에서 감추지만, 종류 수 합계(분모)에는 항상 넣는다(releasedItems).
  // obtainableItems는 지금 모을 수 있는 것만: 해금까지 안내, 클리어 예정, 미완성 목록에 쓴다.
  function rareLocked(group){ return groupHasRare(group) && !isRareUnlocked(group); }
  function obtainableItems(group){
    var items = releasedItems(group);
    return rareLocked(group) ? items.filter(function(it){ return !it.isRare; }) : items;
  }
  function countableItems(){
    var out = [];
    CATALOG.locations.concat(CATALOG.specialGroups).forEach(function(g){ out = out.concat(releasedItems(g)); });
    return out;
  }
  // 자동 판정과 무관하게 사용자가 직접 희귀 해금 상태를 켜고 끈다 - 게임사가 나중에
  // 색상을 추가해서(예: 얼음 피크민 후속 추가) 예전엔 완료됐던 카테고리가 자동
  // 판정상 다시 미완료로 보일 때 등의 예외 상황에 대한 수동 보정 수단.
  function toggleRareUnlock(group){
    var key = rareUnlockedKey(group);
    if(state[key]) delete state[key]; else state[key] = true;
    saveState();
    render();
  }
  function baseNameOf(name){ return name.replace(/\s*\(희귀\)\s*$/,'').trim(); }
  function findRarePair(item, group){
    if(!group) return null;
    var base = baseNameOf(item.name);
    return group.items.find(function(it){
      return it !== item && !!it.isRare !== !!item.isRare && baseNameOf(it.name) === base;
    }) || null;
  }
  // 해금할 때 함께 "수집함"으로 표시한 종류. 취소하면 이것만 되돌린다
  function rareMarksKey(group){ return 'rareMarks::' + group.id; }
  function forgetRareMark(key){
    Object.keys(state).forEach(function(k){
      if(k.indexOf('rareMarks::') !== 0) return;
      var left = state[k].filter(function(x){ return x !== key; });
      if(left.length) state[k] = left; else delete state[k];
    });
  }
  // 함께 표시한 것(보유 0)을 빼고도 조건이 채워지면 직접 모아서 열린 것이라 취소할 수 없다
  function rareEarned(group){
    var marks = state[rareMarksKey(group)] || [];
    var owned = 0, total = 0;
    group.items.forEach(function(it){
      if(it.isRare || it.optional) return;
      itemCombos(it).forEach(function(cb){
        total += 1;
        if(isCollected(cb.key) && !(marks.indexOf(cb.key) !== -1 && getCount(cb.key) === 0)) owned += 1;
      });
    });
    return total > 0 && owned >= total;
  }
  function cancelRareUnlock(group){
    var marks = (state[rareMarksKey(group)] || []).filter(function(k){ return getCount(k) === 0 && isCollected(k); });
    var rareCombos = [], heads = 0;
    group.items.forEach(function(it){
      if(!it.isRare) return;
      itemCombos(it).forEach(function(cb){
        if(isCollected(cb.key)){ rareCombos.push(cb.key); heads += getCount(cb.key); }
      });
    });
    var lines = [group.name + ' 희귀 해금을 취소할까요?'];
    if(marks.length) lines.push('• 해금할 때 함께 표시한 수집 기록 ' + marks.length + '종을 되돌려요.');
    if(rareCombos.length) lines.push('• 입력한 희귀 데코 ' + rareCombos.length + '종(' + heads + '마리)의 기록을 지워요. 줄어든 일반 데코 수는 되돌리지 않아요.');
    if(getRarePoints(group)) lines.push('• 희귀 레벨 포인트를 초기화해요.');
    askConfirm(lines.join('\n'), function(){
      marks.concat(rareCombos).forEach(function(k){ delete state[k]; setCollected(k, false); });
      delete state[rareKey(group)];
      delete state[rareOpenedKey(group)];
      delete state[rareMarksKey(group)];
      delete state[rareUnlockedKey(group)];
      saveState();
      render();
    }, {okLabel: '해금 취소'});
  }
  // "이미 해금했어요": 해금했다는 건 일반 데코를 모두 모은 적이 있다는 뜻이라,
  // 아직 수집 기록이 없는 것은 함께 표시할지 묻는다(보유 마릿수는 건드리지 않음).
  function openRareUnlockModal(group){
    var missing = [], names = [];
    group.items.forEach(function(it){
      if(it.isRare || it.optional) return;
      var keys = itemCombos(it).map(function(cb){ return cb.key; }).filter(function(k){ return !isCollected(k); });
      if(keys.length){ missing = missing.concat(keys); names.push(it.name + ' ' + keys.length + '종'); }
    });
    function unlock(){
      state[rareUnlockedKey(group)] = true;
      saveState();
      render();
    }
    if(!missing.length){ unlock(); return; }
    var body = '<label class="seenRow"><input type="checkbox" id="fUnlockSeen" checked> 일반 데코도 수집함으로 표시</label>' +
      '<div class="waiting-hint">' + esc(names.join(', ')) + ' · 보유 마릿수는 바뀌지 않아요. 해금한 뒤에 새로 추가된 색을 아직 못 모았다면 체크를 해제하고, 모은 색만 칩을 길게 눌러 표시하세요.</div>';
    openModal('희귀 해금 · ' + group.name, body, {
      okLabel: '해금',
      onSubmit: function(){
        if(document.getElementById('fUnlockSeen').checked){
          missing.forEach(function(k){ setCollected(k, true); });
          state[rareMarksKey(group)] = missing.slice();
        }
        unlock();
      }
    });
  }
  function openRarePointsModal(group){
    var pts = getRarePoints(group);
    var info = rareLevelInfo(pts);
    var proj = projectedRareInfo(group);
    var body =
      '<div class="rare-current">현재 <b>Lv ' + info.level + '</b> · 다음 레벨까지 ' + info.toNext + 'P 남음</div>' +
      (proj.level > info.level ? '<div class="rare-current">🥚 일반 피크민 ' + proj.waitingCount + '마리를 전부 데코로 바꾸면 예상 최소 <b>Lv ' + proj.level + '</b></div>' : '') +
      '<label>레벨로 맞추기</label>' +
      '<div class="row"><input type="number" min="1" id="fRareLevel" value="' + info.level + '">' +
        '<button type="button" id="fRareSnap">이 레벨로 설정</button></div>' +
      '<label>다음 레벨까지 남은 포인트</label>' +
      '<div class="row"><input type="number" min="0" id="fRarePoints" value="' + info.toNext + '"></div>' +
      '<div class="quickadd-row">' +
        '<button type="button" class="quickAddBtn" data-add="5">−5</button>' +
        '<button type="button" class="quickAddBtn" data-add="10">−10</button>' +
        '<button type="button" class="quickAddBtn" data-add="50">−50</button>' +
        '<button type="button" class="quickAddBtn" data-add="100">−100</button>' +
        '<button type="button" class="quickAddBtn" data-add="200">−200</button>' +
      '</div>' +
      '<div class="waiting-hint">인게임처럼 "다음 레벨까지 남은 포인트"를 기준으로 입력해요. 포인트를 얻으면 이 숫자가 줄어들고, 0이 되면 레벨업 하는 방식이에요.<br>' +
      '자동 반영: 일반 데코 칩 + (일반 피크민 → 데코) ' + RARE_POINT_PER_UNIT + 'P, 칩 − (데코 피크민 돌려보내기) ' + RARE_RELEASE_POINT + 'P. 그 밖의 점수는 위 버튼이나 숫자로 직접 반영하고, 잘못 누른 건 "되돌리기"로 취소해요.</div>';
    openModal('희귀 레벨 · ' + group.name, body, {
      okLabel: '저장',
      afterOpen: function(){
        document.querySelectorAll('.quickAddBtn').forEach(function(btn){
          btn.addEventListener('click', function(){
            var input = document.getElementById('fRarePoints');
            var v = (parseInt(input.value,10) || 0) - parseInt(btn.getAttribute('data-add'),10);
            input.value = v;
          });
        });
        document.getElementById('fRareSnap').addEventListener('click', function(){
          var lvl = parseInt(document.getElementById('fRareLevel').value, 10);
          if(isNaN(lvl) || lvl < 1) return;
          document.getElementById('fRarePoints').value = rareCostForLevel(lvl+1);
          document.getElementById('fRareLevel').setAttribute('data-target-level', lvl);
        });
      },
      onSubmit: function(){
        var lvlInput = document.getElementById('fRareLevel');
        var snappedLevel = lvlInput.getAttribute('data-target-level');
        var baseLevel = snappedLevel ? parseInt(snappedLevel,10) : info.level;
        var v = parseInt(document.getElementById('fRarePoints').value, 10);
        if(isNaN(v)) v = 0;
        setRarePoints(group, rarePointsFromRemaining(baseLevel, v));
        render();
      }
    });
  }

  function esc(s){
    return String(s).replace(/[&<>"']/g, function(m){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];
    });
  }

