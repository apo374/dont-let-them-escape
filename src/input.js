// タッチ（フローティング仮想ジョイスティック）とキーボード操作
import { CONFIG } from './config.js';
import { clamp } from './utils.js';

export class Input {
  constructor(surface, joyEl, brakeEl) {
    this.surface = surface;
    this.joy = joyEl;
    this.base = joyEl.querySelector('.joy-base');
    this.knob = joyEl.querySelector('.joy-knob');
    this.enabled = false;
    this.steer = 0;     // -1(左) 〜 1(右)
    this.throttle = 0;  // -1(ブレーキ) 〜 1(加速)
    this.pointerId = null;
    this.origin = { x: 0, y: 0 };
    this.keys = new Set();
    this.touching = false;
    this.emergency = false;   // 急ブレーキ
    this.brakePointers = new Set();
    this.brakeEl = brakeEl;
    if (brakeEl) {
      const down = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!this.enabled) return;
        this.brakePointers.add(e.pointerId);
        try { brakeEl.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
        brakeEl.classList.add('on');
      };
      const up = (e) => {
        this.brakePointers.delete(e.pointerId);
        if (!this.brakePointers.size) brakeEl.classList.remove('on');
      };
      brakeEl.addEventListener('pointerdown', down, { passive: false });
      brakeEl.addEventListener('pointerup', up);
      brakeEl.addEventListener('pointercancel', up);
      brakeEl.addEventListener('lostpointercapture', up);
      brakeEl.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    this._down = (e) => this.onDown(e);
    this._move = (e) => this.onMove(e);
    this._up = (e) => this.onUp(e);
    this._kd = (e) => this.onKey(e, true);
    this._ku = (e) => this.onKey(e, false);
    surface.addEventListener('pointerdown', this._down, { passive: false });
    window.addEventListener('pointermove', this._move, { passive: false });
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
    window.addEventListener('keydown', this._kd);
    window.addEventListener('keyup', this._ku);
    window.addEventListener('blur', () => { this.keys.clear(); this.release(); });
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) { this.release(); this.keys.clear(); this.brakePointers.clear(); if (this.brakeEl) this.brakeEl.classList.remove('on'); }
  }

  radius() {
    return Math.min(window.innerWidth, window.innerHeight) * CONFIG.input.radiusRatio;
  }

  onDown(e) {
    if (!this.enabled || this.pointerId !== null) return;
    if (this.brakeEl && this.brakeEl.contains(e.target)) return;
    e.preventDefault();
    this.pointerId = e.pointerId;
    this.origin.x = e.clientX;
    this.origin.y = e.clientY;
    this.touching = true;
    const r = this.radius();
    this.base.style.width = this.base.style.height = `${r * 2}px`;
    this.joy.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.joy.classList.add('active');
    this.raw(0, 0);
  }

  onMove(e) {
    if (e.pointerId !== this.pointerId) return;
    e.preventDefault();
    const r = this.radius();
    let dx = e.clientX - this.origin.x;
    let dy = e.clientY - this.origin.y;
    const len = Math.hypot(dx, dy);
    if (len > r) { dx *= r / len; dy *= r / len; }
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    this.raw(dx / r, -dy / r);
  }

  onUp(e) {
    if (e.pointerId !== this.pointerId) return;
    this.release();
  }

  release() {
    this.pointerId = null;
    this.touching = false;
    this.touchSteer = 0;
    this.touchThrottle = 0;
    this.joy.classList.remove('active');
  }

  shape(v) {
    const dz = CONFIG.input.deadzone;
    const a = Math.abs(v);
    if (a < dz) return 0;
    const t = (a - dz) / (1 - dz);
    return Math.sign(v) * Math.pow(clamp(t, 0, 1), CONFIG.input.curve);
  }

  raw(x, y) {
    this.touchSteer = this.shape(x);
    this.touchThrottle = this.shape(y);
  }

  onKey(e, down) {
    const map = {
      KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
      KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'brake',
    };
    const k = map[e.code];
    if (!k) return;
    if (this.enabled) e.preventDefault();
    if (down) this.keys.add(k); else this.keys.delete(k);
  }

  update(dt) {
    let ks = 0, kt = 0;
    if (this.keys.has('left')) ks -= 1;
    if (this.keys.has('right')) ks += 1;
    if (this.keys.has('up')) kt += 1;
    if (this.keys.has('down')) kt -= 1;
    if (!this.enabled) { this.steer = 0; this.throttle = 0; this.emergency = false; return; }
    this.emergency = this.brakePointers.size > 0 || this.keys.has('brake');
    // キーボードは滑らかに立ち上げる
    this.kbSteer = this.kbSteer ?? 0;
    this.kbSteer += (ks - this.kbSteer) * Math.min(1, dt * 9);
    const s = (this.touchSteer || 0) + this.kbSteer;
    const t = (this.touchThrottle || 0) + kt;
    this.steer = clamp(s, -1, 1);
    this.throttle = this.emergency ? -1 : clamp(t, -1, 1);
  }
}
