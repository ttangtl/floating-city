import { GRID, DAY_LEN, def, type BType } from './data';
import {
  S, rt, isRaft, canPlace, canRaft, pinReady, bufCap, storageCap, buildingAt, inReach, hookPos, seaSide, working, idleWorkshop,
  dockLevel, diveLevel,
} from './game';
import { WISH_LIFE, baitMax, tankMax } from './data';
import {
  INK, drawSea, drawRaft, drawBuilding, drawSurvivor, drawPin, drawTimer, drawIcon,
  drawPickup, drawLeader, drawBoat, drawCargo, drawWish, drawIdle, drawPlay, type LeaderPose,
} from './art';

export const view = {
  W: 0, H: 0, dpr: 1,
  ox: 0, oy: 0, zoom: 0.9,
  mode: 'none' as 'none' | 'build' | 'raft',
  placing: null as BType | null,
  selected: null as number | null,
};
export const TW = () => 92 * view.zoom;

/** 地图上可点的东西（每帧刷新） */
export const hits = {
  pins: [] as { uid: number; x: number; y: number; r: number; kind: 'collect' | 'loot' | 'idle' | 'fish' | 'dive' }[],
  wishes: [] as { id: number; x: number; y: number; r: number }[],
  picks: [] as { id: number; x: number; y: number; r: number }[],
};

let g: CanvasRenderingContext2D;
let cv: HTMLCanvasElement;

export function initRender(c: HTMLCanvasElement) {
  cv = c; g = c.getContext('2d')!;
  resize();
  window.addEventListener('resize', resize);
}
export function resize() {
  const wrap = cv.parentElement!;
  const first = !view.W;
  view.W = wrap.clientWidth; view.H = wrap.clientHeight;
  view.dpr = window.devicePixelRatio || 1;
  cv.width = view.W * view.dpr; cv.height = view.H * view.dpr;
  cv.style.width = view.W + 'px'; cv.style.height = view.H + 'px';
  if (first) centerOn(...hqTile());
}
const hqTile = (): [number, number] => { const h = S.buildings.find(b => b.type === 'hq')!; return [h.c, h.r]; };
export function centerOn(c: number, r: number) {
  const T = TW();
  view.ox = view.W / 2 - (c - r) * T / 2;
  view.oy = view.H * 0.5 - (c + r) * T / 4;
}

export const toScreen = (c: number, r: number): [number, number] => {
  const T = TW();
  return [(c - r) * T / 2 + view.ox, (c + r) * T / 4 + view.oy];
};
export function toTile(x: number, y: number): [number, number] {
  const T = TW();
  const dx = (x - view.ox) / (T / 2), dy = (y - view.oy) / (T / 4);
  return [Math.round((dx + dy) / 2), Math.round((dy - dx) / 2)];
}

/** 缩放时保持手指下的点不动 */
export function zoomAt(x: number, y: number, z: number) {
  const nz = Math.max(0.55, Math.min(1.8, z));
  const k = nz / view.zoom;
  view.ox = x - (x - view.ox) * k;
  view.oy = y - (y - view.oy) * k;
  view.zoom = nz;
}
/** 别把整座城拖出屏幕 */
export function clampCamera() {
  const [hx, hy] = toScreen(GRID / 2, GRID / 2);
  const T = TW(), lim = GRID * T * 0.45;
  if (hx < view.W / 2 - lim) view.ox += view.W / 2 - lim - hx;
  if (hx > view.W / 2 + lim) view.ox -= hx - (view.W / 2 + lim);
  if (hy < view.H / 2 - lim / 2) view.oy += view.H / 2 - lim / 2 - hy;
  if (hy > view.H / 2 + lim / 2) view.oy -= hy - (view.H / 2 + lim / 2);
}

// ---------- 昼夜（只影响光线） ----------
/** 一天里的时刻 0~1：0 清晨，0.66 起天色变暗，0.76~0.92 是夜里 */
export const dayTime = () => (S.clock % DAY_LEN) / DAY_LEN;
export function nightAmount() {
  const d = dayTime();
  if (d < 0.66) return 0;
  if (d < 0.76) return (d - 0.66) / 0.1;
  if (d < 0.92) return 1;
  return 1 - (d - 0.92) / 0.08;
}
const duskAmount = () => { const d = dayTime(); return Math.max(0, 1 - Math.abs(d - 0.69) / 0.07); };

const ease = (k: number) => k * k * (3 - 2 * k);

export function draw(now: number) {
  const t = now / 1000, T = TW();
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  drawSea(g, view.W, view.H, t, view.ox, view.oy);

  // 可扩建区域的边界（淡淡的虚线菱形）
  {
    const a = toScreen(-0.5, -0.5), b = toScreen(GRID - 0.5, -0.5), c = toScreen(GRID - 0.5, GRID - 0.5), d = toScreen(-0.5, GRID - 0.5);
    g.setLineDash([6, 8]); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.lineTo(...d); g.closePath(); g.stroke(); g.setLineDash([]);
  }

  // 木筏
  const rafts = S.rafts.map(k => k.split(',').map(Number) as [number, number]).sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  for (const [c, r] of rafts) {
    const [x, y] = toScreen(c, r);
    if (x < -T || x > view.W + T || y < -T || y > view.H + T * 2) continue;
    drawRaft(g, x, y, T, (c * 7 + r * 13) & 255, { n: isRaft(c, r - 1), e: isRaft(c + 1, r), s: isRaft(c, r + 1), w: isRaft(c - 1, r) });
  }

  // 模式提示格
  const pulse = 0.35 + Math.sin(t * 5) * 0.15;
  if (view.mode === 'build' && view.placing) {
    for (const [c, r] of rafts) if (canPlace(view.placing, c, r)) diamond(c, r, `rgba(95,208,138,${pulse})`, 'rgba(40,140,80,.9)');
  }
  if (view.mode === 'raft') {
    for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) if (canRaft(c, r)) {
      diamond(c, r, `rgba(255,255,255,${pulse * 0.6})`, 'rgba(255,255,255,.9)', true);
      const [x, y] = toScreen(c, r);
      g.fillStyle = '#fff'; g.font = `900 ${Math.round(T * 0.22)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('+', x, y + 1);
    }
  }
  const sel = S.buildings.find(b => b.uid === view.selected);
  if (sel) diamond(sel.c, sel.r, 'rgba(255,255,255,.45)', '#fff');

  // 建筑、小人、漂流物、船：按纵深画
  type Item = { d: number; fn: () => void };
  const items: Item[] = [];
  for (const b of S.buildings) {
    const [x, y] = toScreen(b.c, b.r);
    items.push({ d: b.c + b.r, fn: () => drawBuilding(g, b.type, x, y, T, b.level, t + b.uid, b.level === 0) });
  }
  rt.walkers.forEach(w => {
    const [x, y] = toScreen(w.x, w.y);
    items.push({ d: w.x + w.y + 0.1, fn: () => {
      drawSurvivor(g, x, y, T, w.look, t, w.path.length > 0);
      if (w.carry) drawCargo(g, w.carry.res, x, y - T * 0.25, T);
    } });
  });

  // 漂流物
  hits.picks = [];
  for (const p of rt.pickups) {
    const [x, y] = toScreen(p.x, p.y);
    if (x < -T || x > view.W + T || y < -T || y > view.H + T) continue;
    const reach = p.hooked || inReach(p);
    items.push({ d: p.x + p.y, fn: () => drawPickup(g, p.kind, x, y, T, p.seed, t, reach) });
    if (!p.hooked) hits.picks.push({ id: p.id, x, y: y - T * 0.06, r: Math.max(24, T * 0.3) });
  }

  // 探索船：停在码头靠海的一侧；出发和返航各画几秒
  const hb = S.buildings.find(b => b.type === 'harbor' && working(b));
  if (hb) {
    const dir = seaSide(hb.c, hb.r) ?? [1, 0];
    const ex = S.exped, SAIL = 5, FAR = 9;
    let k = 0, show = true, out = false;
    if (ex) {
      const gone = ex.total - ex.left;
      if (gone < SAIL) { k = ease(gone / SAIL) * FAR; out = true; }
      else if (ex.left < SAIL) k = ease(ex.left / SAIL) * FAR;
      else show = false;
    }
    if (show) {
      const bc = hb.c + dir[0] * (0.95 + k), br = hb.r + dir[1] * (0.95 + k);
      const [x, y] = toScreen(bc, br);
      const toSea = dir[0] - dir[1] > 0 ? 1 : -1;
      const face = ex && !out ? -toSea : toSea;
      const alpha = Math.min(1, (FAR - k) / 2.5);
      items.push({ d: bc + br + 0.2, fn: () => { g.globalAlpha = alpha; drawBoat(g, x, y + T * 0.06, T, t, ex ? ex.crew : 0, face, !!ex); g.globalAlpha = 1; } });
    }
  }

  // 队长
  const L = rt.leader;
  let hand: [number, number] | null = null;
  if (L.x >= 0) {
    const [x, y] = toScreen(L.x, L.y);
    const pose: LeaderPose = L.phase === 'throw' || L.phase === 'reel' ? 'cast' : L.path.length ? 'walk' : L.helping !== null ? 'hammer' : 'stand';
    items.push({ d: L.x + L.y + 0.15, fn: () => { hand = drawLeader(g, x, y, T, t, pose, L.face); } });
  }

  items.sort((a, b) => a.d - b.d);
  for (const it of items) it.fn();

  // 钩绳
  const hk = hookPos();
  if (hk && hand) {
    const [hx0, hy0] = hand as [number, number];
    const [px, py] = toScreen(hk[0], hk[1]);
    const mx = (hx0 + px) / 2, my = Math.min(hy0, py) - T * (L.phase === 'throw' ? 0.5 : 0.12);
    for (const [col, w] of [[INK, 3.4], ['#f6ecd6', 1.6]] as const) {
      g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(hx0, hy0); g.quadraticCurveTo(mx, my, px, py - T * 0.05); g.stroke();
    }
    g.beginPath(); g.arc(px, py - T * 0.05, Math.max(3, T * 0.035), 0, Math.PI * 2); g.fillStyle = '#dfe6ec'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke();
  }

  // 天色：黄昏偏暖，夜里偏蓝，建筑亮起灯
  const night = nightAmount(), dusk = duskAmount();
  if (dusk > 0) { g.fillStyle = `rgba(255,120,40,${0.13 * dusk})`; g.fillRect(0, 0, view.W, view.H); }
  if (night > 0) {
    g.fillStyle = `rgba(10,18,52,${0.36 * night})`; g.fillRect(0, 0, view.W, view.H);
    g.globalCompositeOperation = 'lighter';
    const lamp = (x: number, y: number, rad: number, a: number) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(255,190,90,${a * night})`); gr.addColorStop(1, 'rgba(255,190,90,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    };
    for (const b of S.buildings) {
      if (!working(b)) continue;
      const [x, y] = toScreen(b.c, b.r);
      if (x < -T || x > view.W + T || y < -T || y > view.H + T) continue;
      lamp(x, y - T * 0.28, T * (b.type === 'hq' ? 1.1 : 0.72), b.type === 'hq' ? 0.42 : 0.3);
    }
    if (L.x >= 0) { const [x, y] = toScreen(L.x, L.y); lamp(x, y - T * 0.15, T * 0.5, 0.3); }
    g.globalCompositeOperation = 'source-over';
  }

  // 头顶提示：施工进度、收获针
  hits.pins = [];
  const cap = storageCap();
  // 鱼饵 / 空气瓶攒满了：在建筑旁边冒个气泡，点一下就去玩
  const fishDock = S.buildings.find(b => b.type === 'dock' && working(b) && !b.build);
  const playAt: [typeof fishDock, 'bait' | 'tank', 'fish' | 'dive', number][] = [];
  if (fishDock && S.bait >= baitMax(dockLevel())) playAt.push([fishDock, 'bait', 'fish', S.bait]);
  const diveB = S.buildings.find(b => b.type === 'dive' && working(b) && !b.build);
  if (diveB && S.tanks >= tankMax(diveLevel())) playAt.push([diveB, 'tank', 'dive', S.tanks]);
  for (const [b, icon, kind, n] of playAt) {
    if (!b) continue;
    const [x, y] = toScreen(b.c, b.r);
    const px = x + T * 0.34, py = y - T * 0.62;
    drawPlay(g, px, py, T, icon, n, t + b.uid);
    hits.pins.push({ uid: b.uid, x: px, y: py, r: T * 0.3, kind });
  }
  for (const b of S.buildings) {
    const [x, y] = toScreen(b.c, b.r);
    const top = y - T * (b.type === 'hq' ? 1.25 : 0.75);
    if (b.build) {
      const left = Math.ceil(b.build.left);
      drawTimer(g, x, y + T * 0.2, T, 1 - b.build.left / b.build.total, left >= 60 ? `${Math.floor(left / 60)}分${left % 60}秒` : `${left}秒`);
    }
    if (pinReady(b)) {
      const d = def(b.type);
      const res = (d.produce?.res ?? d.convert?.res)!;
      drawPin(g, x, top, T, res, t + b.uid, b.buffer >= bufCap(b) || S.res[res] >= cap);
      hits.pins.push({ uid: b.uid, x, y: top, r: T * 0.32, kind: 'collect' });
    } else if (b.queue && !b.build) { // 工坊正在做：进度 + 还剩几份
      drawTimer(g, x, top + T * 0.12, T * 0.8, Math.min(1, b.prog), `×${b.queue}`);
    } else if (idleWorkshop(b)) {      // 工坊闲着：点「+」直接开工
      const res = def(b.type).convert!.res;
      drawIdle(g, x, top + T * 0.1, T, res, t + b.uid);
      hits.pins.push({ uid: b.uid, x, y: top + T * 0.1, r: T * 0.3, kind: 'idle' });
    }
    if (b.type === 'harbor' && working(b)) {
      if (S.expedLoot) { // 船回来了：等着卸货
        drawPin(g, x, top, T, 'coins', t + b.uid, false);
        hits.pins.push({ uid: b.uid, x, y: top, r: T * 0.36, kind: 'loot' });
      } else if (S.exped && !b.build) {
        const left = Math.ceil(S.exped.left);
        drawTimer(g, x, top + T * 0.1, T, 1 - S.exped.left / S.exped.total, left >= 60 ? `${Math.floor(left / 60)}分${left % 60}秒` : `${left}秒`);
      }
    }
  }
  // 居民心愿
  hits.wishes = [];
  for (const w of rt.wishes) {
    const who = rt.walkers.find(k => k.id === w.walker);
    if (!who) continue;
    const [x, y0] = toScreen(who.x, who.y);
    const y = y0 - T * 0.24;
    drawWish(g, x, y, T, w.res, w.n, S.res[w.res] >= w.n, t, w.age > WISH_LIFE - 15);
    hits.wishes.push({ id: w.id, x, y: y - T * 0.15, r: Math.max(24, T * 0.32) });
  }

  // 飘字
  for (const f of rt.floaters) {
    const [x, y0] = toScreen(f.c, f.r);
    const p = f.t / 1.3, y = y0 - T * ((f.small ? 0.45 : 0.9) + p * 0.6);
    g.globalAlpha = (p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3) * (f.small ? 0.9 : 1);
    const s = T * (f.small ? 0.19 : 0.26);
    drawIcon(g, f.res, x - s * 0.5, y, s);
    g.font = `900 ${Math.round(s * 0.8)}px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif`;
    g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineWidth = f.small ? 3 : 4; g.strokeStyle = INK; g.lineJoin = 'round';
    g.strokeText(`+${f.n}`, x, y); g.fillStyle = '#fff3b0'; g.fillText(`+${f.n}`, x, y);
    g.globalAlpha = 1;
  }
}

function diamond(c: number, r: number, fill: string, stroke: string, dashed = false) {
  const T = TW();
  const [x, y] = toScreen(c, r);
  g.beginPath();
  g.moveTo(x, y - T / 4 + 3); g.lineTo(x + T / 2 - 5, y); g.lineTo(x, y + T / 4 - 3); g.lineTo(x - T / 2 + 5, y); g.closePath();
  g.fillStyle = fill; g.fill();
  if (dashed) g.setLineDash([5, 4]);
  g.lineWidth = 2; g.strokeStyle = stroke; g.stroke(); g.setLineDash([]);
}

export { buildingAt };
