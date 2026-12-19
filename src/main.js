// 逃がすな。 — ゲーム全体の管理
import * as THREE from 'three';
import { CONFIG, KMH } from './config.js';
import { clamp, vibrate } from './utils.js';
import { generateIncidents } from './incidents.js';
import { getVehicleSpec, renderVehiclePortraits } from './vehicles.js';
import { World, ENV_LABEL } from './world.js';
import { Traffic } from './traffic.js';
import { Target } from './target.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { processCollisions } from './collision.js';
import { AudioSystem } from './audio.js';
import { UI, RadioWave, $, renderRanking } from './ui.js';
import { addRecord } from './ranking.js';
import { Cockpit, crackSVG } from './cockpit.js';
import { Fx } from './fx.js';

const ARREST_LINE = '前の車、左側に寄せて止まってくださーい！';
const STEP = 1 / 60;

class Game {
  constructor() {
    this.app = $('app');
    this.canvas = $('game-canvas');
    this.ui = new UI();
    this.audio = new AudioSystem();
    this.state = 'title';
    this.paused = false;
    this.vehicleId = 'balance';
    this.portraits = {};
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, CONFIG.quality.maxPixelRatio);
    this.frameAcc = 0; this.frameCount = 0; this.adaptTimer = 0;

    this.initRenderer();
    this.world = new World(this.scene);
    this.traffic = new Traffic(this.scene);
    this.target = new Target(this.scene);
    this.player = new Player(this.camera);
    this.input = new Input($('touch-layer'), $('joystick'), $('btn-brake'));
    this.fx = new Fx($('fx-canvas'));
    $('cracks').innerHTML = crackSVG();
    this.cockpit = new Cockpit($('cockpit'), $('cracks'));
    this.wave = new RadioWave($('radio-wave'));

    this.bindUI();
    this.onResize();
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.onResize(), 200));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause(true);
    });
    window.addEventListener('pagehide', () => this.pause(true));
    // ブラウザのピンチ拡大・ダブルタップ拡大を防止
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());

    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));

    // 車両イラストを3Dモデルからレンダリング
    setTimeout(() => {
      try { this.portraits = renderVehiclePortraits(); } catch (e) { console.warn(e); }
      $('boot').classList.add('done');
    }, 30);
  }

  initRenderer() {
    const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 && (window.devicePixelRatio || 1) >= 2;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !lowEnd, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (lowEnd) this.pixelRatio = Math.min(this.pixelRatio, 1.5);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, 0.5, 0.1, CONFIG.quality.drawDistance);
  }

  onResize() {
    const w = this.app.clientWidth, h = this.app.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx.resize(w, h);
  }

  // ---------------------------------------------------------
  // UI のイベント
  // ---------------------------------------------------------
  bindUI() {
    const on = (id, fn) => $(id).addEventListener('click', (e) => { e.preventDefault(); this.audio.unlock(); fn(); });
    on('btn-start', () => { this.audio.click(); this.audio.startBgm(0); this.goIncident(); });
    on('btn-howto', () => { this.audio.click(); this.ui.openModal('modal-howto'); });
    on('btn-sound', () => { this.audio.click(); this.openSound(); });
    on('btn-ranking', () => { this.audio.click(); this.openRanking(this.incident?.difficulty || 'easy'); });
    on('btn-result-ranking', () => { this.audio.click(); this.openRanking(this.incident.difficulty, this.lastRecordId); });
    for (const t of document.querySelectorAll('.rank-tab')) {
      t.addEventListener('click', () => { this.audio.click(); renderRanking(t.dataset.diff, this.portraits, this.lastRecordId); });
    }
    on('btn-pause-sound', () => this.openSound());
    on('btn-incident-back', () => this.goTitle());
    on('btn-incident-reroll', () => { this.audio.radioStart(); setTimeout(() => this.audio.radioEnd(), 300); this.goIncident(); });
    on('btn-radio-skip', () => this.finishRadio());
    on('btn-garage-back', () => this.goIncident(false));
    on('btn-deploy', () => this.startChase());
    on('btn-retry', () => this.startChase());
    on('btn-retry-vehicle', () => this.goGarage());
    on('btn-other-case', () => this.goIncident());
    on('btn-to-title', () => this.goTitle());
    on('btn-pause', () => this.pause());
    on('btn-resume', () => this.resume());
    on('btn-quit', () => { this.ui.closeModal('overlay-pause'); this.paused = false; this.audio.resume(); this.endSession(); this.goTitle(); });
    for (const el of document.querySelectorAll('[data-close]')) {
      el.addEventListener('click', () => { this.audio.click(); el.closest('.overlay').classList.add('hidden'); });
    }
    for (const el of document.querySelectorAll('[data-sound]')) {
      el.addEventListener('change', () => {
        this.audio.unlock();
        this.audio.settings[el.dataset.sound] = el.checked;
        this.audio.saveSettings();
        if (el.dataset.sound === 'bgm' && el.checked && !this.audio.bgmPlaying) this.audio.startBgm(this.inGame() ? 1 : 0);
      });
    }
  }

  openRanking(diff, highlightId = null) {
    renderRanking(diff, this.portraits, highlightId);
    this.ui.openModal('modal-ranking');
  }

  openSound() {
    for (const el of document.querySelectorAll('[data-sound]')) el.checked = !!this.audio.settings[el.dataset.sound];
    this.ui.openModal('modal-sound');
  }

  inGame() { return ['chase', 'arrest', 'wreck', 'lost'].includes(this.state); }

  // ---------------------------------------------------------
  // 画面遷移
  // ---------------------------------------------------------
  goTitle() {
    this.cancelRadio();
    this.state = 'title';
    this.audio.stopBgm();
    this.ui.show('screen-title');
  }

  goIncident(reroll = true) {
    this.cancelRadio();
    if (reroll || !this.incidents) this.incidents = generateIncidents();
    this.state = 'incident';
    this.ui.renderIncidents(this.incidents, (inc) => { this.audio.select(); this.startRadio(inc); });
    this.ui.show('screen-incident');
    if (this.audio.ctx && !this.audio.bgmPlaying) this.audio.startBgm(0);
  }

  async startRadio(inc) {
    this.incident = inc;
    this.state = 'radio';
    const token = (this.radioToken = (this.radioToken || 0) + 1);
    this.ui.setRadio(inc);
    this.ui.show('screen-radio');
    this.wave.level = 0.1;
    this.wave.start();
    this.audio.duckBgm(true);
    this.audio.radioStart();
    await wait(650);
    for (let i = 0; i < inc.radioLines.length; i++) {
      if (token !== this.radioToken) return;
      this.ui.setRadioText(inc.radioLines[i]);
      this.wave.level = 1;
      await this.audio.speak(inc.radioSpeech?.[i] ?? inc.radioLines[i], { pitch: 0.92 });
      if (token !== this.radioToken) return;
      this.wave.level = 0.15;
      await wait(350);
    }
    if (token !== this.radioToken) return;
    this.finishRadio();
  }

  cancelRadio() {
    this.radioToken = (this.radioToken || 0) + 1;
    this.audio.stopSpeech();
    this.wave.stop();
    this.audio.duckBgm(false);
  }

  finishRadio() {
    if (this.state !== 'radio') return;
    this.cancelRadio();
    this.audio.radioEnd();
    this.goGarage();
  }

  goGarage() {
    this.cancelRadio();
    this.state = 'garage';
    const inc = this.incident;
    $('garage-case').textContent = `${CONFIG.difficulty[inc.difficulty].label}｜${inc.title}｜逃走車両：${inc.carDesc}`;
    if (!Object.keys(this.portraits).length) {
      try { this.portraits = renderVehiclePortraits(); } catch (e) { /* noop */ }
    }
    this.ui.renderGarage(CONFIG.vehicles, this.vehicleId, this.portraits, (id) => {
      this.vehicleId = id;
      this.audio.click();
      this.ui.selectVehicle(CONFIG.vehicles.find((v) => v.id === id), this.portraits);
    });
    this.ui.show('screen-garage');
    if (this.audio.ctx && !this.audio.bgmPlaying) this.audio.startBgm(0);
  }

  // ---------------------------------------------------------
  // 追跡
  // ---------------------------------------------------------
  startChase() {
    this.cancelRadio();
    const inc = this.incident;
    const spec = getVehicleSpec(this.vehicleId);
    this.spec = spec;
    this.player.reset(spec);
    this.world.reset(this.debugWorld || {});
    this.target.reset(inc, inc.difficulty, this.player);
    this.traffic.reset(inc.difficulty, this.player, this.target);
    this.cockpit.build(spec);
    this.fx.reset();
    this.ui.setupHud(inc);
    this.ui.hideScreens();
    this.ui.hud.root.classList.remove('hidden');
    document.body.classList.add('in-game', 'playing', 'siren');
    this.state = 'chase';
    this.time = 0;
    this.captureT = 0;
    this.captureTick = 0;
    this.warnBeep = 0;
    this.comboT = 0;
    this.combo = 0;
    this.endTimer = 0;
    this.damageStage = 0;
    this.input.setEnabled(true);
    this.audio.setChase(true);
    this.audio.stopBgm();
    this.audio.startBgm(1);
    this.audio.sortie();
    this.ui.banner('出動！ 追跡開始', 'info');
    this.ui.subtitle(`無線：${inc.shortRadio}`);
    this.subTimer = 3.2;
    this.last = performance.now();
    // 先にワールドを準備
    this.world.update(0, this.player.s, this.camera, 0);
    this.player.updateCamera(0, this.camera.aspect);
  }

  endSession() {
    this.input.setEnabled(false);
    this.audio.setChase(false);
    this.audio.stopSpeech();
    document.body.classList.remove('in-game', 'playing', 'siren');
    this.ui.hud.root.classList.add('hidden');
    this.ui.subtitle(null);
    this.cockpit.setDamage(0);
  }

  pause(auto = false) {
    if (!this.inGame() || this.paused) return;
    this.paused = true;
    this.input.setEnabled(false);
    this.audio.suspend();
    this.ui.openModal('overlay-pause');
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.ui.closeModal('overlay-pause');
    this.audio.resume();
    if (this.state === 'chase') this.input.setEnabled(true);
    this.last = performance.now();
  }

  stepChase(dt) {
    const p = this.player, t = this.target, tr = this.traffic;
    this.input.update(dt);
    p.update(dt, this.input, this.world);
    t.update(dt, tr, this.time);
    tr.update(dt, this.time, true);
    const ev = [];
    processCollisions(p, tr, t, this.time, ev, true);
    for (const e of ev) {
      if (e.type === 'hit') this.onHit(e);
      else if (e.type === 'nearMiss') this.onNearMiss(e);
      if (this.state !== 'chase') return;
    }
    this.time += dt;
    this.comboT = Math.max(0, this.comboT - dt);
    if (this.comboT <= 0) this.combo = 0;

    // 距離（車体同士の隙間）
    const ahead = t.s >= p.s;
    const gap = Math.max(0, Math.abs(t.s - p.s) - (p.length + t.L) / 2);
    this.gap = gap; this.ahead = ahead;

    // 確保判定：10m以内を連続3秒（追い越しは不可）
    if (ahead && gap <= CONFIG.capture.distance) {
      this.captureT += dt;
      this.captureTick -= dt;
      if (this.captureTick <= 0) { this.captureTick = 0.5; this.audio.captureTick(this.captureT / CONFIG.capture.holdTime); }
      if (this.captureT >= CONFIG.capture.holdTime) { this.startArrest(); return; }
    } else {
      this.captureT = 0;
      this.captureTick = 0;
    }

    // 見失い
    const distForLose = ahead ? gap : 0;
    if (distForLose >= CONFIG.lose.distance) { this.startLost(); return; }
    this.warn = distForLose >= CONFIG.lose.warnDistance;
    if (this.warn) {
      this.warnBeep -= dt;
      if (this.warnBeep <= 0) { this.warnBeep = 1.1; this.audio.warning(); }
    } else this.warnBeep = 0;
  }

  onHit(e) {
    const p = this.player;
    this.audio.crash(e.strong);
    vibrate(e.strong ? [60, 30, 40] : 50);
    const ratio = p.hp / p.maxHp;
    const stage = p.hp >= p.maxHp ? 0 : ratio > 0.6 ? 1 : ratio > 0.34 ? 2 : 3;
    this.damageStage = stage;
    this.cockpit.setDamage(stage);
    if (p.hp <= 0) {
      this.startWreck();
    } else {
      this.ui.banner(`衝突！ <small>耐久 残り${p.hp}</small>`, 'alert');
    }
  }

  onNearMiss() {
    const p = this.player;
    const NM = CONFIG.nearMiss;
    p.v = Math.min(p.v + NM.boostAmountKmh * KMH, Math.max(p.v, p.spec.topSpeed * NM.boostCapMul));
    p.boostFx = 1;
    p.nearMisses++;
    this.combo = this.comboT > 0 ? this.combo + 1 : 1;
    this.comboT = NM.comboWindow;
    this.ui.banner(`NEAR MISS!${this.combo > 1 ? `<small>×${this.combo} COMBO</small>` : ''}`, 'nearmiss');
    this.audio.nearMiss();
    vibrate(20);
  }

  startArrest() {
    this.state = 'arrest';
    this.input.setEnabled(false);
    document.body.classList.remove('playing');
    this.ui.hud.capture.classList.add('hidden');
    this.ui.hud.warning.classList.add('hidden');
    this.ui.hud.edge.classList.remove('on');
    this.ui.banner('確保！', 'info');
    this.ui.subtitle(`🔊 ${ARREST_LINE}`.replace('🔊 ', '【拡声器】'));
    this.audio.duckBgm(true);
    this.arrestSpeechDone = false;
    this.audio.speak(ARREST_LINE, { rate: 1.0, pitch: 1.12 }).then(() => { this.arrestSpeechDone = true; });
    this.arrestT = 0;
    this.stopHold = 0;
    this.traffic.clearLeftLaneNear(this.player.s);
  }

  stepArrest(dt) {
    const p = this.player, t = this.target;
    this.arrestT += dt;
    if (this.arrestT > 1.3 && t.mode !== 'stop') t.startStop();
    const tStopped = t.update(dt, this.traffic, this.time);
    this.traffic.update(dt, this.time, true);
    processCollisions(p, this.traffic, null, this.time, [], false);
    const pStopped = p.autoDrive(dt, t);
    if (t.mode === 'stop' && tStopped && pStopped) this.stopHold += dt;
    if ((this.stopHold > 1.0 && (this.arrestSpeechDone || this.arrestT > 14)) || this.arrestT > 20) {
      this.finish(true);
    }
  }

  startWreck() {
    this.state = 'wreck';
    this.input.setEnabled(false);
    document.body.classList.remove('playing');
    this.audio.breakdown();
    this.ui.banner(this.spec.isBike ? '転倒！ 車両故障' : '車両故障！', 'alert');
    this.ui.hud.capture.classList.add('hidden');
    this.endTimer = 0;
    this.damageStage = 3;
    this.cockpit.setDamage(3);
  }

  stepWreck(dt) {
    const p = this.player;
    const stopped = p.coastToStop(dt, this.spec.isBike ? 14 : 10);
    this.target.update(dt, this.traffic, this.time);
    this.traffic.update(dt, this.time, false);
    processCollisions(p, this.traffic, null, this.time, [], false);
    if (stopped) this.endTimer += dt;
    if (this.endTimer > 1.0) this.finish(false, '車両故障');
  }

  startLost() {
    this.state = 'lost';
    this.input.setEnabled(false);
    document.body.classList.remove('playing');
    this.ui.banner('逃走車両を見失った…', 'alert');
    this.endTimer = 0;
  }

  stepLost(dt) {
    this.player.coastToStop(dt, 4);
    this.target.update(dt, this.traffic, this.time);
    this.traffic.update(dt, this.time, false);
    processCollisions(this.player, this.traffic, null, this.time, [], false);
    this.endTimer += dt;
    if (this.endTimer > 2.0) this.finish(false, '逃走車両の見失い');
  }

  finish(win, reason = '') {
    const p = this.player;
    const result = {
      win, reason, incident: this.incident, vehicle: this.spec.name,
      time: this.time, maxSpeed: p.maxSpeed / KMH, nearMisses: p.nearMisses,
      collisions: p.collisions, hp: p.hp, maxHp: p.maxHp,
    };
    this.lastRecordId = null;
    if (win) {
      const rec = addRecord(this.incident.difficulty, { time: this.time, vehicleId: this.spec.id, vehicleName: this.spec.name });
      result.rank = rec.rank;
      if (rec.rank > 0) this.lastRecordId = rec.id;
    }
    this.endSession();
    this.state = 'result';
    this.audio.stopBgm();
    this.audio.duckBgm(false);
    if (win) { this.audio.clear(); vibrate([40, 40, 80]); } else this.audio.fail();
    this.ui.showResult(result);
  }

  // ---------------------------------------------------------
  // メインループ
  // ---------------------------------------------------------
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    if (!this.inGame() || this.paused) return;

    // 固定刻みで更新（フレームレートに依存しない）
    const n = Math.max(1, Math.ceil(dt / STEP - 0.01));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      if (this.state === 'chase') this.stepChase(h);
      else if (this.state === 'arrest') this.stepArrest(h);
      else if (this.state === 'wreck') this.stepWreck(h);
      else if (this.state === 'lost') this.stepLost(h);
      if (!this.inGame()) return;
    }
    this.render(dt);
    this.adaptQuality(dt);
  }

  render(dt) {
    const p = this.player;
    p.boostFx = Math.max(0, p.boostFx - dt / CONFIG.nearMiss.fxDuration);
    p.updateCamera(dt, this.camera.aspect);
    this.world.update(dt, p.s, this.camera, p.v);
    const hl = this.world.headlight;
    hl.position.copy(this.camera.position);
    hl.position.y -= 0.4;
    hl.target.position.set(p.x, 0, -p.s - 40);
    hl.intensity = this.world.night * 90;
    this.renderer.render(this.scene, this.camera);

    const st = this.state;
    this.cockpit.update(p, p.spec.topSpeed / KMH, this.time);
    this.fx.update(dt, {
      speedRatio: clamp(p.v / p.spec.topSpeed, 0, 1.3), boost: p.boostFx, rain: this.world.rainAmount,
      damageStage: this.damageStage, horizonY: 0.42, cockpitTop: 0.79,
    });
    if (st === 'chase' || st === 'arrest') {
      const gap = this.gap ?? 0;
      this.ui.updateHud({
        time: this.time, dist: gap, ahead: this.ahead !== false,
        warn: st === 'chase' && !!this.warn, capture: st === 'chase' ? this.captureT / CONFIG.capture.holdTime : 0,
        env: `${ENV_LABEL[this.world.envName] || ''}｜${this.world.label}`,
      });
    }
    if (this.subTimer > 0) {
      this.subTimer -= dt;
      if (this.subTimer <= 0 && this.state === 'chase') this.ui.subtitle(null);
    }
    this.audio.updateChase({
      speedRatio: p.v / p.spec.topSpeed, throttle: st === 'chase' ? this.input.throttle : (st === 'arrest' ? 0.2 : 0),
      siren: st === 'chase' || st === 'arrest', rain: this.world.rainAmount, tunnel: this.world.tunnel,
      scraping: p.scraping, bike: !!p.spec.isBike, broken: st === 'wreck', stopped: p.v < 0.5,
    });
  }

  // 端末性能に応じて解像度を調整
  adaptQuality(dt) {
    this.frameAcc += dt;
    this.frameCount++;
    this.adaptTimer += dt;
    if (this.adaptTimer < CONFIG.quality.adaptInterval) return;
    const avg = (this.frameAcc / this.frameCount) * 1000;
    this.frameAcc = 0; this.frameCount = 0; this.adaptTimer = 0;
    const Q = CONFIG.quality;
    const maxPR = Math.min(window.devicePixelRatio || 1, Q.maxPixelRatio);
    let pr = this.pixelRatio;
    if (avg > Q.slowFrameMs) pr = Math.max(Q.minPixelRatio, pr - 0.25);
    else if (avg < Q.fastFrameMs) pr = Math.min(maxPR, pr + 0.125);
    if (Math.abs(pr - this.pixelRatio) > 0.01) {
      this.pixelRatio = pr;
      this.onResize();
    }
  }
}

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

window.addEventListener('DOMContentLoaded', () => {
  try {
    window.__game = new Game();
  } catch (e) {
    console.error(e);
    const b = document.getElementById('boot');
    if (b) b.innerHTML = '<div style="padding:24px;text-align:center;line-height:1.7">このブラウザでは起動できませんでした。<br>WebGLに対応したブラウザでお試しください。</div>';
  }
});
