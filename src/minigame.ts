// 两个亲手玩的小游戏：在捕鱼台钓鱼、从潜水船坞下水。全屏盖在浮城上面，玩完回到浮城。
import {
  RES, TIER_NAME, RELICS, DIVE_ITEMS, SAFE_OPEN, RELIC_CHANCE, JELLY_HIT, BAIT_EVERY, TANK_EVERY, o2Secs,
  type Cost, type FishDef, type DiveKind,
} from './data';
import { S, useBait, rollFish, landFish, isNight, useTank, rollRelic, finishDive, diveLevel, type Catch } from './game';
import { INK, C, drawFish, drawLeader, drawIcon, drawBoat, fishURL, relicURL, iconURL, type IconKind } from './art';
import { sfx } from './sfx';

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
const ico = (k: IconKind, cls = 'ico') => `<img class="${cls}" src="${iconURL(k)}" alt="">`;
const gainsHTML = (c: Cost) => Object.entries(c).filter(([, v]) => v).map(([k, v]) => `<span>${ico(k as IconKind)}+${v}</span>`).join('');

// ---------- 全屏外壳 ----------
interface Shell {
  el: HTMLDivElement; cv: HTMLCanvasElement; g: G;
  W: number; H: number; dpr: number;
  tip: (s: string) => void; stat: (html: string) => void;
  result: (html: string) => void; hideResult: () => void;
  down: boolean; px: number; py: number;   // 手指按着没有、按在哪
  onDown: () => void; onUp: () => void;
  close: () => void;
}
function shell(title: string, onClose: () => void, onX: () => void): Shell {
  const el = document.createElement('div');
  el.id = 'mini';
  el.innerHTML = `<canvas></canvas>
    <header class="mhud"><div class="mtitle">${title}</div><div class="mstat"></div><button class="x" data-m="x" aria-label="关闭">✕</button></header>
    <div class="mtip"></div><div class="mres" hidden></div>`;
  document.querySelector('#app')!.appendChild(el);
  const cv = el.querySelector('canvas')!;
  const tipEl = el.querySelector<HTMLElement>('.mtip')!, statEl = el.querySelector<HTMLElement>('.mstat')!, resEl = el.querySelector<HTMLElement>('.mres')!;
  let lastTip = '', lastStat = '';
  const sh: Shell = {
    el, cv, g: cv.getContext('2d')!, W: 0, H: 0, dpr: 1,
    tip: s => { if (s !== lastTip) { tipEl.innerHTML = s; tipEl.classList.toggle('show', !!s); lastTip = s; } },
    stat: h => { if (h !== lastStat) { statEl.innerHTML = h; lastStat = h; } },
    result: h => { resEl.innerHTML = `<div class="box">${h}</div>`; resEl.hidden = false; },
    hideResult: () => { resEl.hidden = true; },
    down: false, px: 0, py: 0, onDown: () => {}, onUp: () => {},
    close: () => { el.classList.add('leave'); setTimeout(() => el.remove(), 250); onClose(); },
  };
  const fit = () => {
    const W = el.clientWidth, H = el.clientHeight, dpr = window.devicePixelRatio || 1;
    if (W === sh.W && H === sh.H && dpr === sh.dpr) return;
    sh.W = W; sh.H = H; sh.dpr = dpr;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  };
  fit();
  (sh as Shell & { fit: () => void }).fit = fit;
  const pos = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); sh.px = e.clientX - r.left; sh.py = e.clientY - r.top; };
  cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } pos(e); sh.down = true; sh.onDown(); });
  cv.addEventListener('pointermove', e => { if (sh.down) pos(e); });
  const up = (e: PointerEvent) => { if (!sh.down) return; pos(e); sh.down = false; sh.onUp(); };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  el.querySelector('[data-m="x"]')!.addEventListener('click', onX);
  return sh;
}
/** 每帧跑 step，直到 alive() 变成 false */
function loop(sh: Shell, step: (dt: number, t: number) => void, alive: () => boolean) {
  let last = performance.now();
  const f = (now: number) => {
    if (!alive()) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    (sh as Shell & { fit: () => void }).fit();
    sh.g.setTransform(sh.dpr, 0, 0, sh.dpr, 0, 0);
    step(dt, now / 1000);
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}
function text(g: G, s: string, x: number, y: number, size: number, fill = '#fff', align: CanvasTextAlign = 'center', stroke = 4) {
  g.font = `900 ${Math.round(size)}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = stroke; g.strokeStyle = INK; g.strokeText(s, x, y); g.fillStyle = fill; g.fillText(s, x, y);
}
function bar(g: G, x: number, y: number, w: number, h: number, k: number, col: string, label: string, warnFrom = 2) {
  g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fillStyle = 'rgba(15,25,50,.75)'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke();
  if (warnFrom < 1) { g.fillStyle = 'rgba(224,83,63,.35)'; g.fillRect(x + 3 + (w - 6) * warnFrom, y + 3, (w - 6) * (1 - warnFrom), h - 6); }
  g.save(); g.beginPath(); g.roundRect(x + 3, y + 3, Math.max(0, (w - 6) * clamp(k, 0, 1)), h - 6, (h - 6) / 2); g.fillStyle = col; g.fill(); g.restore();
  text(g, label, x + w / 2, y + h / 2 + 1, h * 0.62, '#fff', 'center', 3);
}

// =====================================================================
// 钓鱼
// =====================================================================
type FishPhase = 'aim' | 'fly' | 'wait' | 'bite' | 'reel' | 'land' | 'done';

export function openFishing(onClose: () => void) {
  let open = true;
  const sh = shell('捕鱼台 · 钓鱼', () => { open = false; onClose(); }, () => sh.close());
  let phase: FishPhase = 'aim', t0 = 0;
  let power = 0, chargeT = 0, charging = false;
  let biteIn = 0, nibble = 0, biteWin = 0;
  let fish: FishDef | null = null, p = 0, tension = 0, dash = false, dashT = 0;
  let caught: Catch | null = null;
  const splashes: { x: number; y: number; t: number }[] = [];
  let sceneT = 0;

  const target = () => [sh.W * (0.47 + 0.42 * power), sh.H * (0.74 - 0.3 * power)] as const;
  const near = () => [sh.W * 0.4, sh.H * 0.8] as const;
  const deckY = () => sh.H * 0.72;
  let hand: [number, number] = [0, 0];

  function reset() {
    phase = 'aim'; t0 = sceneT; power = 0; chargeT = 0; charging = false; fish = null; caught = null; p = 0; tension = 0;
    sh.hideResult();
  }
  function finish(msg: string, title: string) {
    phase = 'done';
    showResult(`<div class="ribbon">${title}</div><p class="story">${msg}</p>`);
  }
  function showResult(top: string) {
    const left = S.bait;
    sh.result(`${top}
      <div class="mbtns">
        <button class="btn ghost" data-m="quit">收竿</button>
        <button class="btn go" data-m="again" ${left ? '' : 'disabled'}>${left ? `再钓一竿 · 鱼饵 ${left}` : '鱼饵用完了'}</button>
      </div>
      ${left ? '' : `<p class="tip">每 ${BAIT_EVERY} 秒长出一份鱼饵，捕鱼台等级越高存得越多。</p>`}`);
    sh.el.querySelector('[data-m="again"]')?.addEventListener('click', () => { if (S.bait > 0) reset(); });
    sh.el.querySelector('[data-m="quit"]')?.addEventListener('click', () => sh.close());
  }

  sh.onDown = () => {
    if (phase === 'aim') { charging = true; chargeT = 0; }
    else if (phase === 'wait') sh.tip('别急，等浮漂<b>猛地沉下去</b>再拉');
    else if (phase === 'bite') {
      phase = 'reel'; t0 = sceneT; p = 0.25; tension = 0.15; dash = false; dashT = rnd(0.8, 1.6);
      sfx.splash();
    }
  };
  sh.onUp = () => {
    if (phase !== 'aim' || !charging) return;
    charging = false;
    if (!useBait()) { finish('鱼饵用完了，过一会儿再来。', '没鱼饵了'); return; }
    power = Math.max(0.06, power);
    phase = 'fly'; t0 = sceneT;
    sfx.tap();
  };

  loop(sh, (dt, t) => {
    sceneT = t;
    const { W, H } = sh;
    // ---- 逻辑 ----
    if (phase === 'aim') {
      if (charging) { chargeT += dt; power = 0.5 - 0.5 * Math.cos(chargeT * 2.3); }
      sh.tip(charging ? '松手抛竿 · 抛得越远，大鱼越多' : '<b>按住</b>蓄力，<b>松手</b>抛竿');
    } else if (phase === 'fly') {
      if (t - t0 > 0.55) { phase = 'wait'; t0 = t; biteIn = rnd(1.4, 4.2); nibble = rnd(0.5, 1.2); splashes.push({ x: target()[0], y: target()[1], t }); sfx.splash(); }
      sh.tip('');
    } else if (phase === 'wait') {
      if (t - t0 > 1.2) sh.tip('盯着浮漂……');
      nibble -= dt;
      if (t - t0 >= biteIn) {
        fish = rollFish(power);
        phase = 'bite'; t0 = t; biteWin = 0.95 - fish.strength * 0.15;
        sfx.bite();
        sh.tip('<b>咬钩了！快点屏幕！</b>');
      }
    } else if (phase === 'bite') {
      if (t - t0 > biteWin) finish('浮漂一沉一浮，鱼把饵吃了就跑了。下次动作快一点。', '鱼跑了');
    } else if (phase === 'reel' && fish) {
      const str = fish.strength;
      if (fish.tier >= 0) {
        dashT -= dt;
        if (dashT <= 0) { dash = !dash; dashT = dash ? rnd(0.5, 0.5 + 0.6 * str) : rnd(0.9, 2.4); if (dash) splashes.push({ x: lerp(target()[0], near()[0], p), y: lerp(target()[1], near()[1], p), t }); }
      }
      if (sh.down) {
        p += 0.24 / str * dt * (dash ? 0.25 : 1);
        tension += (dash ? 1.15 : 0.24) * str * dt;
        sfx.reel();
      } else {
        tension = Math.max(0, tension - 0.75 * dt);
        p -= 0.05 * str * dt * (dash ? 2.5 : 1);
      }
      sh.tip(dash ? '<b>它在挣扎！</b>先松手，别把线拉断' : tension > 0.75 ? '线快断了，<b>松一松</b>' : '<b>按住</b>收线，张力变红就松手');
      if (tension >= 1) { sfx.snap(); finish(`「啪」的一声，线断了。${fish.tier >= 2 ? '那条一定是大家伙。' : ''}鱼饵也跟着没了。`, '线断了'); }
      else if (p <= 0) finish('鱼挣脱了钩子，一甩尾巴游走了。', '鱼跑了');
      else if (p >= 1) { phase = 'land'; t0 = t; caught = landFish(fish); sfx.claim(); sh.tip(''); }
    } else if (phase === 'land' && caught && t - t0 > 0.9) {
      phase = 'done';
      const c = caught, f = c.fish;
      showResult(`<div class="ribbon">${c.first ? '新发现！' : c.record ? '新纪录！' : f.tier < 0 ? '钓上来个……' : '钓到了！'}</div>
        <img class="fishpic" src="${fishURL(f, 160)}" alt="">
        <p class="story"><b>${f.name}</b> <span class="tier t${f.tier}">${TIER_NAME[f.tier]}</span>${f.tier >= 0 ? ` · ${c.size} 厘米` : ''}<br><small>${f.desc}</small></p>
        ${c.note ? `<p class="note">${c.note}</p>` : ''}
        <div class="gains">${gainsHTML(c.got)}<span>${ico('xp')}+${c.xp}</span></div>`);
    }
    sh.stat(`${ico('bait')}<b>${S.bait}</b>${isNight() ? '<small>夜里</small>' : ''}`);

    // ---- 画面 ----
    const g = sh.g, night = isNight(), hz = H * 0.34;
    const sky = g.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, night ? '#0e1a3d' : '#6ec0ee'); sky.addColorStop(1, night ? '#2c4282' : '#d2f0fc');
    g.fillStyle = sky; g.fillRect(0, 0, W, hz + 1);
    if (night) {
      g.fillStyle = '#fff';
      for (let i = 0; i < 40; i++) { const sx = (i * 97.3) % W, sy = (i * 53.1) % (hz * 0.9); g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + i)); g.fillRect(sx, sy, 2, 2); }
      g.globalAlpha = 1;
      g.beginPath(); g.arc(W * 0.78, hz * 0.35, W * 0.06, 0, TAU); g.fillStyle = '#f6f1d0'; g.fill();
      g.beginPath(); g.arc(W * 0.8, hz * 0.32, W * 0.05, 0, TAU); g.fillStyle = '#0e1a3d'; g.fill();
    } else {
      g.beginPath(); g.arc(W * 0.8, hz * 0.4, W * 0.07, 0, TAU); g.fillStyle = '#ffe58a'; g.fill();
      g.fillStyle = 'rgba(255,255,255,.9)';
      for (let i = 0; i < 3; i++) {
        const cx = ((i * 0.37 + t * 0.008) % 1.2) * W * 1.1 - W * 0.1, cy = hz * (0.25 + i * 0.2);
        for (const [dx, r] of [[0, 1], [0.9, 0.8], [-0.9, 0.7]]) { g.beginPath(); g.arc(cx + dx * W * 0.04, cy, W * 0.035 * r, 0, TAU); g.fill(); }
      }
    }
    // 远处的浮城剪影
    g.fillStyle = night ? 'rgba(10,18,40,.7)' : 'rgba(40,70,110,.35)';
    g.fillRect(W * 0.08, hz - 7, W * 0.14, 7); g.fillRect(W * 0.12, hz - 16, W * 0.04, 10); g.fillRect(W * 0.6, hz - 5, W * 0.1, 5);
    // 海
    const sea = g.createLinearGradient(0, hz, 0, H);
    sea.addColorStop(0, night ? '#2a4580' : '#5fa6dc'); sea.addColorStop(1, night ? '#0d1d44' : '#2a5f9e');
    g.fillStyle = sea; g.fillRect(0, hz, W, H - hz);
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const k = Math.pow(i / 16, 1.7), y = hz + (H - hz) * k + 4, w = 6 + 26 * k;
      g.lineWidth = 1 + 2 * k;
      for (let x = ((i * 37 + t * (10 + 40 * k)) % (w * 4)) - w * 4; x < W + w; x += w * 4) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 3 * k - 1, x + w, y); g.stroke(); }
    }
    if (night) { // 月光倒影
      g.fillStyle = 'rgba(246,241,208,.12)';
      for (let i = 0; i < 8; i++) g.fillRect(W * 0.78 - W * 0.05 * (1 + i * 0.2) + Math.sin(t * 2 + i) * 6, hz + 6 + i * 14, W * 0.1 * (1 + i * 0.2), 3);
    }

    // 水花
    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i], k = (t - s.t) / 0.9;
      if (k > 1) { splashes.splice(i, 1); continue; }
      g.strokeStyle = `rgba(255,255,255,${1 - k})`; g.lineWidth = 2;
      g.beginPath(); g.ellipse(s.x, s.y, 8 + k * 30, 3 + k * 10, 0, 0, TAU); g.stroke();
    }

    // 浮漂 / 鱼影的位置
    const [tx, ty] = target(), [nx, ny] = near();
    let bx = tx, by = ty;
    if (phase === 'fly') { const k = (t - t0) / 0.55; bx = lerp(hand[0] + W * 0.2, tx, k); by = lerp(hand[1] - H * 0.16, ty, k) - Math.sin(k * Math.PI) * H * 0.12; }
    if (phase === 'reel' || phase === 'land') {
      const k = phase === 'land' ? 1 : p;
      bx = lerp(tx, nx, k) + Math.sin(t * (dash ? 14 : 3)) * W * (dash ? 0.03 : 0.012); by = lerp(ty, ny, k);
    }
    // 鱼影
    if (phase === 'reel' && fish) {
      const len = W * (0.07 + 0.11 * Math.min(1, (fish.size[0] + fish.size[1]) / 300));
      g.fillStyle = 'rgba(10,25,50,.38)'; g.beginPath(); g.ellipse(bx, by + 8, len, len * 0.3, Math.sin(t * 5) * 0.2, 0, TAU); g.fill();
      if (dash) { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(bx + (i - 1) * 12, by - 6, 6 + Math.sin(t * 20 + i) * 3, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); } }
    }

    // 木筏
    const dy = deckY();
    g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(W * 0.18, dy + H * 0.06, W * 0.24, H * 0.018, 0, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(-4, dy - 6); g.lineTo(W * 0.36, dy); g.lineTo(W * 0.36, dy + H * 0.045); g.lineTo(-4, dy + H * 0.04); g.closePath();
    g.fillStyle = C.plankSide; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.moveTo(-4, dy - 6 - H * 0.03); g.lineTo(W * 0.33, dy - H * 0.025); g.lineTo(W * 0.36, dy); g.lineTo(-4, dy - 6); g.closePath();
    g.fillStyle = C.plank; g.fill(); g.stroke();
    // 一只小水桶，里面是今天钓的
    const bk = W * 0.045;
    g.beginPath(); g.moveTo(W * 0.27 - bk, dy - H * 0.05); g.lineTo(W * 0.27 + bk, dy - H * 0.05); g.lineTo(W * 0.27 + bk * 0.8, dy - H * 0.012); g.lineTo(W * 0.27 - bk * 0.8, dy - H * 0.012); g.closePath();
    g.fillStyle = '#4f8fd0'; g.fill(); g.lineWidth = 2; g.stroke();

    // 队长、鱼竿、鱼线
    const T = Math.min(W * 0.9, H * 0.5);
    hand = drawLeader(g, W * 0.13, dy - H * 0.02, T, t, 'cast', 1);
    let tipX = hand[0] + W * 0.22, tipY = hand[1] - H * 0.15;
    if (phase === 'aim' && charging) { tipX = hand[0] + W * (0.22 - power * 0.18); tipY = hand[1] - H * (0.15 + power * 0.06); }
    if (phase === 'reel') { tipX = lerp(tipX, bx, tension * 0.18); tipY = lerp(tipY, by, tension * 0.25); }
    for (const [col, w] of [[INK, 6], ['#6b4a32', 3]] as const) {
      g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(hand[0], hand[1]); g.quadraticCurveTo(lerp(hand[0], tipX, 0.6), lerp(hand[1], tipY, 0.6) + (phase === 'reel' ? tension * 18 : 0), tipX, tipY); g.stroke();
    }
    const lineCol = phase === 'reel' && tension > 0.75 ? '#ff6b5a' : 'rgba(255,255,255,.9)';
    if (phase !== 'aim' && phase !== 'done' || (phase === 'done' && caught)) {
      if (phase !== 'done') {
        const sag = phase === 'reel' ? (1 - tension) * 22 : 30;
        g.strokeStyle = lineCol; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(tipX, tipY); g.quadraticCurveTo((tipX + bx) / 2, Math.max(tipY, by) + sag, bx, by); g.stroke();
      }
    } else if (phase === 'aim') {
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(tipX, tipY); g.lineTo(tipX + Math.sin(t * 2) * 3, tipY + H * 0.08); g.stroke();
      drawBobber(g, tipX + Math.sin(t * 2) * 3, tipY + H * 0.08, W, false);
    }
    if (phase === 'fly' || phase === 'wait' || phase === 'bite') {
      let yb = by;
      if (phase === 'wait') { yb += Math.sin(t * 3) * 2; if (nibble < 0) { yb += 5; if (nibble < -0.15) nibble = rnd(0.6, 1.4); } }
      const sunk = phase === 'bite';
      if (phase !== 'fly') { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.5; const k = (t * 0.8) % 1; g.beginPath(); g.ellipse(bx, yb + 4, 8 + k * 16, 3 + k * 5, 0, 0, TAU); g.globalAlpha = 1 - k; g.stroke(); g.globalAlpha = 1; }
      drawBobber(g, bx, yb + (sunk ? 8 : 0), W, sunk);
      if (sunk) text(g, '!', bx, yb - W * 0.09 + Math.sin(t * 20) * 2, W * 0.12, C.yellow, 'center', 6);
    }
    // 鱼跃出水面，落进桶里
    if (phase === 'land' && caught) {
      const k = clamp((t - t0) / 0.9, 0, 1);
      const fx = lerp(bx, W * 0.27, k), fy = lerp(by, dy - H * 0.06, k) - Math.sin(k * Math.PI) * H * 0.22;
      drawFish(g, caught.fish, fx, fy, W * 0.18 * (1 - k * 0.4), -1, t * 18);
      if (k < 0.15) for (let i = 0; i < 6; i++) { g.fillStyle = '#fff'; g.beginPath(); g.arc(bx + Math.cos(i) * 20 * k * 6, by - Math.abs(Math.sin(i * 2)) * 30 * k * 6, 3, 0, TAU); g.fill(); }
    }

    // 蓄力条 / 收线和张力
    if (phase === 'aim') {
      const x = W - 40, y0 = H * 0.3, h = H * 0.3;
      g.beginPath(); g.roundRect(x, y0, 22, h, 11); g.fillStyle = 'rgba(15,25,50,.7)'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = 'rgba(255,201,60,.35)'; g.fillRect(x + 3, y0 + 3, 16, h * 0.3);
      g.save(); g.beginPath(); g.roundRect(x + 3, y0 + 3 + (h - 6) * (1 - power), 16, (h - 6) * power, 8); g.fillStyle = power > 0.7 ? C.yellow : '#7ad3ff'; g.fill(); g.restore();
      text(g, '远', x + 11, y0 - 14, 14); text(g, '近', x + 11, y0 + h + 14, 14);
    }
    if (phase === 'reel') {
      bar(g, 24, 78, W - 48, 22, p, '#4cc27a', '收线');
      bar(g, 24, 108, W - 48, 22, tension, tension > 0.75 ? '#ff6b5a' : C.yellow, '线的张力', 0.75);
    }
  }, () => open);
}

function drawBobber(g: G, x: number, y: number, W: number, sunk: boolean) {
  const r = W * 0.022;
  g.save();
  if (sunk) { g.beginPath(); g.rect(x - r * 2, y - r * 3, r * 4, r * 3); g.clip(); }
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.arc(x, y, r, Math.PI, 0); g.closePath(); g.fillStyle = C.red; g.fill(); g.stroke();
  g.beginPath(); g.moveTo(x, y - r); g.lineTo(x, y - r * 1.9); g.stroke();
  g.restore();
}

// =====================================================================
// 潜水
// =====================================================================
interface DiveItem { kind: DiveKind; x: number; y: number; n: number; taken: boolean; open: number; seed: number }
interface Jelly { x: number; y: number; ax: number; seed: number; r: number }
interface Ruin { x: number; w: number; h: number; tilt: number; col: string; seed: number }

export function openDiving(onClose: () => void) {
  let open = true;
  let phase: 'swim' | 'done' = 'swim';
  const sh = shell('潜水船坞 · 下潜', () => { open = false; onClose(); }, () => {
    if (phase === 'swim' && started) end(false, true); else sh.close();
  });
  let W = sh.W, H = sh.H;
  let surf = 0, bed = 0, worldH = 0;
  let items: DiveItem[] = [], jellies: Jelly[] = [], ruins: Ruin[] = [], weeds: number[] = [];
  let diver = { x: 0, y: 0, vx: 0, vy: 0, face: 1, hurt: 0 };
  let o2 = 0, o2max = 0, started = false, camY = 0;
  let haul: Cost = {}, relics: string[] = [], safes = 0;
  let bubbles: { x: number; y: number; r: number; v: number }[] = [];
  let floats: { x: number; y: number; s: string; t: number; col: string }[] = [];
  let bubT = 0, alarmed = false, backT = 0;

  function gen() {
    W = sh.W; H = sh.H;
    surf = H * 0.2; worldH = H * 3.4; bed = worldH - H * 0.1;
    const span = bed - surf - 60;
    items = [];
    for (const kind of Object.keys(DIVE_ITEMS) as DiveKind[]) {
      const d = DIVE_ITEMS[kind], n = Math.round(rnd(d.count[0], d.count[1] + 0.49));
      for (let i = 0; i < n; i++) {
        let x = 0, y = 0;
        for (let tries = 0; tries < 12; tries++) {
          x = rnd(W * 0.08, W * 0.92); y = surf + 40 + span * rnd(d.zone[0], d.zone[1]);
          if (!items.some(o => Math.hypot(o.x - x, o.y - y) < W * 0.14)) break;
        }
        items.push({ kind, x, y, n: Math.round(rnd(d.n[0], d.n[1])), taken: false, open: 0, seed: Math.random() * 100 });
      }
    }
    jellies = Array.from({ length: 6 }, () => ({ x: rnd(W * 0.1, W * 0.9), y: surf + span * rnd(0.25, 0.95), ax: rnd(W * 0.05, W * 0.2), seed: Math.random() * 100, r: W * rnd(0.04, 0.055) }));
    ruins = [];
    let x = -W * 0.05;
    while (x < W * 1.05) { const w = W * rnd(0.16, 0.3); ruins.push({ x, w, h: H * rnd(0.25, 0.85), tilt: rnd(-0.09, 0.09), col: ['#2f4a6e', '#36557a', '#2a4163'][ruins.length % 3], seed: Math.random() * 100 }); x += w + W * rnd(0.02, 0.1); }
    weeds = Array.from({ length: 16 }, () => Math.random());
    diver = { x: W * 0.68, y: surf + 2, vx: 0, vy: 0, face: 1, hurt: 0 };
    o2max = o2 = o2Secs(diveLevel());
    started = false; camY = 0; haul = {}; relics = []; safes = 0; bubbles = []; floats = []; alarmed = false;
    phase = 'swim';
    sh.hideResult();
  }
  gen();
  if (import.meta.env.DEV) (sh.el as unknown as Record<string, unknown>).__state = () => ({ diver, items, jellies, camY, o2, haul, relics });

  function end(ok: boolean, early = false) {
    phase = 'done';
    sh.tip('');
    const r = finishDive(haul, relics, safes, ok);
    if (ok) sfx.fanfare(); else sfx.error();
    const found = relics.map(id => RELICS.find(x => x.id === id)!).map(x => `<div class="relic"><img src="${relicURL(x.id, 72)}" alt=""><div><b>${x.name}</b><small>${x.desc}</small></div></div>`).join('');
    const left = S.tanks;
    sh.result(`<div class="ribbon">${ok ? '平安上船' : early ? '提前上浮' : '氧气用完了'}</div>
      <p class="story">${ok ? '把东西一件件递上船，大家都围过来看。' : '船上的人赶紧把你拽了上去。手忙脚乱，捞到的东西掉了一半。'}</p>
      ${found ? `<p class="tip">从保险箱里找到了旧世界的藏品（每件让士气上限 +2）：</p>${found}` : ''}
      <div class="gains">${gainsHTML(r.got) || '<span>两手空空</span>'}<span>${ico('xp')}+${r.xp}</span></div>
      <div class="mbtns">
        <button class="btn ghost" data-m="quit">回浮城</button>
        <button class="btn go" data-m="again" ${left ? '' : 'disabled'}>${left ? `再潜一次 · 空气瓶 ${left}` : '空气瓶用完了'}</button>
      </div>
      ${left ? '' : `<p class="tip">每 ${TANK_EVERY} 秒灌满一瓶，潜水船坞等级越高存得越多、一瓶撑得越久。</p>`}`);
    sh.el.querySelector('[data-m="again"]')?.addEventListener('click', () => { if (useTank()) gen(); });
    sh.el.querySelector('[data-m="quit"]')?.addEventListener('click', () => sh.close());
  }
  function addHaul(k: keyof Cost, n: number) { haul[k] = (haul[k] ?? 0) + n; }

  loop(sh, (dt, t) => {
    if (sh.W !== W || sh.H !== H) { // 屏幕转了：按比例挪一下
      const kx = sh.W / W, ky = sh.H / H;
      for (const o of [...items, ...jellies, diver] as { x: number; y: number }[]) { o.x *= kx; o.y *= ky; }
      for (const r of ruins) { r.x *= kx; r.w *= kx; r.h *= ky; }
      W = sh.W; H = sh.H; surf = H * 0.2; worldH = H * 3.4; bed = worldH - H * 0.1;
    }
    const depthK = clamp((diver.y - surf) / (bed - surf), 0, 1);
    // ---- 逻辑 ----
    if (phase === 'swim') {
      const speed = W * 0.62;
      if (sh.down) {
        const tx = sh.px, ty = sh.py + camY;
        const dx = tx - diver.x, dy = ty - diver.y, d = Math.hypot(dx, dy);
        const want = Math.min(speed, d * 3.2);
        const vx = d > 1 ? dx / d * want : 0, vy = d > 1 ? dy / d * want : 0;
        diver.vx += (vx - diver.vx) * Math.min(1, 6 * dt); diver.vy += (vy - diver.vy) * Math.min(1, 6 * dt);
      } else {
        diver.vx *= Math.max(0, 1 - 2.2 * dt); diver.vy *= Math.max(0, 1 - 2.2 * dt);
        if (diver.y > surf + 4) diver.vy -= W * 0.02 * dt; // 松手会慢慢往上漂
      }
      diver.x = clamp(diver.x + diver.vx * dt, W * 0.04, W * 0.96);
      diver.y = clamp(diver.y + diver.vy * dt, surf - 4, bed - W * 0.04);
      if (Math.abs(diver.vx) > 8) diver.face = diver.vx > 0 ? 1 : -1;
      diver.hurt = Math.max(0, diver.hurt - dt);
      const under = diver.y > surf + 8;
      if (under) o2 -= dt * (1 + depthK * 0.3);
      if (diver.y > surf + H * 0.12) started = true;
      // 气泡
      bubT -= dt;
      if (under && bubT <= 0) { bubT = rnd(0.25, 0.6); bubbles.push({ x: diver.x + diver.face * W * 0.04, y: diver.y - W * 0.03, r: rnd(2, 5), v: rnd(40, 80) }); }
      // 捡东西
      for (const it of items) {
        if (it.taken) continue;
        const d = Math.hypot(it.x - diver.x, it.y - diver.y);
        if (it.kind === 'safe') {
          if (d < W * 0.1) {
            it.open += dt;
            if (it.open >= SAFE_OPEN) {
              it.taken = true; safes++;
              addHaul('coins', it.n);
              let line = `+${it.n} 金币`;
              if (Math.random() < RELIC_CHANCE) {
                const id = rollRelic(), rid = id && !relics.includes(id) ? id : null;
                if (rid) { relics.push(rid); line = `找到藏品：${RELICS.find(x => x.id === rid)!.name}`; }
              }
              floats.push({ x: it.x, y: it.y - 20, s: line, t: 0, col: C.yellow });
              sfx.claim();
            }
          } else it.open = Math.max(0, it.open - dt * 2);
        } else if (d < W * 0.075) {
          it.taken = true;
          const def = DIVE_ITEMS[it.kind];
          addHaul(def.res, it.n);
          floats.push({ x: it.x, y: it.y - 16, s: `+${it.n} ${def.res === 'coins' ? '金币' : RES[def.res].name}`, t: 0, col: '#fff3b0' });
          if (it.kind === 'shell') sfx.coin(); else sfx.pop();
        }
      }
      // 水母
      for (const j of jellies) {
        j.y += Math.sin(t * 0.8 + j.seed) * 8 * dt;
        const jx = j.x + Math.sin(t * 0.5 + j.seed) * j.ax;
        if (diver.hurt <= 0 && Math.hypot(jx - diver.x, j.y - diver.y) < j.r + W * 0.035) {
          diver.hurt = 1.3; o2 -= JELLY_HIT;
          const dx = diver.x - jx, dy = diver.y - j.y, d = Math.hypot(dx, dy) || 1;
          diver.vx = dx / d * W * 0.9; diver.vy = dy / d * W * 0.9;
          floats.push({ x: diver.x, y: diver.y - 26, s: `被蜇了 −${JELLY_HIT} 秒氧气`, t: 0, col: '#ff8a7a' });
          sfx.error();
        }
      }
      // 游回水面大概要几秒：氧气只剩这么多就该往回走了
      backT = (diver.y - surf) / speed * (1 + depthK * 0.3) + 1;
      if (under && o2 < backT + 2) { sfx.alarm(); alarmed = true; }
      // 提示
      const any = Object.keys(haul).length > 0;
      if (!started) sh.tip('<b>按住屏幕</b>，往手指的方向游。摸到东西自动捡');
      else if (o2 < backT + 5) sh.tip(`<b>该回去了！</b>游回船上要 ${Math.ceil(backT)} 秒`);
      else if (items.some(it => it.kind === 'safe' && !it.taken && it.open > 0)) sh.tip('在保险箱旁边<b>别动</b>，正在撬……');
      else if (depthK < 0.15 && any) sh.tip('再往上一点就回到船上了');
      else sh.tip('越深东西越好，保险箱都在海底。<b>别碰水母</b>');
      // 回到船上
      if (started && diver.y <= surf + 6) end(true);
      else if (o2 <= 0) { o2 = 0; end(false); }
    }
    for (const b of bubbles) { b.y -= b.v * dt; b.x += Math.sin(b.y * 0.05) * 0.3; }
    bubbles = bubbles.filter(b => b.y > surf);
    for (const f of floats) f.t += dt;
    floats = floats.filter(f => f.t < 1.4);
    camY += (clamp(diver.y - H * 0.42, 0, bed - H * 0.62) - camY) * Math.min(1, 6 * dt); // 到了海底，海床停在屏幕中下，别被底下的提示挡住

    const got = Object.entries(haul).map(([k, v]) => `<span>${ico(k as IconKind)}${v}</span>`).join('');
    sh.stat(`${ico('tank')}<b>${S.tanks}</b>${got}${relics.length ? `<span class="rl">藏品 ${relics.length}</span>` : ''}`);

    // ---- 画面 ----
    const g = sh.g;
    // 天空 + 海水（越深越暗）
    const sy = surf - camY;
    if (sy > 0) { const sky = g.createLinearGradient(0, 0, 0, sy); sky.addColorStop(0, '#7cc8f0'); sky.addColorStop(1, '#cdeefc'); g.fillStyle = sky; g.fillRect(0, 0, W, sy); }
    const top = Math.max(0, sy);
    const deep = (y: number) => clamp((y + camY - surf) / (bed - surf), 0, 1);
    const sea = g.createLinearGradient(0, top, 0, H);
    const col = (k: number) => `rgb(${Math.round(lerp(70, 8, k))},${Math.round(lerp(150, 28, k))},${Math.round(lerp(214, 66, k))})`;
    sea.addColorStop(0, col(deep(top))); sea.addColorStop(1, col(deep(H)));
    g.fillStyle = sea; g.fillRect(0, top, W, H - top);
    g.save(); g.translate(0, -camY);
    // 水面的光
    if (sy > -H * 0.6) {
      g.fillStyle = 'rgba(255,255,255,.07)';
      for (let i = 0; i < 5; i++) { const x = ((i * 0.23 + t * 0.01) % 1) * W; g.beginPath(); g.moveTo(x, surf); g.lineTo(x + W * 0.06, surf); g.lineTo(x + W * 0.2, surf + H * 0.7); g.lineTo(x + W * 0.08, surf + H * 0.7); g.closePath(); g.fill(); }
    }
    // 废墟
    for (const r of ruins) {
      g.save(); g.translate(r.x + r.w / 2, bed); g.rotate(r.tilt);
      g.fillStyle = r.col; g.fillRect(-r.w / 2, -r.h, r.w, r.h + 20);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.strokeRect(-r.w / 2, -r.h, r.w, r.h + 20);
      const cols = Math.max(2, Math.floor(r.w / 26)), rows = Math.floor(r.h / 34);
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
        const lit = Math.sin(r.seed + i * 7 + j * 3) > 0.6;
        g.fillStyle = lit ? 'rgba(122,211,255,.35)' : 'rgba(0,0,0,.28)';
        g.fillRect(-r.w / 2 + 8 + j * (r.w - 16) / cols, -r.h + 12 + i * 34, (r.w - 16) / cols - 8, 18);
      }
      g.restore();
    }
    // 一辆泡在海底的小车
    { const cx = W * 0.62, cy = bed - 6; g.fillStyle = '#7a3b34'; g.beginPath(); g.roundRect(cx - W * 0.1, cy - W * 0.07, W * 0.2, W * 0.06, 8); g.fill(); g.beginPath(); g.roundRect(cx - W * 0.06, cy - W * 0.11, W * 0.1, W * 0.05, 6); g.fill(); g.fillStyle = '#111a2c'; for (const dx of [-0.06, 0.06]) { g.beginPath(); g.arc(cx + W * dx, cy - W * 0.01, W * 0.02, 0, TAU); g.fill(); } }
    // 半空的路牌
    { const px = W * 0.18, py = surf + (bed - surf) * 0.42; g.save(); g.translate(px, py); g.rotate(0.35); g.fillStyle = '#4b5d73'; g.fillRect(-3, 0, 6, H * 0.4); g.fillStyle = '#2e6b4f'; g.fillRect(-W * 0.11, -W * 0.06, W * 0.22, W * 0.07); g.strokeStyle = '#d8e4f0'; g.lineWidth = 1.5; g.strokeRect(-W * 0.1, -W * 0.055, W * 0.2, W * 0.06); text(g, '滨海大道', 0, -W * 0.025, W * 0.035, '#d8e4f0', 'center', 0); g.restore(); }
    // 海底
    g.fillStyle = '#1a2a40'; g.fillRect(0, bed, W, worldH - bed + H);
    weeds.forEach((k, i) => {
      const x = (i + 0.5) / weeds.length * W + k * 12, h = 30 + k * 50;
      g.strokeStyle = i % 2 ? '#3f7a4a' : '#2f6a3d'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, bed); g.quadraticCurveTo(x + Math.sin(t * 1.4 + i) * 12, bed - h / 2, x + Math.sin(t * 1.2 + i * 2) * 8, bed - h); g.stroke();
    });
    // 东西
    for (const it of items) {
      if (it.taken) continue;
      const y = it.y + Math.sin(t * 1.5 + it.seed) * 3;
      if (y - camY < -60 || y - camY > H + 60) continue;
      const s = W * 0.06;
      const gl = g.createRadialGradient(it.x, y, 0, it.x, y, s * 1.4);
      gl.addColorStop(0, 'rgba(255,255,255,.35)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gl; g.beginPath(); g.arc(it.x, y, s * 1.4, 0, TAU); g.fill();
      if (it.kind === 'safe') drawSafe(g, it.x, y, s, it.open / SAFE_OPEN);
      else if (it.kind === 'shell') drawShell(g, it.x, y, s, t + it.seed);
      else drawIcon(g, DIVE_ITEMS[it.kind].res as IconKind, it.x, y, s * 1.3);
    }
    // 水母
    for (const j of jellies) {
      const jx = j.x + Math.sin(t * 0.5 + j.seed) * j.ax, pulse = 1 + Math.sin(t * 3 + j.seed) * 0.08;
      g.strokeStyle = 'rgba(255,170,210,.6)'; g.lineWidth = 2;
      for (let i = 0; i < 5; i++) { const x0 = jx - j.r * 0.6 + i * j.r * 0.3; g.beginPath(); g.moveTo(x0, j.y); g.quadraticCurveTo(x0 + Math.sin(t * 2 + i) * 6, j.y + j.r, x0 + Math.sin(t * 2.4 + i) * 4, j.y + j.r * 1.9); g.stroke(); }
      g.beginPath(); g.ellipse(jx, j.y, j.r * pulse, j.r * 0.75, 0, Math.PI, 0); g.closePath();
      g.fillStyle = 'rgba(255,150,200,.75)'; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(120,40,90,.8)'; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.ellipse(jx - j.r * 0.3, j.y - j.r * 0.4, j.r * 0.2, j.r * 0.12, -0.4, 0, TAU); g.fill();
    }
    // 气泡
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5;
    for (const b of bubbles) { g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.stroke(); }
    // 船和水面
    if (sy > -60) {
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3;
      g.beginPath(); for (let x = 0; x <= W; x += 10) g.lineTo(x, surf + Math.sin(x * 0.04 + t * 2) * 3); g.stroke();
      drawBoat(g, W * 0.5, surf - 4, W * 0.55, t, 1, 1, false);
      if (started) text(g, '↑ 游回水面就算上船', W * 0.5, surf + 26, 14, '#fff', 'center', 3);
    }
    // 潜水员
    if (!(diver.hurt > 0 && Math.floor(t * 12) % 2)) drawDiver(g, diver.x, diver.y, W * 0.05, diver.face, t, Math.hypot(diver.vx, diver.vy) > 20);
    // 飘字
    for (const f of floats) { g.globalAlpha = f.t < 1 ? 1 : 1 - (f.t - 1) / 0.4; text(g, f.s, f.x, f.y - f.t * 30, 15, f.col, 'center', 4); g.globalAlpha = 1; }
    g.restore();

    // 越深越暗，只有头盔灯照着的一圈
    const dk = deep(diver.y - camY);
    if (dk > 0.05) {
      const dx = diver.x, dyy = diver.y - camY;
      const gr = g.createRadialGradient(dx, dyy, W * 0.16, dx, dyy, W * 0.85);
      gr.addColorStop(0, 'rgba(3,8,24,0)'); gr.addColorStop(1, `rgba(3,8,24,${0.7 * dk})`);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    if (diver.hurt > 1) { g.fillStyle = `rgba(255,90,90,${(diver.hurt - 1) * 0.8})`; g.fillRect(0, 0, W, H); }
    if (alarmed && o2 < backT + 2 && phase === 'swim') { g.strokeStyle = `rgba(255,80,60,${0.4 + Math.sin(t * 8) * 0.3})`; g.lineWidth = 14; g.strokeRect(0, 0, W, H); }

    // 氧气和深度
    const k = o2 / o2max;
    bar(g, 24, 78, W - 48, 22, k, o2 < backT + 5 ? '#ff6b5a' : '#7ad3ff', `氧气 ${Math.ceil(o2)} 秒`);
    if (o2max > 0) { const mx = 27 + (W - 54) * clamp(backT / o2max, 0, 1); g.fillStyle = '#fff'; g.fillRect(mx - 1.5, 76, 3, 26); } // 白线：回船要用的氧气
    text(g, `${Math.round(depthK * 36)} 米`, W - 30, 118, 15, '#fff', 'right', 4);
    if (started && phase === 'swim') text(g, `回船约 ${Math.ceil(backT)} 秒`, 28, 118, 13, '#cfe6f2', 'left', 3);
  }, () => open);
}

function drawDiver(g: G, x: number, y: number, s: number, face: number, t: number, kicking: boolean) {
  g.save(); g.translate(x, y); g.scale(face, 1);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const kick = kicking ? Math.sin(t * 12) * s * 0.35 : Math.sin(t * 3) * s * 0.1;
  for (const k of [-1, 1]) {
    const ex = -s * 1.55, ey = s * 0.1 + kick * k;
    g.strokeStyle = INK; g.lineWidth = s * 0.34; g.beginPath(); g.moveTo(-s * 0.55, s * 0.05); g.lineTo(ex, ey); g.stroke();
    g.strokeStyle = C.navy; g.lineWidth = s * 0.2; g.beginPath(); g.moveTo(-s * 0.55, s * 0.05); g.lineTo(ex, ey); g.stroke();
    g.beginPath(); g.moveTo(ex, ey - s * 0.12); g.lineTo(ex - s * 0.5, ey - s * 0.25 + kick * 0.2); g.lineTo(ex - s * 0.5, ey + s * 0.25 + kick * 0.2); g.lineTo(ex, ey + s * 0.12); g.closePath();
    g.fillStyle = C.yellow; g.fill(); g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke();
  }
  g.beginPath(); g.roundRect(-s * 0.75, -s * 0.66, s * 0.95, s * 0.3, s * 0.14); g.fillStyle = C.yellow; g.fill(); g.lineWidth = 1.8; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.roundRect(-s * 0.8, -s * 0.36, s * 1.25, s * 0.72, s * 0.3); g.fillStyle = C.orange; g.fill(); g.stroke();
  g.strokeStyle = INK; g.lineWidth = s * 0.3; g.beginPath(); g.moveTo(s * 0.2, s * 0.05); g.lineTo(s * 0.75, s * 0.3 + Math.sin(t * 6) * s * 0.1); g.stroke();
  g.strokeStyle = '#f1c9a5'; g.lineWidth = s * 0.17; g.beginPath(); g.moveTo(s * 0.2, s * 0.05); g.lineTo(s * 0.75, s * 0.3 + Math.sin(t * 6) * s * 0.1); g.stroke();
  g.beginPath(); g.arc(s * 0.62, -s * 0.12, s * 0.44, 0, TAU); g.fillStyle = '#c8873e'; g.fill(); g.lineWidth = 1.8; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.arc(s * 0.72, -s * 0.1, s * 0.24, 0, TAU); g.fillStyle = '#8fd0f0'; g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(s * 0.66, -s * 0.18, s * 0.07, 0, TAU); g.fill();
  g.restore();
}
function drawSafe(g: G, x: number, y: number, s: number, k: number) {
  g.beginPath(); g.roundRect(x - s * 0.7, y - s * 0.6, s * 1.4, s * 1.2, s * 0.15); g.fillStyle = '#3d6b5a'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.strokeRect(x - s * 0.55, y - s * 0.45, s * 1.1, s * 0.9);
  g.beginPath(); g.arc(x, y, s * 0.28, 0, TAU); g.fillStyle = '#c3ced8'; g.fill(); g.strokeStyle = INK; g.stroke();
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + k * 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * s * 0.24, y + Math.sin(a) * s * 0.24); g.stroke(); }
  if (k > 0) {
    g.strokeStyle = C.yellow; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.arc(x, y, s * 1.05, -Math.PI / 2, -Math.PI / 2 + TAU * k); g.stroke();
  }
}
function drawShell(g: G, x: number, y: number, s: number, t: number) {
  const gap = (Math.sin(t * 1.5) * 0.5 + 0.5) * s * 0.25;
  g.lineWidth = 1.8; g.strokeStyle = INK;
  g.beginPath(); g.ellipse(x, y + s * 0.15, s * 0.6, s * 0.3, 0, 0, Math.PI); g.fillStyle = '#e8b4c0'; g.fill(); g.stroke();
  g.beginPath(); g.arc(x, y + s * 0.05 - gap * 0.4, s * 0.17, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.stroke();
  g.beginPath(); g.ellipse(x, y + s * 0.15 - gap, s * 0.6, s * 0.45, 0, Math.PI, 0); g.fillStyle = '#f2c9d2'; g.fill(); g.stroke();
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(x, y + s * 0.12 - gap); g.lineTo(x + i * s * 0.22, y - s * 0.25 - gap); g.stroke(); }
}
