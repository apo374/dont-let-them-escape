// =============================================================
// 逃がすな。 — ゲームバランス設定
// このファイルの数値を編集するだけで、ゲームバランスを調整できる。
// 単位: 距離 m / 速度 km/h（※m/s と書いたものは m/s）/ 時間 秒
// =============================================================

export const CONFIG = {
  // ---------------------------------------------------------
  // 星（1〜5）→ 実際の性能への換算表
  // ---------------------------------------------------------
  stars: {
    topSpeedKmh: { 1: 150, 2: 168, 3: 192, 4: 212, 5: 238 }, // 最高速度
    accel: { 1: 3.6, 2: 4.6, 3: 6.0, 4: 7.6, 5: 9.6 },        // 加速力 (m/s²)
    // 操作性：左右の最大移動速度 (m/s) と反応の速さ (1/s)
    lateralSpeed: { 1: 6.0, 2: 7.0, 3: 8.6, 4: 10.2, 5: 12.0 },
    lateralResponse: { 1: 3.0, 2: 3.6, 3: 5.0, 4: 6.8, 5: 9.0 },
    // すり抜け性能：当たり判定の横幅 (m)
    hitWidth: { 1: 2.05, 2: 1.9, 3: 1.74, 4: 1.58, 5: 0.84 },
  },

  // ---------------------------------------------------------
  // 出動車両（星の数は上の換算表で実性能に反映される）
  // durability の星 = ゲームオーバーまでの衝突回数
  // ---------------------------------------------------------
  vehicles: [
    {
      id: 'balance', name: 'バランス型', type: 'セダン型パトカー', model: 'policeSedan',
      stars: { top: 3, accel: 3, durability: 3, handling: 3, slip: 3 },
      length: 4.75, brake: 15, collisionSlowMul: 1.0, recoveryMul: 1.0,
      eyeHeight: 1.18, eyeOffsetX: 0.36,
      features: ['一般的なセダンタイプのパトカー', '全体的に平均的な性能', '初心者でも扱いやすい'],
      cockpit: { wheel: 'round', dash: '#1a2333', accent: '#7fa8d8' },
    },
    {
      id: 'speed', name: 'スピード型', type: 'スポーツ型パトカー', model: 'policeSports',
      stars: { top: 5, accel: 4, durability: 2, handling: 2, slip: 3 },
      length: 4.5, brake: 16, collisionSlowMul: 1.1, recoveryMul: 1.0,
      eyeHeight: 0.98, eyeOffsetX: 0.38,
      features: ['スポーツカータイプのパトカー', '最高速度が非常に高い', '耐久力と操作性は低め'],
      cockpit: { wheel: 'sport', dash: '#14161c', accent: '#ff4d4d' },
    },
    {
      id: 'tough', name: '耐久型', type: '大型SUV警察車両', model: 'policeSUV',
      stars: { top: 2, accel: 2, durability: 5, handling: 2, slip: 1 },
      length: 4.95, brake: 13, collisionSlowMul: 0.65, recoveryMul: 1.0,
      eyeHeight: 1.55, eyeOffsetX: 0.42,
      features: ['大型SUVタイプの警察車両', '衝突に強い（5回まで耐える）', '車幅が広くすり抜けは苦手'],
      cockpit: { wheel: 'heavy', dash: '#20242a', accent: '#9cc48a' },
    },
    {
      id: 'stable', name: '安定型', type: '高性能セダン', model: 'policeWagon',
      stars: { top: 3, accel: 3, durability: 3, handling: 5, slip: 3 },
      length: 4.85, brake: 17, collisionSlowMul: 1.0, recoveryMul: 1.0,
      eyeHeight: 1.15, eyeOffsetX: 0.36,
      features: ['安定した走行性能', 'ハンドリング性能が高い', '細かな左右移動がしやすい'],
      cockpit: { wheel: 'classic', dash: '#18202c', accent: '#62d0ff' },
    },
    {
      id: 'accel', name: '加速型', type: 'コンパクト警察車両', model: 'policeCompact',
      stars: { top: 3, accel: 5, durability: 2, handling: 3, slip: 4 },
      length: 4.0, brake: 16, collisionSlowMul: 0.8, recoveryMul: 1.25,
      eyeHeight: 1.2, eyeOffsetX: 0.34,
      features: ['コンパクトな警察車両', '加速力が非常に高い', '衝突による減速から復帰しやすい'],
      cockpit: { wheel: 'small', dash: '#1c1f2b', accent: '#ffc640' },
    },
    {
      id: 'bike', name: '白バイ', type: '警察用大型バイク', model: 'policeBike',
      stars: { top: 4, accel: 5, durability: 1, handling: 5, slip: 5 },
      length: 2.2, brake: 15, collisionSlowMul: 1.0, recoveryMul: 1.0,
      eyeHeight: 1.42, eyeOffsetX: 0.0,
      features: ['車幅が非常に狭く、すり抜け性能抜群', '加速力・操作性も高い', '一度でも衝突すると即ゲームオーバー'],
      cockpit: { wheel: 'bike', dash: '#111', accent: '#ff3b3b' },
      isBike: true,
    },
  ],

  // ---------------------------------------------------------
  // プレイヤー共通
  // ---------------------------------------------------------
  player: {
    startSpeedKmh: 72,
    coastDrag: 0.9,          // 指を離したときの惰性減速 (m/s²)
    airDragCoef: 0.00012,    // 速度の2乗に比例する抵抗
    minControlSpeedKmh: 20,  // これ以下では左右移動が鈍くなる
    wallSlowPerSec: 0.25,    // 道路端に擦れたときの減速率
    emergencyBrakeMul: 1.7,  // 急ブレーキボタンの強さ（通常ブレーキ×この倍率）
  },

  // ---------------------------------------------------------
  // 操作（仮想ジョイスティック）
  // ---------------------------------------------------------
  input: {
    radiusRatio: 0.17,   // 画面短辺に対する最大入力距離の割合
    deadzone: 0.14,      // デッドゾーン（0〜1）
    curve: 1.25,         // 入力カーブ（1で線形、大きいほど微調整しやすい）
  },

  // ---------------------------------------------------------
  // すり抜けブースト（NEAR MISS）
  // ---------------------------------------------------------
  nearMiss: {
    lateralDistance: 1.25,  // 判定距離：車体の横の隙間がこれ以下ならすり抜け成功 (m)
    boostAmountKmh: 20,     // 固定のブースト量
    boostCapMul: 1.24,      // ブースト時の上限速度＝最高速度×この倍率
    boostDecay: 2.6,        // 最高速度を超えた分の減衰 (m/s²)
    fxDuration: 0.9,        // 演出時間
    fovKick: 9,             // 視野角の拡大量（度）
    comboWindow: 3.0,       // 連続すり抜けとみなす時間
  },

  // ---------------------------------------------------------
  // 衝突
  // ---------------------------------------------------------
  collision: {
    damage: 1,              // 1回の衝突のダメージ（固定）
    slowFactor: 0.38,       // 正面衝突時に失う速度の割合
    sideSlowFactor: 0.18,   // 側面接触時に失う速度の割合
    invulnTime: 1.3,        // 再判定防止時間
    shake: 0.55,
  },

  // ---------------------------------------------------------
  // 確保・ゲームオーバー
  // ---------------------------------------------------------
  capture: {
    distance: 10,     // 確保距離 (m)
    holdTime: 3,      // 確保に必要な維持時間 (秒)
  },
  lose: {
    distance: 500,     // ゲームオーバーとなる逃走距離 (m)
    warnDistance: 380, // 警告開始距離 (m)
  },

  // ---------------------------------------------------------
  // 難易度
  // ---------------------------------------------------------
  difficulty: {
    easy: {
      label: 'EASY', color: '#3ddc84',
      trafficCount: 13,
      trafficSpeedKmh: [48, 78],
      laneChangeInterval: [9, 18],
      speedChangeInterval: [6, 12],
      speedVariation: 0.08,
      yieldChance: 0.65,
      minSpawnGap: 30,
      targetSpeedKmh: 112,
      targetVariation: 0.10,
      targetPhaseTime: [4, 8],
      targetLaneChangeInterval: [6, 11],
      targetLateralSpeed: 2.4,
      targetEvadeChance: 0.0,
      startGap: 85,
    },
    normal: {
      label: 'NORMAL', color: '#ffc640',
      trafficCount: 21,
      trafficSpeedKmh: [52, 92],
      laneChangeInterval: [5, 11],
      speedChangeInterval: [4, 9],
      speedVariation: 0.14,
      yieldChance: 0.45,
      minSpawnGap: 22,
      targetSpeedKmh: 142,
      targetVariation: 0.2,
      targetPhaseTime: [3, 6],
      targetLaneChangeInterval: [3, 7],
      targetLateralSpeed: 3.3,
      targetEvadeChance: 0.35,
      startGap: 105,
    },
    hard: {
      label: 'HARD', color: '#ff4d4d',
      trafficCount: 31,
      trafficSpeedKmh: [56, 102],
      laneChangeInterval: [3, 7],
      speedChangeInterval: [2.5, 6],
      speedVariation: 0.2,
      yieldChance: 0.28,
      minSpawnGap: 16,
      targetSpeedKmh: 166,
      targetVariation: 0.27,
      targetPhaseTime: [2, 4.5],
      targetLaneChangeInterval: [1.6, 4],
      targetLateralSpeed: 4.3,
      targetEvadeChance: 0.7,
      startGap: 125,
    },
  },

  // 逃走車両が離れすぎた時の減速（無限に逃げないための補正。加速はしない）
  targetAssist: {
    farDistance: 300, farMul: 0.9,
    veryFarDistance: 410, veryFarMul: 0.8,
    accel: 4.2,   // m/s²
    decel: 7.0,   // m/s²
  },

  // ---------------------------------------------------------
  // 一般車両
  // ---------------------------------------------------------
  traffic: {
    poolSize: 34,
    spawnAhead: [330, 430],   // 前方の出現範囲
    despawnBehind: 55,
    despawnAhead: 540,
    followTimeGap: 0.9,       // 前方車両との車間（秒）
    followMinGap: 6,          // 最低車間 (m)
    accel: 2.6, decel: 7.5,
    laneChangeSpeed: 2.0,     // 車線変更時の横移動速度 (m/s)
    blinkLead: 1.2,           // 車線変更前のウインカー時間
    yieldDetectDistance: 65,  // パトカー接近を検知する距離
    yieldSlowMul: 0.72,       // 減速して譲るときの速度倍率
    // 全車線ふさがり（壁）防止：プレイヤー前方でこの車線数以上が横並びになったら車間をばらす
    wallLanes: 3,
    wallCheckAhead: [15, 170],
    wallWindow: 9,            // 横並びとみなす前後距離 (m)
    wallSpread: 0.22,         // ばらすときの速度変化（±割合）
    // 車種ごとの寸法・出現率・速度倍率
    types: {
      kei:     { label: '軽自動車', weight: 16, length: 3.4, width: 1.48, speedMul: 0.95 },
      compact: { label: 'コンパクトカー', weight: 18, length: 3.95, width: 1.7, speedMul: 1.0 },
      sedan:   { label: 'セダン', weight: 20, length: 4.7, width: 1.8, speedMul: 1.05 },
      suv:     { label: 'SUV', weight: 14, length: 4.6, width: 1.9, speedMul: 1.02 },
      minivan: { label: 'ミニバン', weight: 14, length: 4.8, width: 1.85, speedMul: 0.98 },
      truck:   { label: 'トラック', weight: 11, length: 7.8, width: 2.3, speedMul: 0.82 },
      bus:     { label: 'バス', weight: 7, length: 11, width: 2.5, speedMul: 0.8 },
    },
  },

  // ---------------------------------------------------------
  // ワールド・天候
  // ---------------------------------------------------------
  world: {
    laneCount: 4,
    laneWidth: 3.5,
    shoulder: 0.9,
    chunkLength: 40,
    chunksAhead: 13,
    chunksBehind: 1,
    zoneLength: [520, 900],
    tunnelLength: [260, 420],
    tunnelChance: 0.45,
    weatherChangeInterval: [30, 55], // 天候・時間帯が変わる可能性のある間隔
    weatherChangeChance: 0.55,
    weatherTransition: 7,
    fogFarClear: 440,
    fogFarFog: 190,     // 霧の日でも最低限見える距離
    rainDropRate: 26,   // フロントガラスの水滴の量
  },

  // ---------------------------------------------------------
  // サウンド音量（0〜1）
  // ---------------------------------------------------------
  audio: {
    master: 0.9,
    bgm: 0.3,
    sfx: 0.8,
    voice: 1.0,
    siren: 0.08,
    engine: 0.3,
    rain: 0.25,
    duckLevel: 0.28,   // 無線中のBGM音量倍率
    speechRate: 1.12,
  },

  // ---------------------------------------------------------
  // 描画品質
  // ---------------------------------------------------------
  quality: {
    maxPixelRatio: 2,
    minPixelRatio: 0.7,
    slowFrameMs: 24,     // これを超える状態が続くと解像度を下げる
    fastFrameMs: 14,
    adaptInterval: 2,
    horizontalFov: 62,   // 縦画面での横方向の視野角
    minVerticalFov: 58,
    maxVerticalFov: 98,
    drawDistance: 560,
  },
};

export const KMH = 1 / 3.6;

export function roadHalfWidth() {
  const w = CONFIG.world;
  return (w.laneCount * w.laneWidth) / 2;
}

export function laneCenter(i) {
  const w = CONFIG.world;
  return -roadHalfWidth() + w.laneWidth * (i + 0.5);
}
