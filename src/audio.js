// BGM・効果音・音声（すべてWeb Audio APIでプログラム生成／音声はSpeech Synthesis API）
import { CONFIG } from './config.js';
import { clamp } from './utils.js';

const STORE_KEY = 'nigasuna.sound.v1';

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.settings = { bgm: true, sfx: true, voice: true };
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s) Object.assign(this.settings, s);
    } catch (e) { /* noop */ }
    this.chase = false;
    this.bgmPlaying = false;
    this.voice = null;
    this.speechOK = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
    if (this.speechOK) {
      const load = () => { this.jaVoice = this.pickVoice(); };
      load();
      try { speechSynthesis.addEventListener('voiceschanged', load); } catch (e) { speechSynthesis.onvoiceschanged = load; }
    }
  }

  pickVoice() {
    const vs = speechSynthesis.getVoices() || [];
    const ja = vs.filter((v) => /^ja/i.test(v.lang));
    return ja.find((v) => /Kyoko|Otoya|Google|O-ren|Hattori/i.test(v.name)) || ja[0] || null;
  }

  saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.settings)); } catch (e) { /* noop */ }
    this.applySettings();
  }

  applySettings() {
    if (!this.ctx) return;
    const A = CONFIG.audio;
    const t = this.ctx.currentTime;
    this.bgmGain.gain.setTargetAtTime(this.settings.bgm ? A.bgm : 0, t, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfx ? A.sfx : 0, t, 0.05);
    this.voiceGain.gain.setTargetAtTime(this.settings.voice ? A.voice * 0.5 : 0, t, 0.05);
    if (!this.settings.voice) this.stopSpeech();
  }

  // ユーザー操作時に呼ぶ（自動再生制限対策）
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.build();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    // iOSでは最初の発話をユーザー操作内で行う必要がある
    if (this.speechOK && !this.speechUnlocked) {
      try {
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        u.lang = 'ja-JP';
        speechSynthesis.speak(u);
        this.speechUnlocked = true;
      } catch (e) { /* noop */ }
    }
  }

  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); try { if (this.speechOK) speechSynthesis.pause(); } catch (e) { /* noop */ } }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); try { if (this.speechOK) speechSynthesis.resume(); } catch (e) { /* noop */ } }

  build() {
    const ctx = this.ctx;
    const A = CONFIG.audio;
    this.master = ctx.createGain();
    this.master.gain.value = A.master;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    this.bgmGain = ctx.createGain();
    this.duck = ctx.createGain();
    this.bgmGain.connect(this.duck).connect(this.master);
    this.sfxGain = ctx.createGain();
    this.sfxGain.connect(this.master);
    this.voiceGain = ctx.createGain();
    this.voiceGain.connect(this.master);

    // トンネルの反響
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.4, 2.6);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.06;
    this.reverb.connect(this.wet).connect(this.sfxGain);
    this.bus = ctx.createGain(); // 車両系サウンドの共通バス
    this.bus.connect(this.sfxGain);
    this.bus.connect(this.reverb);

    // ノイズ
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // --- エンジン ---
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 600;
    this.engFilter.Q.value = 2.5;
    this.eng1 = ctx.createOscillator();
    this.eng1.type = 'sawtooth';
    this.eng2 = ctx.createOscillator();
    this.eng2.type = 'square';
    const e2g = ctx.createGain();
    e2g.gain.value = 0.4;
    this.eng1.connect(this.engFilter);
    this.eng2.connect(e2g).connect(this.engFilter);
    this.engFilter.connect(this.engGain).connect(this.bus);
    this.eng1.start(); this.eng2.start();

    // --- サイレン（車内なので少しこもらせる）---
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    const sf = ctx.createBiquadFilter();
    sf.type = 'lowpass';
    sf.frequency.value = 2400;
    this.siren1 = ctx.createOscillator();
    this.siren1.type = 'sawtooth';
    this.siren2 = ctx.createOscillator();
    this.siren2.type = 'square';
    const s2g = ctx.createGain();
    s2g.gain.value = 0.35;
    this.siren1.connect(sf);
    this.siren2.connect(s2g).connect(sf);
    sf.connect(this.sirenGain).connect(this.bus);
    this.siren1.start(); this.siren2.start();

    // --- 走行風・ロードノイズ ---
    this.windGain = this.loopNoise('lowpass', 500, 0.7, this.bus);
    this.windFilter = this.lastFilter;
    // --- 雨 ---
    this.rainGain = this.loopNoise('highpass', 2500, 0.3, this.sfxGain);
    // --- ブレーキ鳴き ---
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    const sq = ctx.createOscillator();
    sq.type = 'triangle';
    sq.frequency.value = 1850;
    sq.connect(this.squealGain).connect(this.bus);
    sq.start();
    // --- 擦れ ---
    this.scrapeGain = this.loopNoise('bandpass', 3200, 2, this.bus);
    // --- 無線ノイズ ---
    this.radioNoise = this.loopNoise('bandpass', 1800, 1.2, this.voiceGain);

    this.applySettings();
  }

  loopNoise(type, freq, q, dest) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(dest);
    src.start();
    this.lastFilter = f;
    return g;
  }

  impulse(sec, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  // ---------------------------------------------------------
  // 追跡中の連続音
  // ---------------------------------------------------------
  setChase(on) {
    this.chase = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (!on) {
      for (const g of [this.engGain, this.sirenGain, this.windGain, this.rainGain, this.squealGain, this.scrapeGain]) g.gain.setTargetAtTime(0, t, 0.15);
    }
  }

  updateChase(st) {
    if (!this.ctx || !this.chase) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const A = CONFIG.audio;
    // エンジン：ギアを模した回転数
    const sr = clamp(st.speedRatio, 0, 1.3);
    const gears = st.bike ? 5 : 6;
    const g = Math.min(gears - 1, Math.floor(sr * gears * 0.999));
    const within = sr * gears - g;
    const rpm = 0.32 + within * 0.68 * (g === 0 ? 1 : 0.85) + (g === 0 ? 0 : 0.12);
    const base = st.bike ? 72 : 44;
    const freq = base + rpm * (st.bike ? 190 : 120) + (st.broken ? -20 : 0);
    this.eng1.frequency.setTargetAtTime(freq, t, 0.05);
    this.eng2.frequency.setTargetAtTime(freq * 0.5, t, 0.05);
    const thr = Math.max(0, st.throttle);
    this.engFilter.frequency.setTargetAtTime(260 + rpm * 700 + thr * 1100, t, 0.06);
    this.engGain.gain.setTargetAtTime(A.engine * (0.45 + thr * 0.4 + rpm * 0.15) * (st.stopped ? 0.5 : 1), t, 0.08);

    // サイレン：日本のパトカー風「ウー」の上下
    if (st.siren) {
      const ph = (t % 4.2) / 4.2;
      const k = ph < 0.38 ? Math.sin((ph / 0.38) * Math.PI / 2) : Math.cos(((ph - 0.38) / 0.62) * Math.PI / 2);
      const sfq = 560 + k * 720;
      this.siren1.frequency.setTargetAtTime(sfq, t, 0.03);
      this.siren2.frequency.setTargetAtTime(sfq * 1.005, t, 0.03);
      this.sirenGain.gain.setTargetAtTime(A.siren * (0.75 + 0.25 * k), t, 0.1);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, t, 0.3);
    }
    this.windGain.gain.setTargetAtTime(0.03 + sr * 0.26, t, 0.1);
    this.windFilter.frequency.setTargetAtTime(300 + sr * 900, t, 0.1);
    this.rainGain.gain.setTargetAtTime(st.rain * A.rain, t, 0.3);
    const squeal = st.throttle < -0.6 && st.speedRatio > 0.35 ? (-st.throttle - 0.6) * 0.2 : 0;
    this.squealGain.gain.setTargetAtTime(squeal, t, 0.05);
    this.scrapeGain.gain.setTargetAtTime(st.scraping ? 0.35 : 0, t, 0.04);
    this.wet.gain.setTargetAtTime(0.06 + st.tunnel * 0.55, t, 0.3);
  }

  // ---------------------------------------------------------
  // 単発の効果音
  // ---------------------------------------------------------
  env(node, t, a, peak, d) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  tone(freq, dur, type = 'sine', vol = 0.3, when = 0, dest = this.sfxGain, glideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, 0.01, vol, dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noiseBurst(dur, type, freq, vol, when = 0, dest = this.sfxGain, freqTo = null, q = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, 0.005, vol, dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  crash(strong) {
    this.noiseBurst(strong ? 0.6 : 0.35, 'lowpass', 1600, strong ? 0.9 : 0.6, 0, this.bus, 300);
    this.tone(90, 0.35, 'sine', 0.8, 0, this.bus, 40);
    this.tone(520, 0.25, 'square', 0.08, 0.02, this.bus, 260);
    this.noiseBurst(0.25, 'highpass', 4000, 0.25, 0.05);
  }
  nearMiss() {
    this.noiseBurst(0.45, 'bandpass', 3000, 0.55, 0, this.bus, 500, 1.5);
    this.tone(1320, 0.12, 'sine', 0.18, 0.02);
    this.tone(1980, 0.22, 'sine', 0.16, 0.09);
  }
  pass() { this.noiseBurst(0.35, 'bandpass', 1400, 0.22, 0, this.bus, 400, 1.2); }
  warning() {
    this.tone(880, 0.1, 'square', 0.12);
    this.tone(880, 0.1, 'square', 0.12, 0.16);
  }
  radioStart() {
    if (!this.ctx) return;
    this.noiseBurst(0.18, 'bandpass', 2000, 0.3, 0, this.voiceGain, null, 1);
    this.tone(1560, 0.08, 'sine', 0.22, 0.18, this.voiceGain);
    this.tone(1170, 0.1, 'sine', 0.22, 0.28, this.voiceGain);
    this.radioNoise.gain.setTargetAtTime(0.05, this.ctx.currentTime + 0.3, 0.05);
  }
  radioEnd() {
    if (!this.ctx) return;
    this.radioNoise.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    this.noiseBurst(0.22, 'bandpass', 2200, 0.28, 0, this.voiceGain);
  }
  click() { this.tone(1200, 0.04, 'square', 0.06); }
  select() { this.tone(660, 0.06, 'triangle', 0.15); this.tone(990, 0.08, 'triangle', 0.12, 0.05); }
  sortie() {
    this.tone(440, 0.12, 'square', 0.12);
    this.tone(660, 0.12, 'square', 0.12, 0.1);
    this.tone(880, 0.25, 'square', 0.12, 0.2);
  }
  captureTick(p) { this.tone(700 + p * 700, 0.05, 'sine', 0.08); }
  clear() {
    const notes = [440, 554, 659, 880, 1109, 1319];
    notes.forEach((n, i) => this.tone(n, 0.35, 'square', 0.1, i * 0.09));
    [440, 554, 659, 880].forEach((n) => this.tone(n, 1.4, 'sawtooth', 0.06, 0.6));
  }
  fail() {
    [392, 330, 262, 196].forEach((n, i) => this.tone(n, 0.4, 'square', 0.1, i * 0.18));
    this.tone(98, 1.2, 'sawtooth', 0.12, 0.7);
  }
  breakdown() {
    this.crash(true);
    for (let i = 0; i < 4; i++) this.noiseBurst(0.12, 'lowpass', 300, 0.4, 0.5 + i * 0.22, this.bus);
  }

  // ---------------------------------------------------------
  // BGM（プログラム生成：Aマイナーの疾走系ループ）
  // ---------------------------------------------------------
  startBgm(intensity = 1) {
    if (!this.ctx) return;
    this.bgmIntensity = intensity;
    if (this.bgmPlaying) return;
    this.bgmPlaying = true;
    this.step = 0;
    this.nextNote = this.ctx.currentTime + 0.08;
    this.bgmTimer = setInterval(() => this.schedule(), 25);
  }
  stopBgm() {
    this.bgmPlaying = false;
    clearInterval(this.bgmTimer);
  }
  schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const spb = 60 / 156 / 4; // 16分音符
    while (this.nextNote < this.ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextNote);
      this.nextNote += spb;
      this.step = (this.step + 1) % 128;
    }
  }
  playStep(step, t) {
    const ctx = this.ctx;
    const dest = this.bgmGain;
    const bar = Math.floor(step / 16) % 8;
    const s = step % 16;
    const hi = this.bgmIntensity >= 1;
    const prog = [45, 41, 43, 40, 45, 41, 43, 44]; // A F G E A F G G#
    const root = prog[bar];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    // キック
    if (s % 4 === 0 || (hi && s === 14 && bar % 2 === 1)) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0.9, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g).connect(dest);
      o.start(t); o.stop(t + 0.2);
    }
    // スネア
    if (s === 4 || s === 12 || (hi && bar === 7 && s >= 12)) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = 1200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      src.connect(f).connect(g).connect(dest);
      src.start(t, Math.random()); src.stop(t + 0.15);
    }
    // ハイハット
    if (s % 2 === 0 || hi) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = 7000;
      const g = ctx.createGain();
      const v = s % 4 === 2 ? 0.12 : 0.05;
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (s % 4 === 2 ? 0.09 : 0.03));
      src.connect(f).connect(g).connect(dest);
      src.start(t, Math.random()); src.stop(t + 0.1);
    }
    // ベース（16分刻み）
    {
      const oct = [0, 0, 12, 0, 0, 12, 0, 7, 0, 0, 12, 0, 0, 12, 10, 7][s];
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(root - 12 + oct);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(900, t);
      f.frequency.exponentialRampToValueAtTime(200, t + 0.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      o.connect(f).connect(g).connect(dest);
      o.start(t); o.stop(t + 0.12);
    }
    // アルペジオ（盛り上がり時）
    if (hi && step >= 0) {
      const minor = [0, 3, 7, 12, 15, 12, 7, 3];
      const major = [0, 4, 7, 12, 16, 12, 7, 4];
      const ch = bar === 1 || bar === 2 || bar === 5 || bar === 6 || bar === 7 ? major : minor;
      const n = root + 24 + ch[s % 8];
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = mtof(n);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.045, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o.connect(g).connect(dest);
      o.start(t); o.stop(t + 0.1);
    }
    // パッド（小節頭）
    if (s === 0) {
      for (const iv of [0, 7, 12]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = mtof(root + 12 + iv);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.03, t + 0.15);
        g.gain.linearRampToValueAtTime(0.0001, t + 1.5);
        o.connect(g).connect(dest);
        o.start(t); o.stop(t + 1.6);
      }
    }
  }

  duckBgm(on) {
    if (!this.ctx) return;
    this.duck.gain.setTargetAtTime(on ? CONFIG.audio.duckLevel : 1, this.ctx.currentTime, 0.2);
  }

  // ---------------------------------------------------------
  // 音声読み上げ（失敗しても字幕で進行できるよう Promise は必ず解決する）
  // ---------------------------------------------------------
  speak(text, { rate = CONFIG.audio.speechRate, pitch = 1.0 } = {}) {
    const minDur = Math.max(1800, text.length * 165);
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(this.speechTimer); resolve(); } };
      if (!this.settings.voice || !this.speechOK) {
        this.speechTimer = setTimeout(finish, minDur);
        return;
      }
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ja-JP';
        if (this.jaVoice) u.voice = this.jaVoice;
        u.rate = rate;
        u.pitch = pitch;
        u.volume = CONFIG.audio.voice;
        const started = performance.now();
        u.onend = () => {
          // 即座に終わった＝読み上げ不可の環境。字幕を読める時間を確保する
          const el = performance.now() - started;
          if (el < 600) this.speechTimer = setTimeout(finish, minDur - el);
          else finish();
        };
        u.onerror = () => { this.speechTimer = setTimeout(finish, minDur); };
        this.voice = u;
        speechSynthesis.speak(u);
        // onend が発火しない端末向けの保険
        this.speechTimer = setTimeout(finish, minDur * 2.2 + 3000);
      } catch (e) {
        this.speechTimer = setTimeout(finish, minDur);
      }
    });
  }

  stopSpeech() {
    clearTimeout(this.speechTimer);
    try { if (this.speechOK) speechSynthesis.cancel(); } catch (e) { /* noop */ }
  }
}
