// 逃走車両の挙動
import * as THREE from 'three';
import { CONFIG, KMH, laneCenter } from './config.js';
import { rand, clamp, approach } from './utils.js';
import { createVehicleMesh, recolorVehicle, SharedMats } from './vehicles.js';

const LANES = CONFIG.world.laneCount;

function markerTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath();
  g.moveTo(14, 22); g.lineTo(114, 22); g.lineTo(64, 108); g.closePath();
  g.lineJoin = 'round';
  g.lineWidth = 14;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.fillStyle = '#ff2433';
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Target {
  constructor(scene) {
    this.scene = scene;
    this.meshes = {};
    this.mesh = null;
    const mat = new THREE.SpriteMaterial({ map: markerTexture(), depthTest: false, depthWrite: false, fog: false, transparent: true, sizeAttenuation: false });
    this.marker = new THREE.Sprite(mat);
    this.marker.renderOrder = 999;
    this.marker.scale.set(0.055, 0.055, 1);
    scene.add(this.marker);
    this.marker.visible = false;
  }

  getMesh(model) {
    if (!this.meshes[model]) {
      const m = createVehicleMesh(model, 0xffffff);
      m.visible = false;
      this.scene.add(m);
      this.meshes[model] = m;
    }
    return this.meshes[model];
  }

  reset(incident, diffKey, player) {
    this.diff = CONFIG.difficulty[diffKey];
    this.player = player;
    for (const m of Object.values(this.meshes)) m.visible = false;
    this.mesh = this.getMesh(incident.body.model);
    recolorVehicle(this.mesh, incident.color.hex);
    this.mesh.visible = true;
    this.marker.visible = true;
    const d = this.mesh.userData.dims;
    this.L = d.L; this.W = d.W; this.H = d.H;
    this.lane = 1 + Math.floor(Math.random() * (LANES - 2));
    this.x = this.targetX = laneCenter(this.lane);
    this.s = player.s + this.diff.startGap;
    this.baseV = this.diff.targetSpeedKmh * KMH;
    this.v = this.baseV * 0.9;
    this.phaseMul = 1;
    this.phaseTimer = rand(...this.diff.targetPhaseTime);
    this.laneTimer = rand(...this.diff.targetLaneChangeInterval);
    this.evadeCooldown = 2;
    this.mode = 'flee';
    this.brake = false;
    this.sync(0);
  }

  // 指定車線の前方の空き距離
  freeAhead(traffic, x, from, horizon) {
    let free = horizon;
    for (const c of traffic.activeCars) {
      if (!c.active) continue;
      if (Math.abs(c.x - x) < (c.W + this.W) / 2 + 0.5 || Math.abs(c.targetX - x) < (c.W + this.W) / 2 + 0.3) {
        const gap = c.s - from - (c.L + this.L) / 2;
        if (gap > -((c.L + this.L) / 2 + 3) && gap < free) free = gap;
      }
    }
    return free;
  }

  leader(traffic) {
    let best = null;
    for (const c of traffic.activeCars) {
      if (!c.active || c.s <= this.s) continue;
      if (Math.abs(c.x - this.x) < (c.W + this.W) / 2 + 0.3 || Math.abs(c.x - this.targetX) < (c.W + this.W) / 2 + 0.3) {
        const gap = c.s - this.s - (c.L + this.L) / 2;
        if (!best || gap < best.gap) best = { gap, v: c.v };
      }
    }
    return best;
  }

  update(dt, traffic, time) {
    if (this.mode === 'stop') return this.updateStop(dt, time);
    const d = this.diff;
    const a = CONFIG.targetAssist;
    const p = this.player;
    const prevV = this.v;

    // 速度の変化（巡航 / 急加速 / 減速）
    this.phaseTimer -= dt;
    if (this.phaseTimer <= 0) {
      this.phaseTimer = rand(...d.targetPhaseTime);
      const r = Math.random();
      this.phaseMul = r < 0.45 ? 1 : r < 0.75 ? 1 + d.targetVariation : 1 - d.targetVariation * 0.85;
    }
    let want = this.baseV * this.phaseMul;
    const dist = this.s - p.s;
    if (dist > a.veryFarDistance) want *= a.veryFarMul;
    else if (dist > a.farDistance) want *= a.farMul;

    // 一般車両を避ける
    const look = 28 + this.v * 1.25;
    const lead = this.leader(traffic);
    if (lead && lead.gap < look && Math.abs(this.x - this.targetX) < 0.3) {
      const cur = this.freeAhead(traffic, this.x, this.s, look * 2);
      let bestLane = -1, bestFree = cur + 8;
      for (const dl of Math.random() < 0.5 ? [-1, 1] : [1, -1]) {
        const nl = this.lane + dl;
        if (nl < 0 || nl >= LANES) continue;
        const nx = laneCenter(nl);
        if (!this.sideClear(traffic, nx)) continue;
        const f = this.freeAhead(traffic, nx, this.s, look * 2);
        if (f > bestFree) { bestFree = f; bestLane = nl; }
      }
      if (bestLane >= 0) this.changeLane(bestLane);
    }
    if (lead) {
      const safe = 5 + this.v * 0.55;
      if (lead.gap < safe) want = Math.min(want, lead.v * clamp(lead.gap / safe, 0.5, 1));
      if (lead.gap < 1) this.v = Math.min(this.v, lead.v);
    }

    // ランダムな車線変更
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTimer = rand(...d.targetLaneChangeInterval);
      const nl = this.lane + (Math.random() < 0.5 ? -1 : 1);
      if (nl >= 0 && nl < LANES && this.sideClear(traffic, laneCenter(nl))) this.changeLane(nl);
    }
    // 接近されたら振り切ろうとする
    this.evadeCooldown -= dt;
    if (dist < 30 && dist > 0 && this.evadeCooldown <= 0) {
      this.evadeCooldown = 2.5;
      if (Math.random() < d.targetEvadeChance) {
        const nl = this.lane + (p.x < this.x ? 1 : -1);
        if (nl >= 0 && nl < LANES && this.sideClear(traffic, laneCenter(nl))) this.changeLane(nl);
        this.phaseMul = Math.max(this.phaseMul, 1 + d.targetVariation * 0.6);
      }
    }

    want = Math.max(want, 8);
    this.v = this.v < want ? approach(this.v, want, a.accel * dt) : approach(this.v, want, a.decel * dt);
    this.brake = prevV - this.v > 1.5 * dt;
    this.x = approach(this.x, this.targetX, d.targetLateralSpeed * dt);
    this.s += this.v * dt;
    this.sync(time);
  }

  sideClear(traffic, x) {
    for (const c of traffic.activeCars) {
      if (!c.active) continue;
      if (Math.abs(c.x - x) < 2.6 && c.s > this.s - 9 - c.L / 2 && c.s < this.s + 9 + c.L / 2) return false;
    }
    return true;
  }

  changeLane(nl) {
    this.lane = nl;
    this.targetX = laneCenter(nl);
  }

  // 確保後：減速して左側に寄せて停車
  startStop() {
    this.mode = 'stop';
    this.stopX = laneCenter(0) - 0.9;
  }

  updateStop(dt, time) {
    const prevV = this.v;
    const lat = Math.abs(this.x - this.stopX);
    // 左に寄るまでは緩やかに、寄ったらしっかり減速
    const dec = lat > 0.5 ? 4.2 : 8.0;
    this.v = Math.max(0, this.v - dec * dt);
    this.x = approach(this.x, this.stopX, 2.6 * dt);
    this.brake = this.v > 0 && prevV > this.v;
    this.s += this.v * dt;
    this.sync(time);
    return this.v <= 0.05;
  }

  sync(time) {
    const m = this.mesh;
    m.position.set(this.x, 0, -this.s);
    m.rotation.y = clamp((this.targetX - this.x) * -0.06, -0.14, 0.14);
    m.userData.lights.material = this.brake ? SharedMats.lightsBrake : SharedMats.lights;
    const ud = m.userData;
    if (this.mode === 'stop') {
      const on = Math.floor(time * 2.6) % 2 === 0;
      ud.blinkL.visible = on; // ハザード
      ud.blinkR.visible = on;
    } else {
      ud.blinkL.visible = ud.blinkR.visible = false;
    }
    this.marker.position.set(this.x, this.H + 1.3 + Math.sin(time * 4) * 0.18, -this.s);
  }

  hide() {
    if (this.mesh) this.mesh.visible = false;
    this.marker.visible = false;
  }
}
