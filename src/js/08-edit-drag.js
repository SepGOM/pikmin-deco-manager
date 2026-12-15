  // ---------- 편집 모드: 길게 눌러 끌어서 순서 바꾸기(카테고리, 칩) ----------
  // 짧게 누르면 원래 동작(여닫기/개수 +), 바로 밀면 스크롤. 길게 누르면 떠오르고 놓은 자리에 저장한다.
  var DRAG_HOLD_MS = 400, DRAG_SLOP = 8, CHIP_DROP_RANGE = 70;
  var drag = null;
  var dragMain = document.getElementById('main');
  function chipSortable(){ return editMode && curTab !== 'dashboard'; }
  function dragCardIds(){
    return Array.prototype.map.call(dragMain.querySelectorAll(':scope > details.loc'), function(d){
      return d.getAttribute('data-group-id');
    });
  }
  function dragPress(target, x, y){
    if(drag || !editMode || curTab === 'dashboard' || !target.closest) return;
    var chip = chipSortable() ? target.closest('.chip') : null;
    var sum = chip ? null : target.closest('details.loc > summary');
    if(chip){ if(target.closest('.chip-minus')) return; }
    else if(!sum || target.closest('button')) return;
    drag = {chip:chip, card:sum && sum.parentNode, x:x, y:y, startX:x, startY:y, active:false};
    document.body.classList.add('pressing');
    drag.timer = setTimeout(dragLift, DRAG_HOLD_MS);
  }
  function dragLift(){
    if(!(drag.chip || drag.card).isConnected){ dragEnd(false); return; }
    drag.active = true;
    ignoreScrollUntil = Infinity; // 끄는 동안의 스크롤로 상단이 접히거나 펴지지 않게
    if(drag.chip) dragLiftChip(); else dragLiftCard();
    drag.liftX = drag.x; drag.liftY = drag.y;
    document.body.appendChild(drag.ghost);
    dragMoveGhost();
    drag.raf = requestAnimationFrame(dragAutoScroll);
  }
  function dragLiftCard(){
    var card = drag.card;
    // 펼친 카드는 모두 접어 옮기기 쉽게 한다(놓으면 다시 그리며 원래대로). 누른 카드는 제자리에
    var before = card.getBoundingClientRect().top;
    Array.prototype.forEach.call(dragMain.querySelectorAll('details.loc[open]'), function(d){ d.open = false; });
    window.scrollBy(0, card.getBoundingClientRect().top - before);
    drag.order = dragCardIds().join();
    var r = card.getBoundingClientRect();
    var ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.innerHTML = card.querySelector('summary').innerHTML;
    ghost.style.width = r.width + 'px';
    drag.dx = Math.min(Math.max(drag.x - r.left, 0), r.width);
    drag.dy = Math.min(Math.max(drag.y - r.top, 0), r.height);
    drag.ghost = ghost;
    card.classList.add('drag-source');
  }
  // 칩은 문서에서 옮기지 않고, 처음 잰 자리들 사이를 transform으로 밀어 미리 보여준다
  function dragLiftChip(){
    var itemEl = drag.chip.closest('.item');
    drag.itemId = itemEl.getAttribute('data-item-id');
    drag.slots = Array.prototype.map.call(itemEl.querySelectorAll('.chip-wrap'), function(el){
      var r = el.getBoundingClientRect();
      return {el:el, x:r.left, y:r.top + window.scrollY, w:r.width, h:r.height};
    });
    drag.slots.forEach(function(s, i){
      if(s.el.contains(drag.chip)) drag.from = drag.to = i;
      s.el.classList.add('chip-sorting');
    });
    drag.slots[drag.from].el.classList.add('chip-source');
    var ghost = document.createElement('div');
    ghost.className = 'drag-ghost-chip';
    ghost.appendChild(drag.chip.cloneNode(true));
    drag.dx = 17; drag.dy = 44; // 손가락에 가리지 않게 살짝 위에 띄운다
    drag.ghost = ghost;
  }
  function dragMove(x, y){
    drag.x = x; drag.y = y;
    if(!drag.active){
      if(Math.abs(x - drag.startX) > DRAG_SLOP || Math.abs(y - drag.startY) > DRAG_SLOP) dragEnd(false);
      return;
    }
    if(Math.abs(x - drag.liftX) > DRAG_SLOP || Math.abs(y - drag.liftY) > DRAG_SLOP) drag.moved = true;
    dragMoveGhost();
    if(drag.moved) dragReorder();
  }
  function dragMoveGhost(){
    drag.ghost.style.left = (drag.x - drag.dx) + 'px';
    drag.ghost.style.top = (drag.y - drag.dy) + 'px';
  }
  function dragReorder(){
    if(drag.chip) dragReorderChip(); else dragReorderCard();
  }
  function dragReorderChip(){
    var x = drag.x, y = drag.y + window.scrollY, best = drag.from, dist = CHIP_DROP_RANGE;
    drag.slots.forEach(function(s, i){
      var d = Math.sqrt(Math.pow(x - (s.x + s.w/2), 2) + Math.pow(y - (s.y + s.h/2), 2));
      if(d < dist){ dist = d; best = i; }
    });
    // 데코에서 멀리 벗어나면 원래 자리로
    if(best === drag.to) return;
    var from = drag.from, to = drag.to = best;
    drag.slots.forEach(function(s, i){
      var j = i === from ? to : (i > from && i <= to) ? i - 1 : (i >= to && i < from) ? i + 1 : i;
      s.el.style.transform = j === i ? '' :
        'translate(' + (drag.slots[j].x - s.x) + 'px,' + (drag.slots[j].y - s.y) + 'px)';
    });
  }
  function dragReorderCard(){
    var el = document.elementFromPoint(drag.x, drag.y);
    var over = el && el.closest('#main > details.loc');
    if(!over || over === drag.card){ drag.lastOver = null; return; }
    if(over === drag.lastOver) return;
    // 고정한 카테고리는 고정끼리, 나머지는 나머지끼리만 옮긴다
    if(over.getAttribute('data-pin-rank') !== drag.card.getAttribute('data-pin-rank')) return;
    drag.lastOver = over;
    // 끄는 카드는 문서에서 떼지 않고(터치가 끊길 수 있음) 사이의 카드들을 반대편으로 옮긴다
    var card = drag.card, moving = [], n;
    if(card.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING){
      for(n = card.nextSibling; n; n = n.nextSibling){ moving.push(n); if(n === over) break; }
      moving.forEach(function(m){ dragMain.insertBefore(m, card); });
    } else {
      for(n = over; n && n !== card; n = n.nextSibling) moving.push(n);
      var after = card.nextSibling;
      moving.forEach(function(m){ dragMain.insertBefore(m, after); });
    }
  }
  // 화면 위아래 끝에 가져가면 자동으로 스크롤한다
  function dragAutoScroll(){
    if(!drag || !drag.active) return;
    var top = hdr.offsetHeight + 40, bottom = window.innerHeight - 90, v = 0;
    if(drag.moved){
      if(drag.y < top) v = -Math.min(18, (top - drag.y) / 4 + 2);
      else if(drag.y > bottom) v = Math.min(18, (drag.y - bottom) / 4 + 2);
    }
    if(v){
      var y0 = window.scrollY;
      window.scrollBy(0, v);
      if(window.scrollY !== y0) dragReorder();
    }
    drag.raf = requestAnimationFrame(dragAutoScroll);
  }
  function dragEnd(drop){
    if(!drag) return;
    var d = drag; drag = null;
    clearTimeout(d.timer);
    document.body.classList.remove('pressing');
    if(!d.active) return;
    cancelAnimationFrame(d.raf);
    d.ghost.remove();
    // 손을 뗄 때 생기는 클릭으로 카드가 펼쳐지거나 개수가 늘지 않게 한다
    var swallow = function(e){ e.preventDefault(); e.stopPropagation(); };
    document.addEventListener('click', swallow, true);
    setTimeout(function(){ document.removeEventListener('click', swallow, true); }, 0);
    // 다시 그려도 보던 위치가 유지되게 기준 요소의 화면 위치를 맞춘다
    var anchor, el, ids;
    if(d.chip){
      anchor = '.item[data-item-id="' + d.itemId + '"]';
      el = d.chip.closest('.item');
    } else {
      anchor = 'details.loc[data-group-id="' + d.card.getAttribute('data-group-id') + '"]';
      el = d.card;
      ids = dragCardIds();
    }
    var top = el.getBoundingClientRect().top;
    if(drop && d.chip && d.to !== d.from) applyChipOrder(d.itemId, d.from, d.to);
    if(drop && ids && ids.join() !== d.order) applyGroupOrder(curTab === 'loc' ? 'loc' : 'special', ids);
    render();
    var after = dragMain.querySelector(anchor);
    if(after) window.scrollBy(0, after.getBoundingClientRect().top - top);
    lastScrollY = window.scrollY;
    ignoreScrollUntil = Date.now() + 400;
  }
  // 칩 하나를 놓은 자리로 옮기고 사이의 칩은 한 칸씩 민다. 기록은 색상(+알 번호)에 묶여 그대로다
  function applyChipOrder(itemId, from, to){
    var found = findItemAndList(itemId);
    if(!found) return;
    var tokens = itemCombos(found.item).map(comboToken);
    tokens.splice(to, 0, tokens.splice(from, 1)[0]);
    found.item.comboOrder = tokens;
    saveCatalog();
  }
  // 화면에 보이는 순서를 저장한다. 고정한 카테고리가 원래 있던 자리는 그대로 두어,
  // 고정을 풀면 그 자리로 돌아간다.
  function applyGroupOrder(kind, ids){
    var arr = groupsFor(kind);
    var ordered = ids.map(function(id){ return arr.find(function(g){ return String(g.id) === id; }); });
    if(ordered.length !== arr.length || ordered.indexOf(undefined) !== -1) return;
    function rank(g){ return kind === 'special' ? pinRank(g) : 0; }
    var byRank = [[],[],[]];
    ordered.forEach(function(g){ byRank[rank(g)].push(g); });
    // 이벤트 고정은 기본 정렬을 두고 고정 순서만 따로 저장한다
    var events = arr.filter(function(g){ return rank(g) === 2; });
    var shown = events.slice().sort(compareEventPins);
    if(byRank[2].some(function(g,i){ return g !== shown[i]; })) byRank[2].forEach(function(g,i){
      var p = activePin(g);
      if(p) p.order = i; else g.pinOrder = i;
    });
    byRank[2] = events;
    for(var i=0;i<arr.length;i++) arr[i] = byRank[rank(arr[i])].shift();
    saveCatalog();
  }
  dragMain.addEventListener('touchstart', function(e){
    if(e.touches.length > 1){ dragEnd(false); return; }
    dragPress(e.target, e.touches[0].clientX, e.touches[0].clientY);
  }, {passive:true});
  dragMain.addEventListener('touchmove', function(e){
    if(!drag) return;
    if(drag.active) e.preventDefault(); // 끄는 동안에는 화면이 스크롤되지 않게
    dragMove(e.touches[0].clientX, e.touches[0].clientY);
  }, {passive:false});
  dragMain.addEventListener('touchend', function(e){
    if(drag && drag.active) e.preventDefault();
    dragEnd(true);
  }, {passive:false});
  dragMain.addEventListener('touchcancel', function(){ dragEnd(false); });
  dragMain.addEventListener('mousedown', function(e){
    if(e.button === 0) dragPress(e.target, e.clientX, e.clientY);
  });
  document.addEventListener('mousemove', function(e){ if(drag) dragMove(e.clientX, e.clientY); });
  document.addEventListener('mouseup', function(){ dragEnd(true); });
  window.addEventListener('blur', function(){ dragEnd(false); });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && drag) dragEnd(false); });
  dragMain.addEventListener('contextmenu', function(e){
    if(editMode && e.target.closest('details.loc > summary')) e.preventDefault();
  });

