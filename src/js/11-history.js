  // ---------- 이전 기록 복원 ----------
  // 서버는 30분 넘게 바뀌지 않은 기록만 이전 기록으로 남긴다(supabase/08_restore.sql). 로그인한 사람만 쓴다.
  var RESTORED_KEY = 'pikminRestored'; // 새로 연 뒤 "복원했어요"를 알린다

  function historySummary(row){
    var waiting = Object.keys(row.wait || {}).reduce(function(sum, k){
      return sum + (typeof row.wait[k] === 'number' && row.wait[k] > 0 ? row.wait[k] : 0);
    }, 0);
    return recordSummary(row) + ' · 일반 ' + waiting + '마리';
  }
  // 지금과 같은 기록과 빈 기록(0종·0마리)은 빼고, 값이 같은 것은 처음 만든 때 하나만 보여 준다.
  // 분까지 같고 마릿수도 같으면 눈으로 구별할 수 없으므로 그것도 하나만 남긴다
  function historyList(rows, currentHash){
    var seen = {}, list = [], shown = {}, empty = historySummary({state: {}, wait: {}});
    rows.forEach(function(r){
      var hash = serverHash(r), at = Date.parse(r.written_at || r.saved_at);
      if(hash === currentHash || historySummary(r) === empty) return;
      if(seen[hash]) seen[hash].at = Math.min(seen[hash].at, at);
      else list.push(seen[hash] = {id: Number(r.id), at: at, summary: historySummary(r)});
    });
    return list.sort(function(a, b){ return b.at - a.at; }).filter(function(x){
      x.when = stampText(x.at);
      var key = x.when + '|' + x.summary;
      if(shown[key]) return false;
      return (shown[key] = true);
    });
  }
  function openHistory(back){
    var slot = accounts.current;
    openModal('이전 기록 복원', '<div id="historyBox"><p class="set-note">불러오는 중…</p></div>', {
      okLabel: '닫기', onSubmit: function(){}, back: back,
      note: accounts.multi ? accountName(currentAccount()) : '',
      afterOpen: function(){
        document.getElementById('mCancel').style.display = 'none';
        loadHistory(slot, document.getElementById('historyBox'));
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
      return userFetch('/rest/v1/record_history?select=id,state,wait,written_at,saved_at&slot=eq.' + slot + '&order=id.desc&limit=5',
        {method: 'GET'}).then(function(rows){
        var list = historyList(rows, serverHash(toServer(accountRecords(slot))));
        if(!list.length){ note('복원할 기록이 없어요.'); return; }
        show('<p class="set-note">최근 5개까지 보관</p><div class="acc-pick history-pick">' +
          list.map(function(r){
            return '<button type="button" class="set-btn" data-hid="' + r.id + '" data-when="' + r.when + '"><b>' + r.when +
              '</b><small>' + r.summary + '</small></button>';
          }).join('') + '</div>');
        box.querySelector('.history-pick').addEventListener('click', function(e){
          var el = e.target.closest('button[data-hid]');
          if(!el) return;
          var id = Number(el.getAttribute('data-hid'));
          askConfirm(el.getAttribute('data-when') + ' 기록으로 복원할까요? 지금 기록도 목록에 남아요.',
            function(){ restoreHistory(slot, id); }, {okLabel: '복원', danger: false});
        });
      });
    }).catch(function(){ note('이전 기록을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.'); });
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
