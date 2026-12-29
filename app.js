// ==================== 全局状态与缓存 ====================
const STORAGE_KEY = 'bj_subway_helper_v2';


let LINES_INDEX = [];      // 来自 data/lines-index.json
let LINE_MAP = {};         // id -> index meta
let LINE_DATA_CACHE = {};  // id -> data/line-{id}.json

let state = {
  lineId: '22',
  stationIndex: { '22': 6, '6': 28, '1': 18, '5': 17, '10': 19, '14': 22 },
  walks: {},
  walkOff: false,
  offsetMin: 0,
  dayMode: 'auto', // auto | weekday | weekend
  favorites: []
};

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  if (saved) {
    // 旧版只有全局分钟数，无法区分手填还是上一次的定位结果。
    if (Array.isArray(saved.favorites) && !localStorage.getItem('subway.previous-favorites')) {
      localStorage.setItem('subway.previous-favorites', JSON.stringify(saved.favorites));
    }
    state = { ...state, ...saved, favorites: [] };
  }
} catch (e) {}

function saveState() {
  const toSave = {
    lineId: state.lineId,
    stationIndex: state.stationIndex,
    walks: state.walks,
    walkOff: state.walkOff,
    offsetMin: state.offsetMin,
    dayMode: state.dayMode
  };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave)); } catch (e) {}
}


const $ = id => document.getElementById(id);
const icon = id => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const root = document.documentElement;
const night = matchMedia('(prefers-color-scheme: dark)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const directions = ['up','down'];
const current = () => LINE_MAP[state.lineId];
const selected = () => state.stationIndex[state.lineId] || 0;
const setText = (el, value) => { if (el.textContent !== value) el.textContent = value; };

function setTheme(value) {
  root.dataset.theme = value;
  $('themeSelect').value = value;
  const dark = value === 'auto' ? night.matches : value === 'dark';
  root.classList.toggle('dark', dark);
  $('themeBtn').title = dark ? '切换到浅色' : '切换到深色';
  $('themeBtn').setAttribute('aria-label', $('themeBtn').title);
  document.querySelector('meta[name="theme-color"]').content = dark ? '#101a23' : '#f3f6f7';
  try { localStorage.setItem('subway-theme', value); } catch {}
}
function toggleTheme() { setTheme(root.classList.contains('dark') ? 'light' : 'dark'); }
setTheme(root.dataset.theme || 'auto');
night.addEventListener('change', () => {
  if (root.dataset.theme === 'auto') setTheme('auto');
});

async function getJSON(file) {
  const res = await fetch('./data/' + file + '.json' + (file==='lines-index'?'?v=yunhe1':''));
  if (!res.ok) throw new Error(file + ': HTTP ' + res.status);
  return res.json();
}
async function loadLineData(id) {
  return LINE_DATA_CACHE[id] ||= await getJSON('line-' + id);
}
function notice(message, retry) {
  $('notice').hidden = !message;
  $('notice').textContent = message;
  if (retry) {
    const btn = document.createElement('button');
    btn.textContent = '重试';
    btn.onclick = retry;
    $('notice').append(btn);
  }
}

async function init() {
  try {
    $('station').inert = true;
    LINES_INDEX = await getJSON('lines-index');
    LINES_INDEX.forEach(ln => {
      LINE_MAP[ln.id] = ln;
      if (!ln.stations[state.stationIndex[ln.id]]) state.stationIndex[ln.id] = 0;
    });
    if (!current()) state.lineId = LINES_INDEX[0].id;
    saveState();
    await loadLineData(state.lineId);
    renderLineTabs();
    renderStation(true);
    $('station').inert = false;
    bindKeyboardShortcuts();
    observeTrack();
    setupFavoriteSort();
    setupSync();
    setInterval(tick, 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick();
    });
  } catch (err) {
    $('stName').textContent = '加载失败';
    notice('无法加载车站数据，请检查网络。', () => location.reload());
    console.error(err);
  }
}

// ==================== 快捷键（1~6 / 左右键 / Tab） ====================
function bindKeyboardShortcuts() {
  document.addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target === $('trackScroll') && e.key.startsWith('Arrow')) return;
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
    } else if (e.key === 'Tab' && e.target === document.body) {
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

// 只对视觉里程做三次插值。以左右区间平均耗时确定共用斜率，过站时保持速度连续。
function travelRatio(t, span, prev=span, next=span) {
  const slope = adjacent => 1.6*span/(span+Math.max(.1,adjacent));
  return t + t*(1-t)*((1-t)*(slope(prev)-1) - t*(slope(next)-1));
}
function computeExactTrains(meta, data, now) {
  const dayKey = getDayType(now).key;
  const nowMin = getNowMinutes(now) + now.getMilliseconds()/60000;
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
          const ratio = travelRatio((nowMin-a[1])/span, span,
            j ? a[1]-tr[j-1][1] : span, tr[j+2] ? tr[j+2][1]-b[1] : span);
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
            id: dir + i,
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
      const span = Math.max(.1,cumMin[i+1]-cumMin[i]);
      return i + travelRatio((posMin-cumMin[i])/span,span,
        i ? cumMin[i]-cumMin[i-1] : span,
        i+2<=last ? cumMin[i+2]-cumMin[i+1] : span);
    }
  }
  return 0;
}

function computeModelTrains(meta, data, now) {
  const hw = getModelHeadway(data, now);
  const nowMin = getNowMinutes(now) + now.getMilliseconds()/60000;
  const maxMin = data.cumMin[data.cumMin.length - 1];
  const shortIdx = data.shortTurnIndex;
  const shortMaxMin = shortIdx !== null ? data.cumMin[shortIdx] : null;
  const active = [];

  const pushTrain = (dir, kind, posMin, termName, departure) => {
    const posIdx = posMinToIdx(data.cumMin, posMin);
    const nearIdx = Math.min(meta.stations.length - 1, Math.round(posIdx));
    active.push({
      id: dir + kind + departure,
      dir,
      posIdx,
      kind,
      desc: `${dir === 'up' ? '进城' : '出城'} · ${kind === 'short' ? '小交路' : '大交路'}开往 ${termName} · 靠近 ${meta.stations[nearIdx].name}站`
    });
  };

  for (let dep = data.firstTrain; dep <= data.lastTrainFull; dep += hw.full) {
    const pDown = nowMin - dep;
    if (pDown >= 0 && pDown <= maxMin) pushTrain('down', 'full', pDown, meta.stations[meta.stations.length - 1].name, dep);
    const pUp = maxMin - (nowMin - dep);
    if (nowMin - dep >= 0 && pUp >= 0) pushTrain('up', 'full', pUp, meta.stations[0].name, dep);
  }
  if (shortMaxMin !== null) {
    for (let dep = data.firstTrain + hw.short; dep <= data.lastTrainShort; dep += hw.full) {
      const pDown = nowMin - dep;
      if (pDown >= 0 && pDown <= shortMaxMin) pushTrain('down', 'short', pDown, meta.stations[shortIdx].name, dep);
      const pUp = shortMaxMin - (nowMin - dep);
      if (nowMin - dep >= 0 && pUp >= 0) pushTrain('up', 'short', pUp, meta.stations[0].name, dep);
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

// 先加载成功再提交选站，连续点击时只采用最后一次操作。
let requestId = 0;
function switchLine(id) { return jumpStation(id, state.stationIndex[id]); }
async function jumpStation(id, idx) {
  const token = ++requestId;
  const changed = id !== state.lineId;
  notice(LINE_DATA_CACHE[id] ? '' : '正在加载' + LINE_MAP[id].name + '…');
  try {
    await loadLineData(id);
  } catch (error) {
    if (token === requestId) {
      notice('加载失败，仍显示原车站。', () => jumpStation(id,idx));
      console.error(error);
    }
    return false;
  }
  if (token !== requestId) return false;
  notice('');
  state.lineId = id;
  state.stationIndex[id] = idx;
  saveState();
  renderStation(changed);
  return true;
}

// 定位只留在本页内存中，切站后用同一定位点重新求距离。
let walkOrigin, walkExpiry;
const walkKey = () => state.lineId+':'+selected();
function estimateWalk() {
  const st = current()?.stations[selected()];
  if (!walkOrigin || !st || Date.now()>=walkExpiry) return null;
  const meters=haversineMeters(walkOrigin.lat,walkOrigin.lng,st.lat,st.lng);
  const minutes=Math.round(meters*1.25/75+3);
  return minutes<=45 ? minutes : null;
}
function walkMinutes() {
  if (state.walkOff) return null;
  return state.walks[walkKey()] ?? estimateWalk();
}
function changeWalkMode(mode) {
  if (mode!=='manual') state.walkOff=mode==='off';
  if (mode==='auto') delete state.walks[walkKey()];
  if (mode==='manual' && !state.walks[walkKey()]) {
    $('walkEntry').hidden=false;
    $('walkHint').textContent='输入 1 至 120 分钟，仅用于当前站。';
    $('walkInput').value=estimateWalk() ?? '';
    $('walkInput').focus();
    $('walkInput').select();
    return;
  }
  if (mode==='manual') state.walkOff=false;
  saveState();
  renderSettings();
  tick();
}
function setManualWalk(input) {
  if (!input.checkValidity() || !input.value) {
    input.reportValidity();
    return;
  }
  state.walkOff=false;
  state.walks[walkKey()]=Number(input.value);
  saveState();
  renderSettings();
  tick();
}
function requestLocation() {
  const btn = $('locBtn'), banner = $('locBanner');
  const label = btn.querySelector('span');
  const fail = () => {
    btn.disabled = false;
    label.textContent = '定位最近站';
    banner.hidden = false;
    banner.textContent = '定位未授权或超时，可点站名手动选择。';
  };
  if (!navigator.geolocation) return fail();
  btn.disabled = true;
  label.textContent = '定位中…';
  banner.hidden = true;
  const token = ++requestId;
  notice('');
  navigator.geolocation.getCurrentPosition(async pos => {
    btn.disabled = false;
    label.textContent = '重新定位';
    if (token !== requestId) return;
    const gcj = wgs84ToGcj02(pos.coords.latitude, pos.coords.longitude);
    const candidates = [];
    LINES_INDEX.forEach(ln => {
      ln.stations.forEach((st, idx) => {
        const dist = haversineMeters(gcj.lat, gcj.lng, st.lat, st.lng);
        candidates.push({ lineId: ln.id, shortName: ln.shortName, index: idx, name: st.name, dist });
      });
    });
    candidates.sort((a, b) => a.dist - b.dist);
    const nearby = candidates.slice(0,4);
    const best = nearby[0];
    walkOrigin=gcj;
    walkExpiry=Date.now()+10*60*1000;
    const success = await jumpStation(best.lineId,best.index);
    if (!success) return;
    banner.hidden = false;
    banner.innerHTML = `<div class="row">附近车站 · 直线距离
      <button aria-label="收起" onclick="this.parentElement.parentElement.hidden=true">${icon('close')}</button></div>
      <div class="row choices">${nearby.map(c => stationButton(c.lineId,c.index,
        c.dist > 1000 ? (c.dist/1000).toFixed(2)+' km' : Math.round(c.dist)+' m')).join('')}</div>`;
  }, () => {
    if (token === requestId) fail();
    else { btn.disabled = false; label.textContent = '定位最近站'; }
  }, {enableHighAccuracy:true,timeout:8000});
}

function renderLineTabs() {
  $('lineTabs').innerHTML = LINES_INDEX.map((ln,i) => `
    <button title="${ln.name} · 快捷键 ${i+1}" onclick="switchLine('${ln.id}')">
      <i style="background:${ln.color}"></i>${ln.shortName}
    </button>`).join('');
}
function stationButton(id,idx,extra='') {
  const ln = LINE_MAP[id];
  return `<button class="stationChoice" onclick="jumpStation('${id}',${idx})">
    <b style="--route:${ln.color}">${id}</b>${ln.stations[idx].name}
    ${extra ? '<small>'+extra+'</small>' : ''}</button>`;
}
function openPicker() {
  $('query').value = '';
  searchStations();
  $('picker').showModal();
  $('query').focus();
  $('results').scrollTop = 0;
}
$('results').addEventListener('click', e => {
  if (e.target.closest('button')) $('picker').close();
});
function searchStations() {
  const term = $('query').value.trim().replace(/站$/,'');
  let html = !term && state.favorites.length ? '<h3>常坐站</h3>' + $('favBar').innerHTML : '';
  for (const ln of term ? LINES_INDEX : [current()]) {
    const matches = ln.stations.map((s,i) => (s.name.includes(term) ||
      (s.name==='运河商务区' && '通州北关'.includes(term)))
      ? stationButton(ln.id,i,s.note) : '').join('');
    if (matches) html += '<h3>'+ln.name+'</h3>'+matches;
  }
  $('results').innerHTML = html || '<p>没找到车站，请换个关键词。</p>';
}

function openSettings() {
  renderSettings();
  $('settings').showModal();
}
function adjustSetting(key, delta) {
  if (key === 'offsetMin') state.offsetMin = Math.max(-10, Math.min(10, state.offsetMin + delta));
  saveState();
  renderSettings();
  tick();
}

function changeMode(val) {
  state.dayMode = val;
  saveState();
  renderSettings();
  tick();
}

function toggleFavorite() {
  const meta = LINE_MAP[state.lineId];
  const idx = state.stationIndex[state.lineId] || 0;
  const pos = state.favorites.findIndex(f => f.lineId === meta.id && f.index === idx);
  if (pos >= 0) state.favorites.splice(pos, 1);
  else state.favorites.push({ lineId: meta.id, index: idx, name: meta.stations[idx].name });
  favoritesChanged();
}


function renderSettings() {
  const offset = (state.offsetMin > 0 ? '+' : '') + state.offsetMin;
  const manual=state.walks[walkKey()];
  const minutes=walkMinutes();
  $('walkMode').value=state.walkOff?'off':manual?'manual':'auto';
  $('walkEntry').hidden=state.walkOff || !manual;
  $('walkInput').value=manual ?? '';
  $('walkHint').textContent=state.walkOff ? '已关闭所有车站的出门提醒。' : manual
    ? '手动时间只用于当前站，切换到自动估算即可清除。'
    : '定位后按当前站的距离估算步行和进站时间。定位超过 10 分钟或预计超过 45 分钟时暂停提醒。';
  $('offsetMinVal').textContent = offset + ' 分钟';
  $('modeSelect').value = state.dayMode;
  $('walk').hidden=minutes===null;
  $('walkSummary').textContent=minutes===null?'':(manual?'进站 ':'进站约 ')+minutes+' 分钟'+(state.offsetMin?' · 校时 '+offset:'');
  $('walk').title=manual?'本站手动设置的步行与进站时间':'按最近一次定位估算的步行与进站时间';
}
function renderFavorites() {
  const saved = state.favorites.some(f => f.lineId === state.lineId && f.index === selected());
  const btn = $('favToggleBtn');
  btn.setAttribute('aria-pressed', saved);
  btn.title = saved ? '从共享常坐站移除' : '添加到共享常坐站';
  btn.setAttribute('aria-label', btn.title);
  if ($('favBar').querySelector('.dragging')) return;
  $('favBar').innerHTML = state.favorites.map(f => stationButton(f.lineId,f.index)).join('') || '点站名旁的星标添加常坐站';
}

function renderStation(rebuild) {
  const meta = current(), station = meta.stations[selected()];
  root.style.setProperty('--line',meta.color);
  LINES_INDEX.forEach((ln,i) => $('lineTabs').children[i].setAttribute('aria-pressed',ln === meta));
  $('stName').textContent = station.name;
  $('stLineBadge').textContent = meta.name;
  $('stModeBadge').textContent = meta.mode === 'exact' ? '时刻表' : '参数推算';
  const transfers = [], covered = new Set([meta.id]);
  for (const ln of LINES_INDEX) {
    if (ln === meta) continue;
    const idx = ln.stations.findIndex(s => s.name === station.name);
    if (idx !== -1) covered.add(ln.id);
    if (idx !== -1) transfers.push(`<button onclick="jumpStation('${ln.id}',${idx})">
      ${icon('swap')}换乘${ln.shortName}</button>`);
  }
  $('transferJumpWrap').innerHTML = transfers.join('');
  const other = station.transfer.split('/').filter(Boolean)
    .map(name => /^\d+$/.test(name) ? name+'号线' : name)
    .filter(name => !covered.has(name.replace(/号线.*$/, '')));
  const transferText = other.length ? '可换乘 ' + other.join(' / ') : '';
  $('stSub').textContent = [station.note,transferText].filter(Boolean).join(' · ');
  renderSettings();
  renderFavorites();
  if (rebuild) {
    stopDemo();
    renderTrack();
    renderDirections();
  }
  markStation();
  centerStation(!rebuild);
  tick();
}

function direction(dir) {
  const meta = current();
  const right = (dir === 'down') !== meta.isLoop;
  const name = meta.isLoop ? (right ? '内环' : '外环') : meta.stations[right ? meta.stations.length-1 : 0].name;
  return {name, right, arrow:icon(right ? 'right' : 'left')};
}
function renderDirections() {
  $('dirGrid').innerHTML = directions.map(dir => {
    const {name,arrow} = direction(dir);
    return `<article class="sheet ${dir}" id="${dir}">
      <div class="dirHead row">
        <h2 title="${current()[dir+'Name']}">${arrow}${current().isLoop ? name + (dir==='up'?' · 顺时针':' · 逆时针') : '往 '+name}</h2>
        <span class="terminus"></span>
      </div>
      <div class="arrival row">
        <div class="countdown"><b></b><small>分</small><b></b><small>秒</small></div>
        <div class="scheduled">预计到站 <strong></strong></div>
      </div>
      <p class="advice"></p>
      <div class="later row"></div>
    </article>`;
  }).join('');
}
function renderArrival(dir, list) {
  const card = $(dir), first = list[0];
  const advice = card.querySelector('.advice');
  card.classList.toggle('empty',!first);
  if (!first) {
    const st = current().stations[selected()];
    const terminal = !current().isLoop && selected() === (dir==='up'?0:current().stations.length-1);
    advice.hidden=false;
    advice.className = 'advice';
    setText(advice,st.note === '暂缓开通' ? '本站暂缓开通' : terminal ? '本站为该方向终点站' : '暂无后续班次');
    return;
  }
  const seconds = Math.max(0,Math.round(first.wait*60));
  const nums = card.querySelectorAll('.countdown b');
  setText(nums[0],String(Math.floor(seconds/60)));
  setText(nums[1],String(seconds%60).padStart(2,'0'));
  setText(card.querySelector('.scheduled strong'),fmtClock(first.arrMin));
  setText(card.querySelector('.terminus'),[first.tag,first.terminal && '终点 '+first.terminal].filter(Boolean).join(' · '));
  const walk=walkMinutes();
  advice.hidden=walk===null;
  if (walk!==null) {
    const margin = first.wait-walk;
    let tone, tip;
    if (margin >= 3) {
      tone = 'go';
      tip = '从容出门 · '+Math.floor(margin)+' 分钟后出发';
    } else if (margin >= 0) {
      tone = 'hurry';
      tip = '现在出发 · 余量约 '+Math.round(margin)+' 分钟';
    } else {
      tone = 'miss';
      const next = list.find(x => x.wait >= walk);
      const left = next && Math.floor(next.wait-walk);
      tip = next ? '改乘 '+fmtClock(next.arrMin)+' · '+ (left ? left+' 分钟后出发' : '现在出发')
        : '这班赶不上 · 进站需 '+walk+' 分钟';
    }
    if (!advice.classList.contains(tone)) advice.className = 'advice '+tone;
    setText(advice,tip);
  } else {
    setText(advice,'');
  }
  const later = card.querySelector('.later');
  const html = list.length > 1 ? '后续' + list.slice(1).map(x =>
    `<span title="终点 ${x.terminal}"><b>${fmtClock(x.arrMin)}</b> ${x.tag} · ${Math.round(x.wait)}分</span>`).join('') : '今日最后一班';
  if (later.dataset.value !== html) {
    later.innerHTML = html;
    later.dataset.value = html;
  }
}
// 轨道：只更新位置和文字，不重建车站、列车及换乘控件。
let gap, start, viewport, demoTimer, demoStart, demoBase, inspected, animationFrame;
let demoSpeed = 60;
function changeSpeed(value) {
  const now = performance.now();
  demoBase += (now-demoStart)*demoSpeed;
  demoStart = now;
  demoSpeed = Number(value);
}
function moveCars(now) {
  animationFrame = 0;
  if (document.hidden) return;
  let moving = false;
  for (const el of cars.values()) {
    if (el.x === el.goal) continue;
    const progress = reduced.matches ? 1 : Math.min(1,Math.max(0,(now-el.since)/el.duration));
    el.x = progress===1 ? el.goal : el.origin + (el.goal-el.origin)*progress;
    el.style.transform = 'translate3d('+el.x.toFixed(3)+'px,0,0)';
    moving ||= progress<1;
  }
  if (moving) animationFrame = requestAnimationFrame(moveCars);
}
const cars = new Map();
const xAt = index => start + index*gap;
const motion = () => reduced.matches ? 'instant' : 'smooth';
function centerStation(animate=false) {
  $('trackScroll').scrollTo({left:xAt(selected())-viewport/2,behavior:animate?motion():'instant'});
}
function pan(step) {
  $('trackScroll').scrollBy({left:step*gap,behavior:motion()});
}
function observeTrack() {
  const frame = $('trackScroll');
  new ResizeObserver(() => {
    if (frame.clientWidth && viewport !== frame.clientWidth) {
      renderTrack();
      markStation();
      centerStation();
      tick();
    }
  }).observe(frame);
  let drag;
  frame.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button === 0) drag = [e.clientX, frame.scrollLeft];
  });
  frame.addEventListener('pointermove', e => {
    if (!drag || !(e.buttons & 1)) return;
    const dx = drag[0]-e.clientX;
    if (Math.abs(dx)>5) frame.setPointerCapture(e.pointerId);
    if (frame.hasPointerCapture(e.pointerId)) frame.scrollLeft = drag[1]+dx;
  });
  frame.addEventListener('pointerup', () => drag = null);
}

function renderTrack() {
  const meta = current(), canvas = $('trackCanvas');
  viewport = $('trackScroll').clientWidth;
  gap = viewport < 540 ? 128 : 164;
  const stops = [...meta.stations];
  // 环线在两端补上相邻站，首末站之间也能看到列车。
  if (meta.isLoop) {
    stops.unshift(meta.stations.at(-1));
    stops.push(meta.stations[0]);
  }
  const pad = Math.round(viewport/2);
  start = pad + (meta.isLoop ? gap : 0);
  const width = pad*2 + (stops.length-1)*gap;
  canvas.style.width = width+'px';
  cars.clear();
  if ($('city').clientWidth!==viewport || !$('city').firstElementChild ||
      $('city').firstElementChild.getAttribute('width')!==String(viewport)) {
    $('city').innerHTML = scene.landscape(viewport,gap);
  }
  canvas.innerHTML = scene.bridge(width,gap,pad,stops.length) +
    stops.map((st,i) => {
      const idx = meta.stations.indexOf(st);
      return `<button class="stop" data-index="${idx}" style="left:${pad+i*gap}px"
        onclick="jumpStation('${meta.id}',${idx})" title="${st.name}${st.transfer?' · 换乘'+st.transfer:''}">
        <span>${st.name}</span><i class="${st.transfer?'interchange':''}"></i></button>`;
    }).join('') + '<div id="trainsLayer"></div>';
  $('trackLegend').innerHTML = directions.map(dir => {
    const {arrow,name} = direction(dir);
    return `<span class="${dir}">${arrow}${name}</span>`;
  }).join('') + (meta.id === '22' ? '<span><b>小</b>小交路</span>' : meta.id === '6' ? '<span><b>快</b>快车</span>' : '');
}

function markStation() {
  for (const btn of $('trackCanvas').querySelectorAll('.stop')) {
    const idx = +btn.dataset.index;
    btn.setAttribute('aria-pressed',idx === selected());
  }
}
function inspect(id) {
  inspected = id;
  $('trainInfoBar').hidden = !id;
  if (id) {
    $('trainInfoBar').innerHTML = '<span></span><button aria-label="关闭" onclick="inspect(null)">'+icon('close')+'</button>';
    $('trainInfoBar').firstElementChild.textContent = cars.get(id).title;
  }
}
function placeCar(tr,id,pos) {
  let el = cars.get(id);
  if (!el) {
    el = document.createElement('button');
    el.className = 'car '+tr.dir+(direction(tr.dir).right?'':' reverse');
    el.innerHTML = scene.carriage + (tr.kind==='full'?'':'<b>'+(tr.kind==='short'?'小':'快')+'</b>');
    el.onclick = () => inspect(inspected===el.id ? null : el.id);
    $('trainsLayer').append(el);
    cars.set(id,el);
  }
  el.id = id;
  el.position = pos;
  el.style.setProperty('--length',tr.scale.toFixed(2));
  if (el.title !== tr.desc) {
    el.title = tr.desc;
    el.setAttribute('aria-label',tr.desc);
    if (inspected === id) setText($('trainInfoBar').firstElementChild,tr.desc);
  }
  const x = xAt(pos);
  if (x===el.goal) return;
  el.goal = x;
  el.origin = el.x ?? x;
  el.since = performance.now();
  el.duration = demoTimer ? 100 : 1000;
  if (reduced.matches || el.x===undefined || Math.abs(x-el.x)>gap*.55) {
    el.x = x;
    el.style.transform = 'translate3d('+x.toFixed(3)+'px,0,0)';
  } else if (!animationFrame) {
    animationFrame = requestAnimationFrame(moveCars);
  }
}

function renderTrains(now) {
  const meta = current(), data = LINE_DATA_CACHE[state.lineId];
  const trains = data.mode === 'exact' ? computeExactTrains(meta,data,now) : computeModelTrains(meta,data,now);
  // 密集班次只收短车身，不移动代表车次位置的中心点。
  for (const dir of directions) {
    const row = trains.filter(tr => tr.dir === dir).sort((a,b) => a.posIdx-b.posIdx);
    row.forEach((tr,i) => {
      const before = row[i-1]?.posIdx ?? -Infinity;
      const after = row[i+1]?.posIdx ?? Infinity;
      const spacing = Math.min(tr.posIdx-before, after-tr.posIdx)*gap;
      tr.scale = Math.max(.48, Math.min(1,(spacing-6)/(viewport<=710 ? 78 : 92)));
    });
  }
  const n = meta.stations.length, active = new Set();
  const show = (tr,id,pos) => {
    active.add(id);
    placeCar(tr,id,pos);
  };
  for (const tr of trains) {
    // 跨首尾用不同节点承接，避免 CSS 在整条线路上反向插值。
    const last = cars.get(tr.id);
    if (last && Math.abs(last.position-tr.posIdx)>n/2) {
      const wrap = cars.get(tr.id+'-wrap');
      if (wrap) {
        cars.set(tr.id,wrap);
        cars.set(tr.id+'-wrap',last);
      }
    }
    show(tr,tr.id,tr.posIdx);
    if (meta.isLoop && (tr.posIdx >= n-1.5 || tr.posIdx < 0.5)) {
      show(tr,tr.id+'-wrap',tr.posIdx < 0.5 ? tr.posIdx+n : tr.posIdx-n);
    }
  }
  for (const [id,el] of cars) {
    if (!active.has(id)) { el.remove(); cars.delete(id); }
  }
  if (!cars.has(inspected) && inspected) inspect(null);
  const label = demoTimer ? '演示 '+now.toTimeString().slice(0,5)
    : trains.length ? '推算在途 '+trains.length+' 列' : '暂无在途列车';
  setText($('trainCountPill'),label);
}

function beijingNow() {
  const now = new Date();
  return new Date(now.getTime() + (480 + now.getTimezoneOffset()) * 60000);
}
function tick() {
  if (document.hidden) return;
  const now = beijingNow(), meta = current(), data = LINE_DATA_CACHE[state.lineId];
  setText($('clockTime'),now.toTimeString().slice(0,8));
  setText($('periodTag'),getDayType(now).label);
  if (!data || !$('up')) return;
  if (walkOrigin && Date.now()>=walkExpiry) {
    walkOrigin=null;
    $('locBanner').hidden=true;
    renderSettings();
  }
  const next = data.mode === 'exact' ? computeExactNext : computeModelNext;
  for (const dir of directions) renderArrival(dir,next(meta,data,selected(),dir,now));
  if (!demoTimer) renderTrains(now);
}

function stopDemo() {
  clearInterval(demoTimer);
  cancelAnimationFrame(animationFrame);
  animationFrame = 0;
  $('demoSpeed').hidden = true;
  demoTimer = null;
  inspect(null);
  $('map').classList.remove('playing');
  $('demo').innerHTML = icon('play')+'动画演示';
  for (const el of cars.values()) el.remove();
  cars.clear();
}
function toggleDemo() {
  if (demoTimer) {
    stopDemo();
    tick();
    return;
  }
  if (!current()) return;
  stopDemo();
  $('map').classList.add('playing');
  $('demo').innerHTML = icon('stop')+'结束演示';
  const base = beijingNow();
  base.setHours(8,0,0,0);
  $('demoSpeed').hidden = false;
  demoBase = base.getTime();
  const started = demoStart = performance.now();
  demoTimer = setInterval(() => {
    if (document.hidden) return;
    const elapsed = performance.now()-demoStart;
    if (performance.now()-started >= 120000) return toggleDemo();
    renderTrains(new Date(demoBase+elapsed*demoSpeed));
  },100);
  renderTrains(base);
}

init();
