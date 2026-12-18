// 車内（ハンドル・ダッシュボード・速度計・耐久値）のSVG表示
import { clamp } from './utils.js';

const NS = 'http://www.w3.org/2000/svg';

function wheelSVG(style, accent) {
  switch (style) {
    case 'sport':
      return `
        <path d="M110,205 A90,90 0 0 1 290,205 L282,262 L118,262 Z" fill="none" stroke="#141519" stroke-width="15" stroke-linejoin="round"/>
        <path d="M110,205 A90,90 0 0 1 290,205" fill="none" stroke="${accent}" stroke-width="2" stroke-dasharray="3 4" opacity="0.8"/>
        <rect x="194" y="111" width="12" height="9" rx="2" fill="${accent}"/>
        <path d="M117,214 L170,222 M283,214 L230,222 M200,232 L200,262" stroke="#202228" stroke-width="13" stroke-linecap="round"/>
        <circle cx="200" cy="218" r="26" fill="#1b1d22" stroke="#2c2f36" stroke-width="3"/>
        <circle cx="200" cy="218" r="9" fill="${accent}"/>`;
    case 'heavy':
      return `
        <circle cx="200" cy="218" r="104" fill="none" stroke="#1c1e22" stroke-width="19"/>
        <circle cx="200" cy="218" r="104" fill="none" stroke="#2e3238" stroke-width="3"/>
        <path d="M100,212 L170,214 M300,212 L230,214 M168,242 L130,292 M232,242 L270,292" stroke="#25282e" stroke-width="15" stroke-linecap="round"/>
        <rect x="166" y="190" width="68" height="56" rx="16" fill="#1d2025" stroke="#33373e" stroke-width="3"/>
        <path d="M200,204 l5,11 12,1 -9,8 3,12 -11,-6 -11,6 3,-12 -9,-8 12,-1z" fill="${accent}" opacity="0.9"/>`;
    case 'classic':
      return `
        <circle cx="200" cy="215" r="96" fill="none" stroke="#3a2a1d" stroke-width="13"/>
        <circle cx="200" cy="215" r="96" fill="none" stroke="#5b4330" stroke-width="4" stroke-dasharray="14 10" opacity="0.6"/>
        <path d="M106,222 L172,226 M294,222 L228,226" stroke="#1f2126" stroke-width="13" stroke-linecap="round"/>
        <circle cx="200" cy="224" r="30" fill="#1b1d21" stroke="#2f333a" stroke-width="3"/>
        <circle cx="200" cy="224" r="10" fill="none" stroke="${accent}" stroke-width="3"/>`;
    case 'small':
      return `
        <circle cx="200" cy="222" r="84" fill="none" stroke="#17181c" stroke-width="13"/>
        <path d="M118,226 L176,228 M282,226 L224,228 M200,246 L200,300" stroke="#22252b" stroke-width="12" stroke-linecap="round"/>
        <circle cx="200" cy="230" r="24" fill="#1b1d22" stroke="#30343b" stroke-width="3"/>
        <circle cx="200" cy="230" r="7" fill="${accent}"/>`;
    default:
      return `
        <circle cx="200" cy="215" r="98" fill="none" stroke="#17181c" stroke-width="14"/>
        <circle cx="200" cy="215" r="98" fill="none" stroke="#2c3037" stroke-width="2.5"/>
        <path d="M104,220 L172,224 M296,220 L228,224 M200,246 L200,300" stroke="#22252b" stroke-width="13" stroke-linecap="round"/>
        <circle cx="200" cy="226" r="28" fill="#1b1d22" stroke="#30343b" stroke-width="3"/>
        <path d="M200,212 l4,9 10,1 -8,7 3,10 -9,-5 -9,5 3,-10 -8,-7 10,-1z" fill="${accent}" opacity="0.85"/>`;
  }
}

export class Cockpit {
  constructor(root, crackEl) {
    this.root = root;
    this.crack = crackEl;
  }

  build(spec) {
    this.spec = spec;
    const c = spec.cockpit;
    const bike = !!spec.isBike;
    const pips = Array.from({ length: spec.maxHp }, (_, i) => `<rect class="pip" data-i="${i}" x="${0}" y="0" width="14" height="9" rx="2"/>`).join('');
    let svg;
    if (bike) {
      svg = `
      <svg viewBox="0 0 400 180" preserveAspectRatio="xMidYMax meet" class="ck-svg">
        <defs>
          <linearGradient id="ckFair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f5f7"/><stop offset="1" stop-color="#9da4ad"/></linearGradient>
          <linearGradient id="ckScreen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(170,200,230,0.05)"/><stop offset="1" stop-color="rgba(170,200,230,0.22)"/></linearGradient>
        </defs>
        <path d="M95,60 Q200,-12 305,60 L300,92 L100,92 Z" fill="url(#ckScreen)" stroke="rgba(220,235,255,0.35)" stroke-width="2"/>
        <path d="M40,180 L70,96 Q200,64 330,96 L360,180 Z" fill="url(#ckFair)"/>
        <rect x="128" y="88" width="30" height="12" rx="3" class="led-red"/>
        <rect x="242" y="88" width="30" height="12" rx="3" class="led-red led-b"/>
        <g class="ck-steer" style="transform-origin:200px 168px">
          <path d="M28,120 Q120,104 165,128 L235,128 Q280,104 372,120" fill="none" stroke="#18191d" stroke-width="10" stroke-linecap="round"/>
          <rect x="6" y="110" width="44" height="20" rx="8" fill="#0e0f12" transform="rotate(-8 28 120)"/>
          <rect x="350" y="110" width="44" height="20" rx="8" fill="#0e0f12" transform="rotate(8 372 120)"/>
          <circle cx="200" cy="112" r="40" fill="#0d1017" stroke="#2c323d" stroke-width="4"/>
          <path class="ck-arc-bg" d="M171,135 A36,36 0 1 1 229,135" fill="none" stroke="#252a33" stroke-width="5"/>
          <path class="ck-arc" d="M171,135 A36,36 0 1 1 229,135" fill="none" stroke="${c.accent}" stroke-width="5" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100"/>
          <text class="ck-speed" x="200" y="118" text-anchor="middle">0</text>
          <text class="ck-unit" x="200" y="132" text-anchor="middle">km/h</text>
        </g>
        <g class="ck-hp" transform="translate(140,152)"><text class="ck-label" x="-6" y="8" text-anchor="end">耐久</text>${pips}</g>
      </svg>`;
    } else {
      svg = `
      <svg viewBox="0 0 400 180" preserveAspectRatio="xMidYMax meet" class="ck-svg">
        <defs>
          <linearGradient id="ckDash" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.dash}"/><stop offset="1" stop-color="#07090d"/></linearGradient>
        </defs>
        <path d="M-60,36 Q200,4 460,36 L460,190 L-60,190 Z" fill="url(#ckDash)"/>
        <path d="M-60,36 Q200,4 460,36" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="2"/>
        <rect x="132" y="22" width="136" height="66" rx="16" fill="#06080c" stroke="#262c36" stroke-width="2"/>
        <path class="ck-arc-bg" d="M152,84 A52,52 0 1 1 248,84" fill="none" stroke="#1d232c" stroke-width="6"/>
        <path class="ck-arc" d="M152,84 A52,52 0 1 1 248,84" fill="none" stroke="${c.accent}" stroke-width="6" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100"/>
        <text class="ck-speed" x="200" y="66" text-anchor="middle">0</text>
        <text class="ck-unit" x="200" y="80" text-anchor="middle">km/h</text>
        <g class="ck-hp" transform="translate(30,58)"><text class="ck-label" x="0" y="-6">耐久</text>${pips}</g>
        <g transform="translate(300,44)">
          <rect x="0" y="0" width="78" height="40" rx="6" fill="#0b0e14" stroke="#232933"/>
          <circle cx="16" cy="14" r="5" class="led-red"/><circle cx="32" cy="14" r="5" class="led-red led-b"/>
          <text x="46" y="18" class="ck-small">緊急</text>
          <rect x="8" y="25" width="62" height="7" rx="3" fill="#1b2230"/><rect class="ck-radio" x="8" y="25" width="20" height="7" rx="3" fill="#3fd0ff"/>
        </g>
        <g transform="translate(0,-26)"><g class="ck-steer" style="transform-origin:200px 218px">${wheelSVG(c.wheel, c.accent)}</g></g>
      </svg>`;
    }
    this.root.innerHTML = svg;
    this.root.classList.toggle('bike', bike);
    this.steerEl = this.root.querySelector('.ck-steer');
    this.speedEl = this.root.querySelector('.ck-speed');
    this.arcEl = this.root.querySelector('.ck-arc');
    this.pipEls = [...this.root.querySelectorAll('.pip')];
    // 耐久ピップの配置
    this.pipEls.forEach((p, i) => p.setAttribute('x', String(i * 17)));
    this.radioEl = this.root.querySelector('.ck-radio');
    this.lastSpeed = -1;
    this.lastHp = -1;
    this.setDamage(0);
  }

  update(player, topKmh, time) {
    const rot = player.steerVisual * (this.spec.isBike ? 14 : 95);
    this.steerEl.style.transform = `rotate(${rot.toFixed(1)}deg)`;
    const kmh = Math.round(player.speedKmh);
    if (kmh !== this.lastSpeed) {
      this.lastSpeed = kmh;
      this.speedEl.textContent = String(kmh);
      const r = clamp(kmh / (topKmh * 1.25), 0, 1) * 100;
      this.arcEl.setAttribute('stroke-dasharray', `${r.toFixed(1)} 100`);
      this.arcEl.classList.toggle('boost', kmh > topKmh + 1);
    }
    if (player.hp !== this.lastHp) {
      this.lastHp = player.hp;
      const ratio = player.hp / player.maxHp;
      const cls = ratio > 0.6 ? 'ok' : ratio > 0.34 ? 'mid' : 'low';
      this.pipEls.forEach((p, i) => {
        p.setAttribute('class', `pip ${i < player.hp ? cls : 'off'}`);
      });
    }
    if (this.radioEl) this.radioEl.setAttribute('x', String(8 + (Math.sin(time * 3) * 0.5 + 0.5) * 42));
  }

  // 0:なし 1:軽度 2:中度(ヒビ) 3:重度(ヒビ増加・煙)
  setDamage(stage) {
    this.crack.dataset.stage = String(stage);
  }
}

export function crackSVG() {
  // フロントガラスのヒビ（画面右上・左上に寄せ、中央の視界を妨げない）
  return `
  <svg viewBox="0 0 400 700" preserveAspectRatio="none">
    <g class="crack c1" stroke="rgba(235,245,255,0.75)" stroke-width="1.3" fill="none" stroke-linecap="round">
      <path d="M340,120 l-24,-18 m24,18 l-30,10 m30,-10 l-8,-34 m8,34 l20,-24 m-20,24 l28,8 m-28,-8 l6,30 m-6,-30 l-18,26"/>
      <path d="M316,102 l-14,-4 m14,4 l-6,-14 M310,130 l-14,8 m14,-8 l-4,12 M332,86 l-8,-12" stroke-width="0.9"/>
      <circle cx="340" cy="120" r="4" stroke-width="1"/>
    </g>
    <g class="crack c2" stroke="rgba(235,245,255,0.7)" stroke-width="1.2" fill="none" stroke-linecap="round">
      <path d="M62,190 l30,-22 m-30,22 l36,6 m-36,-6 l4,-40 m-4,40 l-28,-16 m28,16 l-20,26 m20,-26 l18,30"/>
      <path d="M92,168 l16,-14 m-16,14 l20,2 M98,196 l12,10 M80,216 l2,16 M34,174 l-10,-12" stroke-width="0.8"/>
      <path d="M340,120 l-60,40 l-40,10 M340,120 l-20,70 l10,40 M340,120 l50,-10" stroke-width="0.9"/>
      <circle cx="62" cy="190" r="5" stroke-width="1"/>
    </g>
  </svg>`;
}

export { NS };
