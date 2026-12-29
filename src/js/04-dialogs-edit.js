  // ---------- 알림·확인 ----------
  // 브라우저 기본 alert/confirm은 떠 있는 동안 화면이 멈춰 반응이 느린 것으로 잡히고,
  // 홈 화면 앱에서는 모양도 어색하다. 그래서 앱 안의 알림(toast)과 확인 창(askConfirm)을 쓴다.
  var toastTimer = null;
  function toast(message, ms){
    var el = document.getElementById('toast');
    clearTimeout(toastTimer);
    el.textContent = message;
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('show');
    toastTimer = setTimeout(function(){
      el.classList.remove('show');
      toastTimer = setTimeout(function(){ el.hidden = true; }, 220);
    }, ms || Math.min(7000, 2600 + message.length * 45));
  }
  // 열려 있는 창은 그대로 두고 그 위에 물어본다. 확인을 눌렀을 때만 onYes를 실행한다.
  function askConfirm(message, onYes, opts){
    opts = opts || {};
    closeConfirm();
    var danger = opts.danger !== false;
    var root = document.getElementById('cfmRoot');
    root.innerHTML = '<div class="overlay" id="cfm"><div class="modal" role="alertdialog" aria-modal="true" aria-label="' + esc(opts.title || '확인') + '">' +
      '<h3>' + esc(opts.title || '확인') + '</h3><div class="cfmMsg">' + esc(message) + '</div>' +
      '<div class="actions"><button type="button" id="cfmNo">' + esc(opts.cancelLabel || '취소') + '</button>' +
      '<button type="button" id="cfmYes" class="' + (danger ? 'danger' : 'primary') + '">' + esc(opts.okLabel || '확인') + '</button></div></div></div>';
    document.documentElement.classList.add('modal-open');
    document.getElementById('cfm').addEventListener('click', function(e){ if(e.target.id === 'cfm') closeConfirm(); });
    document.getElementById('cfmNo').addEventListener('click', closeConfirm);
    document.getElementById('cfmYes').addEventListener('click', function(){ closeConfirm(); onYes(); });
    // 되돌릴 수 없는 일이 많아, 엔터를 잘못 눌러도 실행되지 않게 취소에 초점을 둔다
    document.getElementById('cfmNo').focus();
  }
  function closeConfirm(){
    var root = document.getElementById('cfmRoot');
    if(!root.firstChild) return;
    root.innerHTML = '';
    if(!document.getElementById('ovl')) document.documentElement.classList.remove('modal-open');
  }

  // ---------- modal ----------
  var modalBack = null; // 이 창을 닫으면 돌아갈 곳(설정에서 연 창)
  function closeModal(){
    var back = modalBack;
    modalBack = null;
    document.getElementById('modalRoot').innerHTML = '';
    document.documentElement.classList.remove('modal-open');
    if(back) setTimeout(back, 0);
    // iOS Safari can deliver a "ghost" click to whatever element ends up
    // under the finger once this overlay disappears — if that happens to be
    // a details/summary, it would toggle it open/closed unintentionally.
    // Swallow just that (summary-targeted) click; leave other clicks alone
    // so a quick follow-up tap (e.g. another edit button) still works.
    var guard = function(e){
      if(!e.target.closest('summary')) return;
      if(e.target.closest('button')) return; // a real button click inside summary - its own handler manages this
      e.stopPropagation(); e.preventDefault();
    };
    document.addEventListener('click', guard, true);
    setTimeout(function(){ document.removeEventListener('click', guard, true); }, 400);
  }
  // 터치 기기용 − / + 버튼: 입력값만 바꾸고, 저장을 눌러야 반영된다
  function stepperHtml(inputHtml, label){
    function btn(step, sign, word){
      return '<button type="button" class="stepbtn" data-step="' + step + '" aria-label="' + esc(label + ' ' + word) + '">' + sign + '</button>';
    }
    return '<div class="stepper">' + btn(-1, '−', '줄이기') + inputHtml + btn(1, '+', '늘리기') + '</div>';
  }
  document.getElementById('modalRoot').addEventListener('click', function(e){
    var btn = e.target.closest('.stepbtn');
    if(!btn) return;
    var input = btn.parentNode.querySelector('input');
    var v = parseInt(input.value, 10);
    input.value = Math.max(0, (isNaN(v) ? 0 : v) + Number(btn.getAttribute('data-step')));
    input.dispatchEvent(new Event('input', {bubbles:true}));
  });

  // 키보드: 창이 열려 있으면 Esc=취소, Enter=확인, Delete(⌫)=삭제(삭제 버튼이 있는 창).
  // 창이 없을 때 검색창에서는 Esc=지우기, Enter=입력 마침. 한글을 조합하는 중에 누른 키는 무시한다.
  function isTextField(el){
    return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ||
      (el.tagName === 'INPUT' && !/^(checkbox|radio|button)$/.test(el.type));
  }
  document.addEventListener('keydown', function(e){
    // 확인 창이 떠 있으면 그 창만 다룬다(아래 창의 확인·삭제가 눌리지 않게)
    if(document.getElementById('cfm')){
      if(e.key === 'Escape'){ e.preventDefault(); closeConfirm(); }
      else if(e.key === 'Enter' && e.target.tagName !== 'BUTTON') e.preventDefault();
      else if(e.key === 'Delete' || e.key === 'Backspace') e.preventDefault();
      return;
    }
    if(e.key === 'Delete' || e.key === 'Backspace'){
      // 입력칸에서는 글자 지우기로 쓴다. 삭제 전 확인 창은 삭제 버튼과 똑같이 뜬다
      var del = document.getElementById('mDel');
      if(!del || e.isComposing || isTextField(e.target)) return;
      e.preventDefault();
      if(!e.repeat) del.click();
      return;
    }
    if(e.key !== 'Escape' && e.key !== 'Enter') return;
    if(e.isComposing || e.keyCode === 229) return;
    var ovl = document.getElementById('ovl');
    if(ovl){
      if(e.key === 'Escape'){ e.preventDefault(); if(!ovl.hasAttribute('data-locked')) closeModal(); return; }
      // 창 안의 버튼(취소·삭제 등)에 초점이 있으면 그 버튼이 눌리게 둔다
      if(e.target.tagName === 'BUTTON' && ovl.contains(e.target)) return;
      // 창을 연 버튼에 초점이 남아 있어도 다시 눌리지 않게 막는다
      e.preventDefault();
      if(!e.repeat) document.getElementById('mOk').click();
      return;
    }
    if(e.target.id !== 'search') return;
    e.preventDefault();
    if(e.key === 'Escape' && e.target.value){
      e.target.value = '';
      e.target.dispatchEvent(new Event('input', {bubbles:true}));
    } else {
      e.target.blur();
    }
  });

  function openModal(titleText, bodyHtml, opts){
    opts = opts || {};
    var root = document.getElementById('modalRoot');
    var delBtn = '<button id="mDel" class="danger" title="삭제 (Delete 키)">' + (opts.delLabel||'삭제') + '</button>';
    modalBack = opts.back || null;
    document.documentElement.classList.add('modal-open');
    root.innerHTML = '<div class="overlay" id="ovl"' + (opts.locked ? ' data-locked' : '') + '><div class="modal' + (opts.x ? ' has-x' : '') + '">' +
      '<h3' + (opts.note ? ' class="has-note"' : '') + '>' + esc(titleText) +
        (opts.note ? '<small class="h3-note">' + esc(opts.note) + '</small>' : '') + (opts.x ? '<button type="button" class="modal-x" id="mX" aria-label="닫기">×</button>' : '') + '</h3>' +
      '<div id="modalBody">' + bodyHtml + '</div>' +
      '<div class="actions">' +
        (opts.danger && !opts.delMiddle ? delBtn : '') +
        '<button id="mCancel">' + (opts.cancelLabel||'취소') + '</button>' +
        (opts.danger && opts.delMiddle ? delBtn : '') +
        (opts.midLabel ? '<button id="mMid">' + opts.midLabel + '</button>' : '') +
        '<button id="mOk" class="' + (opts.okDanger ? 'danger' : 'primary') + '">' + (opts.okLabel||'확인') + '</button>' +
      '</div></div></div>';
    document.getElementById('ovl').addEventListener('click', function(e){ if(e.target.id==='ovl' && !opts.locked) closeModal(); });
    document.getElementById('mCancel').addEventListener('click', function(){
      if(opts.onCancel && opts.onCancel() === false) return; // false면 창을 둔다
      closeModal();
    });
    document.getElementById('mOk').addEventListener('click', function(){
      if(opts.onSubmit) { var ok = opts.onSubmit(); if(ok !== false) closeModal(); }
    });
    if(opts.x) document.getElementById('mX').addEventListener('click', function(){
      closeModal();
      if(opts.onX) setTimeout(opts.onX, 0);
    });
    if(opts.afterOpen) opts.afterOpen();
    if(opts.midLabel) document.getElementById('mMid').addEventListener('click', function(){
      if(!opts.midKeeps) closeModal();
      opts.onMid();
    });
    if(opts.danger){
      document.getElementById('mDel').addEventListener('click', function(){
        if(opts.onDelete && opts.onDelete() === false) return; // 확인에서 취소하면 창을 둔다
        closeModal();
      });
    }
  }

  function colorCheckboxesHtml(selectedKeys, targets){
    selectedKeys = selectedKeys || [];
    targets = targets || {};
    return '<div class="colorgrid">' + CATALOG.colors.map(function(c){
      var checked = selectedKeys.indexOf(c.key) !== -1 ? 'checked' : '';
      var tval = targets[c.key] || 1;
      return '<label class="colorchoice"><input type="checkbox" class="colorCb" value="' + esc(c.key) + '" ' + checked + '>' +
        '<span class="sw" style="background:' + c.hex + '"></span>' + esc(c.key) +
        '<input type="number" class="colorTargetInput" data-color="' + esc(c.key) + '" min="1" max="99" value="' + tval + '"></label>';
    }).join('') + '</div>' +
    '<label class="customToggleRow"><input type="checkbox" id="fCustomToggle"' + (Object.keys(targets).length ? ' checked' : '') + '> 색상별로 여러 개의 알(디자인) 따로 관리 (기본: 1개) — 예: 마작패 노랑에 2를 입력하면 노랑 알이 2개 생겨서 각각 독립적으로 5세트까지 채울 수 있어요.</label>';
  }
  function readCheckedColors(){
    return Array.from(document.querySelectorAll('#modalBody .colorCb:checked')).map(function(el){ return el.value; });
  }
  function readColorTargets(){
    var on = document.getElementById('fCustomToggle');
    if(!on || !on.checked) return null;
    var out = {};
    Array.from(document.querySelectorAll('#modalBody .colorTargetInput')).forEach(function(el){
      var checkbox = el.closest('.colorchoice').querySelector('.colorCb');
      if(!checkbox.checked) return;
      var v = parseInt(el.value, 10);
      out[el.getAttribute('data-color')] = (!isNaN(v) && v >= 1) ? v : 1;
    });
    return out;
  }
  function wireCustomTargetsToggle(){
    var toggle = document.getElementById('fCustomToggle');
    var body = document.getElementById('modalBody');
    if(!toggle) return;
    body.classList.toggle('customTargetsOn', toggle.checked);
    toggle.addEventListener('change', function(){ body.classList.toggle('customTargetsOn', toggle.checked); });
  }

  // ---------- edit actions ----------
  function addColor(){
    openModal('색상 추가', '<label>색상 이름</label><input type="text" id="fName" placeholder="예: 무지개">' +
      '<label>색상 견본</label><div class="row"><input type="color" id="fHex" value="#8b5cf6"></div>', {
      onSubmit: function(){
        var name = document.getElementById('fName').value.trim();
        if(!name) return false;
        if(CATALOG.colors.some(function(c){return c.key===name;})){ toast('이미 있는 색상 이름이에요.'); return false; }
        CATALOG.colors.push({key:name, hex:document.getElementById('fHex').value});
        saveCatalog(); render();
      }
    });
  }
  function editOrDeleteColor(key){
    var meta = colorMeta(key);
    openModal('색상 편집', '<label>색상 이름</label><input type="text" id="fName" value="' + esc(key) + '">' +
      '<label>색상 견본</label><div class="row"><input type="color" id="fHex" value="' + meta.hex + '"></div>', {
      danger:true,
      onSubmit: function(){
        var name = document.getElementById('fName').value.trim();
        if(!name) return false;
        var newHex = document.getElementById('fHex').value;
        renameColorEverywhere(key, name);
        var m = colorMeta(name); m.hex = newHex;
        saveCatalog(); render();
      },
      onDelete: function(){
        askConfirm('"' + key + '" 색상을 삭제하면 모든 아이템에서 이 색상과 관련 기록이 함께 삭제됩니다. 계속할까요?', function(){
          deleteColorEverywhere(key);
          saveCatalog(); saveState(); render();
          closeModal();
        }, {okLabel: '삭제'});
        return false;
      }
    });
  }
  function renameColorEverywhere(oldKey, newKey){
    if(oldKey === newKey) return;
    CATALOG.colors.forEach(function(c){ if(c.key===oldKey) c.key = newKey; });
    function fix(items){
      items.forEach(function(it){
        var idx = it.colors.indexOf(oldKey);
        if(idx !== -1) it.colors[idx] = newKey;
      });
    }
    CATALOG.locations.forEach(function(l){ fix(l.items); });
    CATALOG.specialGroups.forEach(function(g){ fix(g.items); });
    // migrate state + waiting-pikmin keys (both use the same itemId::color format)
    var newState = {};
    Object.keys(state).forEach(function(k){
      var parts = k.split('::');
      if(parts[1] === oldKey) parts[1] = newKey;
      newState[parts.join('::')] = state[k];
    });
    state = newState; saveState();
    var newWait = {};
    Object.keys(waitState).forEach(function(k){
      var parts = k.split('::');
      if(parts[1] === oldKey) parts[1] = newKey;
      newWait[parts.join('::')] = waitState[k];
    });
    waitState = newWait; saveWaitState();
  }
  function deleteColorEverywhere(key){
    CATALOG.colors = CATALOG.colors.filter(function(c){ return c.key !== key; });
    function fix(items){
      items.forEach(function(it){
        it.colors = it.colors.filter(function(c){ return c !== key; });
      });
    }
    CATALOG.locations.forEach(function(l){ fix(l.items); });
    CATALOG.specialGroups.forEach(function(g){ fix(g.items); });
    Object.keys(state).forEach(function(k){ if(k.split('::')[1] === key) delete state[k]; });
    Object.keys(waitState).forEach(function(k){ if(k.split('::')[1] === key) delete waitState[k]; });
    saveWaitState();
  }

  function groupsFor(kind){ return kind==='special' ? CATALOG.specialGroups : CATALOG.locations; }
  function unsureCheckboxHtml(checked){
    return '<label class="customToggleRow"><input type="checkbox" id="fUnsure"' + (checked?' checked':'') +
      '> 불확실한 일반 피크민 사용 (어느 분류인지 가리기 어려운 일반 피크민을 임시로 적는 칸)</label>';
  }
  function addGroup(kind){
    var label = kind==='special' ? '스페셜 카테고리' : '위치(카테고리)';
    var specialRows = kind==='special' ? hiddenCheckHtml(false) +
      '<div class="waiting-hint">맨 뒤에 만들어져요. ▲▼나 끌기로 자리를 정한 다음 🎉에서 이벤트 기간을 정하세요.</div>' : unsureCheckboxHtml(false);
    openModal(label + ' 추가', '<label>이름</label><input type="text" id="fName" placeholder="예: 새 카테고리">' + specialRows, {
      onSubmit: function(){
        var name = document.getElementById('fName').value.trim();
        if(!name) return false;
        var arr = groupsFor(kind);
        var id = kind==='special' ? uid('sg') : (arr.reduce(function(m,l){return Math.max(m,l.id);},0) + 1);
        var group = {id:id, name:name, items:[]};
        if(kind==='special') setHidden(group, document.getElementById('fHidden').checked);
        else group.unsure = document.getElementById('fUnsure').checked;
        arr.push(group);
        saveCatalog(); render();
      }
    });
  }
  function editOrDeleteGroup(kind, group){
    var label = kind==='special' ? '스페셜 카테고리' : '위치';
    openModal(label + ' 편집', '<label>이름</label><input type="text" id="fName" value="' + esc(group.name) + '">' +
      (kind==='special' ? '' : unsureCheckboxHtml(group.unsure)), {
      danger:true,
      onSubmit: function(){
        var name = document.getElementById('fName').value.trim();
        if(!name) return false;
        group.name = name;
        if(kind!=='special') group.unsure = document.getElementById('fUnsure').checked;
        saveCatalog(); render();
      },
      onDelete: function(){
        askConfirm('"' + group.name + '" ' + label + '와(과) 그 안의 모든 아이템 기록을 삭제할까요?', function(){
          group.items.forEach(function(it){ it.colors.forEach(function(c){ deleteCombosForN(it.id, c, splitCountFor(it,c)); deleteWaitsFor(it.id, c); }); });
          CATALOG.colors.forEach(function(c){ delete waitState[comboKey(unsureId(group), c.key)]; });
          var arr = groupsFor(kind);
          var idx = arr.indexOf(group);
          if(idx !== -1) arr.splice(idx,1);
          saveCatalog(); saveState(); saveWaitState(); render();
          closeModal();
        }, {okLabel: '삭제'});
        return false;
      }
    });
  }
  function rareCheckboxHtml(checked){
    return '<label class="customToggleRow"><input type="checkbox" id="fIsRare"' + (checked?' checked':'') +
      '> 희귀 데코 피크민이에요 (같은 이름의 일반 데코와 마릿수가 서로 연동돼요)</label>';
  }
  function requiredCheckboxHtml(checked){
    return '<label class="customToggleRow"><input type="checkbox" id="fRequired"' + (checked?' checked':'') +
      '> 이 종류를 모아야 카테고리가 완료돼요 (국내 미획득·이벤트 한정 등이면 체크 해제 - 안 모아도 카테고리는 완료로 표시돼요)</label>';
  }
  function rowLayoutFieldHtml(layout){
    return '<label>줄 배치 (선택)</label><input type="text" id="fRowLayout" placeholder="예: 3,4,3,4" value="' +
      esc((validRowLayout(layout) || []).join(',')) + '">' +
      '<div class="waiting-hint">줄마다 놓을 칩 수를 쉼표로 적어요. 칩이 남으면 같은 순서를 반복하고, 비우면 자동으로 놓아요(7칸은 3,4).</div>';
  }
  // 반환: 배열 = 지정, null = 비움(자동), false = 잘못된 입력(알림까지 표시)
  function readRowLayout(){
    var text = document.getElementById('fRowLayout').value.trim();
    if(!text) return null;
    var layout = text.split(/[\s,]+/).filter(Boolean).map(Number);
    if(validRowLayout(layout)) return layout;
    toast('줄 배치는 1~' + MAX_ROW_CHIPS + ' 사이의 숫자를 쉼표로 구분해 입력해주세요. 예: 3,4,3,4');
    return false;
  }
  // 체크하면 이름 칸을 카테고리 이름으로 채우고 잠근다. 풀면 직접 쓰던 값으로 돌아간다.
  // 빈 카테고리의 첫 아이템은 이름이 같은 경우가 많아 켜진 채로 연다.
  function wireSameName(groupName, on){
    var box = document.getElementById('fSameName'), input = document.getElementById('fName');
    var typed = '';
    function sync(){
      if(box.checked){ typed = input.value; input.value = groupName; }
      else input.value = typed;
      input.readOnly = box.checked;
    }
    box.addEventListener('change', sync);
    if(on){ box.checked = true; sync(); }
  }
  function readItemHidden(item, list){
    var el = document.getElementById('fHidden');
    if(!el) return;
    setHidden(item, el.checked);
    var group = CATALOG.specialGroups.find(function(g){ return g.items === list; });
    if(group) linkHidden(group, []);
  }
  function addItem(targetList, kind){
    var specialGroup = kind === 'special' ?
      CATALOG.specialGroups.find(function(g){ return g.items === targetList; }) : null;
    var sameNameRow = specialGroup ? '<label class="customToggleRow"><input type="checkbox" id="fSameName">' +
      ' 카테고리와 같은 이름 사용 (' + esc(specialGroup.name) + ')</label>' : '';
    openModal('아이템 추가', '<label>아이템 이름</label><input type="text" id="fName" placeholder="예: 새 데코">' +
      sameNameRow + '<label>존재하는 색상</label>' + colorCheckboxesHtml([]) + rowLayoutFieldHtml() + (kind==='loc' ? rareCheckboxHtml(false) : '') +
      requiredCheckboxHtml(true) + (kind==='special' ? hiddenCheckHtml(!!specialGroup && isStillHidden(specialGroup)) : ''), {
      afterOpen: function(){
        wireCustomTargetsToggle();
        if(specialGroup) wireSameName(specialGroup.name, targetList.length === 0);
      },
      onSubmit: function(){
        var name = document.getElementById('fName').value.trim();
        var colors = readCheckedColors();
        if(!name || !colors.length){ toast('이름과 색상을 하나 이상 입력해주세요.'); return false; }
        var layout = readRowLayout();
        if(layout === false) return false;
        var newItem = {id:uid('U'), name:name, colors:colors};
        if(layout) newItem.rowLayout = layout;
        var targets = readColorTargets();
        if(targets) newItem.colorTargets = targets;
        var rareCb = document.getElementById('fIsRare');
        if(rareCb && rareCb.checked) newItem.isRare = true;
        var reqCb = document.getElementById('fRequired');
        if(reqCb && !reqCb.checked) newItem.optional = true;
        targetList.push(newItem);
        readItemHidden(newItem, targetList);
        saveCatalog(); render();
      }
    });
  }
  function editOrDeleteItem(item, list, kind){
    openModal('아이템 편집', '<label>아이템 이름</label><input type="text" id="fName" value="' + esc(item.name) + '">' +
      '<label>존재하는 색상</label>' + colorCheckboxesHtml(item.colors, item.colorTargets) +
      rowLayoutFieldHtml(item.rowLayout) +
      (kind==='loc' ? rareCheckboxHtml(!!item.isRare) : '') +
      requiredCheckboxHtml(!item.optional) + (kind==='special' ? hiddenCheckHtml(isStillHidden(item)) : ''), {
      danger:true,
      afterOpen: wireCustomTargetsToggle,
      onSubmit: function(){
        var name = document.getElementById('fName').value.trim();
        var colors = readCheckedColors();
        if(!name || !colors.length){ toast('이름과 색상을 하나 이상 입력해주세요.'); return false; }
        var layout = readRowLayout();
        if(layout === false) return false;
        item.name = name;
        if(layout) item.rowLayout = layout; else delete item.rowLayout;
        var oldTargets = item.colorTargets || {};
        var removed = item.colors.filter(function(c){ return colors.indexOf(c) === -1; });
        removed.forEach(function(c){ deleteCombosForN(item.id, c, oldTargets[c] || 1); deleteWaitsFor(item.id, c); });
        var targets = readColorTargets() || {};
        // 남은 색상 중 분할 알 개수가 바뀐 경우, 예전 기록이 새 구조와 안 맞으니 정리한다
        colors.forEach(function(c){
          if(removed.indexOf(c) !== -1) return;
          var oldN = oldTargets[c] || 1, newN = targets[c] || 1;
          if(oldN !== newN) deleteCombosForN(item.id, c, oldN);
        });
        item.colors = colors;
        if(Object.keys(targets).length) item.colorTargets = targets; else delete item.colorTargets;
        var rareCb = document.getElementById('fIsRare');
        if(rareCb){ if(rareCb.checked) item.isRare = true; else delete item.isRare; }
        var reqCb = document.getElementById('fRequired');
        if(reqCb){ if(!reqCb.checked) item.optional = true; else delete item.optional; }
        readItemHidden(item, list);
        normalizeSlotWaits();
        saveCatalog(); saveState(); saveWaitState(); render();
      },
      onDelete: function(){
        askConfirm('"' + item.name + '" 아이템을 삭제할까요?', function(){
          item.colors.forEach(function(c){ deleteCombosForN(item.id, c, splitCountFor(item,c)); deleteWaitsFor(item.id, c); });
          var idx = list.indexOf(item);
          if(idx !== -1) list.splice(idx,1);
          saveCatalog(); saveState(); saveWaitState(); render();
          closeModal();
        }, {okLabel: '삭제'});
        return false;
      }
    });
  }
  function duplicateItem(item, list){
    // for decos that need several distinct designs per color (화투, 마작패 등):
    // duplicate the item, then rename/adjust colors on the copy via ✏️
    var copy = {id: uid('U'), name: item.name + ' 사본', colors: item.colors.slice()};
    if(item.colorTargets) copy.colorTargets = deepClone(item.colorTargets);
    if(item.comboOrder) copy.comboOrder = item.comboOrder.slice();
    if(item.rowLayout) copy.rowLayout = item.rowLayout.slice();
    if(item.hidden){ copy.hidden = true; if(item.openOn) copy.openOn = item.openOn; }
    var idx = list.indexOf(item);
    list.splice(idx+1, 0, copy);
    saveCatalog(); render();
  }

  function moveGroup(kind, group, dir){
    var cards = Array.from(document.querySelectorAll('#main > details.loc'));
    var ids = cards.map(function(d){ return d.getAttribute('data-group-id'); });
    var i = ids.indexOf(String(group.id)), j = i + dir;
    // 이벤트 고정, 사용자 고정, 나머지는 각각 그 안에서만 옮긴다
    if(i === -1 || !cards[j] || cards[j].getAttribute('data-pin-rank') !== cards[i].getAttribute('data-pin-rank')) return;
    ids[i] = ids[j]; ids[j] = String(group.id);
    applyGroupOrder(kind, ids);
    render();
  }
  // 고정은 두 가지다. 관리자 고정(group.adminPinned)은 구성에 담겨 모두의 맨 위에 오고,
  // 사용자 고정은 기록에 저장되며 그 아래에 온다(최대 3개, 관리자 고정은 세지 않음).
  var MAX_PINNED = 3;
  function isUserPinned(group){ return !!state[pinKey(group.id)]; }
