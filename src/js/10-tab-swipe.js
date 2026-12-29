  // ---------- 탭 좌우 넘기기 ----------
  // 목록 부분을 옆으로 밀면 위치별 ↔ 스페셜 ↔ 현황판을 넘긴다(끝에서는 멈춘다).
  // 현황판 안의 구분(전체·위치·희귀·스페셜)은 넘기지 않는다.
  var SWIPE_TABS = [['loc','tabLoc'], ['special','tabSpecial'], ['dashboard','tabDashboard']];
  var SWIPE_PX = 60, SWIPE_MS = 700;
  var SWIPE_EDGE = 30; // 화면 가장자리는 휴대폰의 뒤로 가기가 쓴다
  var swipeFrom = null;
  // 원래 좌우로 밀어 보는 곳(가로로 넘치는 표, 요약 줄)에서는 넘기지 않는다
  function scrollsSideways(el){
    for(; el && el !== document.body; el = el.parentElement){
      if(el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
    }
    return false;
  }
  function swipeAllowed(target){
    // 상단과 창(설정·도움말 등) 위에서는 넘기지 않는다
    if(!(target === document.body || target === document.documentElement || target.closest('main, .credit'))) return false;
    if(document.getElementById('ovl') || document.getElementById('cfm') || editMode || drag) return false;
    if(window.visualViewport && window.visualViewport.scale > 1.01) return false; // 확대해서 보는 중
    return !target.closest('input, textarea, select') && !scrollsSideways(target);
  }
  document.addEventListener('touchstart', function(e){
    swipeFrom = null;
    var t = e.touches[0];
    if(e.touches.length !== 1 || t.clientX < SWIPE_EDGE || t.clientX > window.innerWidth - SWIPE_EDGE) return;
    if(swipeAllowed(e.target)) swipeFrom = {x: t.clientX, y: t.clientY, at: Date.now(), sideways: false};
  }, {passive:true});
  document.addEventListener('touchmove', function(e){
    if(!swipeFrom) return;
    if(e.touches.length !== 1){ swipeFrom = null; return; }
    if(swipeFrom.sideways) return;
    var dx = Math.abs(e.touches[0].clientX - swipeFrom.x), dy = Math.abs(e.touches[0].clientY - swipeFrom.y);
    // 처음 움직인 방향이 위아래면 스크롤이다
    if(dy > 10 && dy >= dx) swipeFrom = null;
    else if(dx > 10 && dx > dy) swipeFrom.sideways = true;
  }, {passive:true});
  document.addEventListener('touchcancel', function(){ swipeFrom = null; }, {passive:true});
  document.addEventListener('touchend', function(e){
    var from = swipeFrom;
    swipeFrom = null;
    if(!from || Date.now() - from.at > SWIPE_MS || document.getElementById('ovl')) return;
    var dx = e.changedTouches[0].clientX - from.x, dy = e.changedTouches[0].clientY - from.y;
    if(Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return;
    var now = SWIPE_TABS.findIndex(function(t){ return t[0] === curTab; });
    var next = SWIPE_TABS[now + (dx < 0 ? 1 : -1)];
    if(!next) return;
    document.getElementById(next[1]).click();
    // 옆 탭은 처음부터 보여 준다
    if(window.scrollY > 0){ applyHoldPad(); window.scrollTo(0, 0); }
    slideIn(dx < 0 ? 'swipe-next' : 'swipe-prev');
  }, {passive:true});
  var slideTimer = null;
  function slideIn(name){
    var main = document.getElementById('main'), root = document.documentElement;
    main.classList.remove('swipe-next', 'swipe-prev');
    void main.offsetWidth; // 이어서 넘겨도 처음부터 움직이게
    root.classList.add('swiping');
    main.classList.add(name);
    clearTimeout(slideTimer);
    slideTimer = setTimeout(function(){ main.classList.remove(name); root.classList.remove('swiping'); }, 260);
  }
