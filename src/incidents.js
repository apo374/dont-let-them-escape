// 事件（すべて架空）のランダム生成
import { pick, randInt } from './utils.js';

// report: 「〇〇付近で」に続く通報内容 / who: 逃げている人・車 / flee: その後の状況
// 無線文では「は」を {WA} と書く（読み上げで「わ」と読ませるため）
const CRIMES = {
  easy: [
    { name: '速度超過', detail: '法定速度を大幅に超えて走行中', report: '大幅な速度超過の車両を確認', who: '違反車両', flee: '停止の指示を無視して走行を続けています' },
    { name: '信号無視', detail: '赤信号を無視して交差点を通過', report: '赤信号を無視して交差点に進入した車両あり', who: '違反車両', flee: 'そのまま走り去りました' },
    { name: '一時停止違反', detail: '停止線を無視し、停止命令にも応じず走行中', report: '一時停止を無視した車両あり', who: '違反車両', flee: '停止命令に応じず走行中です' },
    { name: '危険な車線変更', detail: '合図なしの急な車線変更を繰り返している', report: '急な車線変更を繰り返す危険な車両あり', who: '当該車両', flee: '現在も周囲の車をかわしながら走行中です' },
    { name: '整備不良車両の逃走', detail: '検問を振り切って走行中', report: '整備不良の車両が検問を突破', who: '当該車両', flee: '制止を振り切って走行中です' },
  ],
  normal: [
    { name: 'ひき逃げ事件', detail: '歩行者と接触後、救護せずに逃走', report: 'ひき逃げ事件が発生', who: '被疑車両', flee: '負傷者を救護せずに逃走しています' },
    { name: '車両盗難事件', detail: '駐車場から盗まれた車両が走行中', report: '車両盗難事件が発生', who: '盗難車両', flee: '現在も走行中です' },
    { name: 'あおり運転', detail: '後続車への執拗な妨害運転の通報', report: '悪質なあおり運転をする車両あり', who: '被疑車両', flee: '後続車への妨害を続けながら走行中です' },
    { name: '当て逃げ事件', detail: '駐車車両に衝突後、そのまま逃走', report: '当て逃げ事件が発生', who: '被疑車両', flee: '駐車車両に衝突したまま走り去りました' },
  ],
  hard: [
    { name: '銀行強盗事件', detail: '覆面の男2名が現金を奪い車両で逃走', report: '銀行強盗事件が発生', who: '犯人', flee: '現金を奪い、車両で逃走中です' },
    { name: '宝石店強盗事件', detail: 'ショーケースを破壊し宝石を強奪して逃走', report: '宝石店強盗事件が発生', who: '犯人', flee: '宝石を奪い、車両で逃走中です' },
    { name: '現金輸送車強盗事件', detail: '輸送中の現金を奪い高速で逃走中', report: '現金輸送車が襲撃される事件が発生', who: '犯人グループ', flee: '現金を奪い、車両で逃走中です' },
    { name: '指名手配犯の逃走', detail: '職務質問を振り切り車両で逃走', report: '指名手配中の男を発見', who: '男', flee: '職務質問を振り切り、車両で逃走中です' },
    { name: '脱走犯の追跡', detail: '移送中に逃走し、車両を奪って走行中', report: '移送中の容疑者が脱走', who: '容疑者', flee: '付近の車両を奪って逃走中です' },
  ],
};

const COLORS = [
  { name: '赤色', hex: 0xb3121b },
  { name: '黒色', hex: 0x15171c },
  { name: '白色', hex: 0xe8e8e4 },
  { name: '銀色', hex: 0x9aa1a8 },
  { name: '青色', hex: 0x1f4fa8 },
  { name: '黄色', hex: 0xe0b419 },
  { name: '緑色', hex: 0x1f6b3c },
  { name: 'オレンジ色', hex: 0xe0661c },
];

const BODY = [
  { name: 'セダン', model: 'sedan' },
  { name: 'スポーツカー', model: 'sports' },
  { name: 'SUV', model: 'suv' },
  { name: 'ワゴン車', model: 'minivan' },
  { name: 'コンパクトカー', model: 'compact' },
];

const ROADS = ['幹線道路', '湾岸線', '第二環状線', '国道架空1号', '臨港バイパス', '山麓線', '中央通り'];
const DIRS = ['北', '南', '東', '西', '下り', '上り'];
const AREAS = ['桜ヶ丘', '港南', '緑町', '東雲', '星見台', '川端', '新浜', '若葉台'];
const PLATE_KANA = ['さ', 'す', 'せ', 'そ', 'た', 'ち', 'つ', 'て', 'と', 'な', 'に', 'ぬ', 'ね', 'の', 'は', 'ひ', 'ふ', 'ほ', 'ま', 'み', 'む', 'め', 'も', 'や', 'ゆ', 'よ', 'ら', 'る', 'ろ'];

function makeIncident(difficulty) {
  const crime = pick(CRIMES[difficulty]);
  const color = pick(COLORS);
  const body = pick(BODY);
  const road = pick(ROADS);
  const dir = pick(DIRS);
  const area = pick(AREAS);
  const plate = `${pick(PLATE_KANA)} ${randInt(10, 99)}-${randInt(10, 99)}`;
  const code = `${['E', 'N', 'H'][['easy', 'normal', 'hard'].indexOf(difficulty)]}-${randInt(100, 999)}`;
  const urgent = difficulty === 'hard' ? '至急、至急！ ' : '';

  // 助詞の「は」は {WA} と書き、字幕では「は」、読み上げでは「わ」にする
  // （音声合成が助詞の「は」を「ハ」と読むことがあるため。ナンバーのかな「は」は対象外）
  const [p1, p2] = plate.split(' ');
  const [n1, n2] = p2.split('-');
  const tmpl = [
    `${urgent}こちら警察本部。通報あり！ ${area}付近で${crime.report}。${crime.who}{WA}${crime.flee}。付近の警察車両{WA}至急出動願います！`,
    `逃走車両{WA}${color.name}の${body.name}。ナンバー{WA}{PLATE}。現在、${road}を${dir}方向へ逃走中です。追跡を開始してください！`,
  ];
  const lines = tmpl.map((t) => t.replaceAll('{WA}', 'は').replace('{PLATE}', plate));
  const speech = tmpl.map((t) => t.replaceAll('{WA}', 'わ').replace('{PLATE}', `、${p1}、${n1}の${n2}`));

  return {
    difficulty,
    code,
    title: crime.name,
    detail: crime.detail,
    area,
    road,
    plate,
    color,
    body,
    carDesc: `${color.name}の${body.name}`,
    radioLines: lines,
    radioSpeech: speech,
    shortRadio: `逃走車両は${color.name}の${body.name}。追跡を開始せよ！`,
  };
}

export function generateIncidents() {
  return ['easy', 'normal', 'hard'].map(makeIncident);
}
