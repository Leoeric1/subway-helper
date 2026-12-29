// 常坐站支持跨行拖动。拖动期间保留原位置，松开时一次提交，取消不改收藏。
function setupFavoriteSort() {
  const bar = $('favBar');
  let drag, suppressClick = false;
  function reorder(from,to) {
    if (from === to || from < 0 || to < 0 || to >= state.favorites.length) return;
    const [item] = state.favorites.splice(from,1);
    state.favorites.splice(to,0,item);
    favoritesChanged();
    bar.children[to].focus({preventScroll:true});
  }
  bar.addEventListener('keydown', e => {
    if (!e.altKey || !['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const i = [...bar.children].indexOf(e.target);
    reorder(i,i+(e.key==='ArrowLeft'?-1:1));
  });
  bar.addEventListener('click', e => {
    if (suppressClick && e.detail) {
      e.preventDefault();
      e.stopPropagation();
    }
    suppressClick = false;
  },true);
  bar.addEventListener('pointerdown', e => {
    const item = e.target.closest('button');
    if (!item || !e.isPrimary || e.button !== 0 || state.favorites.length < 2) return;
    suppressClick = false;
    const items = [...bar.children];
    const from = items.indexOf(item);
    drag = {item,items,from,to:from,rects:items.map(el=>el.getBoundingClientRect()),
      x:e.clientX,y:e.clientY,id:e.pointerId};
    item.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
    if (!suppressClick && Math.hypot(dx,dy)<7) return;
    suppressClick = true;
    drag.item.classList.add('dragging');
    drag.item.style.transform = `translate(${dx}px,${dy}px)`;
    let best = Infinity;
    drag.items[drag.to].classList.remove('insertBefore','insertAfter');
    drag.rects.forEach((r,i) => {
      const d = Math.hypot(Math.max(0,r.left-e.clientX,e.clientX-r.right),
        Math.max(0,r.top-e.clientY,e.clientY-r.bottom));
      if (d<best) { best=d; drag.to=i; }
    });
    if (best > 60) drag.to=drag.from;
    if (drag.to!==drag.from) drag.items[drag.to].classList.add(drag.to<drag.from?'insertBefore':'insertAfter');
  });
  function finish(e) {
    if (!drag || e.pointerId!==drag.id) return;
    const {item,items,from,to} = drag;
    drag = null;
    item.classList.remove('dragging');
    item.style.transform = '';
    items[to].classList.remove('insertBefore','insertAfter');
    if (e.type==='pointerup' && suppressClick && item.isConnected) reorder(from,to);
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) bar.addEventListener(type,finish);
}

// 收藏采用“线路:序号”，改站名后仍能定位。令牌只在 HttpOnly Cookie 中。
const syncKey = 'subway.favorites.sync.v1';
const keys = () => state.favorites.map(f=>f.lineId+':'+f.index);
const same = (a,b) => a.join()===b.join();
let cloud, busy = false, retrySync = false;
function setCloud(value) {
  cloud = value;
  try {
    if (value) localStorage.setItem(syncKey,JSON.stringify(value));
    else localStorage.removeItem(syncKey);
  } catch {}
  $('syncOpen').textContent = cloud ? '已同步' : '跨端同步';
  $('syncLocal').hidden = !!cloud;
  $('syncRemote').hidden = !cloud;
  $('inviteBtn').textContent = cloud ? '生成新配对码' : '生成配对码';
  $('deviceCount').textContent = cloud ? '已连接 '+cloud.count+' 台设备' : '';
}
function applyKeys(items) {
  if (same(keys(),items)) return;
  state.favorites = items.map(key=>{
    const [lineId,id] = key.split(':');
    const index = Number(id);
    return {lineId,index,name:LINE_MAP[lineId].stations[index].name};
  });
  saveState();
  renderFavorites();
}
function mergeFavoriteKeys(base,local,remote) {
  if (same(local,base)) return remote;
  if (same(remote,base)) return local;
  // 两边均有变化时合并新增，尊重任一端的删除。只有本机主动排序才优先本机顺序。
  const reordered = !same(local.filter(k=>base.includes(k)),base.filter(k=>local.includes(k)));
  const ordered = reordered ? [...local,...remote] : [...remote,...local];
  return [...new Set(ordered)].filter(k=>!base.includes(k) || (local.includes(k)&&remote.includes(k)));
}
async function requestSync(action,params={}) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),9000);
  try {
    const res = await fetch('/api/favorites',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,...params}),signal:controller.signal
    });
    const data = await res.json();
    if (res.ok || (action==='write' && res.status===409 && data.items)) return data;
    if (res.status===401) setCloud(null);
    throw new Error(({400:'请检查配对码',401:'配对已解除，本机收藏仍保留',410:'配对码已失效或已使用',429:'操作频繁，请稍后再试'})[res.status] || '同步暂不可用，本机收藏仍保留');
  } finally { clearTimeout(timer); }
}
function acceptSnapshot(snapshot,base) {
  const {items,revision,count}=snapshot;
  const merged=mergeFavoriteKeys(base,keys(),items);
  applyKeys(merged);
  setCloud({items,revision,count});
}
async function syncFavorites(action='refresh') {
  if (busy) { retrySync=true; return; }
  if (action==='refresh' && (!cloud || $('favBar').querySelector('.dragging'))) return;
  busy = true;
  $('syncControls').disabled = true;
  const msg = $('syncStatus');
  msg.textContent='正在同步…';
  try {
    if (action==='leave' || action==='revoke') {
      await requestSync(action);
      $('inviteBox').hidden=true;
      if (action==='leave') {
        setCloud(null);
        msg.textContent='已断开，本机收藏仍保留';
        return;
      }
    }
    if (action==='join') {
      const code = $('pairCode').value.toUpperCase().replace(/[\s-]/g,'');
      if (!/^[A-Z2-9]{16}$/.test(code)) throw new Error('请输入 16 位配对码');
      const remote=await requestSync('join',{code});
      // 全新浏览器的默认示例不应恢复用户已经删除的收藏。
      const existing=keys();
      const extras=same(existing,['22:6','22:11','6:28','1:18','10:19']) ? [] : existing;
      setCloud({items:remote.items,revision:remote.revision,count:remote.count});
      applyKeys([...new Set([...remote.items,...extras])]);
      $('pairCode').value='';
    } else if (action==='invite') {
      const {code,...snapshot}=await requestSync('invite',{items:keys()});
      acceptSnapshot(snapshot,cloud?.items || snapshot.items);
      $('inviteCode').textContent=code.match(/.{4}/g).join('-');
      $('inviteBox').hidden=false;
      $('expires').textContent='仅限一次，'+new Date(Date.now()+600000).toTimeString().slice(0,5)+' 前有效';
    } else {
      const remote = await requestSync('read');
      acceptSnapshot(remote,cloud.items);
    }
    for (let tries=0; tries<3 && !same(keys(),cloud.items); tries++) {
      const sent=keys();
      const result=await requestSync('write',{items:sent,revision:cloud.revision});
      acceptSnapshot(result,same(sent,result.items)?sent:cloud.items);
    }
    if (!same(keys(),cloud.items)) throw new Error('待同步，稍后自动重试');
    msg.textContent='已同步 · '+new Date().toTimeString().slice(0,8);
  } catch (error) {
    if (cloud) $('syncOpen').textContent='待同步';
    msg.textContent=/[\u4e00-\u9fff]/.test(error.message) ? error.message : '网络异常，收藏已保留在本机';
  } finally {
    busy=false;
    $('syncControls').disabled=false;
    if (retrySync) { retrySync=false; syncFavorites(); }
  }
}
function favoritesChanged() {
  saveState();
  renderFavorites();
  if (cloud) syncFavorites();
}
function setupSync() {
  let cache;
  try { cache = JSON.parse(localStorage.getItem(syncKey)); } catch {}
  setCloud(cache);
  $('syncOpen').onclick=()=>{
    $('syncDialog').showModal();
    if (cloud) syncFavorites();
  };
  $('syncDialog').addEventListener('close',()=>{
    $('inviteBox').hidden=true;
    $('inviteCode').textContent='';
    $('pairCode').value='';
  });
  $('copyCode').onclick=async()=>{
    try {
      await navigator.clipboard.writeText($('inviteCode').textContent);
      $('syncStatus').textContent='配对码已复制';
    } catch { $('syncStatus').textContent='请选中配对码手动复制'; }
  };
  function refresh() { if (!document.hidden && cloud && !busy) syncFavorites(); }
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('online',refresh);
  window.addEventListener('focus',refresh);
  setInterval(refresh,20000);
  refresh();
}
