// 2D演出レイヤー：スピードライン・フロントガラスの雨粒とワイパー・煙
import { CONFIG } from './config.js';
import { rand, clamp } from './utils.js';

export class Fx {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.drops = [];
    this.lines = [];
    this.smoke = [];
    this.wiper = { phase: 0, active: false, angle: 0, prevAngle: 0, timer: 0 };
    this.scale = 0.6;
    this.resize();
  }

  resize(w = window.innerWidth, h = window.innerHeight) {
    this.w = Math.max(1, Math.floor(w * this.scale));
    this.h = Math.max(1, Math.floor(h * this.scale));
    this.canvas.width = this.w;
    this.canvas.height = this.h;
  }

  reset() {
    this.drops.length = 0;
    this.lines.length = 0;
    this.smoke.length = 0;
    this.wiper.active = false;
    this.wiper.timer = 0;
    this.g.clearRect(0, 0, this.w, this.h);
  }

  update(dt, st) {
    // st: { speedRatio, boost, rain, damageStage, horizonY, cockpitTop, running }
    const g = this.g;
    const W = this.w, H = this.h;
    g.clearRect(0, 0, W, H);
    const cx = W / 2;
    const cy = H * st.horizonY;
    const ctop = H * st.cockpitTop;

    // --- スピードライン ---
    const spawn = (st.boost > 0 ? 90 : 0) + Math.max(0, st.speedRatio - 0.75) * 40;
    let n = spawn * dt;
    while (n > 0) {
      if (Math.random() < n) {
        const a = rand(0, Math.PI * 2);
        this.lines.push({ a, r: rand(0.15, 0.4), life: 1, speed: rand(1.6, 2.6), boost: st.boost > 0 });
      }
      n -= 1;
    }
    const maxR = Math.hypot(W, H) * 0.6;
    g.lineCap = 'round';
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const L = this.lines[i];
      L.r += L.speed * dt;
      L.life -= dt * 2.2;
      if (L.life <= 0 || L.r > 1.3) { this.lines.splice(i, 1); continue; }
      const r0 = L.r * maxR, r1 = (L.r + 0.18) * maxR;
      const ca = Math.cos(L.a), sa = Math.sin(L.a);
      g.strokeStyle = L.boost ? `rgba(255,214,64,${0.55 * L.life})` : `rgba(255,255,255,${0.28 * L.life})`;
      g.lineWidth = L.boost ? 2.4 : 1.4;
      g.beginPath();
      g.moveTo(cx + ca * r0, cy + sa * r0 * 0.75);
      g.lineTo(cx + ca * r1, cy + sa * r1 * 0.75);
      g.stroke();
    }

    // --- 雨粒 ---
    const rate = st.rain * CONFIG.world.rainDropRate * (0.5 + st.speedRatio);
    let k = rate * dt;
    while (k > 0) {
      if (Math.random() < k && this.drops.length < 160) {
        this.drops.push({ x: rand(0, W), y: rand(0, ctop), r: rand(1.2, 3.6) * (W / 400), vy: rand(2, 10), life: rand(3, 7) });
      }
      k -= 1;
    }
    // ワイパー（自動）
    const w = this.wiper;
    w.prevAngle = w.angle;
    if (st.rain > 0.1) {
      w.timer -= dt;
      if (!w.active && w.timer <= 0) { w.active = true; w.phase = 0; }
    }
    if (w.active) {
      w.phase += dt / 0.9;
      const p = w.phase < 0.5 ? w.phase * 2 : 2 - w.phase * 2;
      w.angle = Math.sin(p * Math.PI / 2) * 2.2;
      if (w.phase >= 1) { w.active = false; w.angle = 0; w.timer = clamp(2.6 - st.rain * 1.6, 0.4, 3); }
    }
    const pivots = [[W * 0.2, ctop + H * 0.01], [W * 0.62, ctop + H * 0.01]];
    const bladeLen = W * 0.48;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life -= dt;
      d.y += d.vy * dt * (0.3 + st.speedRatio * 0.4);
      d.x += (d.x - cx) * dt * 0.05 * st.speedRatio;
      let wiped = false;
      if (w.active) {
        for (const [px, py] of pivots) {
          const dx = d.x - px, dy = py - d.y;
          const dist = Math.hypot(dx, dy);
          if (dist > bladeLen) continue;
          const ang = Math.atan2(dy, dx); // 0=右 π/2=上
          const a0 = Math.min(w.prevAngle, w.angle) * 0.82 + 0.05, a1 = Math.max(w.prevAngle, w.angle) * 0.82 + 0.08;
          if (ang >= a0 - 0.06 && ang <= a1 + 0.06) wiped = true;
        }
      }
      if (wiped || d.life <= 0 || d.y > ctop) { this.drops.splice(i, 1); continue; }
      g.fillStyle = 'rgba(200,220,240,0.22)';
      g.beginPath();
      g.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.beginPath();
      g.arc(d.x - d.r * 0.3, d.y - d.r * 0.35, d.r * 0.35, 0, Math.PI * 2);
      g.fill();
    }
    if (w.active || w.angle > 0) {
      g.strokeStyle = 'rgba(8,9,12,0.92)';
      g.lineWidth = Math.max(2, W * 0.012);
      for (const [px, py] of pivots) {
        const a = w.angle * 0.82 + 0.06;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a) * bladeLen, py - Math.sin(a) * bladeLen);
        g.stroke();
      }
    }

    // --- 煙（重度の損傷）---
    if (st.damageStage >= 3 && Math.random() < dt * 14) {
      this.smoke.push({ x: cx + rand(-W * 0.18, W * 0.18), y: ctop + 4, r: rand(6, 14) * (W / 400), life: 1, vx: rand(-8, 8), vy: rand(-40, -20) });
    }
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.life -= dt * 0.9;
      if (s.life <= 0) { this.smoke.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.r += dt * 20;
      // 視界を妨げないよう、下部に限定
      if (s.y < ctop - H * 0.18) { s.life -= dt * 3; }
      g.fillStyle = `rgba(70,72,78,${0.32 * s.life})`;
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      g.fill();
    }
  }
}
