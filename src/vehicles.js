// 車両性能の計算と、低ポリゴン3D車両モデルの生成
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { CONFIG, KMH } from './config.js';

// ---------------------------------------------------------------
// 性能：星 → 実数値
// ---------------------------------------------------------------
export function getVehicleSpec(id) {
  const v = CONFIG.vehicles.find((x) => x.id === id) || CONFIG.vehicles[0];
  const st = CONFIG.stars;
  return {
    ...v,
    topSpeed: st.topSpeedKmh[v.stars.top] * KMH,
    accel: st.accel[v.stars.accel],
    lateralSpeed: st.lateralSpeed[v.stars.handling],
    lateralResponse: st.lateralResponse[v.stars.handling],
    hitWidth: st.hitWidth[v.stars.slip],
    maxHp: v.stars.durability,
  };
}

// ---------------------------------------------------------------
// ジオメトリ補助
// ---------------------------------------------------------------
const _c = new THREE.Color();
function part(geo, color, bodyFlag = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  _c.set(color);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('bodyFlag', new THREE.BufferAttribute(new Float32Array(n).fill(bodyFlag), 1));
  return g;
}
function box(sx, sy, sz, x, y, z) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}
function extrude(pts, depth, zc = 0) {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, zc - depth / 2);
  return g;
}
function cyl(r, len, x, y, z, axis = 'z', seg = 12) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

const GLASS = 0x2c4058;
const TIRE = 0x141414;
const HUB = 0x8c939b;
const TRIM = 0x1a1a1d;
const HEAD = 0xfff6dc;
const TAIL = 0x9a0d0d;
const RED_LAMP = 0xff1a1a;
const BLINK = 0xffa21a;

function interpX(a, b, y) {
  const t = (y - a[1]) / (b[1] - a[1]);
  return a[0] + (b[0] - a[0]) * t;
}

// 乗用車の側面形状（X:前後, Y:高さ）
function carProfile(p) {
  const f = p.L / 2, r = -p.L / 2;
  const hoodEnd = f - p.hoodLen;
  const roofF = hoodEnd - p.wsLen;
  const roofR = roofF - p.roofLen;
  const deckX = p.hatch ? r + 0.1 : roofR - p.rwLen;
  const A = [hoodEnd, p.hoodH + 0.04];
  const B = [roofF, p.H];
  const C = [roofR, p.H];
  const D = [deckX, p.deckH];
  const pts = [
    [r, p.clear], [f, p.clear], [f, p.noseH], [f - 0.22, p.hoodH - 0.02], A, B, C, D,
  ];
  if (!p.hatch) pts.push([r + 0.12, p.deckH - 0.03]);
  pts.push([r, p.tailH]);

  const belt = p.hoodH + 0.08;
  const top = p.H - 0.05;
  const o = 0.028;
  const glass = [
    [interpX(A, B, belt) + o, belt],
    [interpX(A, B, top) + o, top],
    [interpX(C, D, top) - o, top],
  ];
  if (D[1] > belt + 0.05) {
    glass.push([D[0] - o, D[1]]);
    glass.push([D[0] + 0.08, belt]);
  } else {
    glass.push([interpX(C, D, belt) - o, belt]);
  }
  return { pts, glass, f, r, hoodEnd, roofF, roofR, deckX, belt };
}

const PROFILES = {
  sedan:   { L: 4.7, W: 1.8, H: 1.45, clear: 0.28, noseH: 0.72, hoodH: 0.9, hoodLen: 1.25, wsLen: 0.78, roofLen: 1.2, rwLen: 0.62, deckH: 1.0, tailH: 0.95, wheelR: 0.33 },
  sports:  { L: 4.55, W: 1.9, H: 1.16, clear: 0.18, noseH: 0.5, hoodH: 0.7, hoodLen: 1.65, wsLen: 0.92, roofLen: 0.78, rwLen: 1.0, deckH: 0.86, tailH: 0.84, wheelR: 0.34, spoiler: true },
  suv:     { L: 4.6, W: 1.9, H: 1.78, clear: 0.38, noseH: 0.98, hoodH: 1.12, hoodLen: 1.05, wsLen: 0.62, roofLen: 2.25, hatch: true, deckH: 1.58, tailH: 1.45, wheelR: 0.4 },
  minivan: { L: 4.8, W: 1.85, H: 1.86, clear: 0.3, noseH: 0.86, hoodH: 1.02, hoodLen: 0.75, wsLen: 0.92, roofLen: 2.7, hatch: true, deckH: 1.62, tailH: 1.5, wheelR: 0.34 },
  kei:     { L: 3.4, W: 1.48, H: 1.7, clear: 0.28, noseH: 0.82, hoodH: 0.94, hoodLen: 0.42, wsLen: 0.66, roofLen: 1.98, hatch: true, deckH: 1.5, tailH: 1.4, wheelR: 0.29 },
  compact: { L: 3.95, W: 1.7, H: 1.5, clear: 0.28, noseH: 0.76, hoodH: 0.93, hoodLen: 0.85, wsLen: 0.78, roofLen: 1.45, hatch: true, deckH: 1.22, tailH: 1.15, wheelR: 0.31 },
  wagon:   { L: 4.85, W: 1.82, H: 1.5, clear: 0.27, noseH: 0.7, hoodH: 0.9, hoodLen: 1.25, wsLen: 0.8, roofLen: 2.15, hatch: true, deckH: 1.38, tailH: 1.2, wheelR: 0.34, rails: true },
};

function carParts(p, bodyColor, opts = {}) {
  const pr = carProfile(p);
  const W = p.W;
  const body = [];
  const lights = [];
  const blinkL = [];
  const blinkR = [];
  const bodyFlag = opts.police ? 0 : 1;

  body.push(part(extrude(pr.pts, W), bodyColor, bodyFlag));
  body.push(part(extrude(pr.glass, W + 0.03), GLASS));
  // Bピラー
  const bx = (pr.roofF + pr.roofR) / 2 + 0.05;
  body.push(part(box(0.09, p.H - pr.belt - 0.04, W + 0.04, bx, (pr.belt + p.H) / 2 - 0.02, 0), opts.police ? TRIM : bodyColor, bodyFlag && !opts.police ? 1 : 0));
  // バンパー
  body.push(part(box(0.12, 0.2, W + 0.02, pr.f - 0.03, p.clear + 0.12, 0), TRIM));
  body.push(part(box(0.12, 0.2, W + 0.02, pr.r + 0.03, p.clear + 0.12, 0), TRIM));
  // グリル
  body.push(part(box(0.04, 0.14, W * 0.42, pr.f + 0.005, p.noseH - 0.2, 0), 0x101215));
  // ミラー
  const mx = interpX([pr.hoodEnd, p.hoodH], [pr.roofF, p.H], pr.belt + 0.08);
  body.push(part(box(0.14, 0.1, 0.16, mx - 0.05, pr.belt + 0.06, W / 2 + 0.08), opts.police ? TRIM : bodyColor, opts.police ? 0 : bodyFlag));
  body.push(part(box(0.14, 0.1, 0.16, mx - 0.05, pr.belt + 0.06, -W / 2 - 0.08), opts.police ? TRIM : bodyColor, opts.police ? 0 : bodyFlag));

  // タイヤ
  const wr = p.wheelR;
  const wx = p.L / 2 - Math.max(0.75, p.L * 0.18);
  for (const sx of [wx, -wx + 0.05]) {
    for (const sz of [1, -1]) {
      body.push(part(cyl(wr, 0.24, sx, wr, sz * (W / 2 - 0.1), 'z', 14), TIRE));
      body.push(part(cyl(wr * 0.58, 0.26, sx, wr, sz * (W / 2 - 0.1), 'z', 10), HUB));
    }
  }

  if (p.spoiler) {
    body.push(part(box(0.32, 0.05, W - 0.1, pr.r + 0.2, p.deckH + 0.2, 0), opts.police ? 0x111216 : bodyColor, opts.police ? 0 : bodyFlag));
    for (const sz of [1, -1]) body.push(part(box(0.08, 0.18, 0.06, pr.r + 0.22, p.deckH + 0.09, sz * (W / 2 - 0.3)), 0x111216));
  }
  if (p.rails) {
    for (const sz of [1, -1]) body.push(part(box(pr.roofF - pr.roofR, 0.05, 0.06, (pr.roofF + pr.roofR) / 2, p.H + 0.04, sz * (W / 2 - 0.15)), 0x2a2d33));
  }
  // パトカー塗装（日本式の白黒）
  if (opts.police) {
    const e = 0.012;
    const fd = pr.hoodEnd - 0.05;
    const frontBlack = [[fd, p.clear - e], [pr.f + e, p.clear - e], [pr.f + e, p.noseH + e], [pr.f - 0.22, p.hoodH - 0.02 + e], [pr.hoodEnd, p.hoodH + 0.04 + e], [fd, p.hoodH + 0.04 + e]];
    body.push(part(extrude(frontBlack, W + 0.014), 0x111216));
    const rd = (p.hatch ? pr.r + 0.55 : pr.deckX + 0.08);
    const rearTop = p.hatch ? p.tailH + 0.02 : p.deckH + e;
    const rearBlack = [[pr.r - e, p.clear - e], [rd, p.clear - e], [rd, rearTop], [pr.r + 0.1, rearTop], [pr.r - e, p.tailH + e]];
    body.push(part(extrude(rearBlack, W + 0.014), 0x111216));
    body.push(part(box(p.L - 0.1, 0.3, W + 0.014, 0, p.clear + 0.13, 0), 0x111216));
    // 赤色灯（ルーフ）
    const lx = (pr.roofF + pr.roofR) / 2;
    body.push(part(box(0.34, 0.06, 1.2, lx, p.H + 0.03, 0), 0x2a2d33));
    lights.push(part(box(0.3, 0.12, 0.52, lx, p.H + 0.11, 0.3), RED_LAMP));
    lights.push(part(box(0.3, 0.12, 0.52, lx, p.H + 0.11, -0.3), RED_LAMP));
    lights.push(part(box(0.32, 0.05, 0.12, lx, p.H + 0.09, 0), 0xffffff));
    // フロントの赤色灯
    lights.push(part(box(0.04, 0.06, 0.22, pr.f + 0.01, p.noseH - 0.06, 0), RED_LAMP));
  }

  // ライト類
  const hy = p.noseH - 0.06;
  lights.push(part(box(0.05, 0.11, 0.36, pr.f + 0.005, hy, W / 2 - 0.3), HEAD));
  lights.push(part(box(0.05, 0.11, 0.36, pr.f + 0.005, hy, -(W / 2 - 0.3)), HEAD));
  const ty = p.tailH - 0.14;
  lights.push(part(box(0.05, 0.14, 0.42, pr.r - 0.005, ty, W / 2 - 0.28), TAIL));
  lights.push(part(box(0.05, 0.14, 0.42, pr.r - 0.005, ty, -(W / 2 - 0.28)), TAIL));
  lights.push(part(box(0.04, 0.05, 0.5, pr.r - 0.004, p.tailH + 0.02, 0), TAIL));

  // ウインカー（左 = -Z、右 = +Z）
  blinkR.push(part(box(0.07, 0.08, 0.14, pr.r - 0.01, ty + 0.11, W / 2 - 0.08), BLINK));
  blinkR.push(part(box(0.07, 0.08, 0.14, pr.f + 0.01, hy, W / 2 - 0.08), BLINK));
  blinkL.push(part(box(0.07, 0.08, 0.14, pr.r - 0.01, ty + 0.11, -(W / 2 - 0.08)), BLINK));
  blinkL.push(part(box(0.07, 0.08, 0.14, pr.f + 0.01, hy, -(W / 2 - 0.08)), BLINK));

  return { body, lights, blinkL, blinkR, dims: { L: p.L, W: p.W, H: p.H + (opts.police ? 0.17 : 0) } };
}

function truckParts(color) {
  const L = 7.8, W = 2.3, f = L / 2;
  const body = [], lights = [], blinkL = [], blinkR = [];
  const cab = [[f - 2.0, 0.55], [f, 0.55], [f, 1.35], [f - 0.18, 2.55], [f - 2.0, 2.6]];
  body.push(part(extrude(cab, W), color, 1));
  body.push(part(extrude([[f - 0.03 + 0.03, 1.5], [f - 0.15 + 0.03, 2.38], [f - 1.25, 2.38], [f - 1.25, 1.5]], W + 0.03), GLASS));
  // 荷台
  body.push(part(box(L - 2.15, 2.75, W + 0.04, -1.05, 0.55 + 1.6, 0), 0xd6d8db));
  body.push(part(box(L - 2.15, 0.12, W + 0.06, -1.05, 0.62, 0), 0x2b2e33));
  body.push(part(box(L - 0.3, 0.35, W - 0.3, 0, 0.5, 0), 0x202226));
  body.push(part(box(0.16, 0.28, W + 0.02, f + 0.02, 0.62, 0), TRIM));
  const wr = 0.5;
  for (const sx of [f - 1.1, -1.6, -2.7]) {
    for (const sz of [1, -1]) {
      body.push(part(cyl(wr, 0.32, sx, wr, sz * (W / 2 - 0.15), 'z', 14), TIRE));
      body.push(part(cyl(wr * 0.5, 0.34, sx, wr, sz * (W / 2 - 0.15), 'z', 10), HUB));
    }
  }
  lights.push(part(box(0.05, 0.16, 0.36, f + 0.02, 0.95, W / 2 - 0.3), HEAD));
  lights.push(part(box(0.05, 0.16, 0.36, f + 0.02, 0.95, -(W / 2 - 0.3)), HEAD));
  lights.push(part(box(0.06, 0.2, 0.36, -L / 2 + 0.01, 0.95, W / 2 - 0.3), TAIL));
  lights.push(part(box(0.06, 0.2, 0.36, -L / 2 + 0.01, 0.95, -(W / 2 - 0.3)), TAIL));
  blinkR.push(part(box(0.07, 0.12, 0.16, -L / 2, 1.2, W / 2 - 0.12), BLINK));
  blinkR.push(part(box(0.07, 0.12, 0.16, f + 0.03, 0.75, W / 2 - 0.1), BLINK));
  blinkL.push(part(box(0.07, 0.12, 0.16, -L / 2, 1.2, -(W / 2 - 0.12)), BLINK));
  blinkL.push(part(box(0.07, 0.12, 0.16, f + 0.03, 0.75, -(W / 2 - 0.1)), BLINK));
  return { body, lights, blinkL, blinkR, dims: { L, W, H: 3.0 } };
}

function busParts(color) {
  const L = 11, W = 2.5, f = L / 2;
  const body = [], lights = [], blinkL = [], blinkR = [];
  body.push(part(box(L, 2.75, W, 0, 0.35 + 1.375, 0), color, 1));
  body.push(part(box(L - 0.2, 0.25, W + 0.01, 0, 3.0, 0), 0xf0f0ee));
  body.push(part(box(L - 1.6, 0.95, W + 0.03, -0.4, 2.05, 0), GLASS));
  body.push(part(box(0.05, 1.45, W - 0.15, f + 0.01, 2.0, 0), GLASS));
  body.push(part(box(0.06, 1.4, W - 0.25, -L / 2 - 0.01, 2.15, 0), GLASS));
  body.push(part(box(L + 0.02, 0.3, W + 0.02, 0, 0.5, 0), 0x2a2c31));
  const wr = 0.5;
  for (const sx of [f - 2.2, -f + 2.6]) {
    for (const sz of [1, -1]) {
      body.push(part(cyl(wr, 0.32, sx, wr, sz * (W / 2 - 0.2), 'z', 14), TIRE));
      body.push(part(cyl(wr * 0.5, 0.34, sx, wr, sz * (W / 2 - 0.2), 'z', 10), HUB));
    }
  }
  lights.push(part(box(0.05, 0.16, 0.36, f + 0.02, 0.85, W / 2 - 0.3), HEAD));
  lights.push(part(box(0.05, 0.16, 0.36, f + 0.02, 0.85, -(W / 2 - 0.3)), HEAD));
  lights.push(part(box(0.06, 0.3, 0.3, -L / 2 - 0.01, 0.95, W / 2 - 0.25), TAIL));
  lights.push(part(box(0.06, 0.3, 0.3, -L / 2 - 0.01, 0.95, -(W / 2 - 0.25)), TAIL));
  blinkR.push(part(box(0.07, 0.16, 0.18, -L / 2 - 0.02, 1.3, W / 2 - 0.18), BLINK));
  blinkR.push(part(box(0.07, 0.12, 0.18, f + 0.03, 0.85, W / 2 - 0.1), BLINK));
  blinkL.push(part(box(0.07, 0.16, 0.18, -L / 2 - 0.02, 1.3, -(W / 2 - 0.18)), BLINK));
  blinkL.push(part(box(0.07, 0.12, 0.18, f + 0.03, 0.85, -(W / 2 - 0.1)), BLINK));
  return { body, lights, blinkL, blinkR, dims: { L, W, H: 3.15 } };
}

function bikeParts() {
  const body = [], lights = [], blinkL = [], blinkR = [];
  const WHITE = 0xf2f3f5, DARK = 0x2a2d33;
  for (const x of [0.75, -0.75]) {
    body.push(part(cyl(0.33, 0.15, x, 0.33, 0, 'z', 16), TIRE));
    body.push(part(cyl(0.2, 0.17, x, 0.33, 0, 'z', 10), HUB));
  }
  body.push(part(box(0.95, 0.36, 0.36, 0, 0.55, 0), DARK));
  body.push(part(box(0.58, 0.26, 0.4, 0.12, 0.88, 0), WHITE));
  body.push(part(box(0.62, 0.12, 0.34, -0.38, 0.9, 0), 0x111111));
  body.push(part(extrude([[0.3, 0.55], [0.86, 0.72], [0.98, 1.02], [0.7, 1.3], [0.32, 1.12]], 0.62), WHITE));
  body.push(part(extrude([[0.66, 1.27], [0.76, 1.29], [0.62, 1.58], [0.53, 1.54]], 0.48), GLASS));
  body.push(part(box(0.5, 0.42, 0.2, -0.56, 0.76, 0.4), WHITE));
  body.push(part(box(0.5, 0.42, 0.2, -0.56, 0.76, -0.4), WHITE));
  body.push(part(box(0.56, 0.12, 0.28, -0.72, 0.98, 0), WHITE));
  body.push(part(cyl(0.05, 0.62, -0.45, 0.42, 0.24, 'x', 8), 0x9a9da3));
  body.push(part(box(0.06, 0.06, 0.82, 0.44, 1.16, 0), 0x111111));
  body.push(part(box(0.12, 0.5, 0.06, 0.72, 0.55, 0.08), DARK));
  body.push(part(box(0.12, 0.5, 0.06, 0.72, 0.55, -0.08), DARK));
  lights.push(part(box(0.04, 0.12, 0.22, 0.98, 0.98, 0), HEAD));
  lights.push(part(box(0.08, 0.1, 0.1, 0.72, 1.24, 0.27), RED_LAMP));
  lights.push(part(box(0.08, 0.1, 0.1, 0.72, 1.24, -0.27), RED_LAMP));
  lights.push(part(box(0.06, 0.12, 0.12, 0.58, 1.62, 0), RED_LAMP));
  lights.push(part(box(0.04, 0.08, 0.16, -1.0, 1.0, 0), TAIL));
  blinkR.push(part(box(0.06, 0.05, 0.06, -0.98, 0.98, 0.14), BLINK));
  blinkL.push(part(box(0.06, 0.05, 0.06, -0.98, 0.98, -0.14), BLINK));
  return { body, lights, blinkL, blinkR, dims: { L: 2.2, W: 0.85, H: 1.62 } };
}

// ---------------------------------------------------------------
// モデル定義
// ---------------------------------------------------------------
function buildParts(model, color) {
  switch (model) {
    case 'truck': return truckParts(color);
    case 'bus': return busParts(color);
    case 'policeBike': return bikeParts();
    case 'policeSedan': return carParts(PROFILES.sedan, 0xf4f5f7, { police: true });
    case 'policeSports': return carParts(PROFILES.sports, 0xf4f5f7, { police: true });
    case 'policeSUV': return carParts({ ...PROFILES.suv, L: 4.95, W: 2.0, H: 1.86 }, 0xf4f5f7, { police: true });
    case 'policeWagon': return carParts(PROFILES.wagon, 0xf4f5f7, { police: true });
    case 'policeCompact': return carParts({ ...PROFILES.compact, L: 4.0 }, 0xf4f5f7, { police: true });
    default: return carParts(PROFILES[model] || PROFILES.sedan, color);
  }
}

const geoCache = new Map();
function finalize(list) {
  if (!list.length) return null;
  const g = mergeGeometries(list, false);
  g.rotateY(Math.PI / 2); // +X(前) → -Z(前)
  g.computeBoundingSphere();
  return g;
}

export function getModelGeometry(model) {
  if (geoCache.has(model)) return geoCache.get(model);
  const p = buildParts(model, 0xffffff);
  const entry = {
    body: finalize(p.body), lights: finalize(p.lights),
    blinkL: finalize(p.blinkL), blinkR: finalize(p.blinkR), dims: p.dims,
  };
  geoCache.set(model, entry);
  return entry;
}

// ---------------------------------------------------------------
// マテリアル（共有）
// ---------------------------------------------------------------
export const SharedMats = {
  body: new THREE.MeshLambertMaterial({ vertexColors: true }),
  lights: new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xb0b0b0 }),
  lightsBrake: new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xffffff }),
  blink: new THREE.MeshBasicMaterial({ color: 0xffb02e }),
};
SharedMats.lightsBrake.color.setScalar(2.2);

export function setNightLights(night) {
  SharedMats.lights.color.setScalar(0.62 + night * 0.9);
}

export function createVehicleMesh(model, colorHex = 0xffffff, material = SharedMats.body) {
  const geo = getModelGeometry(model);
  const group = new THREE.Group();
  const bodyGeo = geo.body.clone();
  const body = new THREE.Mesh(bodyGeo, material);
  group.add(body);
  const lights = new THREE.Mesh(geo.lights, SharedMats.lights);
  group.add(lights);
  const bl = new THREE.Mesh(geo.blinkL, SharedMats.blink);
  const br = new THREE.Mesh(geo.blinkR, SharedMats.blink);
  bl.visible = br.visible = false;
  group.add(bl, br);
  group.userData = { body, lights, blinkL: bl, blinkR: br, dims: geo.dims, model };
  recolorVehicle(group, colorHex);
  return group;
}

export function recolorVehicle(group, hex) {
  const g = group.userData.body.geometry;
  const col = g.attributes.color;
  const flag = g.attributes.bodyFlag;
  _c.set(hex);
  for (let i = 0; i < col.count; i++) {
    if (flag.array[i] > 0.5) col.setXYZ(i, _c.r, _c.g, _c.b);
  }
  col.needsUpdate = true;
}

export function disposeVehicleMesh(group) {
  group.userData.body.geometry.dispose();
}

export const TRAFFIC_COLORS = [
  0xeeeeec, 0xeeeeec, 0x1a1c21, 0x1a1c21, 0x9aa1a8, 0x9aa1a8, 0x7d8188, 0x2d4f8a, 0x8a1f24,
  0x3c5d45, 0xb8a98a, 0x5a3a2a, 0x2f6d8f, 0xd9d2c0, 0x4a4f57,
];
export const BUS_COLORS = [0x2f7d4f, 0x2a5fa8, 0xd88a1e, 0xb02a2a, 0xe8e6de];

// ---------------------------------------------------------------
// 出動車両のイラスト（左斜め前45度）を3Dモデルから生成
// ---------------------------------------------------------------
export function renderVehiclePortraits(width = 560, height = 360) {
  const out = {};
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch (e) {
    return out;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x2a3648, 1.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-6, 9, -4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x7fb0ff, 1.4);
  rim.position.set(6, 3, 6);
  scene.add(rim);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.25 });
  // 地面の影（擬似）
  const shadowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.65)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const cam = new THREE.PerspectiveCamera(28, width / height, 0.1, 100);

  for (const v of CONFIG.vehicles) {
    const mesh = createVehicleMesh(v.model, 0xffffff, mat);
    mesh.userData.lights.material = new THREE.MeshBasicMaterial({ vertexColors: true });
    scene.add(mesh);
    const d = mesh.userData.dims;
    shadow.scale.set(d.W * 1.7, d.L * 1.25, 1);
    shadow.position.y = 0.01;
    // 左斜め前45度：車の前方は -Z、左は -X
    const dist = Math.max(d.L, 2.9) * 1.62 + 0.6;
    const ang = Math.PI / 4;
    cam.position.set(-Math.sin(ang) * dist, d.H * 0.95 + 0.9, -Math.cos(ang) * dist);
    cam.lookAt(0, d.H * 0.4, 0);
    renderer.render(scene, cam);
    out[v.id] = renderer.domElement.toDataURL('image/png');
    scene.remove(mesh);
    disposeVehicleMesh(mesh);
  }
  mat.dispose();
  shadowTex.dispose();
  renderer.dispose();
  try { renderer.forceContextLoss(); } catch (e) { /* noop */ }
  return out;
}
