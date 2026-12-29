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

// 只缓存新的公开表。旧版私有列表不会自动上传。
const syncKey = 'subway.public-stations.v1';
const keys = () => state.favorites.map(f=>f.lineId+':'+f.index);
const same = (a,b) => a.join()===b.join();
let cloud, busy = false, retrySync = false;
function cacheFavorites() {
  try { localStorage.setItem(syncKey,JSON.stringify({cloud,draft:keys()})); } catch {}
}
function applyKeys(items) {
  if (same(keys(),items)) return;
  state.favorites = items.map(key=>{
    const [lineId,id] = key.split(':');
    const index = Number(id);
    return {lineId,index,name:LINE_MAP[lineId].stations[index].name};
  });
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

function favoritesChanged() {
  renderFavorites();
  cacheFavorites();
  syncFavorites();
}
function syncLabel(label) {
  $('syncOpen').textContent=label;
  $('favToggleBtn').disabled=!cloud;
}
async function requestSync(sent) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),9000);
  try {
    const opts=sent ? {
      method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({items:sent,revision:cloud.revision}),keepalive:true
    } : {};
    const res=await fetch('/api/favorites',{...opts,cache:'no-store',credentials:'omit',signal:controller.signal});
    if (!res.ok && res.status!==409) throw new Error('HTTP '+res.status);
    const snapshot=await res.json();
    if (!Number.isSafeInteger(snapshot.revision) || !Array.isArray(snapshot.items) ||
      !snapshot.items.every(k=>{const [id,i]=k.split(':');return LINE_MAP[id]?.stations[i];}))
      throw new Error('Invalid station list');
    return {snapshot,accepted:res.ok};
  } finally { clearTimeout(timer); }
}
async function syncFavorites() {
  if (busy) { retrySync=true; return; }
  if ($('favBar').querySelector('.dragging')) return;
  busy=true;
  try {
    for (let i=0;i<4;i++) {
      const sent=cloud && !same(keys(),cloud.items) ? keys() : null;
      if (sent || !cloud) syncLabel('同步中…');
      const {snapshot,accepted}=await requestSync(sent);
      if ($('favBar').querySelector('.dragging')) {
        setTimeout(syncFavorites,500);
        return;
      }
      const merged=cloud ? mergeFavoriteKeys(sent && accepted ? sent : cloud.items,keys(),snapshot.items) : snapshot.items;
      cloud=snapshot;
      applyKeys(merged);
      cacheFavorites();
      if (same(keys(),cloud.items)) {
        syncLabel('已同步');
        return;
      }
    }
    syncLabel('待同步');
  } catch {
    syncLabel(cloud && !same(keys(),cloud.items) ? '待同步' : '点击重试');
  } finally {
    busy=false;
    if (retrySync) { retrySync=false; syncFavorites(); }
  }
}
function setupSync() {
  try {
    const cached=JSON.parse(localStorage.getItem(syncKey));
    if (cached?.cloud && Array.isArray(cached.draft)) {
      applyKeys(cached.draft);
      cloud=cached.cloud;
    }
  } catch {}
  $('syncOpen').onclick=syncFavorites;
  function refresh() { if (!document.hidden && !busy) syncFavorites(); }
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('online',refresh);
  window.addEventListener('focus',refresh);
  setInterval(refresh,30000);
  syncFavorites();
}
