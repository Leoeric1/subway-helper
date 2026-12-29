// ==================== 全局状态与缓存 ====================
const STORAGE_KEY = 'bj_subway_helper_v2';
const STATION_GAP = 72;

let LINES_INDEX = [];      // 来自 data/lines-index.json
let LINE_MAP = {};         // id -> index meta
let LINE_DATA_CACHE = {};  // id -> data/line-{id}.json

let state = {
  lineId: '22',
  stationIndex: { '22': 6, '6': 28, '1': 18, '5': 17, '10': 19, '14': 22 },
  walkMin: 8,
  offsetMin: 0,
  dayMode: 'auto', // auto | weekday | weekend
  favorites: [
    { lineId: '22', index: 6, name: '通州北关' },
    { lineId: '22', index: 11, name: '燕郊' },
    { lineId: '6', index: 28, name: '通州北关' },
    { lineId: '1', index: 18, name: '国贸' },
    { lineId: '10', index: 19, name: '国贸' }
  ],
  nearest: null,
  nearbyList: []
};

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  if (saved) {
    state = { ...state, ...saved, nearest: null, nearbyList: [] };
  }
} catch (e) {}

function saveState() {
  const toSave = {
    lineId: state.lineId,
    stationIndex: state.stationIndex,
    walkMin: state.walkMin,
    offsetMin: state.offsetMin,
    dayMode: state.dayMode,
    favorites: state.favorites
  };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave)); } catch (e) {}
}

// ==================== 初始化与懒加载 ====================
async function init() {
  try {
    const res = await fetch('./data/lines-index.json');
    LINES_INDEX = await res.json();
    LINES_INDEX.forEach(ln => { LINE_MAP[ln.id] = ln; });
    if (!LINE_MAP[state.lineId]) state.lineId = LINES_INDEX[0].id;

    renderLineTabs();
    renderFavorites();
    await loadLineData(state.lineId);
    applyTheme();
    renderTrackSkeleton();
    scrollToSelectedStation();
    renderAll();

    setInterval(renderAll, 1000);
    bindKeyboardShortcuts();
  } catch (err) {
    document.getElementById('stName').textContent = '数据加载失败';
    document.getElementById('stSub').textContent = '请通过 HTTP/HTTPS 服务访问本页面（本地直接双击 file:// 会受浏览器跨域限制）。';
    console.error(err);
  }
}

async function loadLineData(lineId) {
  if (LINE_DATA_CACHE[lineId]) return LINE_DATA_CACHE[lineId];
  const res = await fetch(`./data/line-${lineId}.json`);
  const data = await res.json();
  LINE_DATA_CACHE[lineId] = data;
  return data;
}

// ==================== 快捷键（1~6 / 左右键 / Tab） ====================
function bindKeyboardShortcuts() {
  document.addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const idx = LINES_INDEX.findIndex(l => l.id === state.lineId);
    if (e.key >= '1' && e.key <= String(LINES_INDEX.length)) {
      e.preventDefault();
      switchLine(LINES_INDEX[Number(e.key) - 1].id);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      switchLine(LINES_INDEX[(idx + 1) % LINES_INDEX.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      switchLine(LINES_INDEX[(idx - 1 + LINES_INDEX.length) % LINES_INDEX.length].id);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const next = e.shiftKey
        ? (idx - 1 + LINES_INDEX.length) % LINES_INDEX.length
        : (idx + 1) % LINES_INDEX.length;
      switchLine(LINES_INDEX[next].id);
    }
  });
}

// ==================== 日期与时间辅助 ====================
function getDayType(now) {
  if (state.dayMode === 'weekday') return { key: 'weekday', label: '强制·工作日' };
  if (state.dayMode === 'weekend') return { key: 'weekend', label: '强制·双休日' };
  const d = now.getDay();
  if (d === 0 || d === 6) return { key: 'weekend', label: '双休日' };
  const mins = now.getHours() * 60 + now.getMinutes();
  const isPeak = (mins >= 7 * 60 && mins <= 9 * 60 + 30) || (mins >= 17 * 60 + 15 && mins <= 19 * 60 + 45);
  return { key: 'weekday', label: isPeak ? '工作日·高峰' : '工作日·平峰', isPeak };
}

function getNowMinutes(now) {
  let m = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  if (now.getHours() < 4) m += 1440; // 凌晨 00:00~03:59 接续当日末班
  return m - state.offsetMin;
}

function fmtClock(totalMin) {
  const m = ((Math.round(totalMin) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function fmtCountdown(waitMin) {
  const sec = Math.max(0, Math.round(waitMin * 60));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s}<small>秒</small>`;
  return `${m}<small>分</small>${String(s).padStart(2, '0')}<small>秒</small>`;
}

// ==================== 统一引擎：精确时刻表 & 参数模型 ====================
function computeExactNext(meta, data, stIdx, dir, now) {
  const dayKey = getDayType(now).key;
  const list = (data[dayKey] && data[dayKey][dir]) || [];
  const nowMin = getNowMinutes(now);
  const results = [];

  for (let i = 0; i < list.length; i++) {
    const tr = list[i];
    // 跳过终点站（车辆到达最后一站不再载客继续开）
    for (let j = 0; j < tr.length - 1; j++) {
      const stop = tr[j];
      if (stop[0] === stIdx && stop[2] !== 1) { // stop[2]===1 表示越行不停靠
        const wait = stop[1] - nowMin;
        if (wait >= -0.15) {
          const termIdx = tr[tr.length - 1][0];
          const isExpress = tr.some(s => s[2] === 1);
          results.push({
            wait: Math.max(0, wait),
            arrMin: stop[1] + state.offsetMin,
            terminal: meta.stations[termIdx] ? meta.stations[termIdx].name : '',
            tag: isExpress ? '快车' : ''
          });
          break;
        }
      }
    }
  }
  results.sort((a, b) => a.wait - b.wait);
  return results.slice(0, 3);
}

function computeExactTrains(meta, data, now) {
  const dayKey = getDayType(now).key;
  const nowMin = getNowMinutes(now);
  const active = [];
  const stCount = meta.stations.length;

  ['up', 'down'].forEach(dir => {
    const list = (data[dayKey] && data[dayKey][dir]) || [];
    for (let i = 0; i < list.length; i++) {
      const tr = list[i];
      const tStart = tr[0][1];
      const tEnd = tr[tr.length - 1][1];
      if (nowMin < tStart || nowMin > tEnd) continue;

      // 找到当前所在区间 [tr[j], tr[j+1]]
      for (let j = 0; j < tr.length - 1; j++) {
        const a = tr[j], b = tr[j + 1];
        if (nowMin >= a[1] && nowMin <= b[1]) {
          const span = Math.max(0.1, b[1] - a[1]);
          const ratio = (nowMin - a[1]) / span;
          // 环线跨首尾站处理（如 44 -> 0 或 0 -> 44）
          let posIdx;
          if (meta.isLoop && Math.abs(b[0] - a[0]) > stCount / 2) {
            if (a[0] > b[0]) {
              posIdx = (a[0] + ratio) % stCount;
            } else {
              posIdx = (a[0] - ratio + stCount) % stCount;
            }
          } else {
            posIdx = a[0] + (b[0] - a[0]) * ratio;
          }

          const isExpress = tr.some(s => s[2] === 1);
          const termName = meta.stations[tr[tr.length - 1][0]]?.name || '';
          const fromName = meta.stations[a[0]]?.name || '';
          const toName = meta.stations[b[0]]?.name || '';
          const status = ratio < 0.15 ? `刚离 ${fromName}` : (ratio > 0.85 ? `即将抵达 ${toName}` : `${fromName} → ${toName}`);
          active.push({
            dir,
            posIdx,
            kind: isExpress ? 'express' : 'full',
            desc: `${dir === 'up' ? (meta.isLoop ? '内环' : '上行') : (meta.isLoop ? '外环' : '下行')} · 开往 ${termName}${isExpress ? '（快车）' : ''} · ${status}`
          });
          break;
        }
      }
    }
  });
  return active;
}

// 参数模型（22号线平谷线）
function getModelHeadway(data, now) {
  const dt = getDayType(now);
  if (dt.key === 'weekend') return data.headways.weekend;
  return dt.isPeak ? data.headways.peak : data.headways.offpeak;
}

function computeModelNext(meta, data, stIdx, dir, now) {
  const hw = getModelHeadway(data, now);
  const nowMin = getNowMinutes(now);
  const stMin = data.cumMin[stIdx];
  const maxMin = data.cumMin[data.cumMin.length - 1];
  const shortIdx = data.shortTurnIndex;
  const shortMaxMin = shortIdx !== null ? data.cumMin[shortIdx] : null;

  if (dir === 'up' && stIdx === 0) return [];
  if (dir === 'down' && stIdx === meta.stations.length - 1) return [];

  const arrivals = [];
  if (dir === 'down') {
    for (let dep = data.firstTrain; dep <= data.lastTrainFull; dep += hw.full) {
      const arr = dep + stMin;
      if (arr >= nowMin - 0.15) {
        arrivals.push({
          wait: Math.max(0, arr - nowMin),
          arrMin: arr + state.offsetMin,
          terminal: meta.stations[meta.stations.length - 1].name,
          tag: '大交路'
        });
        if (arrivals.length >= 5) break;
      }
    }
    if (shortMaxMin !== null && stIdx < shortIdx) {
      for (let dep = data.firstTrain + hw.short; dep <= data.lastTrainShort; dep += hw.full) {
        const arr = dep + stMin;
        if (arr >= nowMin - 0.15) {
          arrivals.push({
            wait: Math.max(0, arr - nowMin),
            arrMin: arr + state.offsetMin,
            terminal: meta.stations[shortIdx].name,
            tag: '小交路'
          });
          if (arrivals.length >= 10) break;
        }
      }
    }
  } else {
    for (let dep = data.firstTrain; dep <= data.lastTrainFull; dep += hw.full) {
      const arr = dep + (maxMin - stMin);
      if (arr >= nowMin - 0.15) {
        arrivals.push({
          wait: Math.max(0, arr - nowMin),
          arrMin: arr + state.offsetMin,
          terminal: meta.stations[0].name,
          tag: '大交路'
        });
        if (arrivals.length >= 5) break;
      }
    }
    if (shortMaxMin !== null && stIdx <= shortIdx) {
      for (let dep = data.firstTrain + hw.short; dep <= data.lastTrainShort; dep += hw.full) {
        const arr = dep + (shortMaxMin - stMin);
        if (arr >= nowMin - 0.15) {
          arrivals.push({
            wait: Math.max(0, arr - nowMin),
            arrMin: arr + state.offsetMin,
            terminal: meta.stations[0].name,
            tag: '小交路'
          });
          if (arrivals.length >= 10) break;
        }
      }
    }
  }
  arrivals.sort((a, b) => a.wait - b.wait);
  return arrivals.slice(0, 3);
}

function posMinToIdx(cumMin, posMin) {
  if (posMin <= 0) return 0;
  const last = cumMin.length - 1;
  if (posMin >= cumMin[last]) return last;
  for (let i = 0; i < last; i++) {
    if (posMin >= cumMin[i] && posMin <= cumMin[i + 1]) {
      return i + (posMin - cumMin[i]) / Math.max(0.1, cumMin[i + 1] - cumMin[i]);
    }
  }
  return 0;
}

function computeModelTrains(meta, data, now) {
  const hw = getModelHeadway(data, now);
  const nowMin = getNowMinutes(now);
  const maxMin = data.cumMin[data.cumMin.length - 1];
  const shortIdx = data.shortTurnIndex;
  const shortMaxMin = shortIdx !== null ? data.cumMin[shortIdx] : null;
  const active = [];

  const pushTrain = (dir, kind, posMin, termName) => {
    const posIdx = posMinToIdx(data.cumMin, posMin);
    const nearIdx = Math.min(meta.stations.length - 1, Math.round(posIdx));
    active.push({
      dir,
      posIdx,
      kind,
      desc: `${dir === 'up' ? '进城' : '出城'} · ${kind === 'short' ? '小交路' : '大交路'}开往 ${termName} · 靠近 ${meta.stations[nearIdx].name}站`
    });
  };

  for (let dep = data.firstTrain; dep <= data.lastTrainFull; dep += hw.full) {
    const pDown = nowMin - dep;
    if (pDown >= 0 && pDown <= maxMin) pushTrain('down', 'full', pDown, meta.stations[meta.stations.length - 1].name);
    const pUp = maxMin - (nowMin - dep);
    if (nowMin - dep >= 0 && pUp >= 0) pushTrain('up', 'full', pUp, meta.stations[0].name);
  }
  if (shortMaxMin !== null) {
    for (let dep = data.firstTrain + hw.short; dep <= data.lastTrainShort; dep += hw.full) {
      const pDown = nowMin - dep;
      if (pDown >= 0 && pDown <= shortMaxMin) pushTrain('down', 'short', pDown, meta.stations[shortIdx].name);
      const pUp = shortMaxMin - (nowMin - dep);
      if (nowMin - dep >= 0 && pUp >= 0) pushTrain('up', 'short', pUp, meta.stations[0].name);
    }
  }
  return active;
}

// ==================== 定位与 WGS84 -> GCJ02 纠偏 ====================
function wgs84ToGcj02(lat, lng) {
  const PI = Math.PI, a = 6378245.0, ee = 0.00669342162296594323;
  const tLat = (x, y) => -100 + 2*x + 3*y + 0.2*y*y + 0.1*x*y + 0.2*Math.sqrt(Math.abs(x))
    + (20*Math.sin(6*x*PI) + 20*Math.sin(2*x*PI))*2/3
    + (20*Math.sin(y*PI) + 40*Math.sin(y/3*PI))*2/3
    + (160*Math.sin(y/12*PI) + 320*Math.sin(y*PI/30))*2/3;
  const tLng = (x, y) => 300 + x + 2*y + 0.1*x*x + 0.1*x*y + 0.1*Math.sqrt(Math.abs(x))
    + (20*Math.sin(6*x*PI) + 20*Math.sin(2*x*PI))*2/3
    + (20*Math.sin(x*PI) + 40*Math.sin(x/3*PI))*2/3
    + (150*Math.sin(x/12*PI) + 300*Math.sin(x/30*PI))*2/3;
  const dLat = tLat(lng - 105, lat - 35), dLng = tLng(lng - 105, lat - 35);
  const radLat = lat / 180 * PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtM = Math.sqrt(magic);
  return {
    lat: lat + (dLat * 180) / ((a * (1 - ee)) / (magic * sqrtM) * PI),
    lng: lng + (dLng * 180) / (a / sqrtM * Math.cos(radLat) * PI)
  };
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000, rad = d => d * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat/2)**2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng/2)**2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function requestLocation() {
  const btn = document.getElementById('locBtn');
  const banner = document.getElementById('locBanner');
  if (!navigator.geolocation) {
    banner.innerHTML = '<span>当前浏览器不支持定位，请直接点击线路图选择车站。</span>';
    return;
  }
  btn.textContent = '📍 定位中...';
  navigator.geolocation.getCurrentPosition(
    async pos => {
      const gcj = wgs84ToGcj02(pos.coords.latitude, pos.coords.longitude);
      const candidates = [];
      LINES_INDEX.forEach(ln => {
        ln.stations.forEach((st, idx) => {
          const dist = haversineMeters(gcj.lat, gcj.lng, st.lat, st.lng);
          candidates.push({ lineId: ln.id, shortName: ln.shortName, index: idx, name: st.name, dist });
        });
      });
      candidates.sort((a, b) => a.dist - b.dist);
      const top3 = candidates.slice(0, 4);
      const best = top3[0];
      state.nearest = best;
      state.nearbyList = top3;

      const estWalk = Math.max(3, Math.min(40, Math.round((best.dist * 1.25) / 75 + 3)));
      state.walkMin = estWalk;
      state.lineId = best.lineId;
      state.stationIndex[best.lineId] = best.index;
      saveState();

      btn.textContent = '📍 已定位 · 重新获取';
      btn.classList.add('located');
      const fmtD = d => d >= 1000 ? `${(d / 1000).toFixed(2)}km` : `${Math.round(d)}m`;
      banner.innerHTML = `
        <span>最近站点：<strong>${best.shortName} · ${best.name}站</strong>（直线约 ${fmtD(best.dist)}，已自动估算步行+进站约 <strong>${estWalk} 分钟</strong>）</span>
        <div class="nearby-row">
          <span>附近可选：</span>
          ${top3.map(c => `<button class="chip-btn nearby" onclick="jumpStation('${c.lineId}', ${c.index}, ${Math.max(3, Math.min(40, Math.round((c.dist * 1.25) / 75 + 3)))})">${c.shortName}·${c.name} (${fmtD(c.dist)})</button>`).join('')}
        </div>
      `;

      await loadLineData(state.lineId);
      applyTheme();
      renderTrackSkeleton();
      scrollToSelectedStation();
      renderAll();
    },
    () => {
      btn.textContent = '📍 获取定位找最近站';
      const tip = location.protocol === 'file:'
        ? '本地 file:// 打开无法调用定位，请通过 HTTPS 网址（https://subway.leoeric.cc）访问以开启定位。'
        : '定位未授权或超时，请允许浏览器定位权限，或直接点击下方线路图选站。';
      banner.innerHTML = `<span style="color:#fcd34d;">⚠️ ${tip}</span>`;
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

// ==================== 交互控制 ====================
function renderLineTabs() {
  const wrap = document.getElementById('lineTabs');
  wrap.innerHTML = LINES_INDEX.map(ln => `
    <button class="line-tab ${ln.id === state.lineId ? 'active' : ''}" data-line="${ln.id}" onclick="switchLine('${ln.id}')">
      <span class="dot" style="background:${ln.color}"></span>${ln.shortName}
    </button>
  `).join('');
}

function applyTheme() {
  const meta = LINE_MAP[state.lineId];
  document.documentElement.style.setProperty('--active', meta.color);
  document.documentElement.style.setProperty('--active-soft', meta.color + '33');
  document.querySelectorAll('.line-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.line === state.lineId);
  });
}

async function switchLine(lineId) {
  state.lineId = lineId;
  saveState();
  applyTheme();
  await loadLineData(lineId);
  renderTrackSkeleton();
  scrollToSelectedStation();
  renderAll();
}

async function jumpStation(lineId, idx, optionalWalkMin) {
  state.lineId = lineId;
  state.stationIndex[lineId] = idx;
  if (typeof optionalWalkMin === 'number') state.walkMin = optionalWalkMin;
  saveState();
  applyTheme();
  await loadLineData(lineId);
  renderTrackSkeleton();
  scrollToSelectedStation();
  renderAll();
}

function selectStation(idx) {
  state.stationIndex[state.lineId] = idx;
  saveState();
  renderTrackSkeleton();
  renderAll();
}

function adjustSetting(key, delta) {
  if (key === 'walkMin') state.walkMin = Math.max(1, Math.min(45, state.walkMin + delta));
  if (key === 'offsetMin') state.offsetMin = Math.max(-10, Math.min(10, state.offsetMin + delta));
  saveState();
  renderAll();
}

function changeMode(val) {
  state.dayMode = val;
  saveState();
  renderAll();
}

function toggleFavorite() {
  const meta = LINE_MAP[state.lineId];
  const idx = state.stationIndex[state.lineId] || 0;
  const pos = state.favorites.findIndex(f => f.lineId === meta.id && f.index === idx);
  if (pos >= 0) state.favorites.splice(pos, 1);
  else state.favorites.push({ lineId: meta.id, index: idx, name: meta.stations[idx].name });
  saveState();
  renderFavorites();
  renderAll();
}

function renderFavorites() {
  const bar = document.getElementById('favBar');
  if (!state.favorites.length) {
    bar.innerHTML = '<span>常坐快捷：暂无（点右侧「收藏常坐站」添加）</span>';
    return;
  }
  bar.innerHTML = '<span>常坐快捷：</span>' + state.favorites.map(f => {
    const sn = LINE_MAP[f.lineId]?.shortName || `${f.lineId}号线`;
    return `<button class="chip-btn" onclick="jumpStation('${f.lineId}', ${f.index})">${sn}·${f.name}</button>`;
  }).join('');
}

function showTrainInfo(text) {
  document.getElementById('trainInfoBar').innerHTML = `🚄 <strong>${text}</strong>`;
}

// ==================== 轨道与主看板渲染 ====================
function renderTrackSkeleton() {
  const meta = LINE_MAP[state.lineId];
  const selIdx = state.stationIndex[state.lineId] || 0;
  const canvas = document.getElementById('trackCanvas');
  const totalWidth = Math.max(700, (meta.stations.length - 1) * STATION_GAP + 96);
  canvas.style.width = totalWidth + 'px';

  const upLabel = meta.isLoop ? '内环(顺时针)' : `上行(${meta.stations[0].name}向)`;
  const dnLabel = meta.isLoop ? '外环(逆时针)' : `下行(${meta.stations[meta.stations.length - 1].name}向)`;
  const extraLegend = meta.id === '22'
    ? '<span class="legend-item"><i class="legend-pill" style="background:#fbbf24"></i>小交路(潞源东)</span>'
    : (meta.id === '6' ? '<span class="legend-item"><i class="legend-pill" style="background:#a78bfa"></i>大站快车</span>' : '');

  document.getElementById('trackLegend').innerHTML = `
    <span class="legend-item"><i class="legend-pill" style="background:#38bdf8"></i>${upLabel}</span>
    <span class="legend-item"><i class="legend-pill" style="background:#f472b6"></i>${dnLabel}</span>
    ${extraLegend}
  `;

  let html = `
    <div class="rail-track-up"></div>
    <div class="rail-bg"></div>
    <div class="rail-track-down"></div>
  `;

  meta.stations.forEach((st, i) => {
    const left = 48 + i * STATION_GAP;
    const isSel = i === selIdx;
    const isNearest = state.nearest && state.nearest.lineId === meta.id && state.nearest.index === i;
    const cls = ['station-node', st.transfer ? 'transfer' : '', isSel ? 'selected' : '', isNearest ? 'nearest' : ''].join(' ');
    html += `
      <div class="${cls}" style="left:${left}px" onclick="selectStation(${i})" title="${st.name}${st.transfer ? ' · 换乘' + st.transfer : ''}">
        <div class="station-dot"></div>
        <div class="station-label">${st.name}</div>
      </div>
    `;
  });

  html += `<div id="trainsLayer"></div>`;
  canvas.innerHTML = html;
}

function scrollToSelectedStation() {
  const scroll = document.getElementById('trackScroll');
  const selIdx = state.stationIndex[state.lineId] || 0;
  const targetX = 48 + selIdx * STATION_GAP - scroll.clientWidth / 2;
  scroll.scrollTo({ left: Math.max(0, targetX), behavior: 'smooth' });
}

function renderAll() {
  const now = new Date();
  document.getElementById('clockTime').textContent = now.toTimeString().slice(0, 8);
  const dt = getDayType(now);
  document.getElementById('periodTag').textContent = dt.label;

  document.getElementById('walkMinVal').textContent = `${state.walkMin} 分钟`;
  document.getElementById('offsetMinVal').textContent = `${state.offsetMin >= 0 ? '+' : ''}${state.offsetMin} 分钟`;
  document.getElementById('modeSelect').value = state.dayMode;

  const meta = LINE_MAP[state.lineId];
  const data = LINE_DATA_CACHE[state.lineId];
  if (!meta || !data) return;

  const stIdx = Math.min(meta.stations.length - 1, state.stationIndex[state.lineId] || 0);
  const st = meta.stations[stIdx];

  // Station hero
  document.getElementById('stName').textContent = `${st.name}站`;
  document.getElementById('stLineBadge').textContent = meta.name;

  const modeBadge = document.getElementById('stModeBadge');
  if (data.mode === 'exact') {
    modeBadge.textContent = '真实时刻表';
    modeBadge.className = 'badge mode-exact';
  } else {
    modeBadge.textContent = '运营参数推演';
    modeBadge.className = 'badge mode-model';
  }

  // 同名站一键跨线换乘按钮（在已支持的 6 条线内）
  const sameStationLines = LINES_INDEX
    .filter(ln => ln.id !== meta.id)
    .map(ln => ({ ln, idx: ln.stations.findIndex(s => s.name === st.name) }))
    .filter(x => x.idx >= 0);

  const tWrap = document.getElementById('transferJumpWrap');
  tWrap.innerHTML = sameStationLines.map(x =>
    `<button class="transfer-jump" onclick="jumpStation('${x.ln.id}', ${x.idx})">⇄ 换乘${x.ln.shortName}</button>`
  ).join(' ');

  const subParts = [];
  if (st.transfer) subParts.push(`换乘：${st.transfer}`);
  if (st.note) subParts.push(`提示：${st.note}`);
  subParts.push(`步行+进站按 ${state.walkMin} 分钟计`);
  document.getElementById('stSub').textContent = subParts.join(' · ');

  const isFav = state.favorites.some(f => f.lineId === meta.id && f.index === stIdx);
  const favBtn = document.getElementById('favToggleBtn');
  favBtn.textContent = isFav ? '★ 已收藏常坐站' : '☆ 收藏常坐站';
  favBtn.classList.toggle('saved', isFav);

  // Direction cards
  const dirs = [
    { key: 'up', title: meta.upName, arrow: meta.isLoop ? '↻' : '←' },
    { key: 'down', title: meta.downName, arrow: meta.isLoop ? '↺' : '→' }
  ];

  document.getElementById('dirGrid').innerHTML = dirs.map(d => {
    const list = data.mode === 'exact'
      ? computeExactNext(meta, data, stIdx, d.key, now)
      : computeModelNext(meta, data, stIdx, d.key, now);

    if (!list.length) {
      return `
        <div class="dir-card">
          <div class="dir-head"><strong>${d.arrow} ${d.title}</strong></div>
          <div class="leave-tip closed">当前为终点站、暂缓开通或已过末班车</div>
        </div>
      `;
    }
    const first = list[0];
    const margin = first.wait - state.walkMin;
    let tipCls = 'go', tipText = '';
    if (margin >= 3) {
      tipCls = 'go';
      tipText = `🟢 从容出门：${Math.floor(margin)} 分钟后再出发也来得及`;
    } else if (margin >= 0) {
      tipCls = 'hurry';
      tipText = `🟡 抓紧出发：现在就得走（余量约 ${Math.round(margin)} 分钟）`;
    } else {
      tipCls = 'miss';
      const nextGood = list.find(x => x.wait >= state.walkMin);
      tipText = nextGood
        ? `🔴 这班来不及 · 赶下班（${Math.max(0, Math.floor(nextGood.wait - state.walkMin))} 分钟后出门）`
        : `🔴 这班来不及（距进站不足 ${state.walkMin} 分钟）`;
    }

    const headTag = [first.tag, first.terminal ? `终点 ${first.terminal}` : ''].filter(Boolean).join(' · ');
    const chips = list.slice(1).map(item =>
      `<span class="next-chip">下班 ${fmtClock(item.arrMin)}（约${Math.round(item.wait)}分）${item.tag ? `<em>${item.tag}</em>` : ''}</span>`
    ).join('');

    return `
      <div class="dir-card">
        <div class="dir-head">
          <strong>${d.arrow} ${d.title}</strong>
          <span>${headTag}</span>
        </div>
        <div class="eta-main">
          <div class="eta-big">${fmtCountdown(first.wait)}</div>
          <div class="eta-clock">
            预计进站
            <span>${fmtClock(first.arrMin)}</span>
          </div>
        </div>
        <div class="leave-tip ${tipCls}">${tipText}</div>
        <div class="next-list">${chips || '<span class="next-chip">今日即将收车</span>'}</div>
      </div>
    `;
  }).join('');

  // Trains animation
  const trains = data.mode === 'exact'
    ? computeExactTrains(meta, data, now)
    : computeModelTrains(meta, data, now);

  document.getElementById('trainCountPill').textContent = `当前在途 ${trains.length} 列`;
  const layer = document.getElementById('trainsLayer');
  if (layer) {
    layer.innerHTML = trains.map(tr => {
      const px = 48 + tr.posIdx * STATION_GAP;
      const arrow = tr.dir === 'up' ? '◀' : '▶';
      const cls = ['train-marker', tr.dir, tr.kind === 'short' ? 'short' : '', tr.kind === 'express' ? 'express' : ''].join(' ');
      const tag = tr.kind === 'short' ? '小' : (tr.kind === 'express' ? '快' : '');
      const safeDesc = tr.desc.replace(/'/g, '');
      return `<div class="${cls}" style="left:${px.toFixed(1)}px" title="${safeDesc}" onclick="showTrainInfo('${safeDesc}')">${arrow}${tag}</div>`;
    }).join('');
  }
}

init();
