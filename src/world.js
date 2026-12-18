// 道路・街並み・天候・時間帯
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { CONFIG, roadHalfWidth } from './config.js';
import { rand, pick, seeded, clamp, lerp } from './utils.js';
import { setNightLights } from './vehicles.js';

const ENVS = ['city', 'suburb', 'highway', 'mountain'];
export const ENV_LABEL = { city: '市街地', suburb: '郊外', highway: '高速道路', mountain: '山間部', tunnel: 'トンネル' };

const TIMES = {
  morning: { label: '朝', top: 0x6d9fd8, hz: 0xf0d2ae, sun: 0xffe2bd, sunI: 2.0, hemi: 1.35, night: 0.0 },
  day:     { label: '昼', top: 0x3d7fd6, hz: 0xc9e0f4, sun: 0xffffff, sunI: 2.5, hemi: 1.5, night: 0.0 },
  evening: { label: '夕方', top: 0x2e335f, hz: 0xf2874c, sun: 0xffa060, sunI: 1.4, hemi: 0.95, night: 0.5 },
  night:   { label: '夜', top: 0x040914, hz: 0x18223c, sun: 0x8fa6ff, sunI: 0.35, hemi: 0.5, night: 1.0 },
};
const TIME_ORDER = ['morning', 'day', 'evening', 'night'];
const WEATHERS = {
  clear:  { label: '晴れ', dim: 1.0, grey: 0.0, rain: 0, fog: 0 },
  cloudy: { label: '曇り', dim: 0.78, grey: 0.55, rain: 0, fog: 0 },
  rain:   { label: '雨', dim: 0.6, grey: 0.78, rain: 1, fog: 0.25 },
  fog:    { label: '霧', dim: 0.8, grey: 0.75, rain: 0, fog: 1 },
};
const ENV_GROUND = { city: 0x5b5d60, suburb: 0x4f6b3a, highway: 0x485c35, mountain: 0x3d5a2e, tunnel: 0x2b2b2b };

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function roadTexture() {
  const c = makeCanvas(256, 512);
  const g = c.getContext('2d');
  const pxm = 256 / 16; // 16m 幅
  const pym = 512 / 30; // 30m 長
  g.fillStyle = '#3b3e43';
  g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 5000; i++) {
    const v = 50 + Math.random() * 30;
    g.fillStyle = `rgba(${v},${v},${v + 3},0.35)`;
    g.fillRect(Math.random() * 256, Math.random() * 512, 1.5, 1.5);
  }
  // わだち
  const half = roadHalfWidth();
  const lw = CONFIG.world.laneWidth;
  for (let i = 0; i < CONFIG.world.laneCount; i++) {
    const cx = (8 - half + lw * (i + 0.5));
    for (const o of [-0.85, 0.85]) {
      g.fillStyle = 'rgba(30,32,36,0.25)';
      g.fillRect((cx + o - 0.3) * pxm, 0, 0.6 * pxm, 512);
    }
  }
  // 路肩
  g.fillStyle = '#45484d';
  g.fillRect(0, 0, (8 - half) * pxm, 512);
  g.fillRect((8 + half) * pxm, 0, (8 - half) * pxm, 512);
  // 外側線
  g.fillStyle = '#e9e9e2';
  g.fillRect((8 - half - 0.08) * pxm, 0, 0.16 * pxm, 512);
  g.fillRect((8 + half - 0.08) * pxm, 0, 0.16 * pxm, 512);
  // 車線境界（破線）
  for (let i = 1; i < CONFIG.world.laneCount; i++) {
    const x = 8 - half + lw * i;
    for (const y0 of [2, 17]) {
      g.fillRect((x - 0.07) * pxm, y0 * pym, 0.14 * pxm, 6 * pym);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function windowTextures() {
  const c = makeCanvas(128, 256);
  const e = makeCanvas(128, 256);
  const g = c.getContext('2d');
  const ge = e.getContext('2d');
  g.fillStyle = '#d9d9d6';
  g.fillRect(0, 0, 128, 256);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, 128, 256);
  const cols = 6, rows = 16;
  const cw = 128 / cols, rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    g.fillStyle = 'rgba(0,0,0,0.06)';
    g.fillRect(0, r * rh, 128, 2);
    for (let q = 0; q < cols; q++) {
      g.fillStyle = '#2c3a4a';
      g.fillRect(q * cw + 3, r * rh + 4, cw - 6, rh - 7);
      if (Math.random() < 0.42) {
        const w = 200 + Math.random() * 55;
        ge.fillStyle = `rgb(${w},${w * 0.85},${w * 0.55})`;
        ge.fillRect(q * cw + 3, r * rh + 4, cw - 6, rh - 7);
      }
    }
  }
  const t1 = new THREE.CanvasTexture(c);
  const t2 = new THREE.CanvasTexture(e);
  t1.colorSpace = t2.colorSpace = THREE.SRGBColorSpace;
  return [t1, t2];
}

function radialTexture(inner, outer) {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  gr.addColorStop(0, inner);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function colorGeo(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.half = roadHalfWidth();
    this.L = CONFIG.world.chunkLength;
    this.nChunks = CONFIG.world.chunksAhead + CONFIG.world.chunksBehind + 1;

    // --- 光源 ---
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x445544, 1.4);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.position.set(-40, 80, 30);
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.headlight = new THREE.SpotLight(0xfff4dd, 0, 110, 0.48, 0.55, 1.2);
    scene.add(this.headlight);
    scene.add(this.headlight.target);

    scene.fog = new THREE.Fog(0x9fb4c8, 40, CONFIG.world.fogFarClear);

    // --- 空 ---
    this.skyUniforms = { top: { value: new THREE.Color() }, hz: { value: new THREE.Color() } };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(520, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 hz; varying vec3 vP;
          void main(){ float h = normalize(vP).y; vec3 c = mix(hz, top, smoothstep(-0.02, 0.5, h)); if(h<0.0) c = hz*0.85; gl_FragColor = vec4(c,1.0);
          #include <colorspace_fragment>
          }`,
      })
    );
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.sky = sky;
    scene.add(sky);

    // --- 道路・地面 ---
    this.roadTex = roadTexture();
    this.roadLen = 600;
    this.roadTex.repeat.set(1, this.roadLen / 30);
    const roadGeo = new THREE.PlaneGeometry(16, this.roadLen);
    roadGeo.rotateX(-Math.PI / 2);
    this.roadMat = new THREE.MeshLambertMaterial({ map: this.roadTex });
    this.road = new THREE.Mesh(roadGeo, this.roadMat);
    this.road.frustumCulled = false;
    scene.add(this.road);

    const groundGeo = new THREE.PlaneGeometry(1400, 1400);
    groundGeo.rotateX(-Math.PI / 2);
    this.groundMat = new THREE.MeshLambertMaterial({ color: 0x4f6b3a });
    this.ground = new THREE.Mesh(groundGeo, this.groundMat);
    this.ground.position.y = -0.04;
    this.ground.frustumCulled = false;
    scene.add(this.ground);

    // --- インスタンス描画（オブジェクトプーリング）---
    const [winTex, winEm] = windowTextures();
    const unitBox = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const roofShape = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 0.5)]);
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
    const treeGeo = mergeGeometries([
      colorGeo(new THREE.CylinderGeometry(0.18, 0.25, 2.2, 6).translate(0, 1.1, 0), 0x5a3f2b),
      colorGeo(new THREE.ConeGeometry(1.7, 3.4, 7).translate(0, 3.4, 0), 0x2f5e2c),
      colorGeo(new THREE.ConeGeometry(1.3, 2.8, 7).translate(0, 4.9, 0), 0x3b7034),
    ]);
    const lampGeo = mergeGeometries([
      colorGeo(new THREE.CylinderGeometry(0.1, 0.14, 8.5, 6).translate(0, 4.25, 0), 0x8b9097),
      colorGeo(new THREE.BoxGeometry(2.4, 0.12, 0.12).translate(1.15, 8.4, 0), 0x8b9097),
    ]);
    const headGeo = new THREE.BoxGeometry(0.8, 0.18, 0.38);
    const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mountainGeo = new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0);

    this.mats = {
      building: new THREE.MeshLambertMaterial({ map: winTex, emissive: 0xffffff, emissiveMap: winEm, emissiveIntensity: 0 }),
      plain: new THREE.MeshLambertMaterial({ color: 0xffffff }),
      roof: new THREE.MeshLambertMaterial({ color: 0xffffff }),
      tree: new THREE.MeshLambertMaterial({ vertexColors: true }),
      lamp: new THREE.MeshLambertMaterial({ vertexColors: true }),
      lampHead: new THREE.MeshBasicMaterial({ color: 0x777777 }),
      lampPool: new THREE.MeshBasicMaterial({ map: radialTexture('rgba(255,214,150,1)', 'rgba(255,214,150,0)'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
      tunnelLight: new THREE.MeshBasicMaterial({ color: 0xffcf7a }),
      mountain: new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
    };
    const defs = {
      building: [unitBox, 10], plain: [unitBox, 28], roof: [roofGeo, 6], tree: [treeGeo, 12],
      lamp: [lampGeo, 2], lampHead: [headGeo, 2], lampPool: [poolGeo, 2], tunnelLight: [unitBox, 8], mountain: [mountainGeo, 5],
    };
    this.inst = {};
    const white = new THREE.Color(1, 1, 1);
    for (const [key, [geo, cap]] of Object.entries(defs)) {
      const mesh = new THREE.InstancedMesh(geo, this.mats[key], cap * this.nChunks);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      for (let i = 0; i < mesh.count; i++) {
        mesh.setMatrixAt(i, ZERO);
        mesh.setColorAt(i, white);
      }
      scene.add(mesh);
      this.inst[key] = { mesh, cap, dirty: true };
    }
    this.chunkIndex = new Array(this.nChunks).fill(-1);

    // --- 雨 ---
    const N = 520;
    this.rainN = N;
    this.rainPos = new Float32Array(N * 6);
    this.rainData = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) this.respawnDrop(i, true);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xbfd0e6, transparent: true, opacity: 0.0, fog: false, depthWrite: false }));
    this.rain.frustumCulled = false;
    scene.add(this.rain);

    this.cur = null;
    this.tmpC = new THREE.Color();
  }

  // -----------------------------------------------------------
  reset(opts = {}) {
    this.seedBase = Math.floor(Math.random() * 100000);
    this.zones = [];
    let s = -200;
    let env = opts.env || pick(ENVS);
    while (s < 1000) s = this.pushZone(s, env, env = this.nextEnv(env));
    this.timeKey = opts.time || pick(TIME_ORDER);
    this.weatherKey = opts.weather || (Math.random() < 0.45 ? 'clear' : pick(['clear', 'cloudy', 'rain', 'fog']));
    this.weatherTimer = rand(...CONFIG.world.weatherChangeInterval);
    this.cur = this.computeTarget();
    this.tunnel = 0;
    this.chunkIndex.fill(-1);
    this.time = 0;
  }

  nextEnv(prev) {
    const options = ENVS.filter((e) => e !== prev);
    return pick(options);
  }

  pushZone(s, env, next) {
    const L = this.L;
    const len = Math.round(rand(...CONFIG.world.zoneLength) / L) * L;
    this.zones.push({ start: s, end: s + len, env });
    s += len;
    if ((next === 'mountain' || env === 'mountain' || Math.random() < 0.25) && Math.random() < CONFIG.world.tunnelChance) {
      const tl = Math.round(rand(...CONFIG.world.tunnelLength) / L) * L;
      this.zones.push({ start: s, end: s + tl, env: 'tunnel' });
      s += tl;
    }
    return s;
  }

  ensureZones(s) {
    let last = this.zones[this.zones.length - 1];
    while (last.end < s + 1200) {
      const lastReal = [...this.zones].reverse().find((z) => z.env !== 'tunnel').env;
      this.pushZone(last.end, this.nextEnv(lastReal), pick(ENVS));
      last = this.zones[this.zones.length - 1];
    }
    while (this.zones.length > 2 && this.zones[1].end < s - 400) this.zones.shift();
  }

  zoneAt(s) {
    for (const z of this.zones) if (s >= z.start && s < z.end) return z;
    return this.zones[this.zones.length - 1];
  }
  envAt(s) { return this.zoneAt(s).env; }

  tunnelFactorAt(s) {
    const z = this.zoneAt(s);
    if (z.env !== 'tunnel') return 0;
    const r = 30;
    return clamp(Math.min(s - z.start, z.end - s) / r, 0, 1);
  }

  // -----------------------------------------------------------
  computeTarget() {
    const t = TIMES[this.timeKey];
    const w = WEATHERS[this.weatherKey];
    const grey = new THREE.Color(0x8a8f96).multiplyScalar(lerp(1, 0.35, t.night));
    const top = new THREE.Color(t.top).lerp(grey, w.grey).multiplyScalar(lerp(1, w.dim, 0.7));
    const hz = new THREE.Color(t.hz).lerp(grey.clone().multiplyScalar(1.15), w.grey).multiplyScalar(lerp(1, w.dim, 0.5));
    return {
      top, hz,
      sun: new THREE.Color(t.sun),
      sunI: t.sunI * w.dim * (w.grey > 0.4 ? 0.6 : 1),
      hemi: t.hemi * lerp(1, w.dim, 0.6),
      night: Math.max(t.night, w.rain ? 0.3 : 0, w.fog ? 0.2 : 0),
      rain: w.rain,
      fogFar: lerp(CONFIG.world.fogFarClear, CONFIG.world.fogFarFog, w.fog) * (w.rain ? 0.82 : 1) * lerp(1, 0.85, t.night),
    };
  }

  maybeChangeWeather(dt) {
    this.weatherTimer -= dt;
    if (this.weatherTimer > 0) return null;
    this.weatherTimer = rand(...CONFIG.world.weatherChangeInterval);
    if (Math.random() > CONFIG.world.weatherChangeChance) return null;
    if (Math.random() < 0.5) {
      const i = TIME_ORDER.indexOf(this.timeKey);
      this.timeKey = TIME_ORDER[(i + 1) % TIME_ORDER.length];
    } else {
      this.weatherKey = pick(Object.keys(WEATHERS).filter((k) => k !== this.weatherKey));
    }
    return { time: TIMES[this.timeKey].label, weather: WEATHERS[this.weatherKey].label };
  }

  get label() {
    return `${TIMES[this.timeKey].label}・${WEATHERS[this.weatherKey].label}`;
  }

  // -----------------------------------------------------------
  update(dt, playerS, camera, speed) {
    this.time += dt;
    this.ensureZones(playerS);
    const changed = this.maybeChangeWeather(dt);

    // 天候の補間
    const tgt = this.computeTarget();
    const k = 1 - Math.exp(-dt * (3 / CONFIG.world.weatherTransition));
    const c = this.cur;
    c.top.lerp(tgt.top, k); c.hz.lerp(tgt.hz, k); c.sun.lerp(tgt.sun, k);
    c.sunI = lerp(c.sunI, tgt.sunI, k); c.hemi = lerp(c.hemi, tgt.hemi, k);
    c.night = lerp(c.night, tgt.night, k); c.rain = lerp(c.rain, tgt.rain, k);
    c.fogFar = lerp(c.fogFar, tgt.fogFar, k);

    const tun = this.tunnelFactorAt(playerS);
    this.tunnel = tun;
    this.envName = this.envAt(playerS);
    this.night = Math.max(c.night, tun);
    this.rainAmount = c.rain * (1 - tun);

    // 光
    this.skyUniforms.top.value.copy(c.top);
    this.skyUniforms.hz.value.copy(c.hz);
    const fogCol = this.tmpC.copy(c.hz).lerp(new THREE.Color(0x2d2418), tun);
    this.scene.fog.color.copy(fogCol);
    this.scene.fog.far = lerp(c.fogFar, 300, tun);
    this.scene.fog.near = this.scene.fog.far * 0.12;
    this.sun.color.copy(c.sun);
    this.sun.intensity = c.sunI * (1 - tun * 0.95);
    this.hemi.intensity = lerp(c.hemi, 1.1, tun);
    this.hemi.color.copy(c.top).lerp(new THREE.Color(0xffffff), 0.55).lerp(new THREE.Color(0xffc58a), tun);
    this.hemi.groundColor.set(0x3a3a33);
    this.mats.building.emissiveIntensity = c.night * 0.95;
    this.mats.lampHead.color.setScalar(0.45 + this.night * 0.55).multiply(new THREE.Color(1, 0.88, 0.65));
    this.mats.lampPool.opacity = c.night * 0.5 * (1 - tun);
    this.mats.tunnelLight.color.set(0xffcf7a).multiplyScalar(0.7 + tun * 0.6);
    setNightLights(this.night);
    this.roadMat.color.setScalar(lerp(1, 0.72, this.rainAmount));

    // 地面の色
    const gcol = new THREE.Color(ENV_GROUND[this.envName] ?? 0x4f6b3a).multiplyScalar(lerp(1, 0.55, c.night));
    this.groundMat.color.lerp(gcol, 1 - Math.exp(-dt * 1.5));

    // 道路・地面・空の追従
    const snap = Math.floor(playerS / 30) * 30;
    this.road.position.z = -(snap - 60 + this.roadLen / 2);
    this.ground.position.z = -snap;
    this.sky.position.copy(camera.position);
    this.sun.position.set(camera.position.x - 40, 80, camera.position.z + 30);
    this.sun.target.position.copy(camera.position);

    // チャンク更新
    this.updateChunks(playerS);

    // 雨
    this.updateRain(dt, camera, speed);
    return changed;
  }

  updateRain(dt, camera, speed) {
    const a = this.rainAmount;
    this.rain.material.opacity = a * 0.42;
    this.rain.visible = a > 0.02;
    if (!this.rain.visible) return;
    this.rain.position.copy(camera.position);
    const p = this.rainPos, d = this.rainData;
    const fall = 20;
    for (let i = 0; i < this.rainN; i++) {
      d[i * 3 + 1] -= fall * dt;
      d[i * 3 + 2] += speed * dt;
      if (d[i * 3 + 1] < -1.5 || d[i * 3 + 2] > 3) this.respawnDrop(i, false);
      const x = d[i * 3], y = d[i * 3 + 1], z = d[i * 3 + 2];
      const j = i * 6;
      p[j] = x; p[j + 1] = y; p[j + 2] = z;
      p[j + 3] = x; p[j + 4] = y + 0.55; p[j + 5] = z - 0.1 - speed * 0.025;
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }

  respawnDrop(i, initial) {
    const d = this.rainData;
    d[i * 3] = rand(-14, 14);
    d[i * 3 + 1] = initial ? rand(-1, 12) : rand(6, 13);
    d[i * 3 + 2] = rand(-45, 0);
  }

  // -----------------------------------------------------------
  updateChunks(playerS) {
    const L = this.L;
    const first = Math.floor(playerS / L) - CONFIG.world.chunksBehind;
    for (let k = first; k < first + this.nChunks; k++) {
      const slot = ((k % this.nChunks) + this.nChunks) % this.nChunks;
      if (this.chunkIndex[slot] !== k) {
        this.chunkIndex[slot] = k;
        this.buildChunk(slot, k);
      }
    }
    for (const v of Object.values(this.inst)) {
      if (v.dirty) {
        v.mesh.instanceMatrix.needsUpdate = true;
        if (v.mesh.instanceColor) v.mesh.instanceColor.needsUpdate = true;
        v.dirty = false;
      }
    }
  }

  buildChunk(slot, k) {
    // スロット内を一旦クリア
    for (const v of Object.values(this.inst)) {
      for (let i = 0; i < v.cap; i++) v.mesh.setMatrixAt(slot * v.cap + i, ZERO);
      v.dirty = true;
      v.used = 0;
    }
    this.curSlot = slot;
    const s0 = k * this.L;
    const env = this.envAt(s0 + this.L / 2);
    const rng = seeded(k * 7919 + this.seedBase);
    const R = (a, b) => a + rng() * (b - a);
    const half = this.half;
    const edge = half + CONFIG.world.shoulder;
    const L = this.L;
    const prevEnv = this.envAt(s0 - 1);

    if (env === 'tunnel') {
      for (const side of [-1, 1]) {
        this.put('plain', side * (edge + 0.6), 0, s0 + L / 2, 1.2, 6.6, L + 0.05, 0, 0x85827b);
        this.put('plain', side * (edge + 0.02), 0.9, s0 + L / 2, 0.06, 0.18, L, 0, 0x9c8f3a);
        for (let i = 0; i < 4; i++) this.put('tunnelLight', side * (edge - 0.05), 5.4, s0 + i * 10 + 5, 0.25, 0.18, 2.6, 0);
      }
      this.put('plain', 0, 6.6, s0 + L / 2, edge * 2 + 2.4, 0.8, L + 0.05, 0, 0x5e5b55);
      if (prevEnv !== 'tunnel') {
        // トンネル入口（坑口）
        this.put('plain', -(edge + 22), 0, s0 - 0.5, 42, 16, 2.5, 0, 0x8f8b82);
        this.put('plain', edge + 22, 0, s0 - 0.5, 42, 16, 2.5, 0, 0x8f8b82);
        this.put('plain', 0, 6.6, s0 - 0.5, edge * 2 + 4, 9.4, 2.5, 0, 0x8f8b82);
        // 山肌：トンネルの天井より上と、壁の外側だけに置く（道路と交差させない）
        this.put('plain', 0, 7.4, s0 + L / 2 + 0.8, 140, 26, L, 0, 0x3d5b33);
        for (const side of [-1, 1]) {
          this.put('plain', side * (edge + 1.2 + 35), 0, s0 + L / 2 + 0.8, 70, 30, L, 0, 0x3d5b33);
          const r = R(70, 100);
          this.put('mountain', side * (edge + 10 + r), 0, s0 + R(20, 60), r, R(50, 75), r, R(0, 6), 0x46663a);
        }
      }
      return;
    }

    if (env === 'city') {
      for (const side of [-1, 1]) {
        this.put('plain', side * (edge + 2.2), 0, s0 + L / 2, 4.4, 0.2, L, 0, 0x9b9a96);
        this.put('plain', side * (edge + 0.05), 0, s0 + L / 2, 0.25, 0.28, L, 0, 0xc9c7c0);
        let s = s0 + R(0, 3);
        while (s < s0 + L - 4) {
          const w = R(8, 14);
          const h = R(9, 46);
          const d = R(9, 16);
          if (s + w > s0 + L) break;
          const col = pick2(rng, [0xd8d2c4, 0xbfc5cc, 0x9aa3ad, 0xc9b8a0, 0xe8e6e0, 0x8d8a86, 0xb7c3c9]);
          this.put('building', side * (edge + 4.6 + d / 2), 0, s + w / 2, d, h, w, 0, col);
          s += w + R(0.5, 3);
        }
        if (rng() < 0.7) this.put('building', side * (edge + R(34, 60)), 0, s0 + R(5, 35), R(14, 24), R(30, 80), R(14, 24), 0, 0xaab3bc);
        this.put('tree', side * (edge + 1.6), 0, s0 + R(8, 32), 0.6, 0.7, 0.6, rng() * 6, 0xffffff);
      }
      this.lamps(s0, edge + 1.0, R);
      return;
    }

    if (env === 'suburb') {
      for (const side of [-1, 1]) {
        this.put('plain', side * (edge + 0.05), 0, s0 + L / 2, 0.22, 0.22, L, 0, 0xbfbdb5);
        let s = s0 + R(1, 6);
        let n = 0;
        while (s < s0 + L - 8 && n < 3) {
          const w = R(7, 10);
          const h = R(4.5, 7);
          const d = R(7, 10);
          const x = side * (edge + R(6, 14) + d / 2);
          const col = pick2(rng, [0xf2eee3, 0xe4d8c0, 0xd8dde2, 0xc9b49a, 0xf7f5ef]);
          this.put('building', x, 0, s + w / 2, d, h, w, 0, col);
          this.put('roof', x, h, s + w / 2, d + 0.8, R(2.4, 3.6) * 2, w + 0.6, 0, pick2(rng, [0x5a3b33, 0x34404f, 0x6b6b6b, 0x7a3a2a]));
          s += w + R(4, 10);
          n++;
        }
        for (let i = 0; i < 2; i++) this.put('tree', side * (edge + R(3, 22)), 0, s0 + R(0, L), R(0.8, 1.3), R(0.8, 1.4), R(0.8, 1.3), rng() * 6, 0xffffff);
      }
      this.lamps(s0, edge + 1.0, R);
      return;
    }

    if (env === 'highway') {
      const wall = (k % 9) < 6;
      for (const side of [-1, 1]) {
        this.guardrail(side * (edge + 0.25), s0);
        if (wall) {
          this.put('plain', side * (edge + 1.6), 0, s0 + L / 2, 0.35, 3.6, L, 0, 0x9ea6ad);
          this.put('plain', side * (edge + 1.6), 3.6, s0 + L / 2, 0.5, 0.25, L, 0, 0x6e7a85);
        } else {
          for (let i = 0; i < 3; i++) this.put('tree', side * (edge + R(6, 30)), 0, s0 + R(0, L), R(0.9, 1.4), R(0.9, 1.5), R(0.9, 1.4), rng() * 6, 0xffffff);
          if (rng() < 0.5) this.put('building', side * (edge + R(40, 80)), 0, s0 + R(0, L), R(12, 22), R(15, 50), R(12, 22), 0, 0xb4bcc4);
        }
      }
      if (k % 6 === 0) {
        for (const side of [-1, 1]) this.put('plain', side * (edge + 1.0), 0, s0 + 20, 0.45, 7.0, 0.45, 0, 0x8b9097);
        this.put('plain', 0, 6.6, s0 + 20, edge * 2 + 2.4, 0.5, 0.5, 0, 0x8b9097);
        this.put('plain', R(-4, 4), 4.6, s0 + 20.4, 5.4, 2.0, 0.15, 0, 0x1d6b3e);
      }
      this.lamps(s0, edge + 1.1, R);
      return;
    }

    // mountain
    for (const side of [-1, 1]) {
      this.guardrail(side * (edge + 0.25), s0);
      const cliff = (side === -1) === (k % 14 < 7);
      if (cliff) {
        this.put('plain', side * (edge + 4.5), 0, s0 + L / 2, 5, R(9, 16), L + 0.1, 0, 0x6f6658);
        this.put('tree', side * (edge + R(9, 20)), R(8, 12), s0 + R(0, L), 1.1, 1.2, 1.1, rng() * 6, 0xffffff);
      } else {
        for (let i = 0; i < 4; i++) this.put('tree', side * (edge + R(3.5, 30)), 0, s0 + R(0, L), R(0.9, 1.5), R(0.9, 1.7), R(0.9, 1.5), rng() * 6, 0xffffff);
      }
    }
    if (k % 3 === 0) {
      const side = rng() < 0.5 ? -1 : 1;
      const r = R(50, 110);
      this.put('mountain', side * (edge + 12 + r + R(0, 60)), 0, s0 + R(0, L), r, R(40, 110), r, rng() * 6, pick2(rng, [0x3b5a31, 0x456a3a, 0x355028]));
    }
  }

  lamps(s0, x, R) {
    const L = this.L;
    const pairs = [[-1, s0 + 6], [1, s0 + 26]];
    for (const [side, s] of pairs) {
      this.put('lamp', side * x, 0, s, 1, 1, 1, side < 0 ? 0 : Math.PI, 0xffffff);
      const hx = side * (x - 2.25);
      this.put('lampHead', hx, 8.3, s, 1, 1, 1, 0, 0xffffff);
      this.put('lampPool', hx * 0.92, 0.03, s, 10, 1, 10, 0, 0xffffff);
    }
  }

  guardrail(x, s0) {
    const L = this.L;
    this.put('plain', x, 0.5, s0 + L / 2, 0.08, 0.34, L, 0, 0xd5d8dc);
    for (let i = 0; i < 4; i++) this.put('plain', x + Math.sign(x) * 0.08, 0, s0 + i * 10 + 2, 0.12, 0.72, 0.12, 0, 0x9da2a8);
  }

  put(key, x, y, s, sx, sy, sz, rotY, color) {
    const v = this.inst[key];
    if (v.used >= v.cap) return;
    const idx = this.curSlot * v.cap + v.used++;
    _q.setFromAxisAngle(_up, rotY || 0);
    _p.set(x, y, -s);
    _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s);
    v.mesh.setMatrixAt(idx, _m);
    if (color !== undefined) v.mesh.setColorAt(idx, _col.set(color));
  }

  // 道路外へ出られない範囲（プレイヤー中心）
  boundary(width) {
    return this.half + CONFIG.world.shoulder * 0.7 - width / 2;
  }
}

function pick2(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _col = new THREE.Color();
