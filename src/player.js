// プレイヤー車両（物理・カメラ）
import { CONFIG, KMH, laneCenter } from './config.js';
import { clamp, damp, lerp, approach } from './utils.js';

export class Player {
  constructor(camera) {
    this.camera = camera;
    camera.rotation.order = 'YXZ';
  }

  reset(spec) {
    this.spec = spec;
    this.s = 0;
    this.x = laneCenter(1) + 0.4;
    this.v = CONFIG.player.startSpeedKmh * KMH;
    this.vx = 0;
    this.accelNow = 0;
    this.width = spec.hitWidth;
    this.length = spec.length;
    this.hp = spec.maxHp;
    this.maxHp = spec.maxHp;
    this.invuln = 0;
    this.shake = 0;
    this.boostFx = 0;
    this.collisions = 0;
    this.nearMisses = 0;
    this.maxSpeed = this.v;
    this.steerVisual = 0;
    this.scraping = false;
    this.pitch = 0;
    this.roll = 0;
    this.yaw = 0;
    this.time = 0;
  }

  // 追跡中の操縦
  update(dt, input, world) {
    const sp = this.spec;
    const P = CONFIG.player;
    const top = sp.topSpeed;
    const steer = input.steer;
    const thr = input.throttle;
    let a = 0;
    if (thr > 0 && !input.emergency) {
      if (this.v < top) {
        const f = Math.max(0.12, 1 - Math.pow(this.v / top, 2.2));
        const rec = this.v < top * 0.6 ? sp.recoveryMul : 1;
        a = sp.accel * thr * f * rec;
      }
    } else if (input.emergency) {
      a = -sp.brake * CONFIG.player.emergencyBrakeMul;
    } else if (thr < 0) {
      a = -sp.brake * -thr;
    } else {
      a = -P.coastDrag;
    }
    a -= P.airDragCoef * this.v * this.v;
    if (this.v > top) a -= CONFIG.nearMiss.boostDecay;
    this.accelNow = damp(this.accelNow, a, 6, dt);
    this.v = Math.max(0, this.v + a * dt);

    // 左右移動（車線単位ではなく連続的）
    const ctrl = clamp(this.v / (P.minControlSpeedKmh * KMH), 0, 1);
    const targetVx = steer * sp.lateralSpeed * ctrl;
    this.vx = damp(this.vx, targetVx, sp.lateralResponse, dt);
    this.x += this.vx * dt;
    const bound = world.boundary(this.width);
    this.scraping = false;
    if (this.x > bound || this.x < -bound) {
      this.x = clamp(this.x, -bound, bound);
      this.vx = 0;
      if (this.v > 5) {
        this.v *= 1 - P.wallSlowPerSec * dt;
        this.scraping = Math.abs(steer) > 0.2;
      }
    }
    this.s += this.v * dt;
    this.steerVisual = damp(this.steerVisual, steer, 10, dt);
    this.maxSpeed = Math.max(this.maxSpeed, this.v);
    this.invuln = Math.max(0, this.invuln - dt);
  }

  // 確保後の自動運転：逃走車両の後方に停車
  autoDrive(dt, target) {
    const behind = 11 + (this.length + target.L) / 2;
    const desiredS = target.s - behind;
    const err = desiredS - this.s;
    const wantV = Math.max(0, target.v + err * 0.6);
    this.accelNow = damp(this.accelNow, (wantV - this.v) * 2, 4, dt);
    this.v = approach(this.v, wantV, (wantV > this.v ? 5 : 9) * dt);
    const tx = target.x + (this.spec.isBike ? 0.4 : 0.2);
    const prevX = this.x;
    this.x = damp(this.x, tx, 1.6, dt);
    this.vx = (this.x - prevX) / Math.max(dt, 1e-4);
    this.s += this.v * dt;
    this.steerVisual = damp(this.steerVisual, clamp((tx - this.x) * 0.5, -0.6, 0.6), 4, dt);
    return this.v < 0.1;
  }

  // 故障：惰性で停止
  coastToStop(dt, rate = 9) {
    this.v = Math.max(0, this.v - rate * dt);
    this.accelNow = damp(this.accelNow, -rate, 4, dt);
    this.vx = damp(this.vx, 0, 3, dt);
    this.x += this.vx * dt;
    this.s += this.v * dt;
    this.steerVisual = damp(this.steerVisual, 0, 3, dt);
    return this.v <= 0.05;
  }

  hit(shake = 1) {
    this.shake = Math.max(this.shake, CONFIG.collision.shake * shake);
  }

  updateCamera(dt, aspect) {
    this.time += dt;
    const sp = this.spec;
    const cam = this.camera;
    const Q = CONFIG.quality;
    // 縦画面でも横方向の視野を確保
    const hf = (Q.horizontalFov * Math.PI) / 180;
    let vf = (2 * Math.atan(Math.tan(hf / 2) / aspect) * 180) / Math.PI;
    vf = clamp(vf, Q.minVerticalFov, Q.maxVerticalFov);
    const speedRatio = clamp(this.v / sp.topSpeed, 0, 1.3);
    const fov = vf + speedRatio * 5 + this.boostFx * CONFIG.nearMiss.fovKick;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = damp(cam.fov, fov, 6, dt);
      cam.updateProjectionMatrix();
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const sh = this.shake * this.shake;
    const vib = speedRatio * 0.006;
    const jx = (Math.random() - 0.5) * (sh * 0.5 + vib);
    const jy = (Math.random() - 0.5) * (sh * 0.4 + vib);

    // 加減速による前後の傾き、ハンドル操作による揺れ
    this.pitch = damp(this.pitch, clamp(-this.accelNow * 0.0035, -0.035, 0.03), 5, dt);
    const headingYaw = this.v > 1 ? clamp(-this.vx / this.v, -0.12, 0.12) * 0.6 : 0;
    this.yaw = damp(this.yaw, headingYaw, 6, dt);
    const rollTarget = sp.isBike ? -this.steerVisual * 0.2 - this.vx * 0.012 : -this.vx * 0.004;
    this.roll = damp(this.roll, rollTarget, 5, dt);

    cam.position.set(this.x + sp.eyeOffsetX + jx, sp.eyeHeight + jy, -this.s + 0.4);
    cam.rotation.set(-0.045 + this.pitch + (Math.random() - 0.5) * sh * 0.05, this.yaw, this.roll + (Math.random() - 0.5) * sh * 0.06);
  }

  get speedKmh() { return this.v / KMH; }
  get hpRatio() { return this.hp / this.maxHp; }
}

export function lerpAngle(a, b, t) { return lerp(a, b, t); }
