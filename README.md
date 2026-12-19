# 逃がすな。

警察車両を運転し、交通量の多い道路で一般車両を避けながら逃走車両を追跡・確保する、一人称視点の3Dカーチェイスゲーム。
スマートフォン縦画面・指1本で遊べる。ログイン・課金なし。事件はすべて架空。

**プレイ：** https://apo374.github.io/dont-let-them-escape/

## 遊び方

- 画面に触れた位置を基準に、指を **上＝加速 / 下＝ブレーキ / 左右＝移動**（斜めで同時操作）
- 一般車両のすぐ横をぶつからずに追い越すと **NEAR MISS!**（すり抜けブースト）で加速
- 逃走車両（赤い▼）に **10m以内まで近づき、3秒間キープ** すると確保
- 確保までのタイムは難易度ごとにランキング（全車両まとめて上位10件、この端末に保存）
- 耐久値ゼロ（白バイは1回の衝突）、または **500m** 離されるとゲームオーバー
- 右下の **急ブレーキ** ボタン（PCはスペースキー）で強くブレーキ
- PC：W/A/S/D または矢印キー

## 技術構成

- HTML / CSS / JavaScript（ES Modules、ビルド不要）
- 3D描画：Three.js r160（`vendor/` に同梱。CDN不要）
- サウンド：Web Audio API でBGM・効果音をすべてプログラム生成、音声は Speech Synthesis API（日本語）
- 外部API・サーバー・APIキー不要。GitHub Pages のサブディレクトリでも動くよう、すべて相対パス

## ファイル構成

| ファイル | 役割 |
|---|---|
| `index.html` | メインHTML（全画面のDOM） |
| `styles/main.css` | 画面デザイン |
| `src/config.js` | **ゲームバランス設定（ここを編集して調整）** |
| `src/main.js` | ゲーム全体の管理・状態遷移・メインループ |
| `src/input.js` | タッチ（フローティング仮想ジョイスティック）・キーボード |
| `src/player.js` | プレイヤー車両の物理・一人称カメラ |
| `src/vehicles.js` | 車両性能の換算・低ポリ3D車両モデル・車両イラスト生成 |
| `src/traffic.js` | 一般車両の生成・挙動（プール方式） |
| `src/target.js` | 逃走車両の挙動・目印・停車演出 |
| `src/world.js` | 道路・街並み（市街地/郊外/高速/トンネル/山間部）・天候・時間帯 |
| `src/collision.js` | 衝突・すり抜け判定 |
| `src/audio.js` | BGM・効果音・音声 |
| `src/ui.js` | 画面表示・画面遷移 |
| `src/cockpit.js` | 車内（ハンドル・速度計・耐久値・ガラスのヒビ） |
| `src/fx.js` | スピードライン・雨粒とワイパー・煙 |
| `src/incidents.js` | 事件（架空）のランダム生成 |
| `src/ranking.js` | ハイスコア（確保タイム）ランキング |
| `src/utils.js` | 共通関数 |
| `assets/` | アイコン |
| `vendor/` | Three.js（MITライセンス） |

## ゲームバランスの調整

`src/config.js` の数値を書き換えて保存するだけで反映される。主な項目：

- `stars`：星（1〜5）→ 実性能（最高速度km/h・加速度・左右移動速度・当たり判定の横幅）の換算表
- `vehicles`：6車種の星の数・ブレーキ・衝突時の減速倍率・視点の高さなど
- `nearMiss`：すり抜け判定距離・ブースト量（固定）・ブースト上限・演出時間
- `collision`：衝突時の減速・再判定防止時間
- `capture` / `lose`：確保距離・確保時間・見失い距離・警告距離
- `difficulty.easy / normal / hard`：交通量・一般車両の速度・車線変更頻度・道を譲る確率・逃走車両の速度と挙動
- `traffic`：車種ごとの寸法・出現率・速度倍率
- `world`：環境の切り替わり距離・天候変化の頻度・霧の視界
- `audio`：各種音量
- `quality`：描画距離・視野角・解像度の自動調整

## ローカルで起動

ES Modules を使うため、`file://` ではなくローカルサーバーで開く。

```bash
python3 -m http.server 8000
# → http://localhost:8000/ を開く
```

## GitHub Pages で公開

1. このリポジトリの **Settings → Pages** を開く
2. **Build and deployment → Source** を「Deploy from a branch」にする
3. **Branch** を `main`、フォルダを `/ (root)` にして **Save**
4. 数分後に https://apo374.github.io/dont-let-them-escape/ で公開される

ビルド工程はないので、`main` にプッシュするたびに自動で反映される。
