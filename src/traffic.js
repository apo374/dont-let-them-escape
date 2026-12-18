// 一般車両の生成・挙動（オブジェクトプール）
import { CONFIG, KMH, laneCenter } from './config.js';
import { rand, pick, clamp, approach, weightedPick, shuffle } from './utils.js';
import { createVehicleMesh, recolorVehicle, TRAFFIC_COLORS, BUS_COLORS, SharedMats } from './vehicles.js';

const LANES = CONFIG.world.laneCount;

export class Traffic {
  constructor(scene) {
    this.scene = scene;
    this.cars = [];
    const T = CONFIG.traffic.types;
    const weights = Object.entries(T).map(([k, v]) => [k, v.weight]);
    for (let i = 0; i < CONFIG.traffic.poolSize; i++) {
      const type = weightedPick(weights);
      const mesh = createVehicleMesh(type, 0xffffff);
      mesh.visible = false;
      scene.add(mesh);
      this.cars.push({
        id: i, type, mesh, active: false,
        L: T[type].length, W: T[type].width,
        x: 0, s: 0, v: 0, desiredV: 0, baseV: 0,
        lane: 0, targetX: 0,
      });
    }
  }

  reset(diffKey, player, target) {
    this.diff = CONFIG.difficulty[diffKey];
    this.player = player;
    this.target = target;
    for (const c of this.cars) {
      c.active = false;
      c.mesh.visible = false;
    }
    const pool = shuffle([...this.cars]);
    this.activeCars = pool.slice(0, Math.min(this.diff.trafficCount, pool.length));
    // 初期配置：プレイヤーの前方に分散
    let tries = 0;
    for (const c of this.activeCars) {
      let placed = false;
      while (!placed && tries < 2000) {
        tries++;
        const s = player.s + rand(-30, 470);
        const lane = Math.floor(Math.random() * LANES);
        // プレイヤーの近くと出発直後の進路は空けておく
        if (s > player.s - 15 && s < player.s + 70 && Math.abs(laneCenter(lane) - player.x) < 3.2) continue;
        if (s > player.s - 12 && s < player.s + 12) continue;
        if (this.canPlace(c, lane, s)) {
          this.spawn(c, lane, s);
          placed = true;
        }
      }
    }
  }

  canPlace(car, lane, s, gap = this.diff.minSpawnGap) {
    const x = laneCenter(lane);
    let occupiedLanes = 0;
    const laneHit = new Array(LANES).fill(false);
    for (const o of this.activeCars) {
      if (!o.active || o === car) continue;
      const need = gap + (o.L + car.L) / 2;
      if (Math.abs(o.x - x) < 2.6 && Math.abs(o.s - s) < need) return false;
      if (Math.abs(o.s - s) < 14 + (o.L + car.L) / 2) {
        const li = Math.round((o.x - laneCenter(0)) / CONFIG.world.laneWidth);
        if (li >= 0 && li < LANES && !laneHit[li]) { laneHit[li] = true; occupiedLanes++; }
      }
    }
    // 少なくとも2車線は空ける（回避不能な壁を作らない）
    if (occupiedLanes >= LANES - 2) return false;
    const t = this.target;
    if (t && Math.abs(t.x - x) < 2.6 && Math.abs(t.s - s) < 20) return false;
    return true;
  }

  spawn(c, lane, s) {
    const T = CONFIG.traffic.types[c.type];
    c.active = true;
    c.mesh.visible = true;
    c.lane = lane;
    c.x = c.targetX = laneCenter(lane);
    c.s = s;
    c.baseV = rand(...this.diff.trafficSpeedKmh) * KMH * T.speedMul;
    // 左車線ほど遅め（日本の走行習慣）
    c.baseV *= 1 - (LANES - 1 - lane) * 0.035;
    c.desiredV = c.baseV;
    c.v = c.baseV;
    c.laneTimer = rand(...this.diff.laneChangeInterval);
    c.speedTimer = rand(...this.diff.speedChangeInterval);
    c.changing = 0;     // ウインカー点灯中の残り時間
    c.changeDir = 0;
    c.yieldType = Math.random() < this.diff.yieldChance ? pick(['left', 'slow', 'change']) : 'none';
    c.yielded = false;
    c.yieldSlowTimer = 0;
    c.nearMissed = false;
    c.lastHit = -99;
    c.spreadTimer = 0;
    c.spreadMul = 1;
    c.prevRel = this.player.s - s;
    c.brake = false;
    recolorVehicle(c.mesh, c.type === 'bus' ? pick(BUS_COLORS) : pick(TRAFFIC_COLORS));
    this.syncMesh(c, 0);
  }

  respawnAhead(c) {
    const p = this.player;
    for (let i = 0; i < 25; i++) {
      const s = p.s + rand(...CONFIG.traffic.spawnAhead);
      const lane = Math.floor(Math.random() * LANES);
      if (this.canPlace(c, lane, s)) { this.spawn(c, lane, s); return; }
    }
    c.active = false;
    c.mesh.visible = false;
    c.retry = 0.5;
  }

  respawnBehind(c) {
    const p = this.player;
    for (let i = 0; i < 12; i++) {
      const lane = Math.floor(Math.random() * LANES);
      if (Math.abs(laneCenter(lane) - p.x) < 3.5) continue;
      const s = p.s - rand(45, 60);
      if (this.canPlace(c, lane, s)) {
        this.spawn(c, lane, s);
        c.baseV = c.desiredV = c.v = Math.max(c.v, p.v + rand(3, 8));
        return;
      }
    }
    this.respawnAhead(c);
  }

  // 指定車線の [s-back, s+front] が空いているか
  laneClear(self, x, s, back, front) {
    const p = this.player;
    for (const o of this.activeCars) {
      if (o === self || !o.active) continue;
      const ox = o.changing > 0 || Math.abs(o.targetX - o.x) > 0.1 ? o.targetX : o.x;
      if ((Math.abs(o.x - x) < 2.4 || Math.abs(ox - x) < 2.4) && o.s > s - back - o.L && o.s < s + front + o.L) return false;
    }
    const t = this.target;
    if (t && Math.abs(t.x - x) < 2.6 && t.s > s - back - 6 && t.s < s + front + 6) return false;
    // プレイヤーが後方から迫っている場合は車線変更しない（理不尽な割り込み防止）
    const rel = p.v - self.v;
    if (Math.abs(p.x - x) < 2.8 && p.s < s + 8 && p.s > s - back - 15 - Math.max(0, rel) * 2.2) return false;
    return true;
  }

  // 前方の車両（プレイヤー・逃走車両も含む）
  leaderOf(c) {
    let best = null, bestGap = Infinity;
    const check = (o, ox, ow, ol, ov) => {
      if (o === c) return;
      const dx = Math.abs(ox - c.x);
      const dxt = Math.abs(ox - c.targetX);
      const lim = (ow + c.W) / 2 + 0.35;
      if ((dx < lim || dxt < lim) && o.s > c.s) {
        const gap = o.s - c.s - (ol + c.L) / 2;
        if (gap < bestGap) { bestGap = gap; best = { v: ov, gap }; }
      }
    };
    for (const o of this.activeCars) if (o.active) check(o, o.x, o.W, o.L, o.v);
    const p = this.player;
    check(p, p.x, p.width, p.length, p.v);
    const t = this.target;
    if (t) check(t, t.x, t.W, t.L, t.v);
    return best;
  }

  update(dt, time, sirenOn) {
    const p = this.player;
    const cfg = CONFIG.traffic;
    this.wallTimer = (this.wallTimer || 0) - dt;
    if (this.wallTimer <= 0) { this.wallTimer = 0.25; this.breakWalls(); }
    for (const c of this.activeCars) {
      if (!c.active) {
        c.retry -= dt;
        if (c.retry <= 0) this.respawnAhead(c);
        continue;
      }
      const prevV = c.v;
      // 速度の気まぐれな変化
      c.speedTimer -= dt;
      if (c.speedTimer <= 0) {
        c.speedTimer = rand(...this.diff.speedChangeInterval);
        const vv = this.diff.speedVariation;
        c.desiredV = c.baseV * rand(1 - vv, 1 + vv);
      }
      let want = c.desiredV;
      if (c.spreadTimer > 0) { c.spreadTimer -= dt; want *= c.spreadMul; }
      if (c.yieldSlowTimer > 0) { c.yieldSlowTimer -= dt; want *= cfg.yieldSlowMul; }

      // パトカーへの反応
      const rel = c.s - p.s;
      if (sirenOn && !c.yielded && rel > 4 && rel < cfg.yieldDetectDistance && Math.abs(c.x - p.x) < 2.6) {
        c.yielded = true;
        this.react(c);
      }

      // 前方車両との車間
      const lead = this.leaderOf(c);
      if (lead) {
        const safe = cfg.followMinGap + c.v * cfg.followTimeGap;
        if (lead.gap < safe) {
          const f = clamp(lead.gap / safe, 0, 1);
          want = Math.min(want, lead.v * (0.6 + 0.4 * f) - (1 - f) * 2);
          // 遅い車に詰まったら追い越しを検討
          if (c.changing <= 0 && c.laneTimer > 1.5 && Math.random() < dt * 0.6) c.laneTimer = 0.5;
        }
        if (lead.gap < 1.5) c.v = Math.min(c.v, lead.v);
      }
      want = Math.max(0, want);
      c.v = c.v < want ? approach(c.v, want, cfg.accel * dt) : approach(c.v, want, cfg.decel * dt);
      c.brake = prevV - c.v > 1.4 * dt;

      // 車線変更
      if (c.changing > 0) {
        c.changing -= dt;
        if (c.changing <= 0) {
          const nx = laneCenter(c.lane + c.changeDir);
          if (this.laneClear(c, nx, c.s, 9, 12)) {
            c.lane += c.changeDir;
            c.targetX = nx;
          } else {
            c.changeDir = 0; // 断念
          }
        }
      } else {
        c.laneTimer -= dt;
        if (c.laneTimer <= 0) {
          c.laneTimer = rand(...this.diff.laneChangeInterval);
          this.tryLaneChange(c, Math.random() < 0.5 ? -1 : 1);
        }
      }
      const latSpeed = cfg.laneChangeSpeed * (0.8 + this.diff.speedVariation * 2);
      c.x = approach(c.x, c.targetX, latSpeed * dt);
      if (c.changing <= 0 && Math.abs(c.x - c.targetX) < 0.02) c.changeDir = 0;

      c.s += c.v * dt;

      // リサイクル
      if (c.s < p.s - cfg.despawnBehind) this.respawnAhead(c);
      else if (c.s > p.s + cfg.despawnAhead) {
        if (p.v < c.v - 1) this.respawnBehind(c); else this.respawnAhead(c);
      }
      if (c.active) this.syncMesh(c, time);
    }
  }

  tryLaneChange(c, dir) {
    const nl = c.lane + dir;
    if (nl < 0 || nl >= LANES) return false;
    const nx = laneCenter(nl);
    if (!this.laneClear(c, nx, c.s, 12, 16)) return false;
    if (this.wouldWall(c, nl)) return false;
    c.changing = CONFIG.traffic.blinkLead;
    c.changeDir = dir;
    return true;
  }

  // 車線変更すると前方の車線がすべてふさがるか
  wouldWall(c, newLane) {
    const T = CONFIG.traffic;
    const rel = c.s - this.player.s;
    if (rel < -20 || rel > T.wallCheckAhead[1] + 40) return false;
    const lanes = new Set([newLane]);
    for (const o of this.activeCars) {
      if (!o.active || o === c) continue;
      if (Math.abs(o.s - c.s) < T.wallWindow + (o.L + c.L) / 2) lanes.add(o.lane);
    }
    return lanes.size >= T.wallLanes;
  }

  // 横並びの車群を検出し、速度差をつけてばらす
  breakWalls() {
    const T = CONFIG.traffic;
    const p = this.player;
    const near = this.activeCars.filter((c) => c.active && c.s - p.s > T.wallCheckAhead[0] && c.s - p.s < T.wallCheckAhead[1]);
    for (const c of near) {
      const group = near.filter((o) => Math.abs(o.s - c.s) < T.wallWindow + (o.L + c.L) / 2);
      const lanes = new Set(group.map((o) => o.lane));
      if (lanes.size < T.wallLanes) continue;
      group.sort((a, b) => b.s - a.s);
      // 先頭側は加速、後ろ側は減速して間を空ける。最も遅い車は左へ寄せる
      group.forEach((o, i) => {
        const k = group.length === 1 ? 0 : i / (group.length - 1);
        o.spreadMul = 1 + T.wallSpread * (1 - 2 * k);
        o.spreadTimer = 3.5;
      });
    }
  }

  react(c) {
    switch (c.yieldType) {
      case 'left':
        // 左側へ寄る：左車線があれば移動、最左車線なら路肩寄りへ
        if (c.lane > 0) {
          this.tryLaneChange(c, -1);
        } else {
          c.targetX = laneCenter(0) - 0.75;
          c.changeDir = -1;
        }
        c.yieldSlowTimer = 3;
        break;
      case 'slow':
        c.yieldSlowTimer = 4.5;
        break;
      case 'change': {
        const d = Math.random() < 0.6 ? -1 : 1;
        if (!this.tryLaneChange(c, d)) this.tryLaneChange(c, -d);
        break;
      }
      default:
        break;
    }
  }

  syncMesh(c, time) {
    const m = c.mesh;
    m.position.set(c.x, 0, -c.s);
    // 車線変更中の向き
    const yaw = clamp((c.targetX - c.x) * -0.05, -0.12, 0.12);
    m.rotation.y = yaw;
    const ud = m.userData;
    const blinkOn = c.changeDir !== 0 && Math.floor(time * 2.6) % 2 === 0;
    ud.blinkL.visible = blinkOn && c.changeDir < 0;
    ud.blinkR.visible = blinkOn && c.changeDir > 0;
    ud.lights.material = c.brake ? SharedMats.lightsBrake : SharedMats.lights;
  }

  // 衝突時に一般車両を押す
  bump(c, dv, dx) {
    c.v = Math.max(0, c.v + dv);
    c.x += dx;
    c.targetX += dx * 0.3;
  }

  // 停車演出：左車線付近の車両をどかす
  clearLeftLaneNear(s) {
    for (const c of this.activeCars) {
      if (!c.active) continue;
      if (c.lane === 0 && c.s > s - 40 && c.s < s + 160) {
        c.lane = 1;
        c.targetX = laneCenter(1);
        c.changeDir = 1;
      }
    }
  }
}
