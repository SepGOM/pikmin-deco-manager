  // ---------- 이전 기록 복원 ----------
  // 남기는 때와 보관 방식은 서버가 정한다(supabase/09_history.sql). 로그인한 사람만 쓴다.
  var RESTORED_KEY = 'pikminRestored'; // 새로 연 뒤 "복원했어요"를 알린다

  function historySummary(row){
    var waiting = Object.keys(row.wait || {}).reduce(function(sum, k){
      return sum + (typeof row.wait[k] === 'number' && row.wait[k] > 0 ? row.wait[k] : 0);
    }, 0);
    return recordSummary(row) + ' · 일반 ' + waiting + '마리';
  }
  function historyEntry(r){
    return {id: Number(r.id), at: Date.parse(r.written_at || r.saved_at), hash: serverHash(r), summary: historySummary(r)};
  }
  // 자동 기록: 지금과 같은 기록과 빈 기록(0종·0마리)은 빼고, 값이 같은 것은 처음 만든 때 하나만 보여 준다.
  // 분까지 같고 마릿수도 같으면 눈으로 구별할 수 없으므로 그것도 하나만 남긴다.
  // 직접 저장한 것은 모두 보여 준다. rows는 새것부터 온다
  function historyList(rows, currentHash){
    var seen = {}, autos = [], shown = {}, pins = [], empty = historySummary({state: {}, wait: {}});
    rows.forEach(function(r){
      var x = historyEntry(r);
      x.when = stampText(x.at);
      if(r.kind === 'pin'){ x.pin = true; x.current = x.hash === currentHash; pins.push(x); return; }
      if(x.hash === currentHash || x.summary === empty) return;
      if(seen[x.hash]) seen[x.hash].at = Math.min(seen[x.hash].at, x.at);
      else autos.push(seen[x.hash] = x);
    });
    function latest(a, b){ return b.at - a.at; }
    // 새로 남긴 5개가 "최근", 그보다 오래 남겨 둔 것이 "날짜별"
    var recent = autos.slice(0, 5), daily = autos.slice(5);
    function tidy(list){
      return list.sort(latest).filter(function(x){
        x.when = stampText(x.at);
        var key = x.when + '|' + x.summary;
        if(shown[key]) return false;
        return (shown[key] = true);
      });
    }
    return {pins: pins.sort(latest), recent: tidy(recent), daily: tidy(daily)};
  }
  function historySection(title, list){
    if(!list.length) return '';
    return '<div class="set-sec"><h4>' + title + '</h4><div class="acc-pick history-pick">' +
      list.map(function(r){
        var item = '<button type="button" class="set-btn" data-hid="' + r.id + '" data-when="' + r.when + '"' + (r.current ? ' disabled' : '') +
          '><b>' + r.when + '</b><small>' + r.summary + (r.current ? ' · 지금 기록' : '') + '</small></button>';
        if(!r.pin) return item;
        return '<div class="pin-row">' + item + '<button type="button" class="set-btn pin-del" data-unpin="' + r.id + '" data-when="' + r.when +
          '" aria-label="' + r.when + ' 직접 저장 삭제">삭제</button></div>';
      }).join('') + '</div></div>';
  }
  function openHistory(back){
    var slot = accounts.current;
    openModal('이전 기록 복원', '<div id="historyBox"><p class="set-note">불러오는 중…</p></div>', {
      okLabel: '닫기', onSubmit: function(){}, back: back,
      note: accounts.multi ? accountName(currentAccount()) : '',
      afterOpen: function(){
        document.getElementById('mCancel').style.display = 'none';
        var box = document.getElementById('historyBox');
        box.addEventListener('click', function(e){
          var el = e.target.closest('button');
          if(!el) return;
          if(el.hasAttribute('data-pin')){ el.disabled = true; pinRecord(slot, box, false); return; }
          if(el.hasAttribute('data-unpin')){
            askConfirm(el.getAttribute('data-when') + ' 직접 저장을 지울까요? 되돌릴 수 없어요.',
              function(){ unpinRecord(slot, box, Number(el.getAttribute('data-unpin'))); }, {okLabel: '삭제'});
            return;
          }
          var id = Number(el.getAttribute('data-hid'));
          if(id) askConfirm(el.getAttribute('data-when') + ' 기록으로 복원할까요? 지금 기록도 목록에 남아요.',
            function(){ restoreHistory(slot, id); }, {okLabel: '복원', danger: false});
        });
        loadHistory(slot, box);
      }
    });
  }
  function loadHistory(slot, box){
    function show(html){ if(box.isConnected) box.innerHTML = html; }
    function note(text){ show('<p class="set-note">' + text + '</p>'); }
    // 지금 기록을 먼저 올려야 "지금과 같은 기록"을 가려내고, 복원해도 잃는 것이 없다
    savedOnServer().then(function(saved){
      if(!box.isConnected) return;
      if(!saved){ note('지금 기록을 서버에 저장하지 못해 열 수 없어요. 연결을 확인해 주세요.'); return; }
      return userFetch('/rest/v1/record_history?select=id,kind,state,wait,written_at,saved_at&slot=eq.' + slot + '&order=id.desc&limit=20',
        {method: 'GET'}).then(function(rows){
        var list = historyList(rows, serverHash(toServer(accountRecords(slot))));
        var html = historySection('직접 저장 (' + list.pins.length + '/3)', list.pins) +
          historySection('최근', list.recent) + historySection('날짜별', list.daily);
        show('<div class="set-row"><button type="button" class="set-btn" data-pin>📌 지금 상태 저장</button></div>' +
          (html || '<p class="set-note">복원할 기록이 없어요.</p>'));
      });
    }).catch(function(){ note('이전 기록을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.'); });
  }
  function unpinRecord(slot, box, id){
    function done(message){
      toast(message);
      if(box.isConnected) loadHistory(slot, box);
    }
    rpc('unpin_record', {p_history_id: id}).then(function(){ done('삭제했어요.'); },
      function(){ done('삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.'); });
  }
  function pinRecord(slot, box, replace){
    function done(message){
      toast(message);
      if(box.isConnected) loadHistory(slot, box);
    }
    if(!hasData(toServer(accountRecords(slot)))){ done('저장할 기록이 없어요.'); return; }
    savedOnServer().then(function(saved){
      if(!saved){ done('지금 기록을 서버에 올리지 못해 저장하지 않았어요.'); return; }
      return rpc('pin_record', {p_slot: slot, p_expected_rev: loadMeta().slots[slot].rev, p_replace: replace}).then(function(result){
        if(result !== 'full'){ done(result === 'same' ? '이미 저장해 둔 기록이에요.' : '지금 상태를 저장했어요.'); return; }
        var button = box.querySelector('[data-pin]');
        if(button) button.disabled = false;
        askConfirm('직접 저장은 3개까지예요. 가장 오래된 것을 지우고 저장할까요?',
          function(){ pinRecord(slot, box, true); }, {okLabel: '저장'});
      });
    }).catch(function(err){
      done(err && err.message === 'rev_conflict' ? '다른 곳에서 기록이 바뀌었어요. 다시 시도해 주세요.' : '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    });
  }
  function restoreHistory(slot, id){
    // 바꾸는 동안 다른 입력이 끼지 않게 닫을 수 없는 창을 띄운다
    openModal('이전 기록 복원', '<div class="waiting-hint">복원하는 중…</div>', {
      locked: true, afterOpen: function(){
        document.getElementById('mCancel').style.display = 'none';
        document.getElementById('mOk').style.display = 'none';
      }
    });
    var waiting = document.querySelector('#modalBody .waiting-hint');
    function stop(message){
      try{ sessionStorage.removeItem(RESTORED_KEY); }catch(e){}
      if(waiting.isConnected) closeModal(); // 그사이 "기록 고르기" 창이 떴으면 그 창은 둔다
      toast(message);
    }
    savedOnServer().then(function(saved){
      if(!saved){ stop('지금 기록을 서버에 저장하지 못해 복원하지 않았어요.'); return; }
      return rpc('restore_record', {p_history_id: id, p_expected_rev: loadMeta().slots[slot].rev}).then(function(){
        try{ sessionStorage.setItem(RESTORED_KEY, '1'); }catch(e){}
        // 서버만 바뀐 상태이므로 동기화가 내려받고 새로 연다
        (function pull(){
          if(syncing){ setTimeout(pull, 300); return; }
          syncNow({force: true}).then(function(){
            if(syncStatus !== 'ok') stop('복원했지만 내려받지 못했어요. 연결되면 받아 와요.');
          });
        })();
      });
    }).catch(function(err){
      stop(err && err.message === 'rev_conflict' ? '다른 곳에서 기록이 바뀌었어요. 다시 시도해 주세요.' : '복원하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    });
  }
