  // ---------- 이벤트 고정 · 공개 예약 (스페셜) ----------
  // 구성에 담는 값: group.pins = [{from:'2027-01-01', to:'2027-01-31', label:'복각', slot:'rerun1', month:'2027-01'}]
  // (to가 없으면 계속). group.hidden / item.hidden = 공개 전 숨김이고, 예약하면 openOn(시작일)이 붙어
  // 그날부터 보인다. openOn이 없는 숨김은 체크를 풀기 전까지 계속 숨는다.
  // group.adminPinned(예전 방식)는 기간 없는 고정이다. slot은 월간 지정(메인·복각)과 특별 이벤트 구분용.
  // 날짜는 기기 시간 기준이고, 고정은 화면 정렬만 바꾸므로 기간이 끝나면 원래 자리에 보인다.
  var previewDay = ''; // 편집에서 다른 날짜의 화면을 미리 볼 때
  var shownDay = '';
  var PLAN_SLOTS = [{slot:'main', title:'메인 데코'}, {slot:'rerun1', title:'복각 1'}, {slot:'rerun2', title:'복각 2'}];
  var SLOT_ORDER = {main:0, special:1, rerun1:2, rerun2:3};
  function dateKey(d){ return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function todayKey(){ return dateKey(new Date()); }
  function nowDay(){ return previewDay || todayKey(); }
  function shiftMonth(month, n){ return dateKey(new Date(+month.slice(0,4), +month.slice(5,7) - 1 + n, 1)).slice(0,7); }
  function monthEnd(month){ return dateKey(new Date(+month.slice(0,4), +month.slice(5,7), 0)); }
  function monthText(month){ return month.slice(0,4) + '년 ' + (+month.slice(5,7)) + '월'; }
  function dayShort(day){ return (+day.slice(5,7)) + '/' + (+day.slice(8,10)); }
  function isReleased(x){ return !x.hidden || (!!x.openOn && x.openOn <= nowDay()); }
  // 오늘 기준으로 아직 숨김인지(편집 화면의 체크 상태·안내용, 날짜 미리보기와 무관)
  function isStillHidden(x){ return !!x.hidden && !(x.openOn && x.openOn <= todayKey()); }
  function hiddenBadgeHtml(x){
    return '<span class="loc-badge sched-badge">🔒 ' + (x.openOn ? dayShort(x.openOn) + ' 공개' : '숨김') + '</span>';
  }
  function hiddenCheckHtml(checked){
    return '<label class="customToggleRow"><input type="checkbox" id="fHidden"' + (checked?' checked':'') +
      '> 숨김 (공개 전) - 예약하면 시작일에 자동으로 공개돼요</label>';
  }
  function setHidden(x, on){
    if(!on){ delete x.hidden; delete x.openOn; return; }
    x.hidden = true;
    if(x.openOn && x.openOn <= todayKey()) delete x.openOn; // 공개했던 것을 다시 숨길 때
  }
  // 숨긴 것들의 공개일을 예약에 맞춘다. 앞으로 시작할 예약과 이번에 새로 넣은 예약(fresh)만 공개일이 된다.
  // 이미 공개된 것은 예약을 고치거나 지워도 계속 공개 상태다.
  function linkHidden(group, fresh){
    var today = todayKey();
    var starts = (group.pins || []).filter(function(p){
      return (!p.to || p.to >= today) && (p.from > today || fresh.indexOf(p) !== -1);
    }).map(function(p){ return p.from; }).sort();
    [group].concat(group.items).forEach(function(x){
      if(!x.hidden) return;
      if(x.openOn && x.openOn <= today){ delete x.hidden; delete x.openOn; }
      else if(starts.length) x.openOn = starts[0];
      else delete x.openOn;
    });
  }
  function isGroupShown(g){ return isReleased(g) && (!g.items.length || g.items.some(isReleased)); }
  function slotOrder(p){ return p && SLOT_ORDER[p.slot] != null ? SLOT_ORDER[p.slot] : 4; }
  function activePin(group){
    var now = nowDay();
    return (group.pins || []).filter(function(p){ return p.from <= now && (!p.to || now <= p.to); })
      .sort(function(a,b){ return slotOrder(a) - slotOrder(b); })[0] || null;
  }
  function isEventPinned(group){ return !!(group.adminPinned || activePin(group)); }
  function isRerunPin(p){ return /^rerun/.test(p.slot || ''); }
  // 아직 시작하지 않은 가장 가까운 예약 (pins는 시작일 순)
  function upcomingPin(group){ var now = nowDay(); return (group.pins || []).find(function(p){ return p.from > now; }) || null; }
  // 이벤트 고정끼리의 순서. 직접 바꾼 값(pin.order, 기간 없는 고정은 group.pinOrder)은 기본 정렬과 따로 둔다.
  // 값이 없으면(새로 시작한 이벤트) 맨 위에서 메인 → 특별 → 복각 순이다.
  function pinOrderOf(group){ var p = activePin(group); return p ? p.order : group.pinOrder; }
  function compareEventPins(a, b){
    var x = pinOrderOf(a), y = pinOrderOf(b);
    if(x != null && y != null) return x - y;
    if(x != null || y != null) return x == null ? -1 : 1;
    return slotOrder(activePin(a)) - slotOrder(activePin(b));
  }
  function eventPinLabel(group){
    var p = activePin(group);
    return (p && p.label) || (+nowDay().slice(5,7)) + '월 이벤트';
  }
  function sortPins(list){ list.sort(function(a,b){ return a.from < b.from ? -1 : a.from > b.from ? 1 : slotOrder(a) - slotOrder(b); }); }
  function pinSig(p){ return [p.from, p.to || '', p.slot || ''].join('|'); }
  function setPins(group, list){
    var old = (group.pins || []).map(pinSig);
    sortPins(list); if(list.length) group.pins = list; else delete group.pins;
    linkHidden(group, list.filter(function(p){ return old.indexOf(pinSig(p)) === -1; }));
  }
  function specialById(id){ return CATALOG.specialGroups.find(function(g){ return String(g.id) === id; }); }
  // 숨김 데코는 고르기 쉽게 위쪽에 따로 모은다
  function specialOptionsHtml(selected){
    function option(g){
      return '<option value="' + esc(g.id) + '"' + (String(g.id) === selected ? ' selected' : '') + '>' + esc(g.name) + '</option>';
    }
    var closed = CATALOG.specialGroups.filter(hasStillHidden);
    var rest = CATALOG.specialGroups.filter(function(g){ return !hasStillHidden(g); }).map(option).join('');
    return '<option value="">선택 안 함</option>' + (closed.length ?
      '<optgroup label="🔒 숨김 (공개 전)">' + closed.map(option).join('') + '</optgroup><optgroup label="전체">' + rest + '</optgroup>' : rest);
  }
  function hasStillHidden(g){ return isStillHidden(g) || g.items.some(isStillHidden); }
  function hiddenNote(g){
    if(!g || !hasStillHidden(g)) return '';
    return '🔒 ' + (isStillHidden(g) ? '숨김 데코' : '숨긴 항목 ' + g.items.filter(isStillHidden).length + '개') + ' · 시작일에 공개돼요';
  }
  function dateInput(cls, value, label){
    return '<input type="date" class="evDate ' + cls + '" aria-label="' + label + '" value="' + (value || '') + '">';
  }
  // 카테고리 하나의 고정 기간 · 숨김 (카드의 🎉 버튼)
  function eventRowHtml(pin){
    return '<div class="evRow" data-slot="' + esc(pin.slot || '') + '" data-month="' + esc(pin.month || '') + '" data-order="' + (pin.order != null ? pin.order : '') + '">' +
      dateInput('evFrom', pin.from, '시작일') + '<span>~</span>' + dateInput('evTo', pin.to, '종료일(비우면 계속)') +
      '<input type="text" class="evLabel" maxlength="12" placeholder="표시 이름 (비우면 N월 이벤트)" value="' + esc(pin.label || '') + '">' +
      '<button type="button" class="evDel" aria-label="이 기간 지우기">✕</button></div>';
  }
  function openEventModal(group){
    var pins = (group.pins || []).slice();
    if(group.adminPinned && !pins.length) pins.push({from: todayKey()});
    var body = '<label>고정 기간 (종료일을 비우면 계속)</label><div id="evRows">' + pins.map(eventRowHtml).join('') + '</div>' +
      '<button type="button" id="evAdd" class="evAdd">+ 기간 추가</button>' +
      hiddenCheckHtml(isStillHidden(group));
    openModal('🎉 ' + group.name, body, {
      okLabel: '저장',
      danger: !!(group.adminPinned || (group.pins || []).length), delLabel: '이벤트 삭제', delMiddle: true,
      onDelete: function(){
        askConfirm('"' + group.name + '"의 이벤트를 모두 삭제할까요?\n카테고리와 기록은 그대로이고 원래 자리로 돌아가요.', function(){
          setPins(group, []);
          delete group.adminPinned; delete group.pinOrder;
          saveCatalog(); render();
          closeModal();
        }, {okLabel: '삭제'});
        return false;
      },
      afterOpen: function(){
        var rows = document.getElementById('evRows');
        rows.addEventListener('click', function(e){
          if(e.target.classList.contains('evDel')) e.target.closest('.evRow').remove();
        });
        document.getElementById('evAdd').addEventListener('click', function(){
          var next = shiftMonth(todayKey().slice(0,7), 1);
          rows.insertAdjacentHTML('beforeend', eventRowHtml({from: next + '-01', to: monthEnd(next)}));
        });
      },
      onSubmit: function(){
        var list = [], bad = '';
        Array.from(document.querySelectorAll('#evRows .evRow')).forEach(function(row){
          var pin = {from: row.querySelector('.evFrom').value};
          var to = row.querySelector('.evTo').value, label = row.querySelector('.evLabel').value.trim();
          if(!pin.from){ bad = '시작일을 입력해 주세요.'; return; }
          if(to && to < pin.from){ bad = '종료일이 시작일보다 앞서 있어요.'; return; }
          if(to) pin.to = to;
          if(label) pin.label = label;
          if(row.getAttribute('data-slot')) pin.slot = row.getAttribute('data-slot');
          if(row.getAttribute('data-month')) pin.month = row.getAttribute('data-month');
          if(row.getAttribute('data-order')) pin.order = +row.getAttribute('data-order');
          list.push(pin);
        });
        if(bad){ toast(bad); return false; }
        var wasHidden = isStillHidden(group), hide = document.getElementById('fHidden').checked;
        setHidden(group, hide);
        // 숨긴 카테고리를 직접 공개하면 안에 숨겨 둔 항목도 같이 연다
        if(wasHidden && !hide) group.items.forEach(function(it){ setHidden(it, false); });
        setPins(group, list);
        delete group.adminPinned;
        saveCatalog(); render();
      }
    });
  }

  // 월간 지정: 메인 데코 1개와 복각 2개를 한 번에 예약한다. 같은 달을 다시 열면 지정한 값이 채워진다.
  function planFor(month, slot){
    var found = null;
    CATALOG.specialGroups.forEach(function(g){
      (g.pins || []).forEach(function(p){ if(p.month === month && p.slot === slot) found = {group:g, pin:p}; });
    });
    return found;
  }
  function planFieldsHtml(month){
    var first = null;
    var rows = PLAN_SLOTS.map(function(def){
      var cur = planFor(month, def.slot);
      if(cur && !first) first = cur.pin;
      return '<div class="planSlot" data-slot="' + def.slot + '"><b>' + def.title + '</b>' +
        '<select class="planGroup" aria-label="' + def.title + ' 카테고리">' + specialOptionsHtml(cur ? String(cur.group.id) : '') + '</select>' +
        '<div class="planNote">' + hiddenNote(cur && cur.group) + '</div></div>';
    }).join('');
    return '<label>기간</label><div class="planRange">' + dateInput('planFrom', first ? first.from : month + '-01', '시작일') + '<span>~</span>' +
      dateInput('planTo', first ? first.to : monthEnd(month), '종료일') + '</div>' +
      '<label>이벤트 이름 (메인·복각에 똑같이 붙어요)</label><input type="text" class="planName" maxlength="12" aria-label="이벤트 이름" placeholder="비우면 ' +
      (+month.slice(5,7)) + '월 이벤트" value="' + esc((first && first.label) || '') + '">' + rows;
  }
  function openMonthPlan(){
    var thisMonth = todayKey().slice(0,7), opts = '';
    for(var i=0;i<=12;i++){ var m = shiftMonth(thisMonth, i); opts += '<option value="' + m + '"' + (i === 1 ? ' selected' : '') + '>' + monthText(m) + '</option>'; }
    var body = '<label>대상 월</label><select id="planMonth">' + opts + '</select><div id="planFields">' + planFieldsHtml(shiftMonth(thisMonth, 1)) + '</div>';
    openModal('🎉 월간 이벤트 지정', body, {
      okLabel: '예약',
      afterOpen: function(){
        var monthSel = document.getElementById('planMonth'), fields = document.getElementById('planFields');
        monthSel.addEventListener('change', function(){ fields.innerHTML = planFieldsHtml(monthSel.value); });
        fields.addEventListener('change', function(e){
          if(!e.target.classList.contains('planGroup')) return;
          e.target.closest('.planSlot').querySelector('.planNote').textContent = hiddenNote(specialById(e.target.value));
        });
      },
      onSubmit: function(){
        var month = document.getElementById('planMonth').value;
        var from = document.querySelector('#modalBody .planFrom').value, to = document.querySelector('#modalBody .planTo').value;
        if(!from || !to || to < from){ toast('기간을 확인해 주세요.'); return false; }
        var name = document.querySelector('#modalBody .planName').value.trim();
        var picks = Array.from(document.querySelectorAll('#modalBody .planSlot')).map(function(el){
          return {slot: el.getAttribute('data-slot'), group: specialById(el.querySelector('.planGroup').value)};
        }).filter(function(x){ return !!x.group; });
        var ids = picks.map(function(x){ return x.group.id; });
        if(ids.some(function(id, i){ return ids.indexOf(id) !== i; })){ toast('같은 카테고리를 두 번 지정했어요.'); return false; }
        // 이 달에 지정했던 것을 걷어내고 새로 넣는다
        CATALOG.specialGroups.forEach(function(g){
          var old = g.pins || [];
          var list = old.filter(function(p){ return !(p.month === month && p.slot !== 'special'); });
          var x = picks.find(function(y){ return y.group === g; });
          if(x){
            var pin = {from: from, to: to, slot: x.slot, month: month};
            if(name) pin.label = name;
            var prev = old.find(function(p){ return p.month === month && p.slot !== 'special' && p.from === from; });
            if(prev && prev.order != null) pin.order = prev.order;
            delete g.adminPinned;
            list.push(pin);
          }
          if(x || list.length !== old.length) setPins(g, list);
        });
        saveCatalog(); render();
      }
    });
  }

  // 월 중간에 열리는 특별 이벤트 예약
  function openSpecialEvent(){
    var today = todayKey();
    var body = '<label>카테고리</label><select id="spGroup">' + specialOptionsHtml('') + '</select><div class="planNote" id="spNote"></div>' +
      '<label>기간</label><div class="planRange">' + dateInput('spFrom', today, '시작일') + '<span>~</span>' + dateInput('spTo', today, '종료일') + '</div>' +
      '<label>표시 이름</label><input type="text" id="spLabel" maxlength="12" value="특별 이벤트">' +
      '<div class="waiting-hint">새 데코라면 먼저 카테고리를 "숨김"으로 만든 뒤 여기에서 고르세요.</div>';
    openModal('🎉 특별 이벤트 예약', body, {
      okLabel: '예약',
      afterOpen: function(){
        document.getElementById('spGroup').addEventListener('change', function(e){
          document.getElementById('spNote').textContent = hiddenNote(specialById(e.target.value));
        });
      },
      onSubmit: function(){
        var group = specialById(document.getElementById('spGroup').value);
        var from = document.querySelector('#modalBody .spFrom').value, to = document.querySelector('#modalBody .spTo').value;
        if(!group){ toast('카테고리를 골라 주세요.'); return false; }
        if(!from || (to && to < from)){ toast('기간을 확인해 주세요.'); return false; }
        var pin = {from: from, slot: 'special'}, label = document.getElementById('spLabel').value.trim();
        if(to) pin.to = to;
        if(label) pin.label = label;
        delete group.adminPinned;
        setPins(group, (group.pins || []).concat(pin));
        saveCatalog(); render();
      }
    });
  }

  // 편집 모드의 스페셜 탭 위쪽: 예약 버튼, 날짜 미리보기, 진행 중·예정 목록
  function eventPanelHtml(){
    var today = todayKey(), list = [];
    CATALOG.specialGroups.forEach(function(g){
      if(g.adminPinned && !g.pins) list.push({g:g, from:'', name:'기간 없이 고정', period:'', kind:'고정', text:'기간 없이 고정'});
      (g.pins || []).forEach(function(p){
        if(p.to && p.to < today) return;
        var title = p.slot === 'main' ? '메인' : p.slot === 'special' ? '특별' : p.slot ? '복각' : '고정';
        var period = dayShort(p.from) + ' ~ ' + (p.to ? dayShort(p.to) : '계속');
        list.push({g:g, from:p.from, order:slotOrder(p), now:p.from <= today, period:period, kind:title,
          name: p.label || (+p.from.slice(5,7)) + '월 이벤트',
          text: period + ' · ' + title + (p.label && p.label.indexOf(title) !== 0 ? ' · ' + p.label : '')});
      });
    });
    list.sort(function(a,b){ return a.from < b.from ? -1 : a.from > b.from ? 1 : a.order - b.order; });
    var loose = []; // 숨겨 두고 예약하지 않은 것 (잊으면 계속 안 보이므로 알려 준다)
    CATALOG.specialGroups.forEach(function(g){
      if(g.hidden && !g.openOn){ loose.push({g:g, name:g.name}); return; }
      g.items.forEach(function(it){ if(it.hidden && !it.openOn) loose.push({g:g, item:it, name:g.name + ' · ' + it.name}); });
    });
    var looseHtml = loose.length ? '<div class="epLoose"><span>예약 안 된 숨김</span>' + loose.map(function(x){
      return '<button type="button" class="epLooseItem" data-group="' + esc(x.g.id) + '"' +
        (x.item ? ' data-item="' + esc(x.item.id) + '"' : '') + '>🔒 ' + esc(x.name) + '</button>';
    }).join('') + '</div>' : '';
    return '<div class="eventPanel"><div class="epButtons"><button type="button" id="planBtn">🎉 월간 이벤트 지정</button>' +
      '<button type="button" id="specialEventBtn">특별 이벤트 예약</button></div>' +
      '<div class="epPreview"><label>날짜 미리보기 <input type="date" id="previewDate" value="' + previewDay + '"></label>' +
      '<button type="button" id="previewReset"' + (previewDay ? '' : ' disabled') + '>초기화</button></div>' + looseHtml +
      (list.length ? '<ul class="epList">' + eventListHtml(list) + '</ul>' : '<div class="epEmpty">예약된 이벤트가 없어요.</div>') + '</div>';
  }
  // 이벤트 이름이 같은 예약은 한 상자로 묶는다. 기간까지 같으면 기간은 상자 제목에 한 번만 적는다.
  function eventListHtml(list){
    var order = [], byName = {};
    list.forEach(function(x){
      var key = '=' + x.name;
      if(!byName[key]){ byName[key] = []; order.push(byName[key]); }
      byName[key].push(x);
    });
    function row(x, text, now){
      return '<li><button type="button" class="epItem" data-group="' + esc(x.g.id) + '"><span>' + (now ? '<i>진행 중</i> ' : '') + esc(text) +
        '</span><b>' + esc(x.g.name) + '</b></button></li>';
    }
    return order.map(function(rows){
      var first = rows[0];
      if(rows.length === 1) return row(first, first.text, first.now);
      var same = rows.every(function(x){ return x.period === first.period; });
      return '<li class="epGroup"><div class="epHead"><b>🎉 ' + esc(first.name) + '</b><span>' +
        (same && first.now ? '<i>진행 중</i> ' : '') + (same && first.period ? first.period + ' · ' : '') + rows.length + '개</span></div><ul>' +
        rows.map(function(x){
          return row(x, same ? x.kind : x.period + ' · ' + x.kind, !same && x.now);
        }).join('') + '</ul></li>';
    }).join('');
  }
  function pinRank(group){ return isEventPinned(group) ? 2 : isUserPinned(group) ? 1 : 0; }
  function toggleUserPin(group){
    if(isUserPinned(group)){
      delete state[pinKey(group.id)];
    } else {
      var pinnedCount = CATALOG.specialGroups.filter(function(g){ return pinRank(g) === 1; }).length;
      if(pinnedCount >= MAX_PINNED){
        toast('상단 고정은 최대 ' + MAX_PINNED + '개까지예요. 다른 카테고리를 먼저 고정 해제해주세요.');
        return;
      }
      state[pinKey(group.id)] = 1;
    }
    saveState(); render();
    // 카드가 자리를 옮기므로 보이는 곳으로 따라간다
    var card = document.querySelector('#main details.loc[data-group-id="' + group.id + '"]');
    if(card){
      var r = card.getBoundingClientRect(), top = document.querySelector('header').offsetHeight;
      if(r.top < top || r.top > window.innerHeight - 80) window.scrollBy(0, r.top - top - 10);
    }
  }
  // 맨 앞·맨 뒤라서 갈 수 없는 방향의 버튼을 표시한다. 카테고리는 고정끼리, 나머지끼리가 한 묶음이다.
  // disabled 대신 aria-disabled를 쓰는 건, 눌렀을 때 카드가 펼쳐지지 않게 하기 위해서다.
  function markMoveEnds(main){
    function mark(list, selector, sameBlock){
      list.forEach(function(el, i){
        [-1, 1].forEach(function(dir){
          var btn = el.querySelector(selector + '[data-dir="' + dir + '"]');
          if(btn && !(list[i + dir] && sameBlock(el, list[i + dir]))) btn.setAttribute('aria-disabled', 'true');
        });
      });
    }
    mark(Array.from(main.querySelectorAll(':scope > details.loc')), '.moveGroupBtn', function(a, b){
      return a.getAttribute('data-pin-rank') === b.getAttribute('data-pin-rank');
    });
    main.querySelectorAll('details.loc > .items').forEach(function(box){
      mark(Array.from(box.querySelectorAll(':scope > .item')), '.moveItemBtn', function(){ return true; });
    });
  }
  function moveItem(item, list, dir){
    var idx = list.indexOf(item);
    var newIdx = idx + dir;
    if(idx === -1 || newIdx < 0 || newIdx >= list.length) return;
    list.splice(idx,1);
    list.splice(newIdx,0,item);
    saveCatalog(); render();
  }
  // 스페셜 데코를 새 대분류로 빼거나 다른 분류로 옮긴다. 보유/대기/수집 기록은 아이템 ID에
  // 묶여 있어서 아이템 객체를 그대로 옮기면 유지된다. 비게 된 원래 분류는 삭제한다.
  function openMoveItemModal(item, group){
    var others = CATALOG.specialGroups.filter(function(g){ return g !== group; });
    var emptied = group.items.length === 1;
    var options = '<option value="">➕ 새 대분류로 빼기</option>' + (others.length ?
      '<optgroup label="기존 분류로 넣기">' + others.map(function(g){
        return '<option value="' + esc(g.id) + '">' + esc(g.name) + '</option>';
      }).join('') + '</optgroup>' : '');
    var body = '<label>옮길 곳</label><select id="fMoveTo">' + options + '</select>' +
      '<div id="fNewGroupRow"><label>새 대분류 이름</label><input type="text" id="fNewGroupName" value="' + esc(item.name) + '"></div>' +
      '<label>데코 이름</label><input type="text" id="fName" value="' + esc(item.name) + '">' +
      '<div class="waiting-hint">보유 수, 수집 기록은 그대로 유지돼요.' +
      (emptied ? ' 옮기면 비게 되는 "' + esc(group.name) + '" 분류는 삭제돼요.' : '') + '</div>';
    openModal('옮기기 · ' + group.name + ' > ' + item.name, body, {
      okLabel: '옮기기',
      afterOpen: function(){
        var sel = document.getElementById('fMoveTo');
        sel.addEventListener('change', function(){
          document.getElementById('fNewGroupRow').style.display = sel.value ? 'none' : '';
        });
      },
      onSubmit: function(){
        var destId = document.getElementById('fMoveTo').value;
        var name = document.getElementById('fName').value.trim();
        var groupName = document.getElementById('fNewGroupName').value.trim();
        if(!name || (!destId && !groupName)){ toast('이름을 입력해주세요.'); return false; }
        var dest = destId ? others.find(function(g){ return String(g.id) === destId; }) :
          {id: uid('sg'), name: groupName, items: []};
        var itemIdx = group.items.indexOf(item);
        if(!dest || itemIdx === -1) return false;
        group.items.splice(itemIdx, 1);
        item.name = name;
        dest.items.push(item);
        var arr = CATALOG.specialGroups;
        var groupIdx = arr.indexOf(group);
        // 새 대분류는 원래 분류 바로 뒤에(원래 분류가 비면 그 자리에) 놓는다
        if(!destId){
          if(emptied && group.adminPinned) dest.adminPinned = true;
          if(emptied && group.pins) dest.pins = group.pins;
          if(emptied && isUserPinned(group)){
            state[pinKey(dest.id)] = 1; delete state[pinKey(group.id)]; saveState();
          }
          arr.splice(groupIdx + 1, 0, dest);
        }
        if(emptied) arr.splice(groupIdx, 1);
        setGroupOpenState(dest.id, true);
        saveCatalog(); render();
      }
    });
  }
  function findItemAndList(id){
    var found = null;
    CATALOG.locations.forEach(function(g){
      g.items.forEach(function(it){ if(it.id===id) found = {item:it, list:g.items, group:g, kind:'loc'}; });
    });
    if(!found){
      CATALOG.specialGroups.forEach(function(g){
        g.items.forEach(function(it){ if(it.id===id) found = {item:it, list:g.items, group:g, kind:'special'}; });
      });
    }
    return found;
  }
  // 카테고리 클리어까지 정확히 몇 마리 남았는지, 마지막 하나면 어떤 색/아이템인지 찾는다
  var ALMOST_THRESHOLD = 3;
  function groupClearGap(group){
    var owned=0, total=0, remaining=0, missingMap={}, missingOrder=[];
    var locked = rareLocked(group);
    releasedItems(group).forEach(function(it){
      if(it.optional) return; // 획득 인정 안 함 - 없어도 카테고리 완료로 친다
      itemCombos(it).forEach(function(cb){
        var got = isCollected(cb.key) ? 1 : 0;
        owned += got; total += 1;
        if(got < 1 && !(locked && it.isRare)){
          remaining += 1;
          var mkey = it.name + '|' + cb.color;
          if(!missingMap[mkey]){ missingMap[mkey] = {id: it.id, name: it.name, color: cb.color, deficit: 0}; missingOrder.push(mkey); }
          missingMap[mkey].deficit += 1;
        }
      });
    });
    var missingList = missingOrder.map(function(k){ return missingMap[k]; });
    // 아무것도 안 모은 카테고리(종류가 적은 비/눈 오는 날 등)에는 안내를 띄우지 않는다
    var withinThreshold = owned > 0 && remaining > 0 && remaining <= ALMOST_THRESHOLD;
    return {owned:owned, total:total, remaining:remaining, locked:locked, missing: withinThreshold ? missingList : null};
  }
  // 클리어 안내: "완료까지 N종"(희귀 해금 전에는 "해금까지 N종") 아래에 남은 데코를 칩으로 보여 준다(칩 하나 = 데코 하나, 안의 점 = 남은 색).
  // 칩을 누르면 그 카테고리를 펼치고 해당 데코로 이동한다. 칩은 최대 4개까지, 나머지는 +N으로 줄인다.
  var ALMOST_CHIP_MAX = 4;
  // colorLabel이 있으면 색 필터 중이라 그 색만 넘겨받은 것이다
  function almostBannerHtml(missingList, toUnlock, colorLabel){
    if(!missingList || !missingList.length) return '';
    var meta = colorMeta(missingList[0].color);
    var order = [], byItem = {}, remaining = 0;
    missingList.forEach(function(m){
      var k = m.id || m.name;
      if(!byItem[k]){ byItem[k] = {id:m.id, name:m.name, colors:[]}; order.push(k); }
      byItem[k].colors.push(m);
      remaining += m.deficit;
    });
    var shown = order.slice(0, ALMOST_CHIP_MAX).map(function(k){
      var d = byItem[k];
      var dots = d.colors.map(function(m){
        return '<i class="la-dot" style="background:' + colorMeta(m.color).hex + '"></i>' + (m.deficit > 1 ? '<small>×' + m.deficit + '</small>' : '');
      }).join('');
      var names = d.colors.map(function(m){ return m.color + (m.deficit > 1 ? ' ×' + m.deficit : ''); }).join(', ');
      var tip = d.name + ' · ' + names;
      return '<button type="button" class="la-chip" data-item-id="' + esc(d.id) + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' +
        '<span class="la-name">' + esc(d.name) + '</span>' + dots + '</button>';
    }).join('');
    var more = order.length > ALMOST_CHIP_MAX ? '<span class="la-more">+' + (order.length - ALMOST_CHIP_MAX) + '</span>' : '';
    return '<div class="loc-almost" style="--ac:' + meta.hex + '"><div class="la-label">' + (!colorLabel ? (toUnlock ? '해금까지' : '완료까지') :
        (toUnlock ? '해금까지 ' : '') + esc(colorLabel)) + ' <b>' + remaining + '종</b>' + (colorLabel && !toUnlock ? ' 남음' : '') + '</div>' +
      '<div class="la-chips">' + shown + more + '</div></div>';
  }

