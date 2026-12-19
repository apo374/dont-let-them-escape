// 画面表示・画面遷移
import { CONFIG } from './config.js';
import { formatTime } from './utils.js';
import { getRanking, formatSec, RANKING_SIZE } from './ranking.js';

const $ = (id) => document.getElementById(id);
export { $ };

const STAT_LABELS = [
  ['top', '最高速度'], ['accel', '加速力'], ['durability', '耐久力'], ['handling', '操作性'], ['slip', 'すり抜け性能'],
];
const STAR_PATH = 'M12 2l2.9 6.6 7.1.6-5.4 4.7 1.7 7L12 17.3 5.7 20.9l1.7-7L2 9.2l7.1-.6z';

export class UI {
  constructor() {
    this.screens = ['screen-title', 'screen-incident', 'screen-radio', 'screen-garage', 'screen-result'];
    this.bannerTimer = 0;
    this.hud = {
      root: $('hud'), diff: $('hud-diff'), caseName: $('hud-case'), time: $('hud-time'),
      distWrap: document.querySelector('.hud-dist'), dist: $('hud-dist'), lostFill: $('hud-lost-fill'),
      env: $('hud-env'), warning: $('hud-warning'), capture: $('capture'), captureFill: $('capture-fill'),
      banner: $('banner'), subtitle: $('subtitle'), edge: $('edge-warning'),
    };
    this.last = {};
  }

  show(id) {
    for (const s of this.screens) $(s).classList.toggle('active', s === id);
    this.current = id;
  }
  hideScreens() {
    for (const s of this.screens) $(s).classList.remove('active');
    this.current = null;
  }

  openModal(id) { $(id).classList.remove('hidden'); }
  closeModal(id) { $(id).classList.add('hidden'); }

  // ---------------- 事件選択 ----------------
  renderIncidents(list, onPick) {
    const root = $('incident-list');
    root.innerHTML = '';
    for (const inc of list) {
      const d = CONFIG.difficulty[inc.difficulty];
      const el = document.createElement('button');
      el.className = 'incident';
      el.style.setProperty('--c', d.color);
      const hex = '#' + inc.color.hex.toString(16).padStart(6, '0');
      el.innerHTML = `
        <div class="inc-top"><span class="inc-diff">${d.label}</span><span class="inc-code">事件番号 ${inc.code}</span><span class="inc-new">● 入電</span></div>
        <div class="inc-title">${inc.title}</div>
        <div class="inc-detail">${inc.detail}</div>
        <div class="inc-meta"><span>現場 <b>${inc.area}</b></span><span>逃走 <b>${inc.road}</b></span><span>車両 <b><i class="inc-swatch" style="background:${hex}"></i>${inc.carDesc}</b></span></div>`;
      el.addEventListener('click', () => onPick(inc));
      root.appendChild(el);
    }
  }

  // ---------------- 無線 ----------------
  setRadio(inc) {
    const d = CONFIG.difficulty[inc.difficulty];
    $('radio-case').innerHTML = `<span style="color:${d.color};font-weight:900">${d.label}</span>　事件番号 ${inc.code}<br><b>${inc.title}</b>`;
    $('radio-text').innerHTML = '';
  }
  setRadioText(text, typing = true) {
    const el = $('radio-text');
    clearInterval(this.typeTimer);
    if (!typing) { el.textContent = text; return; }
    let i = 0;
    el.innerHTML = '<span class="cursor"></span>';
    this.typeTimer = setInterval(() => {
      i = Math.min(text.length, i + 2);
      el.innerHTML = `${text.slice(0, i)}<span class="cursor"></span>`;
      if (i >= text.length) clearInterval(this.typeTimer);
    }, 45);
  }

  // ---------------- 車両選択 ----------------
  renderGarage(specs, selectedId, portraits, onSelect) {
    const sel = $('garage-select');
    sel.innerHTML = '';
    for (const v of specs) {
      const b = document.createElement('button');
      b.className = 'veh-btn' + (v.id === selectedId ? ' sel' : '');
      b.dataset.id = v.id;
      b.innerHTML = `${portraits[v.id] ? `<img src="${portraits[v.id]}" alt="">` : '<img alt="">'}<span>${v.name}</span>`;
      b.addEventListener('click', () => onSelect(v.id));
      sel.appendChild(b);
    }
    this.selectVehicle(specs.find((v) => v.id === selectedId), portraits);
  }

  selectVehicle(v, portraits) {
    for (const b of document.querySelectorAll('.veh-btn')) b.classList.toggle('sel', b.dataset.id === v.id);
    const img = $('garage-img');
    if (portraits[v.id]) {
      img.src = portraits[v.id];
      img.classList.remove('hidden');
      $('garage-fallback').classList.add('hidden');
      img.style.animation = 'none';
      void img.offsetWidth;
      img.style.animation = '';
    } else {
      img.classList.add('hidden');
      $('garage-fallback').classList.remove('hidden');
    }
    $('garage-name').textContent = v.name;
    $('garage-type').textContent = v.type;
    $('garage-features').innerHTML = v.features.map((f) => `<li class="${/即ゲームオーバー|苦手/.test(f) ? 'warn' : ''}">${f}</li>`).join('');
    const star = (on) => `<svg class="star ${on ? 'on' : ''}" viewBox="0 0 24 24"><path d="${STAR_PATH}"/></svg>`;
    $('garage-stats').innerHTML = STAT_LABELS.map(([k, label]) => {
      const n = v.stars[k];
      return `<div class="stat-name">${label}</div><div class="stars">${[1, 2, 3, 4, 5].map((i) => star(i <= n)).join('')}</div>`;
    }).join('');
  }

  // ---------------- HUD ----------------
  setupHud(inc) {
    const d = CONFIG.difficulty[inc.difficulty];
    this.hud.diff.textContent = d.label;
    this.hud.diff.style.background = d.color;
    this.hud.caseName.textContent = inc.title;
    this.last = {};
    this.hud.capture.classList.add('hidden');
    this.hud.warning.classList.add('hidden');
    this.hud.edge.classList.remove('on');
    this.hud.subtitle.classList.add('hidden');
  }

  updateHud(st) {
    const h = this.hud;
    const t = formatTime(st.time);
    if (t !== this.last.time) { h.time.textContent = t; this.last.time = t; }
    const dTxt = st.ahead ? String(Math.round(st.dist)) : '後方';
    if (dTxt !== this.last.dist) { h.dist.textContent = dTxt; this.last.dist = dTxt; }
    const cls = st.warn ? 'warn' : st.dist <= CONFIG.capture.distance && st.ahead ? 'close' : '';
    if (cls !== this.last.cls) { h.distWrap.className = `hud-dist ${cls}`; this.last.cls = cls; }
    const lp = Math.min(1, st.dist / CONFIG.lose.distance);
    h.lostFill.style.width = `${(lp * 100).toFixed(1)}%`;
    if (st.warn !== this.last.warn) {
      h.warning.classList.toggle('hidden', !st.warn);
      h.edge.classList.toggle('on', st.warn);
      this.last.warn = st.warn;
    }
    const showCap = st.capture > 0;
    if (showCap !== this.last.showCap) { h.capture.classList.toggle('hidden', !showCap); this.last.showCap = showCap; }
    if (showCap) h.captureFill.style.width = `${(st.capture * 100).toFixed(1)}%`;
    if (st.env !== this.last.env) { h.env.textContent = st.env; this.last.env = st.env; }
  }

  banner(html, cls = 'info') {
    const b = this.hud.banner;
    b.className = 'banner';
    void b.offsetWidth;
    b.innerHTML = html;
    b.className = `banner ${cls} show`;
  }

  subtitle(text) {
    const s = this.hud.subtitle;
    if (!text) { s.classList.add('hidden'); return; }
    s.textContent = text;
    s.classList.remove('hidden');
  }

  // ---------------- リザルト ----------------
  showResult(r) {
    const title = $('result-title');
    title.textContent = r.win ? 'MISSION COMPLETE' : 'MISSION FAILED';
    title.className = `result-title ${r.win ? 'win' : 'lose'}`;
    $('result-sub').textContent = r.win ? '犯人確保成功！' : '追跡失敗';
    $('result-reason').textContent = r.win ? '' : `失敗理由：${r.reason}`;
    const d = CONFIG.difficulty[r.incident.difficulty];
    const rows = [
      ['事件名', r.incident.title, true],
      ['難易度', `<span style="color:${d.color}">${d.label}</span>`, true],
      ['使用車両', r.vehicle, true],
      [r.win ? '確保までの時間' : '追跡時間', formatTime(r.time)],
      ['最高速度', `${Math.round(r.maxSpeed)} km/h`],
      ['すり抜け成功回数', `${r.nearMisses} 回`],
      ['衝突回数', `${r.collisions} 回`],
    ];
    if (r.win) rows.push(['残り耐久値', `${r.hp} / ${r.maxHp}`]);
    const rk = $('result-rank');
    if (r.win && r.rank > 0) {
      rk.className = 'result-rank';
      rk.textContent = r.rank === 1 ? `NEW RECORD！ ${d.label} 第1位` : `ランクイン！ ${d.label} 第${r.rank}位`;
    } else if (r.win) {
      rk.className = 'result-rank plain';
      rk.textContent = `${d.label}ランキング（上位${RANKING_SIZE}件）には届かなかった`;
    } else {
      rk.className = 'result-rank hidden';
    }
    $('result-stats').innerHTML = rows.map(([k, v, jp]) => `<dt>${k}</dt><dd class="${jp ? 'jp' : ''}">${v}</dd>`).join('');
    this.show('screen-result');
  }
}

// ランキング表示
export function renderRanking(diff, portraits = {}, highlightId = null) {
  for (const t of document.querySelectorAll('.rank-tab')) {
    t.classList.toggle('sel', t.dataset.diff === diff);
    t.style.setProperty('--c', CONFIG.difficulty[t.dataset.diff].color);
  }
  const list = getRanking(diff);
  const el = $('rank-list');
  if (!list.length) {
    el.innerHTML = '<li class="rank-empty">まだ記録がない。犯人を確保すると記録される。</li>';
    return;
  }
  el.innerHTML = list.map((r, i) => {
    const img = portraits[r.vehicleId] ? `<img src="${portraits[r.vehicleId]}" alt="">` : '';
    return `<li class="rank-row${r.id === highlightId ? ' me' : ''}"><span class="rank-no">${i + 1}</span><span class="rank-veh">${img}<span>${r.vehicleName}</span></span><span class="rank-time">${formatSec(r.time)}</span></li>`;
  }).join('');
}

// 無線の波形アニメーション
export class RadioWave {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.active = false;
    this.level = 0;
  }
  start() {
    this.active = true;
    const loop = () => {
      if (!this.active) return;
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }
  stop() { this.active = false; cancelAnimationFrame(this.raf); }
  draw() {
    const { c, g } = this;
    const W = c.width, H = c.height;
    g.fillStyle = 'rgba(4,8,18,0.45)';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(80,120,200,0.15)';
    g.lineWidth = 1;
    for (let x = 0; x < W; x += 30) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    const t = performance.now() / 1000;
    const lv = this.level;
    g.strokeStyle = '#ff4a5c';
    g.lineWidth = 2.5;
    g.shadowColor = '#ff2a40';
    g.shadowBlur = 10;
    g.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const n = Math.sin(x * 0.05 + t * 14) * Math.sin(x * 0.013 + t * 3) + Math.sin(x * 0.17 + t * 23) * 0.4;
      const amp = (0.08 + lv * (0.55 + 0.45 * Math.sin(t * 9 + x * 0.004))) * H * 0.45;
      const y = H / 2 + n * amp + (Math.random() - 0.5) * 6 * (0.3 + lv);
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    g.shadowBlur = 0;
  }
}
