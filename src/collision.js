// 衝突判定とすり抜け（NEAR MISS）判定
import { CONFIG } from './config.js';

function resolve(player, o, rel, dx, overlapX, overlapS, prevRel, events, time, isTarget) {
  const C = CONFIG.collision;
  const mul = player.spec.collisionSlowMul;
  const prevOverlapS = (player.length + o.L) / 2 - Math.abs(prevRel);
  const longitudinal = prevOverlapS <= 0.15 || overlapX > overlapS + 0.4;
  if (longitudinal && rel < 0) {
    // 追突（前方の車にぶつかった）
    player.s = o.s - (player.length + o.L) / 2 - 0.03;
    player.v = Math.min(player.v * (1 - C.slowFactor * mul), Math.max(0, o.v * 0.94));
    if (!isTarget) o.v += 1.5;
  } else if (longitudinal) {
    // 後方から接触された
    o.s = player.s - (player.length + o.L) / 2 - 0.03;
    o.v = Math.min(o.v, player.v * 0.9);
  } else {
    // 側面接触
    const dir = Math.sign(dx) || 1;
    player.x += dir * (overlapX + 0.05);
    player.vx = dir * 2.5;
    player.v *= 1 - C.sideSlowFactor * mul;
    if (!isTarget) { o.x -= dir * 0.15; o.targetX -= dir * 0.05; }
  }
  if (player.invuln <= 0) {
    player.invuln = C.invulnTime;
    player.hp = Math.max(0, player.hp - C.damage);
    player.collisions++;
    player.hit(longitudinal ? 1 : 0.7);
    events.push({ type: 'hit', strong: longitudinal });
  } else {
    player.hit(0.3);
  }
  o.lastHit = time;
}

export function processCollisions(player, traffic, target, time, events, enabled = true) {
  const NM = CONFIG.nearMiss;
  const pw = player.width;
  for (const c of traffic.activeCars) {
    if (!c.active) continue;
    const rel = player.s - c.s;
    const dx = player.x - c.x;
    const prevRel = c.prevRel ?? rel;
    if (enabled) {
      const overlapX = (pw + c.W) / 2 - Math.abs(dx);
      const overlapS = (player.length + c.L) / 2 - Math.abs(rel);
      if (overlapX > 0 && overlapS > 0) {
        resolve(player, c, rel, dx, overlapX, overlapS, prevRel, events, time, false);
      } else if (prevRel < 0 && rel >= 0 && !c.nearMissed && time - (c.lastHit ?? -99) > 1.0) {
        // プレイヤーが一般車両を追い越した瞬間に横の隙間を判定
        const gap = Math.abs(dx) - (pw + c.W) / 2;
        if (gap > 0 && gap <= NM.lateralDistance) {
          c.nearMissed = true;
          events.push({ type: 'nearMiss', car: c, side: Math.sign(dx) });
        }
      }
    }
    c.prevRel = player.s - c.s;
  }
  if (target && enabled) {
    const rel = player.s - target.s;
    const dx = player.x - target.x;
    const prevRel = target.prevRel ?? rel;
    const overlapX = (pw + target.W) / 2 - Math.abs(dx);
    const overlapS = (player.length + target.L) / 2 - Math.abs(rel);
    if (overlapX > 0 && overlapS > 0) resolve(player, target, rel, dx, overlapX, overlapS, prevRel, events, time, true);
    target.prevRel = player.s - target.s;
  }
}
