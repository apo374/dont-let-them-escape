// ハイスコア（確保までのタイム）ランキング
// 車両別ではなく、難易度ごとに全車両をまとめて記録する。保存先はこの端末のブラウザ（localStorage）
const KEY = 'nigasuna.ranking.v1';
export const RANKING_SIZE = 10;
const DIFFS = ['easy', 'normal', 'hard'];

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d && typeof d === 'object') {
      for (const k of DIFFS) if (!Array.isArray(d[k])) d[k] = [];
      return d;
    }
  } catch (e) { /* noop */ }
  return { easy: [], normal: [], hard: [] };
}

function save(d) {
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* noop */ }
}

export function getRanking(diff) {
  return load()[diff] || [];
}

// 記録を追加し、順位（1始まり、圏外なら0）と記録IDを返す
export function addRecord(diff, { time, vehicleId, vehicleName }) {
  const d = load();
  const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const list = d[diff];
  list.push({ id, time, vehicleId, vehicleName, date: Date.now() });
  list.sort((a, b) => a.time - b.time);
  d[diff] = list.slice(0, RANKING_SIZE);
  save(d);
  const rank = d[diff].findIndex((r) => r.id === id) + 1;
  return { rank, id };
}

export function formatSec(t) {
  return `${t.toFixed(2)}秒`;
}
