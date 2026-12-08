// 等距视角的程序化美术：木筏、建筑、幸存者、图标全部用 Canvas 画，不依赖图片素材。
import type { BType, Res, PickKind, SiteArt, FishDef } from './data';

export const INK = '#1b2742';
export const C = {
  sea: '#2f5d9e', seaDeep: '#22477f', seaLight: '#4c7fc0',
  plank: '#d8b07a', plankDark: '#b4864f', plankSide: '#7d5532',
  orange: '#f28b2e', orangeDeep: '#c9631a', teal: '#2fa59a', tealDeep: '#1f7d74',
  red: '#e0533f', yellow: '#ffc93c', yellowDeep: '#e0a100', cream: '#f6ecd6',
  steel: '#a7b6c4', steelDeep: '#6f8194', rust: '#a8643a', purple: '#b07ad8',
  white: '#f7f4ee', navy: '#2b3d63',
};

type G = CanvasRenderingContext2D;
type Pt = [number, number];
const TAU = Math.PI * 2;

// ---------- 基础几何 ----------
function poly(g: G, pts: Pt[], fill: string | CanvasGradient, lw = 1.5, stroke = INK) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill; g.fill();
  if (lw) { g.lineWidth = lw; g.strokeStyle = stroke; g.lineJoin = 'round'; g.stroke(); }
}
/** 以 (cx, cy) 为中心、缩放 s 的菱形四角：上 右 下 左 */
function dia(cx: number, cy: number, TW: number, s: number, ox = 0, oy = 0): [Pt, Pt, Pt, Pt] {
  const hw = TW / 2 * s, hh = TW / 4 * s;
  // ox/oy 是沿格子两个轴方向的偏移（单位：格）
  const x = cx + (ox - oy) * TW / 2, y = cy + (ox + oy) * TW / 4;
  return [[x, y - hh], [x + hw, y], [x, y + hh], [x - hw, y]];
}
const up = ([x, y]: Pt, h: number): Pt => [x, y - h];
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** 等距方块：top / left / right 三面颜色 */
export function box(g: G, cx: number, cy: number, TW: number, s: number, h: number, top: string, left: string, right: string, ox = 0, oy = 0, lw = 1.5) {
  const [T, R, B, L] = dia(cx, cy, TW, s, ox, oy);
  poly(g, [L, B, up(B, h), up(L, h)], left, lw);
  poly(g, [B, R, up(R, h), up(B, h)], right, lw);
  poly(g, [up(T, h), up(R, h), up(B, h), up(L, h)], top, lw);
  return { T: up(T, h), R: up(R, h), B: up(B, h), L: up(L, h) };
}
/** 人字形屋顶（屋脊沿左上→右下方向） */
function roof(g: G, top: { T: Pt; R: Pt; B: Pt; L: Pt }, h: number, color: string, side: string, lw = 1.5) {
  const A = up(mid(top.L, top.T), h), Bp = up(mid(top.B, top.R), h);
  poly(g, [top.T, A, Bp, top.R], side, lw);
  poly(g, [top.L, A, Bp, top.B], color, lw);
  poly(g, [top.B, Bp, top.R], side, lw);
}
function cyl(g: G, x: number, y: number, rx: number, h: number, body: string, topc: string, lw = 1.5) {
  const ry = rx / 2;
  g.beginPath();
  g.moveTo(x - rx, y - h); g.lineTo(x - rx, y); g.ellipse(x, y, rx, ry, 0, Math.PI, 0, true); g.lineTo(x + rx, y - h);
  g.closePath(); g.fillStyle = body; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.ellipse(x, y - h, rx, ry, 0, 0, TAU); g.fillStyle = topc; g.fill(); g.stroke();
}
function line(g: G, a: Pt, b: Pt, color: string, w: number) {
  g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.stroke();
}
function shadow(g: G, cx: number, cy: number, TW: number, s: number) {
  const [T, R, B, L] = dia(cx, cy + TW * 0.04, TW, s);
  poly(g, [T, R, B, L], 'rgba(20,30,60,.22)', 0);
}
function smoke(g: G, x: number, y: number, t: number, s: number, dark = false) {
  for (let i = 0; i < 3; i++) {
    const p = ((t * 0.5 + i / 3) % 1);
    g.globalAlpha = (1 - p) * 0.7;
    g.fillStyle = dark ? '#555c68' : '#e9eef3';
    g.beginPath(); g.arc(x + Math.sin(p * 4 + i) * s * 0.4, y - p * s * 3, s * (0.4 + p * 0.6), 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
}

// ---------- 海面 ----------
export function drawSea(g: G, W: number, H: number, t: number, camX: number, camY: number) {
  g.fillStyle = C.sea; g.fillRect(0, 0, W, H);
  // 斜向的浪纹，跟着镜头走
  g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 2; g.lineCap = 'round';
  const step = 46;
  const offX = ((camX % step) + step) % step, offY = ((camY % (step / 2)) + step / 2) % (step / 2);
  for (let y = -step; y < H + step; y += step / 2) {
    for (let x = -step; x < W + step; x += step) {
      const xx = x + offX + ((Math.round((y - offY) / (step / 2)) % 2) ? step / 2 : 0) + Math.sin(t + y * 0.05) * 4;
      const yy = y + offY;
      g.beginPath(); g.moveTo(xx - 8, yy); g.quadraticCurveTo(xx - 2, yy - 4, xx + 4, yy); g.stroke();
    }
  }
}

/** 漂在水上的杂物（纯装饰） */
export function drawFlotsam(g: G, x: number, y: number, TW: number, kind: number, t: number) {
  const bob = Math.sin(t * 1.5 + kind) * TW * 0.02;
  y += bob;
  g.fillStyle = 'rgba(255,255,255,.18)';
  g.beginPath(); g.ellipse(x, y + TW * 0.05, TW * 0.16, TW * 0.06, 0, 0, TAU); g.fill();
  if (kind % 3 === 0) cyl(g, x, y, TW * 0.07, TW * 0.12, C.red, '#f07b68', 1.2);
  else if (kind % 3 === 1) box(g, x, y, TW, 0.18, TW * 0.08, '#c99a5e', '#9c6f3c', '#8a5f31', 0, 0, 1.2);
  else { g.fillStyle = C.teal; g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.ellipse(x, y, TW * 0.1, TW * 0.04, 0.4, 0, TAU); g.fill(); g.stroke(); }
}

// ---------- 木筏格 ----------
export function drawRaft(g: G, cx: number, cy: number, TW: number, seed: number, edges: { n: boolean; e: boolean; s: boolean; w: boolean }) {
  const th = TW * 0.07;
  const [T, R, B, L] = dia(cx, cy, TW, 1);
  // 侧面（只画露在水面的两侧）
  if (!edges.s) poly(g, [L, B, [B[0], B[1] + th], [L[0], L[1] + th]], C.plankSide, 1.2);
  if (!edges.e) poly(g, [B, R, [R[0], R[1] + th], [B[0], B[1] + th]], '#6a4728', 1.2);
  poly(g, [T, R, B, L], seed % 7 === 0 ? '#cfa56d' : C.plank, 1.2);
  // 木板缝
  g.strokeStyle = 'rgba(110,70,30,.35)'; g.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const a = mid(L, T), k = i / 4;
    const p1: Pt = [L[0] + (T[0] - L[0]) * k, L[1] + (T[1] - L[1]) * k];
    const p2: Pt = [B[0] + (R[0] - B[0]) * k, B[1] + (R[1] - B[1]) * k];
    void a;
    g.beginPath(); g.moveTo(...p1); g.lineTo(...p2); g.stroke();
  }
  // 边缘彩色护栏（像集装箱/木箱拼起来的感觉）
  const trim = [C.teal, C.red, C.yellow, C.navy][seed % 4];
  g.lineWidth = Math.max(2, TW * 0.04); g.lineCap = 'round';
  if (!edges.s) { g.strokeStyle = trim; g.beginPath(); g.moveTo(...L); g.lineTo(...B); g.stroke(); }
  if (!edges.e) { g.strokeStyle = [C.teal, C.red, C.yellow, C.navy][(seed + 1) % 4]; g.beginPath(); g.moveTo(...B); g.lineTo(...R); g.stroke(); }
}

// ---------- 建筑 ----------
export function drawBuilding(g: G, type: BType, cx: number, cy: number, TW: number, level: number, t: number, building = false) {
  const lw = Math.max(1.2, TW * 0.018);
  const H = TW / 2; // 高度单位
  if (building) return drawScaffold(g, cx, cy, TW, t);
  shadow(g, cx, cy, TW, 0.85);
  switch (type) {
    case 'hq': {
      box(g, cx, cy, TW, 0.86, H * 0.35, '#c99a5e', '#9c6f3c', '#8a5f31', 0, 0, lw);
      const tw = box(g, cx, cy - H * 0.35, TW, 0.5, H * (1.1 + level * 0.08), C.cream, '#d8cdb6', '#bfb39b', 0, 0, lw);
      // 窗
      g.fillStyle = C.navy;
      for (let i = 0; i < 2; i++) { const y = cy - H * (0.7 + i * 0.45); g.fillRect(cx + TW * 0.05, y, TW * 0.06, H * 0.18); g.fillRect(cx - TW * 0.12, y, TW * 0.06, H * 0.18); }
      const deck = box(g, tw.B[0], tw.B[1] - TW * 0.125, TW, 0.66, H * 0.12, C.teal, C.tealDeep, '#186a62', 0, 0, lw);
      roof(g, deck, H * 0.35, C.red, '#b23c2c', lw);
      // 天线和旗
      const top = up(mid(mid(deck.L, deck.T), mid(deck.B, deck.R)), H * 0.35);
      line(g, top, up(top, H * 0.7), INK, lw * 1.4);
      g.fillStyle = C.yellow; g.beginPath(); const f = up(top, H * 0.7);
      g.moveTo(...f); g.lineTo(f[0] + TW * (0.16 + Math.sin(t * 4) * 0.01), f[1] + H * 0.1); g.lineTo(f[0], f[1] + H * 0.22); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#ff4f4f'; g.beginPath(); g.arc(f[0], f[1] - 2, TW * 0.02 * (1 + Math.sin(t * 5) * 0.3), 0, TAU); g.fill();
      break;
    }
    case 'tent': {
      const base = dia(cx, cy, TW, 0.82);
      poly(g, base, '#bf9a66', lw);
      const top = { T: base[0], R: base[1], B: base[2], L: base[3] };
      roof(g, top, H * 1.0, C.orange, C.orangeDeep, lw);
      // 门口
      const [, , Bp] = base;
      g.fillStyle = '#4a2a1a';
      g.beginPath(); g.moveTo(Bp[0] + TW * 0.04, Bp[1] - H * 0.02); g.lineTo(Bp[0] + TW * 0.18, Bp[1] - H * 0.42); g.lineTo(Bp[0] + TW * 0.2, Bp[1] - H * 0.1); g.closePath(); g.fill();
      // 门口的紫色小凳（向截图致敬）
      g.fillStyle = C.purple; g.beginPath(); g.ellipse(cx - TW * 0.16, cy + H * 0.3, TW * 0.06, TW * 0.03, 0, 0, TAU); g.fill(); g.stroke();
      if (level >= 3) { g.fillStyle = C.yellow; g.fillRect(cx - TW * 0.02, cy - H * 0.95, TW * 0.04, H * 0.12); }
      break;
    }
    case 'dock': {
      box(g, cx, cy, TW, 0.86, H * 0.12, '#b98c55', '#8f6638', '#7d5730', 0, 0, lw);
      // 渔网架
      const a: Pt = [cx - TW * 0.28, cy - H * 0.1], b: Pt = [cx + TW * 0.08, cy - H * 0.45];
      line(g, a, up(a, H * 1.1), INK, lw * 2.4); line(g, a, up(a, H * 1.1), C.plankSide, lw * 1.2);
      line(g, b, up(b, H * 1.1), INK, lw * 2.4); line(g, b, up(b, H * 1.1), C.plankSide, lw * 1.2);
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1;
      for (let i = 0; i <= 5; i++) {
        const k = i / 5;
        g.beginPath(); g.moveTo(a[0], a[1] - H * 1.1 * k); g.lineTo(b[0], b[1] - H * 1.1 * k); g.stroke();
        g.beginPath(); g.moveTo(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - H * 1.1); g.lineTo(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k); g.stroke();
      }
      // 晒鱼
      for (let i = 0; i < 3; i++) fish(g, cx + TW * (0.12 + i * 0.08), cy - H * (0.05 - i * 0.12) + Math.sin(t * 2 + i) * 1.5, TW * 0.07);
      cyl(g, cx + TW * 0.26, cy + H * 0.05, TW * 0.06, H * 0.25, '#4f7fb5', '#6d9ad0', lw);
      break;
    }
    case 'desal': {
      box(g, cx, cy, TW, 0.86, H * 0.12, C.steel, C.steelDeep, '#5c6d80', 0, 0, lw);
      cyl(g, cx - TW * 0.14, cy - H * 0.1, TW * 0.15, H * (0.9 + level * 0.06), '#5fa8d8', '#8cc6ea', lw);
      cyl(g, cx + TW * 0.16, cy + H * 0.05, TW * 0.12, H * 0.65, '#5fa8d8', '#8cc6ea', lw);
      line(g, [cx - TW * 0.02, cy - H * 0.75], [cx + TW * 0.14, cy - H * 0.55], INK, lw * 3);
      line(g, [cx - TW * 0.02, cy - H * 0.75], [cx + TW * 0.14, cy - H * 0.55], C.steel, lw * 1.6);
      // 水滴标志
      g.fillStyle = '#fff'; g.beginPath(); const dx = cx - TW * 0.14, dy = cy - H * 0.55;
      g.moveTo(dx, dy - TW * 0.05); g.quadraticCurveTo(dx + TW * 0.05, dy + TW * 0.01, dx, dy + TW * 0.03); g.quadraticCurveTo(dx - TW * 0.05, dy + TW * 0.01, dx, dy - TW * 0.05); g.fill();
      break;
    }
    case 'salvage': {
      box(g, cx, cy, TW, 0.86, H * 0.12, '#b98c55', '#8f6638', '#7d5730', 0, 0, lw);
      // 废品堆
      const junk = [[-0.2, 0.05, C.teal], [-0.08, 0.15, C.red], [-0.15, -0.1, C.yellow], [0.02, 0.0, C.steel]] as const;
      for (const [ox, oy, col] of junk) box(g, cx + TW * ox, cy + H * oy - H * 0.12, TW, 0.2, H * 0.22, col, '#00000033', '#00000055', 0, 0, lw * 0.8);
      // 吊臂
      const base: Pt = [cx + TW * 0.2, cy - H * 0.1];
      line(g, base, up(base, H * 1.3), INK, lw * 3); line(g, base, up(base, H * 1.3), C.yellow, lw * 1.6);
      const tip: Pt = [base[0] - TW * 0.35, base[1] - H * 1.2];
      line(g, up(base, H * 1.3), tip, INK, lw * 2.6); line(g, up(base, H * 1.3), tip, C.yellow, lw * 1.3);
      const sway = Math.sin(t * 1.5) * TW * 0.02;
      line(g, tip, [tip[0] + sway, tip[1] + H * 0.6], INK, 1);
      box(g, tip[0] + sway, tip[1] + H * 0.75, TW, 0.12, H * 0.12, C.red, '#a83a2a', '#8f3123', 0, 0, 1);
      break;
    }
    case 'drift': {
      box(g, cx, cy, TW, 0.86, H * 0.12, '#b98c55', '#8f6638', '#7d5730', 0, 0, lw);
      // 原木堆
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) {
        const x = cx - TW * 0.2 + j * TW * 0.1 + i * TW * 0.05, y = cy - H * 0.15 - i * H * 0.18 + j * H * 0.05;
        g.fillStyle = '#9b6a3b'; g.fillRect(x - TW * 0.05, y - H * 0.06, TW * 0.22, H * 0.14);
        g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(x - TW * 0.05, y - H * 0.06, TW * 0.22, H * 0.14);
        g.beginPath(); g.ellipse(x - TW * 0.05, y + H * 0.01, TW * 0.035, H * 0.07, 0, 0, TAU); g.fillStyle = '#e8c48c'; g.fill(); g.stroke();
      }
      const shed = box(g, cx, cy, TW, 0.32, H * 0.55, '#c99a5e', '#9c6f3c', '#8a5f31', 0.22, -0.12, lw);
      roof(g, shed, H * 0.2, C.teal, C.tealDeep, lw);
      break;
    }
    case 'kitchen': {
      const top = box(g, cx, cy, TW, 0.74, H * 0.6, C.cream, '#d6c7a8', '#c0b190', 0, 0, lw);
      roof(g, top, H * 0.45, C.red, '#b23c2c', lw);
      g.fillStyle = C.navy; g.fillRect(cx + TW * 0.1, cy - H * 0.38, TW * 0.08, H * 0.25);
      // 招牌鱼
      fish(g, cx - TW * 0.17, cy - H * 0.3, TW * 0.1);
      const ch: Pt = [cx + TW * 0.12, cy - H * 1.15];
      box(g, ch[0], ch[1] + H * 0.25, TW, 0.1, H * 0.35, '#8a8f99', '#6b707a', '#5b5f68', 0, 0, lw);
      smoke(g, ch[0], ch[1] - H * 0.15, t, TW * 0.05);
      break;
    }
    case 'loom': {
      const top = box(g, cx, cy, TW, 0.6, H * 0.6, '#c99a5e', '#9c6f3c', '#8a5f31', -0.08, -0.08, lw);
      roof(g, top, H * 0.35, C.purple, '#8a58b3', lw);
      // 晾布
      const a: Pt = [cx - TW * 0.02, cy + H * 0.3], b: Pt = [cx + TW * 0.36, cy + H * 0.05];
      line(g, a, up(a, H * 0.8), INK, lw * 1.6); line(g, b, up(b, H * 0.8), INK, lw * 1.6);
      line(g, up(a, H * 0.75), up(b, H * 0.75), INK, 1);
      const cloths = [C.red, C.yellow, C.teal];
      cloths.forEach((col, i) => {
        const k = (i + 0.5) / 3, p: Pt = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - H * 0.75];
        const sw = Math.sin(t * 2 + i) * TW * 0.01;
        poly(g, [[p[0] - TW * 0.04, p[1]], [p[0] + TW * 0.04, p[1] - H * 0.04], [p[0] + TW * 0.04 + sw, p[1] + H * 0.3], [p[0] - TW * 0.04 + sw, p[1] + H * 0.34]], col, 1);
      });
      break;
    }
    case 'smelter': {
      const top = box(g, cx, cy, TW, 0.7, H * 0.7, '#5d6470', '#474d58', '#3b404a', 0, 0, lw);
      // 炉口火光
      const glow = 0.7 + Math.sin(t * 6) * 0.3;
      g.fillStyle = `rgba(255,${120 + glow * 60},40,1)`;
      g.beginPath(); g.ellipse(cx + TW * 0.14, cy - H * 0.2, TW * 0.06, H * 0.12, 0, 0, TAU); g.fill(); g.stroke();
      const ch: Pt = mid(top.T, top.R);
      cyl(g, ch[0] - TW * 0.05, ch[1] + H * 0.1, TW * 0.07, H * 0.9, C.rust, '#c47a4a', lw);
      smoke(g, ch[0] - TW * 0.05, ch[1] - H * 0.9, t, TW * 0.06, true);
      // 金属锭
      box(g, cx - TW * 0.2, cy + H * 0.15, TW, 0.16, H * 0.1, '#dfe6ec', C.steel, C.steelDeep, 0, 0, 1);
      break;
    }
    case 'storage': {
      const top = box(g, cx, cy, TW, 0.86, H * 0.75, C.teal, C.tealDeep, '#186a62', 0, 0, lw);
      roof(g, top, H * 0.25, '#8fa6b8', '#6f8496', lw);
      // 卷帘门
      g.fillStyle = '#d6dde3';
      g.beginPath(); g.moveTo(cx + TW * 0.08, cy + H * 0.25); g.lineTo(cx + TW * 0.3, cy + H * 0.03); g.lineTo(cx + TW * 0.3, cy - H * 0.42); g.lineTo(cx + TW * 0.08, cy - H * 0.2); g.closePath(); g.fill(); g.stroke();
      box(g, cx - TW * 0.3, cy + H * 0.25, TW, 0.18, H * 0.2, '#c99a5e', '#9c6f3c', '#8a5f31', 0, 0, 1);
      break;
    }
    case 'clinic': {
      const base = dia(cx, cy, TW, 0.82);
      poly(g, base, '#c9c2b4', lw);
      roof(g, { T: base[0], R: base[1], B: base[2], L: base[3] }, H * 0.95, C.white, '#d8d2c6', lw);
      // 红十字
      const m: Pt = [cx - TW * 0.1, cy - H * 0.4];
      g.fillStyle = C.red;
      g.fillRect(m[0] - TW * 0.025, m[1] - TW * 0.07, TW * 0.05, TW * 0.14);
      g.fillRect(m[0] - TW * 0.07, m[1] - TW * 0.025, TW * 0.14, TW * 0.05);
      break;
    }
    case 'dive': {
      box(g, cx, cy, TW, 0.86, H * 0.12, '#9aa7b3', '#76838f', '#66727d', 0, 0, lw);
      // 小吊架
      const post: Pt = [cx + TW * 0.24, cy - H * 0.02];
      line(g, post, up(post, H * 1.1), INK, lw * 2.6); line(g, post, up(post, H * 1.1), C.yellow, lw * 1.3);
      const arm: Pt = [post[0] - TW * 0.2, post[1] - H * 1.0];
      line(g, up(post, H * 1.1), arm, INK, lw * 2.2); line(g, up(post, H * 1.1), arm, C.yellow, lw);
      const sway = Math.sin(t * 1.3) * TW * 0.012;
      line(g, arm, [arm[0] + sway, arm[1] + H * 0.42], INK, 1);
      // 铜头盔
      const hx = cx - TW * 0.06, hy = cy - H * 0.32;
      g.beginPath(); g.arc(hx, hy, TW * 0.12, 0, TAU); g.fillStyle = '#c8873e'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.arc(hx + TW * 0.03, hy + TW * 0.005, TW * 0.055, 0, TAU); g.fillStyle = '#8fd0f0'; g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(hx + TW * 0.015, hy - TW * 0.015, TW * 0.016, 0, TAU); g.fill();
      box(g, hx, hy + TW * 0.13, TW, 0.2, H * 0.06, '#a8703c', '#8a5a2e', '#744b26', 0, 0, lw * 0.8);
      // 两瓶压缩空气
      cyl(g, cx - TW * 0.3, cy + H * 0.08, TW * 0.045, H * 0.42, C.yellow, '#ffe08a', lw);
      cyl(g, cx - TW * 0.2, cy + H * 0.2, TW * 0.045, H * 0.42, C.yellow, '#ffe08a', lw);
      // 下水的梯子
      const l0: Pt = [cx + TW * 0.1, cy + H * 0.32], l1: Pt = [cx + TW * 0.22, cy + H * 0.2];
      line(g, l0, [l0[0], l0[1] + H * 0.3], INK, lw * 1.6); line(g, l1, [l1[0], l1[1] + H * 0.3], INK, lw * 1.6);
      for (let i = 0; i < 3; i++) line(g, [l0[0], l0[1] + H * 0.08 * i], [l1[0], l1[1] + H * 0.08 * i], C.steel, lw * 1.3);
      break;
    }
    case 'harbor': {
      box(g, cx, cy, TW, 0.86, H * 0.12, '#b98c55', '#8f6638', '#7d5730', 0, 0, lw);
      // 值班小屋
      const shed = box(g, cx, cy - H * 0.12, TW, 0.4, H * 0.5, C.cream, '#d6c7a8', '#c0b190', -0.18, -0.18, lw);
      roof(g, shed, H * 0.24, C.navy, '#1f2d4d', lw);
      g.fillStyle = C.yellow; g.fillRect(cx - TW * 0.03, cy - H * 0.62, TW * 0.06, H * 0.16);
      // 系缆桩
      cyl(g, cx + TW * 0.27, cy - H * 0.06, TW * 0.035, H * 0.22, C.plankSide, '#a8703c', lw);
      cyl(g, cx - TW * 0.02, cy + H * 0.26, TW * 0.035, H * 0.22, C.plankSide, '#a8703c', lw);
      // 救生圈
      const bx = cx + TW * 0.14, by = cy + H * 0.02;
      g.lineWidth = TW * 0.035; g.strokeStyle = INK; g.beginPath(); g.ellipse(bx, by, TW * 0.07, TW * 0.045, 0, 0, TAU); g.stroke();
      g.lineWidth = TW * 0.022; g.strokeStyle = C.red; g.beginPath(); g.ellipse(bx, by, TW * 0.07, TW * 0.045, 0, 0, TAU); g.stroke();
      g.strokeStyle = '#fff';
      for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(bx, by, TW * 0.07, TW * 0.045, 0, i * TAU / 4, i * TAU / 4 + 0.35); g.stroke(); }
      // 信号杆：等级越高旗越多
      const pole: Pt = [cx - TW * 0.3, cy + H * 0.02];
      line(g, pole, up(pole, H * 1.25), INK, lw * 2.2); line(g, pole, up(pole, H * 1.25), '#d9c9a0', lw * 1.1);
      const flags = [C.red, C.yellow, C.teal];
      for (let i = 0; i < Math.min(3, level); i++) {
        const f = up(pole, H * (1.22 - i * 0.22));
        g.fillStyle = flags[i]; g.strokeStyle = INK; g.lineWidth = 1; g.beginPath();
        g.moveTo(...f); g.lineTo(f[0] + TW * (0.12 + Math.sin(t * 4 + i) * 0.01), f[1] + H * 0.07); g.lineTo(f[0], f[1] + H * 0.16); g.closePath(); g.fill(); g.stroke();
      }
      break;
    }
  }
}

function drawScaffold(g: G, cx: number, cy: number, TW: number, t: number) {
  const H = TW / 2;
  shadow(g, cx, cy, TW, 0.8);
  const [T, R, B, L] = dia(cx, cy, TW, 0.72);
  poly(g, [T, R, B, L], '#c9a06a', 1.2);
  const hgt = H * 0.9;
  for (const p of [T, R, B, L]) { line(g, p, up(p, hgt), INK, 3); line(g, p, up(p, hgt), '#b07a45', 1.6); }
  for (const k of [0.45, 0.9]) {
    g.strokeStyle = '#b07a45'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(...up(L, hgt * k)); g.lineTo(...up(B, hgt * k)); g.lineTo(...up(R, hgt * k)); g.stroke();
  }
  // 黄黑警示条
  const y = B[1] - hgt * 0.2;
  g.save(); g.beginPath(); g.rect(cx - TW * 0.3, y - 5, TW * 0.6, 10); g.clip();
  for (let i = -6; i < 10; i++) { g.fillStyle = i % 2 ? C.yellow : INK; g.fillRect(cx - TW * 0.3 + i * 8 + ((t * 20) % 16), y - 5, 8, 10); }
  g.restore();
  // 锤子
  const a = Math.sin(t * 8) * 0.6;
  g.save(); g.translate(cx + TW * 0.05, cy - H * 0.95); g.rotate(a);
  g.fillStyle = '#9b6a3b'; g.fillRect(-2, -2, 4, TW * 0.16);
  g.fillStyle = C.steel; g.fillRect(-TW * 0.06, -TW * 0.03, TW * 0.12, TW * 0.05); g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(-TW * 0.06, -TW * 0.03, TW * 0.12, TW * 0.05);
  g.restore();
}

function fish(g: G, x: number, y: number, s: number) {
  g.fillStyle = '#7fb0d8'; g.strokeStyle = INK; g.lineWidth = 1;
  g.beginPath(); g.ellipse(x, y, s * 0.5, s * 0.25, -0.3, 0, TAU); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(x + s * 0.4, y - s * 0.15); g.lineTo(x + s * 0.75, y - s * 0.35); g.lineTo(x + s * 0.7, y + s * 0.05); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = INK; g.beginPath(); g.arc(x - s * 0.28, y - s * 0.02, s * 0.06, 0, TAU); g.fill();
}

// ---------- 幸存者 ----------
const SKIN = ['#f1c9a5', '#d9a47a', '#b57a52', '#7d5236'];
const TOP = [C.orange, C.white, C.teal, '#6a7f4a', C.red, '#d9c9a0'];
const PANTS = ['#3b4a6b', '#5a4a3a', '#2f3b52', '#6b5a48'];

export function drawSurvivor(g: G, x: number, y: number, TW: number, look: number, t: number, moving: boolean) {
  const s = TW * 0.07;
  const ph = t * 10 + look;
  const bob = moving ? Math.abs(Math.sin(ph)) * s * 0.2 : 0;
  g.fillStyle = 'rgba(20,30,60,.25)'; g.beginPath(); g.ellipse(x, y + s * 0.2, s * 0.7, s * 0.3, 0, 0, TAU); g.fill();
  const sw = moving ? Math.sin(ph) * s * 0.3 : 0;
  line(g, [x - s * 0.22, y - s * 0.6 - bob], [x - s * 0.22 + sw, y], INK, s * 0.42);
  line(g, [x + s * 0.22, y - s * 0.6 - bob], [x + s * 0.22 - sw, y], INK, s * 0.42);
  line(g, [x - s * 0.22, y - s * 0.6 - bob], [x - s * 0.22 + sw, y], PANTS[look % 4], s * 0.26);
  line(g, [x + s * 0.22, y - s * 0.6 - bob], [x + s * 0.22 - sw, y], PANTS[look % 4], s * 0.26);
  g.beginPath(); g.roundRect(x - s * 0.5, y - s * 1.55 - bob, s, s * 1.0, s * 0.3);
  g.fillStyle = TOP[(look >> 2) % TOP.length]; g.fill(); g.lineWidth = 1.2; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.arc(x, y - s * 1.95 - bob, s * 0.45, 0, TAU);
  g.fillStyle = SKIN[(look >> 4) % 4]; g.fill(); g.stroke();
  if ((look >> 3) % 3 === 0) { // 有的人戴帽子 / 有头发
    g.fillStyle = (look >> 5) % 2 ? C.orange : '#3a2a20';
    g.beginPath(); g.arc(x, y - s * 2.0 - bob, s * 0.47, Math.PI, 0); g.fill();
  }
}

// ---------- 图标 ----------
export type IconKind = Res | 'coins' | 'pop' | 'morale' | 'explore' | 'xp' | 'bait' | 'tank';

export function drawIcon(g: G, k: IconKind, x: number, y: number, S: number) {
  const lw = Math.max(1.2, S * 0.07);
  g.lineJoin = 'round';
  switch (k) {
    case 'coins': {
      g.beginPath(); g.arc(x, y, S * 0.42, 0, TAU); g.fillStyle = C.yellow; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.arc(x, y, S * 0.28, 0, TAU); g.strokeStyle = C.yellowDeep; g.lineWidth = lw * 0.8; g.stroke();
      fishShape(g, x, y, S * 0.36, C.yellowDeep, 0);
      break;
    }
    case 'fish': fishShape(g, x, y, S * 0.85, '#7fb0d8', lw); break;
    case 'meal': {
      g.beginPath(); g.ellipse(x, y + S * 0.12, S * 0.45, S * 0.2, 0, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      fishShape(g, x, y - S * 0.02, S * 0.7, '#e8a05a', lw * 0.8);
      g.strokeStyle = '#3a8f3a'; g.lineWidth = lw; g.beginPath(); g.moveTo(x - S * 0.32, y - S * 0.05); g.lineTo(x - S * 0.22, y + S * 0.08); g.stroke();
      break;
    }
    case 'water': {
      g.beginPath(); g.roundRect(x - S * 0.2, y - S * 0.28, S * 0.4, S * 0.68, S * 0.08);
      g.fillStyle = '#9fd4f5'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.rect(x - S * 0.1, y - S * 0.44, S * 0.2, S * 0.16); g.fillStyle = '#3d7fc4'; g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(x - S * 0.12, y - S * 0.15, S * 0.06, S * 0.3);
      break;
    }
    case 'wood': {
      g.beginPath(); g.roundRect(x - S * 0.42, y - S * 0.2, S * 0.7, S * 0.4, S * 0.08); g.fillStyle = '#a8703c'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.ellipse(x + S * 0.28, y, S * 0.14, S * 0.2, 0, 0, TAU); g.fillStyle = '#f0c98b'; g.fill(); g.stroke();
      break;
    }
    case 'scrap': {
      g.beginPath(); g.arc(x, y, S * 0.4, 0, TAU); g.fillStyle = C.teal; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.fillStyle = '#fff'; g.font = `900 ${Math.round(S * 0.5)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('♻', x, y + S * 0.03);
      break;
    }
    case 'cloth': {
      for (let i = 0; i < 3; i++) {
        g.beginPath(); g.roundRect(x - S * 0.38, y + S * (0.12 - i * 0.18), S * 0.76, S * 0.2, S * 0.05);
        g.fillStyle = [C.red, '#e9dcc0', C.teal][i]; g.fill(); g.lineWidth = lw * 0.8; g.strokeStyle = INK; g.stroke();
      }
      break;
    }
    case 'metal': {
      poly(g, [[x - S * 0.4, y + S * 0.2], [x - S * 0.1, y - S * 0.25], [x + S * 0.42, y - S * 0.25], [x + S * 0.12, y + S * 0.2]], '#c3ced8', lw);
      poly(g, [[x - S * 0.4, y + S * 0.2], [x + S * 0.12, y + S * 0.2], [x + S * 0.12, y + S * 0.32], [x - S * 0.4, y + S * 0.32]], C.steelDeep, lw);
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = lw; g.beginPath(); g.moveTo(x - S * 0.05, y - S * 0.15); g.lineTo(x + S * 0.2, y - S * 0.15); g.stroke();
      break;
    }
    case 'pop': {
      g.beginPath(); g.arc(x, y - S * 0.15, S * 0.22, 0, TAU); g.fillStyle = '#f1c9a5'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.arc(x, y - S * 0.2, S * 0.23, Math.PI, 0); g.fillStyle = '#3a2a20'; g.fill();
      g.beginPath(); g.roundRect(x - S * 0.32, y + S * 0.1, S * 0.64, S * 0.32, S * 0.15); g.fillStyle = C.orange; g.fill(); g.stroke();
      break;
    }
    case 'morale': {
      g.beginPath(); g.arc(x, y, S * 0.4, 0, TAU); g.fillStyle = C.yellow; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.fillStyle = INK; g.beginPath(); g.arc(x - S * 0.13, y - S * 0.08, S * 0.05, 0, TAU); g.arc(x + S * 0.13, y - S * 0.08, S * 0.05, 0, TAU); g.fill();
      g.beginPath(); g.arc(x, y + S * 0.02, S * 0.2, 0.2, Math.PI - 0.2); g.stroke();
      break;
    }
    case 'xp': { // 经验：一颗星
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, r = S * (i % 2 ? 0.2 : 0.44);
        g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      g.closePath(); g.fillStyle = '#7ad3ff'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(x - S * 0.07, y - S * 0.08, S * 0.07, 0, TAU); g.fill();
      break;
    }
    case 'bait': { // 浮漂
      g.beginPath(); g.arc(x, y + S * 0.06, S * 0.3, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.arc(x, y + S * 0.06, S * 0.3, Math.PI, 0); g.closePath(); g.fillStyle = C.red; g.fill(); g.stroke();
      line(g, [x, y - S * 0.24], [x, y - S * 0.46], INK, lw * 1.4);
      break;
    }
    case 'tank': { // 压缩空气瓶
      g.beginPath(); g.roundRect(x - S * 0.2, y - S * 0.3, S * 0.4, S * 0.72, S * 0.18); g.fillStyle = C.yellow; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.rect(x - S * 0.08, y - S * 0.44, S * 0.16, S * 0.15); g.fillStyle = C.steel; g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(x - S * 0.12, y - S * 0.18, S * 0.06, S * 0.4);
      break;
    }
    case 'explore': { // 罗盘
      g.beginPath(); g.arc(x, y, S * 0.42, 0, TAU); g.fillStyle = C.cream; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.arc(x, y, S * 0.3, 0, TAU); g.strokeStyle = 'rgba(27,39,66,.3)'; g.lineWidth = lw * 0.6; g.stroke();
      poly(g, [[x + S * 0.2, y - S * 0.26], [x + S * 0.07, y + S * 0.06], [x - S * 0.07, y - S * 0.06]], C.red, lw * 0.7);
      poly(g, [[x - S * 0.2, y + S * 0.26], [x + S * 0.07, y + S * 0.06], [x - S * 0.07, y - S * 0.06]], '#fff', lw * 0.7);
      break;
    }
  }
}
function fishShape(g: G, x: number, y: number, s: number, col: string, lw: number) {
  g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = lw;
  g.beginPath(); g.ellipse(x - s * 0.08, y, s * 0.36, s * 0.2, 0, 0, TAU); g.fill(); if (lw) g.stroke();
  g.beginPath(); g.moveTo(x + s * 0.22, y); g.lineTo(x + s * 0.48, y - s * 0.2); g.lineTo(x + s * 0.48, y + s * 0.2); g.closePath(); g.fill(); if (lw) g.stroke();
  g.fillStyle = lw ? INK : '#fff'; g.beginPath(); g.arc(x - s * 0.26, y - s * 0.03, s * 0.045, 0, TAU); g.fill();
}

// ---------- 地图上的提示物 ----------
/** 可收获的黄色定位针 */
export function drawPin(g: G, x: number, y: number, TW: number, res: IconKind, t: number, full: boolean) {
  const s = TW * 0.22, b = Math.sin(t * 3) * s * 0.12;
  y += b;
  g.fillStyle = 'rgba(20,30,60,.25)'; g.beginPath(); g.ellipse(x, y + s * 1.55 - b, s * 0.3, s * 0.1, 0, 0, TAU); g.fill();
  g.beginPath();
  g.moveTo(x, y + s * 1.3);
  g.bezierCurveTo(x - s * 0.5, y + s * 0.6, x - s, y + s * 0.2, x - s, y - s * 0.2);
  g.arc(x, y - s * 0.2, s, Math.PI, 0);
  g.bezierCurveTo(x + s, y + s * 0.2, x + s * 0.5, y + s * 0.6, x, y + s * 1.3);
  g.fillStyle = full ? '#ff8a3c' : C.yellow; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.arc(x, y - s * 0.2, s * 0.72, 0, TAU); g.fillStyle = '#fff6dc'; g.fill();
  drawIcon(g, res, x, y - s * 0.2, s * 1.3);
}

/** 施工进度条 */
export function drawTimer(g: G, x: number, y: number, TW: number, frac: number, text: string) {
  const w = TW * 0.8, h = Math.max(14, TW * 0.16);
  g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h / 2); g.fillStyle = 'rgba(27,39,66,.85)'; g.fill();
  g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
  g.save(); g.beginPath(); g.roundRect(x - w / 2 + 3, y - h / 2 + 3, (w - 6) * Math.max(0.05, frac), h - 6, (h - 6) / 2); g.fillStyle = '#5fd08a'; g.fill(); g.restore();
  g.fillStyle = '#fff'; g.font = `900 ${Math.round(h * 0.66)}px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 3; g.strokeStyle = INK; g.strokeText(text, x, y + 1); g.fillText(text, x, y + 1);
}

/** 幸存者头顶的需求气泡（缺吃/缺喝） */
export function drawNeed(g: G, x: number, y: number, TW: number, res: Res, t: number) {
  const r = TW * 0.12, yy = y - r * 1.3 + Math.sin(t * 3) * 2;
  g.beginPath(); g.arc(x, yy, r, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.arc(x - r * 0.3, yy + r * 1.15, r * 0.22, 0, TAU); g.fill(); g.stroke();
  drawIcon(g, res, x, yy, r * 1.5);
}

/** 订单对话框：一排「图标 + 有/需」 */
export function drawOrderBubble(g: G, x: number, y: number, TW: number, items: { res: Res; have: number; n: number }[], ready: boolean, t: number) {
  const cell = TW * 0.36, pad = 8, w = items.length * cell + pad * 2, h = cell * 1.25;
  const bx = x - w / 2, by = y - h + Math.sin(t * 2 + x) * 1.5;
  g.beginPath(); g.roundRect(bx, by, w, h, 10);
  g.moveTo(x - 8, by + h); g.lineTo(x - 2, by + h + 9); g.lineTo(x + 6, by + h);
  g.fillStyle = ready ? '#e6ffe9' : '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  items.forEach((it, i) => {
    const cx = bx + pad + cell * (i + 0.5);
    drawIcon(g, it.res, cx, by + cell * 0.45, cell * 0.72);
    g.font = `800 ${Math.round(cell * 0.26)}px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = it.have >= it.n ? '#2a8c58' : '#d0412f';
    g.fillText(`${Math.floor(it.have)}/${it.n}`, cx, by + cell * 1.0);
  });
}

// ---------- DOM 用图片 ----------
const cache = new Map<string, string>();
export function iconURL(k: IconKind, px = 48) {
  const id = `i:${k}:${px}`;
  if (!cache.has(id)) {
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    drawIcon(cv.getContext('2d')!, k, px / 2, px / 2, px * 0.95);
    cache.set(id, cv.toDataURL());
  }
  return cache.get(id)!;
}
export function buildingURL(t: BType, px = 120) {
  const id = `b:${t}:${px}`;
  if (!cache.has(id)) {
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    const tall = t === 'hq' ? 0.55 : t === 'salvage' || t === 'dock' || t === 'harbor' || t === 'dive' ? 0.78 : 0.85;
    drawBuilding(cv.getContext('2d')!, t, px / 2, px * (t === 'hq' ? 0.8 : 0.68), px * tall, 2, 0.7);
    cache.set(id, cv.toDataURL());
  }
  return cache.get(id)!;
}

// ---------- 漂流物 ----------
/** 海上漂来的东西。reach：够得着（画一圈亮边提示可以点） */
export function drawPickup(g: G, kind: PickKind, x: number, y: number, TW: number, seed: number, t: number, reach: boolean) {
  const lw = Math.max(1.1, TW * 0.016);
  y += Math.sin(t * 1.6 + seed) * TW * 0.018;
  // 水波
  g.fillStyle = 'rgba(255,255,255,.2)';
  g.beginPath(); g.ellipse(x, y + TW * 0.04, TW * 0.2, TW * 0.075, 0, 0, TAU); g.fill();
  if (reach) {
    const p = (t * 0.9 + seed * 0.1) % 1;
    g.strokeStyle = `rgba(255,255,255,${0.75 * (1 - p)})`; g.lineWidth = 2;
    g.beginPath(); g.ellipse(x, y + TW * 0.04, TW * (0.2 + p * 0.12), TW * (0.075 + p * 0.045), 0, 0, TAU); g.stroke();
  } else g.globalAlpha = 0.72;
  switch (kind) {
    case 'log': {
      for (let i = 0; i < 2; i++) {
        const lx = x - TW * 0.03 + i * TW * 0.035, ly = y - i * TW * 0.055;
        g.beginPath(); g.roundRect(lx - TW * 0.15, ly - TW * 0.04, TW * 0.27, TW * 0.08, TW * 0.02);
        g.fillStyle = i ? '#b07a45' : '#9b6a3b'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
        g.beginPath(); g.ellipse(lx + TW * 0.12, ly, TW * 0.03, TW * 0.04, 0, 0, TAU); g.fillStyle = '#f0c98b'; g.fill(); g.stroke();
      }
      line(g, [x - TW * 0.06, y - TW * 0.1], [x - TW * 0.08, y + TW * 0.04], '#e9dcc0', lw * 1.6);
      break;
    }
    case 'crate': {
      const top = box(g, x, y, TW, 0.25, TW * 0.11, '#c99a5e', '#9c6f3c', '#8a5f31', 0, 0, lw);
      line(g, mid(top.L, top.T), mid(top.B, top.R), C.teal, lw * 2.2);
      break;
    }
    case 'barrel': {
      cyl(g, x, y, TW * 0.085, TW * 0.15, '#4f8fd0', '#8cc6ea', lw);
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = lw * 1.3;
      g.beginPath(); g.ellipse(x, y - TW * 0.06, TW * 0.085, TW * 0.042, 0, 0.15, Math.PI - 0.15); g.stroke();
      break;
    }
    case 'cooler': {
      box(g, x, y, TW, 0.25, TW * 0.085, '#f2f5f7', '#cfd8de', '#b9c4cc', 0, 0, lw);
      box(g, x, y - TW * 0.085, TW, 0.27, TW * 0.03, C.teal, C.tealDeep, '#186a62', 0, 0, lw);
      fish(g, x - TW * 0.055, y - TW * 0.01, TW * 0.075);
      break;
    }
    case 'chest': {
      const top = box(g, x, y, TW, 0.23, TW * 0.1, C.yellow, C.yellowDeep, '#b98600', 0, 0, lw);
      line(g, mid(top.L, top.B), mid(top.T, top.R), INK, lw * 1.2);
      const tw = 0.5 + Math.sin(t * 5 + seed) * 0.5;
      g.fillStyle = `rgba(255,255,255,${0.5 + tw * 0.5})`;
      const sx = x + TW * 0.09, sy = y - TW * 0.2, sr = TW * (0.03 + tw * 0.025);
      g.beginPath(); g.moveTo(sx, sy - sr); g.lineTo(sx + sr * 0.3, sy - sr * 0.3); g.lineTo(sx + sr, sy); g.lineTo(sx + sr * 0.3, sy + sr * 0.3);
      g.lineTo(sx, sy + sr); g.lineTo(sx - sr * 0.3, sy + sr * 0.3); g.lineTo(sx - sr, sy); g.lineTo(sx - sr * 0.3, sy - sr * 0.3); g.closePath(); g.fill();
      break;
    }
    case 'bale': {
      for (let i = 0; i < 3; i++) {
        g.beginPath(); g.roundRect(x - TW * 0.12, y - TW * (0.02 + i * 0.055), TW * 0.24, TW * 0.065, TW * 0.02);
        g.fillStyle = [C.red, '#e9dcc0', C.purple][i]; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
      }
      line(g, [x, y - TW * 0.17], [x, y + TW * 0.04], INK, lw);
      break;
    }
    case 'castaway': {
      // 趴在一块门板上招手
      poly(g, dia(x, y, TW, 0.34), '#d9c9a0', lw);
      const s = TW * 0.06, wave = Math.sin(t * 9 + seed);
      line(g, [x + s * 0.4, y - s * 1.6], [x + s * (1.1 + wave * 0.3), y - s * 2.7], INK, s * 0.42);
      line(g, [x + s * 0.4, y - s * 1.6], [x + s * (1.1 + wave * 0.3), y - s * 2.7], SKIN[seed % 4], s * 0.24);
      g.beginPath(); g.roundRect(x - s * 0.5, y - s * 1.7, s, s * 1.2, s * 0.3);
      g.fillStyle = TOP[seed % TOP.length]; g.fill(); g.lineWidth = 1.2; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.arc(x, y - s * 2.1, s * 0.45, 0, TAU); g.fillStyle = SKIN[seed % 4]; g.fill(); g.stroke();
      // SOS
      const by = y - TW * 0.34 + Math.sin(t * 3 + seed) * 2, bw = TW * 0.3, bh = TW * 0.15;
      g.beginPath(); g.roundRect(x - bw / 2, by - bh / 2, bw, bh, bh * 0.4); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke();
      g.fillStyle = C.red; g.font = `900 ${Math.round(bh * 0.68)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('SOS', x, by + 1);
      break;
    }
  }
  g.globalAlpha = 1;
}

// ---------- 队长 ----------
export type LeaderPose = 'stand' | 'walk' | 'cast' | 'hammer';
/** 玩家指挥的队长：比别人大一号，白帽子、救生衣，脚下有个黄圈。返回手的位置（拴绳子用） */
export function drawLeader(g: G, x: number, y: number, TW: number, t: number, pose: LeaderPose, face: number): Pt {
  const s = TW * 0.095;
  const ph = t * 11;
  const moving = pose === 'walk';
  const bob = moving ? Math.abs(Math.sin(ph)) * s * 0.2 : 0;
  // 脚下的圈
  const pulse = 0.5 + Math.sin(t * 4) * 0.5;
  g.fillStyle = 'rgba(20,30,60,.25)'; g.beginPath(); g.ellipse(x, y + s * 0.2, s * 0.8, s * 0.34, 0, 0, TAU); g.fill();
  g.strokeStyle = `rgba(255,201,60,${0.65 + pulse * 0.35})`; g.lineWidth = Math.max(2, TW * 0.028);
  g.beginPath(); g.ellipse(x, y + s * 0.2, s * (1.15 + pulse * 0.1), s * (0.5 + pulse * 0.04), 0, 0, TAU); g.stroke();
  // 腿
  const sw = moving ? Math.sin(ph) * s * 0.32 : 0;
  for (const k of [-1, 1]) {
    line(g, [x + k * s * 0.22, y - s * 0.6 - bob], [x + k * s * 0.22 + k * sw, y], INK, s * 0.44);
    line(g, [x + k * s * 0.22, y - s * 0.6 - bob], [x + k * s * 0.22 + k * sw, y], C.navy, s * 0.27);
  }
  // 身子：橙色救生衣
  g.beginPath(); g.roundRect(x - s * 0.52, y - s * 1.6 - bob, s * 1.04, s * 1.05, s * 0.3);
  g.fillStyle = C.orange; g.fill(); g.lineWidth = 1.4; g.strokeStyle = INK; g.stroke();
  g.fillStyle = C.yellow; g.fillRect(x - s * 0.5, y - s * 1.2 - bob, s, s * 0.16);
  // 手
  const sh: Pt = [x + face * s * 0.4, y - s * 1.35 - bob];
  let hand: Pt = [sh[0] + face * s * 0.25, sh[1] + s * 0.55];
  if (pose === 'cast') hand = [sh[0] + face * s * 0.75, sh[1] - s * 0.55];
  if (pose === 'hammer') hand = [sh[0] + face * s * 0.7, sh[1] - s * (0.1 + Math.abs(Math.sin(t * 9)) * 0.7)];
  line(g, sh, hand, INK, s * 0.42); line(g, sh, hand, '#f1c9a5', s * 0.24);
  if (pose === 'hammer') {
    g.fillStyle = C.steel; g.strokeStyle = INK; g.lineWidth = 1;
    g.fillRect(hand[0] - s * 0.3, hand[1] - s * 0.5, s * 0.6, s * 0.3); g.strokeRect(hand[0] - s * 0.3, hand[1] - s * 0.5, s * 0.6, s * 0.3);
  }
  // 头和白帽子
  g.lineWidth = 1.4; g.strokeStyle = INK;
  g.beginPath(); g.arc(x, y - s * 2.02 - bob, s * 0.47, 0, TAU); g.fillStyle = '#f1c9a5'; g.fill(); g.stroke();
  g.beginPath(); g.arc(x, y - s * 2.12 - bob, s * 0.5, Math.PI, 0); g.closePath(); g.fillStyle = C.white; g.fill(); g.stroke();
  line(g, [x - s * 0.55, y - s * 2.12 - bob], [x + s * 0.55 + face * s * 0.2, y - s * 2.12 - bob], INK, s * 0.26);
  line(g, [x - s * 0.5, y - s * 2.12 - bob], [x + s * 0.5 + face * s * 0.2, y - s * 2.12 - bob], C.navy, s * 0.14);
  // 头顶的小箭头：这是你
  const ay = y - s * 3.25 - bob + Math.sin(t * 4) * s * 0.15;
  poly(g, [[x - s * 0.34, ay], [x + s * 0.34, ay], [x, ay + s * 0.42]], C.yellow, 1.4);
  return hand;
}

/** 探索用的小帆船。crew：船上坐了几个人 */
export function drawBoat(g: G, x: number, y: number, TW: number, t: number, crew: number, face: number, sailing: boolean) {
  const lw = Math.max(1.2, TW * 0.018);
  y += Math.sin(t * 1.8) * TW * 0.015;
  const w = TW * 0.3, h = TW * 0.11;
  if (sailing) { // 船尾的水花
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2;
    for (let i = 0; i < 2; i++) { const p = (t * 1.5 + i * 0.5) % 1; g.beginPath(); g.ellipse(x - face * w * (0.9 + p * 0.5), y + h * 0.5, w * 0.15 * (1 + p), h * 0.2 * (1 + p), 0, 0, TAU); g.globalAlpha = 1 - p; g.stroke(); }
    g.globalAlpha = 1;
  }
  g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.ellipse(x, y + h * 0.75, w * 1.05, h * 0.5, 0, 0, TAU); g.fill();
  // 船身
  poly(g, [[x - w, y - h * 0.3], [x + w, y - h * 0.3], [x + w * 0.7, y + h * 0.7], [x - w * 0.7, y + h * 0.7]], '#b4743c', lw);
  poly(g, [[x - w, y - h * 0.3], [x + w, y - h * 0.3], [x + w * 0.93, y + h * 0.02], [x - w * 0.93, y + h * 0.02]], C.red, lw);
  // 桅杆和打了补丁的帆
  const mx = x - face * w * 0.1;
  line(g, [mx, y - h * 0.3], [mx, y - h * 3.3], INK, lw * 2); line(g, [mx, y - h * 0.3], [mx, y - h * 3.3], '#d9c9a0', lw);
  const puff = sailing ? 0.75 + Math.sin(t * 3) * 0.06 : 0.35;
  poly(g, [[mx, y - h * 3.1], [mx + face * w * puff, y - h * 1.9], [mx, y - h * 0.8]], C.cream, lw);
  poly(g, [[mx + face * w * puff * 0.25, y - h * 2.2], [mx + face * w * puff * 0.55, y - h * 1.95], [mx + face * w * puff * 0.3, y - h * 1.5]], C.teal, 1);
  // 船员
  for (let i = 0; i < Math.min(crew, 4); i++) {
    const px = x + face * w * 0.25 + (i - 1) * w * 0.3 * -face, py = y - h * 0.3;
    g.beginPath(); g.arc(px, py - h * 0.42, h * 0.32, 0, TAU); g.fillStyle = SKIN[i % 4]; g.fill(); g.lineWidth = 1; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.roundRect(px - h * 0.3, py - h * 0.15, h * 0.6, h * 0.35, h * 0.1); g.fillStyle = TOP[(i * 3) % TOP.length]; g.fill(); g.stroke();
  }
}

/** 搬运中的小人头顶的一小包货 */
export function drawCargo(g: G, res: Res, x: number, y: number, TW: number) {
  const s = TW * 0.17;
  g.beginPath(); g.arc(x, y, s * 0.62, 0, TAU); g.fillStyle = 'rgba(255,248,232,.95)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = INK; g.stroke();
  drawIcon(g, res, x, y, s);
}

// ---------- 探索地点的小插图 ----------
export function drawSite(g: G, art: SiteArt, px: number) {
  const x = px / 2, y = px * 0.66, u = px, lw = Math.max(1.3, px * 0.02);
  const water = () => { // 水线：盖住底部，像是泡在水里
    g.fillStyle = 'rgba(63,113,178,.9)'; g.fillRect(0, y + u * 0.08, px, px);
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.lineCap = 'round';
    for (let i = 0; i < 4; i++) { const wx = u * (0.14 + i * 0.24); g.beginPath(); g.moveTo(wx - u * 0.06, y + u * 0.1); g.quadraticCurveTo(wx, y + u * 0.06, wx + u * 0.06, y + u * 0.1); g.stroke(); }
  };
  g.save();
  switch (art) {
    case 'boat': {
      g.translate(x, y); g.rotate(-0.22); g.translate(-x, -y);
      poly(g, [[x - u * 0.34, y - u * 0.12], [x + u * 0.36, y - u * 0.12], [x + u * 0.24, y + u * 0.12], [x - u * 0.26, y + u * 0.12]], '#4f7fb5', lw);
      poly(g, [[x - u * 0.34, y - u * 0.12], [x + u * 0.36, y - u * 0.12], [x + u * 0.33, y - u * 0.05], [x - u * 0.31, y - u * 0.05]], C.white, lw);
      box(g, x - u * 0.06, y - u * 0.12, u, 0.2, u * 0.16, C.cream, '#d6c7a8', '#c0b190', 0, 0, lw);
      line(g, [x + u * 0.14, y - u * 0.12], [x + u * 0.2, y - u * 0.46], INK, lw * 2);
      line(g, [x + u * 0.2, y - u * 0.46], [x + u * 0.32, y - u * 0.3], INK, lw);
      break;
    }
    case 'boxes': {
      const cols: [string, string, string][] = [[C.red, '#b23c2c', '#932f22'], [C.teal, C.tealDeep, '#186a62'], [C.yellow, C.yellowDeep, '#b98600']];
      const at: [number, number, number][] = [[-0.2, -0.02, 0], [0.16, 0.02, 1], [-0.02, -0.2, 2]];
      for (const [ox, oy, i] of at) box(g, x + u * ox, y + u * oy, u, 0.36, u * 0.17, ...cols[i], 0, 0, lw);
      break;
    }
    case 'station': {
      for (const ox of [-0.22, 0.22]) cyl(g, x + u * ox, y + u * 0.1, u * 0.035, u * 0.32, C.steel, '#dfe6ec', lw);
      box(g, x, y - u * 0.22, u, 0.78, u * 0.07, C.red, '#b23c2c', '#932f22', 0, 0, lw);
      g.fillStyle = C.white; g.fillRect(x - u * 0.1, y - u * 0.26, u * 0.2, u * 0.05);
      break;
    }
    case 'roof': {
      const top = box(g, x, y + u * 0.08, u, 0.84, u * 0.16, '#c9c2b4', '#a79f90', '#928a7c', 0, 0, lw);
      cyl(g, x - u * 0.16, y - u * 0.12, u * 0.07, u * 0.13, '#5fa8d8', '#8cc6ea', lw);
      box(g, x + u * 0.12, y - u * 0.1, u, 0.2, u * 0.1, C.teal, C.tealDeep, '#186a62', 0, 0, lw);
      line(g, top.L, [top.L[0], top.L[1] - u * 0.18], INK, lw * 1.6);
      poly(g, [[top.L[0], top.L[1] - u * 0.3], [top.L[0] + u * 0.24, top.L[1] - u * 0.3], [top.L[0] + u * 0.24, top.L[1] - u * 0.17], [top.L[0], top.L[1] - u * 0.17]], C.red, lw);
      break;
    }
    case 'tower': {
      g.translate(x, y); g.rotate(0.2); g.translate(-x, -y);
      box(g, x, y + u * 0.2, u, 0.4, u * 0.66, '#aebfd0', '#8196ab', '#6d8298', 0, 0, lw);
      g.fillStyle = C.navy;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) g.fillRect(x + u * (0.03 + j * 0.08), y - u * (0.36 - i * 0.11) - j * u * 0.04, u * 0.05, u * 0.06);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) g.fillRect(x - u * (0.08 + j * 0.08), y - u * (0.36 - i * 0.11) - j * u * 0.04, u * 0.05, u * 0.06);
      break;
    }
    case 'rig': {
      for (const [ox, oy] of [[-0.24, 0.02], [0.24, 0.02], [0, 0.12], [0, -0.08]]) cyl(g, x + u * ox, y + u * (0.1 + oy), u * 0.03, u * 0.26, C.rust, '#c47a4a', lw);
      const top = box(g, x, y - u * 0.16, u, 0.8, u * 0.07, C.yellow, C.yellowDeep, '#b98600', 0, 0, lw);
      const c0 = mid(mid(top.L, top.T), mid(top.B, top.R));
      for (const k of [-1, 1]) line(g, [c0[0] + k * u * 0.1, c0[1]], [c0[0], c0[1] - u * 0.42], INK, lw * 1.8);
      for (const k of [0.3, 0.6]) line(g, [c0[0] - u * 0.1 * (1 - k), c0[1] - u * 0.42 * k], [c0[0] + u * 0.1 * (1 - k), c0[1] - u * 0.42 * k], INK, lw);
      break;
    }
    case 'liner': {
      g.translate(x, y); g.rotate(-0.12); g.translate(-x, -y);
      poly(g, [[x - u * 0.44, y - u * 0.1], [x + u * 0.46, y - u * 0.1], [x + u * 0.34, y + u * 0.14], [x - u * 0.38, y + u * 0.14]], C.navy, lw);
      poly(g, [[x - u * 0.36, y - u * 0.24], [x + u * 0.3, y - u * 0.24], [x + u * 0.36, y - u * 0.1], [x - u * 0.4, y - u * 0.1]], C.white, lw);
      for (const ox of [-0.12, 0.1]) cyl(g, x + u * ox, y - u * 0.24, u * 0.055, u * 0.17, C.red, '#f07b68', lw);
      g.fillStyle = C.yellow; for (let i = 0; i < 6; i++) g.fillRect(x - u * 0.3 + i * u * 0.1, y - u * 0.19, u * 0.04, u * 0.04);
      break;
    }
    case 'ruin': {
      const hs: [number, number, number][] = [[-0.24, 0.02, 0.2], [0.02, -0.06, 0.34], [0.26, 0.04, 0.14]];
      for (const [ox, oy, hh] of hs) box(g, x + u * ox, y + u * (0.2 + oy), u, 0.3, u * hh, '#8fa6b8', '#6f8496', '#5e7285', 0, 0, lw);
      g.fillStyle = 'rgba(47,93,158,.55)'; g.fillRect(0, y - u * 0.16, px, px);
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5;
      for (const [bx, by, br] of [[0.3, 0.3, 0.025], [0.36, 0.2, 0.018], [0.7, 0.34, 0.022]]) { g.beginPath(); g.arc(u * bx, u * by, u * br, 0, TAU); g.stroke(); }
      break;
    }
  }
  g.restore();
  if (art !== 'ruin') water();
}
export function siteURL(art: SiteArt, px = 112) {
  const id = `s:${art}:${px}`;
  if (!cache.has(id)) {
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    drawSite(cv.getContext('2d')!, art, px);
    cache.set(id, cv.toDataURL());
  }
  return cache.get(id)!;
}
export function boatURL(px = 96) {
  const id = `boat:${px}`;
  if (!cache.has(id)) {
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    drawBoat(cv.getContext('2d')!, px / 2, px * 0.72, px * 1.35, 0.4, 2, 1, false);
    cache.set(id, cv.toDataURL());
  }
  return cache.get(id)!;
}

/** 居民的心愿气泡：想要什么、要几份。ok：仓库里够，点一下就能给 */
export function drawWish(g: G, x: number, y: number, TW: number, res: Res, n: number, ok: boolean, t: number, fading: boolean) {
  const w = TW * 0.5, h = TW * 0.3, by = y - h + Math.sin(t * 2.4 + x * 0.05) * 2;
  if (fading) g.globalAlpha = 0.55 + Math.sin(t * 8) * 0.25; // 快等不及了
  g.beginPath(); g.roundRect(x - w / 2, by, w, h, h * 0.45);
  g.moveTo(x - 6, by + h); g.lineTo(x, by + h + 8); g.lineTo(x + 6, by + h);
  g.fillStyle = ok ? '#dcffe4' : '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = ok ? '#2e9358' : INK; g.stroke();
  drawIcon(g, res, x - w * 0.2, by + h / 2, h * 0.86);
  g.font = `900 ${Math.round(h * 0.52)}px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif`;
  g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = ok ? '#2a8c58' : INK;
  g.fillText(`×${n}`, x + w * 0.02, by + h / 2 + 1);
  g.globalAlpha = 1;
}

/** 工坊闲着：冒个带「+」的气泡，点一下就开工 */
export function drawIdle(g: G, x: number, y: number, TW: number, res: Res, t: number) {
  const r = TW * 0.19, yy = y + Math.sin(t * 2.6) * r * 0.14;
  g.beginPath(); g.arc(x, yy, r, 0, TAU); g.fillStyle = '#eaf2ff'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
  g.globalAlpha = 0.55; drawIcon(g, res, x, yy, r * 1.4); g.globalAlpha = 1;
  g.beginPath(); g.arc(x + r * 0.72, yy - r * 0.72, r * 0.46, 0, TAU); g.fillStyle = '#4cc27a'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = INK; g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 2.2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x + r * 0.5, yy - r * 0.72); g.lineTo(x + r * 0.94, yy - r * 0.72); g.moveTo(x + r * 0.72, yy - r * 0.94); g.lineTo(x + r * 0.72, yy - r * 0.5); g.stroke();
}

// ---------- 鱼和藏品 ----------
/** 侧面的一条鱼。len：体长像素；face：1 朝右 / -1 朝左；wag：摆尾相位 */
export function drawFish(g: G, f: FishDef, x: number, y: number, len: number, face = 1, wag = 0) {
  const L = len, lw = Math.max(1.2, L * 0.03);
  g.save(); g.translate(x, y); g.scale(face, 1);
  g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = lw;
  if (f.shape === 'boot') {
    g.beginPath(); g.moveTo(-L * 0.25, -L * 0.45); g.lineTo(L * 0.05, -L * 0.45); g.lineTo(L * 0.05, -L * 0.05); g.lineTo(L * 0.45, L * 0.02);
    g.quadraticCurveTo(L * 0.5, L * 0.2, L * 0.4, L * 0.22); g.lineTo(-L * 0.28, L * 0.22); g.closePath();
    g.fillStyle = f.color; g.fill(); g.stroke();
    g.fillStyle = INK; g.fillRect(-L * 0.3, L * 0.16, L * 0.74, L * 0.07);
    line(g, [-L * 0.2, -L * 0.3], [L * 0.0, -L * 0.3], f.belly, lw);
    g.restore(); return;
  }
  if (f.shape === 'bottle') {
    g.rotate(-0.5);
    g.beginPath(); g.roundRect(-L * 0.35, -L * 0.17, L * 0.55, L * 0.34, L * 0.1); g.fillStyle = f.color; g.fill(); g.stroke();
    g.beginPath(); g.rect(L * 0.2, -L * 0.07, L * 0.15, L * 0.14); g.fill(); g.stroke();
    g.beginPath(); g.rect(L * 0.35, -L * 0.08, L * 0.07, L * 0.16); g.fillStyle = '#a8703c'; g.fill(); g.stroke();
    g.beginPath(); g.roundRect(-L * 0.25, -L * 0.08, L * 0.32, L * 0.16, 2); g.fillStyle = C.cream; g.fill(); g.lineWidth = lw * 0.6; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(-L * 0.3, -L * 0.13, L * 0.4, L * 0.04);
    g.restore(); return;
  }
  const ry = f.shape === 'puff' ? L * 0.36 : f.shape === 'sword' ? L * 0.15 : f.shape === 'tuna' ? L * 0.21 : L * 0.2;
  const rx = L * (f.shape === 'puff' ? 0.36 : 0.4);
  const tw = Math.sin(wag) * ry * 0.35;
  // 背鳍
  if (f.shape === 'sword') {
    g.beginPath(); g.moveTo(-rx * 0.5, -ry * 0.8); g.quadraticCurveTo(-rx * 0.1, -ry * 3.2, rx * 0.45, -ry * 0.9); g.closePath(); g.fillStyle = '#2d5a8a'; g.fill(); g.stroke();
  } else if (f.shape !== 'puff') {
    g.beginPath(); g.moveTo(-rx * 0.3, -ry * 0.85); g.lineTo(rx * 0.05, -ry * 1.45); g.lineTo(rx * 0.3, -ry * 0.8); g.closePath(); g.fillStyle = f.color; g.fill(); g.stroke();
  }
  // 尾巴
  g.beginPath(); g.moveTo(-rx * 0.88, 0); g.lineTo(-rx - L * 0.2, -ry * 0.9 + tw); g.quadraticCurveTo(-rx - L * 0.1, tw, -rx - L * 0.2, ry * 0.9 + tw); g.closePath();
  g.fillStyle = f.color; g.fill(); g.stroke();
  // 身子 + 肚皮
  g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fillStyle = f.color; g.fill();
  g.save(); g.clip(); g.fillStyle = f.belly; g.beginPath(); g.ellipse(0, ry * 0.7, rx * 1.1, ry * 0.75, 0, 0, TAU); g.fill();
  if (f.shape === 'stripe') { g.strokeStyle = 'rgba(20,40,60,.55)'; g.lineWidth = lw * 1.2; for (let i = 0; i < 5; i++) { const sx = -rx * 0.6 + i * rx * 0.3; g.beginPath(); g.moveTo(sx, -ry); g.quadraticCurveTo(sx + rx * 0.12, -ry * 0.5, sx, 0); g.stroke(); } }
  if (f.shape === 'spots') { g.fillStyle = 'rgba(60,30,15,.45)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(-rx * 0.6 + (i % 5) * rx * 0.3, -ry * 0.45 + Math.floor(i / 5) * ry * 0.45, ry * 0.13, 0, TAU); g.fill(); } }
  if (f.shape === 'tuna') { g.fillStyle = C.yellow; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-rx * 0.6 + i * rx * 0.2, -ry * 0.95); g.lineTo(-rx * 0.5 + i * rx * 0.2, -ry * 0.95); g.lineTo(-rx * 0.55 + i * rx * 0.2, -ry * 1.25); g.closePath(); g.fill(); } }
  g.restore();
  g.lineWidth = lw; g.strokeStyle = INK; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.stroke();
  if (f.shape === 'puff') { // 一身刺
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; line(g, [Math.cos(a) * rx * 0.95, Math.sin(a) * ry * 0.95], [Math.cos(a) * rx * 1.18, Math.sin(a) * ry * 1.18], INK, lw * 0.8); }
  }
  // 胸鳍
  g.beginPath(); g.moveTo(rx * 0.15, ry * 0.15); g.quadraticCurveTo(-rx * 0.1, ry * 0.55, -rx * 0.2, ry * 0.25); g.closePath(); g.fillStyle = f.belly; g.fill(); g.stroke();
  // 嘴、剑
  if (f.shape === 'sword') { g.beginPath(); g.moveTo(rx * 0.9, -ry * 0.25); g.lineTo(rx + L * 0.42, -ry * 0.05); g.lineTo(rx * 0.92, ry * 0.1); g.closePath(); g.fillStyle = '#2d5a8a'; g.fill(); g.stroke(); }
  // 灯笼
  if (f.shape === 'lantern') {
    const bx = rx * 1.15, by = -ry * 2.1;
    g.beginPath(); g.moveTo(rx * 0.35, -ry * 0.9); g.quadraticCurveTo(rx * 0.9, -ry * 2.6, bx, by); g.lineWidth = lw; g.stroke();
    const gr = g.createRadialGradient(bx, by, 0, bx, by, ry * 1.2); gr.addColorStop(0, 'rgba(255,240,140,.9)'); gr.addColorStop(1, 'rgba(255,240,140,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(bx, by, ry * 1.2, 0, TAU); g.fill();
    g.beginPath(); g.arc(bx, by, ry * 0.3, 0, TAU); g.fillStyle = '#fff6b0'; g.fill(); g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = lw * 0.6;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(rx * 0.6 + i * rx * 0.1, ry * 0.2); g.lineTo(rx * 0.65 + i * rx * 0.1, ry * 0.42); g.stroke(); }
  }
  // 眼睛
  const eyes: [number, number][] = f.shape === 'eyes' ? [[rx * 0.62, -ry * 0.35], [rx * 0.38, -ry * 0.55], [rx * 0.4, -ry * 0.12]] : [[rx * 0.6, -ry * 0.25]];
  for (const [ex, ey] of eyes) {
    const er = Math.max(1.5, ry * (f.shape === 'puff' ? 0.2 : 0.26));
    g.beginPath(); g.arc(ex, ey, er, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.lineWidth = lw * 0.7; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.arc(ex + er * 0.25, ey, er * 0.5, 0, TAU); g.fillStyle = INK; g.fill();
  }
  g.restore();
}

/** 旧世界藏品的小图 */
export function drawRelic(g: G, id: string, x: number, y: number, S: number) {
  const lw = Math.max(1.2, S * 0.05);
  g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = lw;
  switch (id) {
    case 'watch':
      g.fillStyle = '#6b4a32'; g.fillRect(x - S * 0.12, y - S * 0.45, S * 0.24, S * 0.9); g.strokeRect(x - S * 0.12, y - S * 0.45, S * 0.24, S * 0.9);
      g.beginPath(); g.arc(x, y, S * 0.27, 0, TAU); g.fillStyle = '#d8dee4'; g.fill(); g.stroke();
      g.beginPath(); g.arc(x, y, S * 0.2, 0, TAU); g.fillStyle = '#fff'; g.fill();
      line(g, [x, y], [x, y - S * 0.14], INK, lw); line(g, [x, y], [x + S * 0.1, y + S * 0.04], INK, lw);
      break;
    case 'radio':
      g.beginPath(); g.roundRect(x - S * 0.4, y - S * 0.2, S * 0.8, S * 0.48, S * 0.08); g.fillStyle = '#b4743c'; g.fill(); g.stroke();
      g.beginPath(); g.arc(x - S * 0.15, y + S * 0.04, S * 0.15, 0, TAU); g.fillStyle = '#e9dcc0'; g.fill(); g.stroke();
      g.beginPath(); g.arc(x + S * 0.22, y - S * 0.02, S * 0.07, 0, TAU); g.fillStyle = C.yellow; g.fill(); g.stroke();
      line(g, [x + S * 0.25, y - S * 0.2], [x + S * 0.4, y - S * 0.5], INK, lw);
      break;
    case 'marbles':
      g.beginPath(); g.moveTo(x - S * 0.3, y + S * 0.3); g.quadraticCurveTo(x - S * 0.42, y - S * 0.12, x - S * 0.12, y - S * 0.25); g.lineTo(x + S * 0.12, y - S * 0.25);
      g.quadraticCurveTo(x + S * 0.42, y - S * 0.12, x + S * 0.3, y + S * 0.3); g.closePath(); g.fillStyle = '#c9b48a'; g.fill(); g.stroke();
      line(g, [x - S * 0.16, y - S * 0.25], [x + S * 0.16, y - S * 0.25], C.red, lw * 1.4);
      for (const [dx, col] of [[-0.3, C.teal], [0.35, C.red], [0.05, C.yellow]] as const) { g.beginPath(); g.arc(x + S * dx, y + S * 0.36, S * 0.09, 0, TAU); g.fillStyle = col; g.fill(); g.stroke(); }
      break;
    case 'harmonica':
      g.beginPath(); g.roundRect(x - S * 0.42, y - S * 0.14, S * 0.84, S * 0.28, S * 0.05); g.fillStyle = '#b8c2cb'; g.fill(); g.stroke();
      g.fillStyle = INK; for (let i = 0; i < 6; i++) g.fillRect(x - S * 0.34 + i * S * 0.12, y - S * 0.03, S * 0.06, S * 0.08);
      g.fillStyle = 'rgba(168,100,58,.6)'; g.fillRect(x + S * 0.1, y - S * 0.12, S * 0.2, S * 0.07);
      break;
    case 'trophy':
      g.beginPath(); g.moveTo(x - S * 0.28, y - S * 0.38); g.lineTo(x + S * 0.28, y - S * 0.38); g.quadraticCurveTo(x + S * 0.26, y + S * 0.05, x, y + S * 0.08);
      g.quadraticCurveTo(x - S * 0.26, y + S * 0.05, x - S * 0.28, y - S * 0.38); g.fillStyle = C.yellow; g.fill(); g.stroke();
      g.beginPath(); g.arc(x - S * 0.3, y - S * 0.22, S * 0.1, Math.PI * 0.5, Math.PI * 1.5); g.stroke();
      g.beginPath(); g.arc(x + S * 0.3, y - S * 0.22, S * 0.1, -Math.PI * 0.5, Math.PI * 0.5); g.stroke();
      g.fillStyle = C.yellowDeep; g.fillRect(x - S * 0.05, y + S * 0.08, S * 0.1, S * 0.18); g.strokeRect(x - S * 0.05, y + S * 0.08, S * 0.1, S * 0.18);
      g.fillStyle = '#6b4a32'; g.fillRect(x - S * 0.22, y + S * 0.26, S * 0.44, S * 0.14); g.strokeRect(x - S * 0.22, y + S * 0.26, S * 0.44, S * 0.14);
      break;
    case 'photo':
      g.fillStyle = '#a8703c'; g.fillRect(x - S * 0.38, y - S * 0.3, S * 0.76, S * 0.6); g.strokeRect(x - S * 0.38, y - S * 0.3, S * 0.76, S * 0.6);
      g.fillStyle = '#cfe6f2'; g.fillRect(x - S * 0.3, y - S * 0.22, S * 0.6, S * 0.44);
      for (const [dx, h, col] of [[-0.15, 0.1, C.orange], [0.02, 0.14, C.teal], [0.17, 0.05, C.red]] as const) {
        g.beginPath(); g.arc(x + S * dx, y - S * h, S * 0.06, 0, TAU); g.fillStyle = '#f1c9a5'; g.fill();
        g.fillStyle = col; g.fillRect(x + S * dx - S * 0.06, y - S * h + S * 0.06, S * 0.12, S * 0.22 + S * h);
      }
      break;
    case 'train':
      g.fillStyle = C.red; g.fillRect(x - S * 0.4, y - S * 0.12, S * 0.55, S * 0.26); g.strokeRect(x - S * 0.4, y - S * 0.12, S * 0.55, S * 0.26);
      g.fillStyle = C.navy; g.fillRect(x + S * 0.05, y - S * 0.34, S * 0.3, S * 0.48); g.strokeRect(x + S * 0.05, y - S * 0.34, S * 0.3, S * 0.48);
      g.fillStyle = INK; g.fillRect(x - S * 0.32, y - S * 0.3, S * 0.1, S * 0.18);
      for (const dx of [-0.28, -0.02, 0.24]) { g.beginPath(); g.arc(x + S * dx, y + S * 0.2, S * 0.09, 0, TAU); g.fillStyle = C.yellow; g.fill(); g.stroke(); }
      break;
    case 'globe':
      line(g, [x, y + S * 0.3], [x, y + S * 0.42], INK, lw * 1.6);
      g.fillStyle = '#6b4a32'; g.fillRect(x - S * 0.2, y + S * 0.4, S * 0.4, S * 0.08);
      g.beginPath(); g.arc(x, y - S * 0.05, S * 0.32, 0, TAU); g.fillStyle = '#4f8fd0'; g.fill(); g.stroke();
      g.fillStyle = '#7cc46a'; g.beginPath(); g.ellipse(x - S * 0.1, y - S * 0.12, S * 0.08, S * 0.05, 0.4, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(x + S * 0.12, y + S * 0.05, S * 0.05, S * 0.03, 0, 0, TAU); g.fill();
      g.beginPath(); g.arc(x, y - S * 0.05, S * 0.4, Math.PI * 0.2, Math.PI * 0.8, true); g.lineWidth = lw; g.stroke();
      break;
  }
}

/** 地图上「可以亲自去玩」的气泡：鱼竿 / 空气瓶 + 剩几次 */
export function drawPlay(g: G, x: number, y: number, TW: number, kind: 'bait' | 'tank', n: number, t: number) {
  const r = TW * 0.2, yy = y + Math.sin(t * 3) * r * 0.15;
  g.beginPath(); g.arc(x, yy, r, 0, TAU); g.fillStyle = kind === 'bait' ? '#fff4d6' : '#dff3ff'; g.fill(); g.lineWidth = 2.4; g.strokeStyle = INK; g.stroke();
  drawIcon(g, kind, x, yy + r * 0.05, r * 1.35);
  const bx = x + r * 0.78, by = yy - r * 0.72, br = r * 0.45;
  g.beginPath(); g.arc(bx, by, br, 0, TAU); g.fillStyle = '#ff4f4f'; g.fill(); g.lineWidth = 1.8; g.stroke();
  g.fillStyle = '#fff'; g.font = `900 ${Math.round(br * 1.25)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), bx, by + 1);
}

export function fishURL(f: FishDef, px = 88, known = true) {
  const id = `f:${f.id}:${px}:${known}`;
  if (!cache.has(id)) {
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    const g = cv.getContext('2d')!;
    drawFish(g, f, px * 0.52, px * 0.55, px * (f.shape === 'sword' ? 0.6 : f.shape === 'lantern' ? 0.62 : 0.74), 1, 0.5);
    if (!known) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#3b4660'; g.fillRect(0, 0, px, px); } // 没钓到过：只露个剪影
    cache.set(id, cv.toDataURL());
  }
  return cache.get(id)!;
}
export function relicURL(rid: string, px = 80) {
  const id = `r:${rid}:${px}`;
  if (!cache.has(id)) {
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    drawRelic(cv.getContext('2d')!, rid, px / 2, px / 2, px * 0.8);
    cache.set(id, cv.toDataURL());
  }
  return cache.get(id)!;
}
