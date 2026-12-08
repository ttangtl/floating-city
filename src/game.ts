import {
  GRID, START_RAFT, SAVE_KEY, SAVE_V, OFFLINE_CAP, RES, RES_IDS, BUILDINGS, BUILDABLE, HQ_MAX, QUESTS, START,
  ARRIVE_EVERY, LEVEL_MAX, HQ_NEED_LV, XP, xpNeed, levelCoins, queueCap, AUTO_LV,
  WISHES, WISH_EVERY, WISH_LIFE, WISH_MORALE, MORALE_REST, wishCap,
  PICKUPS, HOOK_REACH, PICK_EVERY, PICK_MAX, CASTAWAY_CHANCE, PICK_HQ_BONUS,
  SITES, HARBOR_SPEED, HARBOR_LOOT, REPEAT_LOOT,
  BAIT_EVERY, baitMax, FISH, BOTTLE_NOTES, TANK_EVERY, tankMax, RELICS, RELIC_MORALE, DAY_LEN,
  def, levelCost, levelTime, workersAt, rateMult, raftCost,
  type Res, type Cost, type BType, type PickKind, type FishDef,
} from './data';

export interface Building {
  uid: number; type: BType; c: number; r: number;
  level: number;          // 0 = 还在第一次建造
  buffer: number;         // 已产出、等着搬走的数量
  prog: number;           // 加工进度（0~1）
  queue?: number;         // 工坊：已下单、还没做完的份数（原料下单时就扣了）
  auto?: boolean;         // 工坊：循环生产
  build?: { to: number; left: number; total: number };
}

export interface Order { items: { res: Res; n: number }[]; reward: number; cd: number }

export interface ExpedLoot { site: number; loot: Cost; pop: number; first: boolean; line: string }

export interface State {
  v: number;
  level: number;          // 营地等级
  xp: number;             // 当前等级攒了多少经验
  coins: number;
  res: Record<Res, number>;
  rafts: string[];        // 已拥有的木筏格 "c,r"
  buildings: Building[];
  pop: number;
  morale: number;
  clock: number;
  orders: Order[];
  quest: number;
  stats: { made: Partial<Record<Res, number>>; orders: number; rafts: number; salvaged: number; rescued: number; trips: number; wishes: number; caught: number; dives: number };
  bait: number; baitT: number;   // 鱼饵：慢慢长回来
  tanks: number; tankT: number;  // 压缩空气瓶：慢慢灌满
  fishLog: Record<string, { n: number; best: number }>; // 图鉴：钓到过几条、最大多长
  relics: string[];              // 找到的旧世界藏品
  exped: { site: number; left: number; total: number; crew: number } | null; // 正在外面的探索船
  expedLoot: ExpedLoot | null;  // 船回来了，货还没卸
  sites: number[];        // 每个地点去过几趟
  nextUid: number;
  lastSeen: number;
  tutorial: number;
}

export interface Walker {
  id: number;
  x: number; y: number;   // 浮点格坐标
  path: [number, number][];
  wait: number;
  home: number | null;    // 在哪栋建筑干活
  look: number;
  phase: 'idle' | 'toWork' | 'work' | 'toDrop';
  carry: { res: Res; n: number } | null; // 手上搬着的货
}

/** 海上漂来的东西 */
export interface Pickup {
  id: number; kind: PickKind;
  x: number; y: number;   // 浮点格坐标
  lane: number; speed: number; seed: number; age: number;
  hooked: boolean;
}

/** 玩家指挥的队长 */
export interface Leader {
  x: number; y: number;
  path: [number, number][];
  queue: number[];        // 排队要捞的漂流物 id
  target: number | null;
  phase: 'idle' | 'walk' | 'throw' | 'reel';
  t: number;
  idleT: number;
  face: number;           // 朝向（屏幕左右）
  helping: number | null; // 正在帮忙的工地 uid
}

export interface Floater { c: number; r: number; res: Res | 'coins' | 'pop' | 'xp'; n: number; t: number; small?: boolean }

/** 居民头上冒出的心愿 */
export interface Wish { id: number; walker: number; res: Res; n: number; age: number }

export type GameEvent =
  | { e: 'collect'; res: Res; n: number } | { e: 'built'; b: Building } | { e: 'arrive' } | { e: 'leave' }
  | { e: 'order' } | { e: 'full'; res: Res }
  | { e: 'throw' } | { e: 'salvage'; kind: PickKind } | { e: 'rescue' } | { e: 'missed' }
  | { e: 'expedBack'; site: number }
  | { e: 'levelup'; level: number; unlocked: BType[] } | { e: 'wish' };

const key = (c: number, r: number) => `${c},${r}`;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export let S: State = newState();
export const rt = {
  walkers: [] as Walker[],
  floaters: [] as Floater[],
  pickups: [] as Pickup[],
  leader: newLeader(),
  pickT: 1.5,
  wishes: [] as Wish[],
  wishT: 6,
  arriveT: 0,
  onEvent: null as ((e: GameEvent) => void) | null,
};

function newLeader(): Leader {
  return { x: -1, y: -1, path: [], queue: [], target: null, phase: 'idle', t: 0, idleT: 0, face: 1, helping: null };
}

function newState(): State {
  const rafts: string[] = [];
  const { c0, r0, size } = START_RAFT;
  for (let r = r0; r < r0 + size; r++) for (let c = c0; c < c0 + size; c++) rafts.push(key(c, r));
  const s: State = {
    v: SAVE_V, level: 1, xp: 0,
    coins: START.coins, res: { ...START.res }, rafts, buildings: [], pop: START.survivors, morale: 60, clock: 0,
    orders: [], quest: 0, stats: { made: {}, orders: 0, rafts: 0, salvaged: 0, rescued: 0, trips: 0, wishes: 0, caught: 0, dives: 0 },
    bait: baitMax(1), baitT: 0, tanks: 0, tankT: 0, fishLog: {}, relics: [],
    exped: null, expedLoot: null, sites: [],
    nextUid: 1, lastSeen: Date.now(), tutorial: 0,
  };
  const add = (type: BType, c: number, r: number) => s.buildings.push({ uid: s.nextUid++, type, c, r, level: 1, buffer: 0, prog: 0 });
  add('hq', c0 + 1, r0 + 1);
  add('tent', c0, r0 + 3);
  add('dock', c0 + 3, r0);
  add('desal', c0 + 3, r0 + 3);
  return s;
}

function resetRuntime() {
  rt.walkers = []; rt.floaters = []; rt.pickups = []; rt.wishes = [];
  rt.leader = newLeader();
  rt.pickT = 1.5; rt.wishT = 6;
}

// ---------- 存档 ----------
export function save() {
  S.lastSeen = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch { /* 无存储 */ }
}
/** 读档并补算离线收益；返回 { hasSave, offline 秒数 } */
export function load(): { hasSave: boolean; away: number; gained: Partial<Record<Res, number>> } {
  let away = 0;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) { fillOrders(); seedPickups(); return { hasSave: false, away: 0, gained: {} }; }
    const old = JSON.parse(raw) as Partial<State>;
    const fresh = newState();
    S = { ...fresh, ...old, stats: { ...fresh.stats, ...old.stats } };
    if (old.v === 3) { // v3 → v4：任务线中间插了钓鱼、潜水的任务，按原来做到哪一条换算过来
      let seen = 0, q = QUESTS.length;
      for (let i = 0; i < QUESTS.length; i++) if (!QUESTS[i].since) { if (seen === old.quest) { q = i; break; } seen++; }
      S.quest = q; S.v = SAVE_V;
      S.bait = baitMax(dockLevel());
    } else if (old.v !== SAVE_V) { // 更早的存档：任务线从头走一遍，建好的东西直接领奖；营地等级按已有的建筑补上
      S.quest = 0; S.v = SAVE_V;
      const hq = S.buildings.find(b => b.type === 'hq')!;
      S.level = Math.max(old.level ?? 1, HQ_NEED_LV[hq.level] ?? 1, ...S.buildings.filter(b => b.type !== 'hq').map(b => def(b.type).unlockLv));
      S.xp = old.xp ?? 0;
      for (const b of S.buildings) if (def(b.type).convert && b.level >= AUTO_LV) b.auto ??= true; // 老工坊照旧自己转
      S.bait = baitMax(dockLevel());
    }
    resetRuntime();
    fillOrders();
    away = Math.min(OFFLINE_CAP, Math.max(0, (Date.now() - S.lastSeen) / 1000));
    const snap = { ...S.res };
    if (away > 30) for (let i = 0; i < away; i++) tick(1, true);
    const gained: Partial<Record<Res, number>> = {};
    for (const r of RES_IDS) { const d = Math.floor(S.res[r] - snap[r]); if (d > 0) gained[r] = d; }
    seedPickups();
    return { hasSave: true, away: away > 30 ? away : 0, gained };
  } catch {
    S = newState(); resetRuntime(); fillOrders(); seedPickups();
    return { hasSave: false, away: 0, gained: {} };
  }
}
export function resetGame() {
  S = newState();
  resetRuntime();
  fillOrders();
  seedPickups();
  save();
}

// ---------- 查询 ----------
export const hqLevel = () => S.buildings.find(b => b.type === 'hq')!.level;

// ---------- 营地等级 ----------
/** 加经验；升级时送金币并通知界面（quiet：离线补算时不弹窗） */
export function addXp(n: number, quiet = false) {
  if (n <= 0 || S.level >= LEVEL_MAX) return;
  S.xp += n;
  while (S.level < LEVEL_MAX && S.xp >= xpNeed(S.level)) {
    S.xp -= xpNeed(S.level);
    S.level++;
    S.coins += levelCoins(S.level);
    if (!quiet) rt.onEvent?.({ e: 'levelup', level: S.level, unlocked: BUILDABLE.filter(t => def(t).unlockLv === S.level) });
  }
  if (S.level >= LEVEL_MAX) S.xp = 0;
}
export const builders = () => (hqLevel() >= 3 ? 2 : 1);
export const busyBuilders = () => S.buildings.filter(b => b.build).length;
export const countOf = (t: BType) => S.buildings.filter(b => b.type === t).length;
export const isRaft = (c: number, r: number) => S.rafts.includes(key(c, r));
export const buildingAt = (c: number, r: number) => S.buildings.find(b => b.c === c && b.r === r);
export const working = (b: Building) => b.level >= 1;
/** 出海没回来的人数 */
export const awayCrew = () => S.exped?.crew ?? 0;
export const atHome = () => Math.max(0, S.pop - awayCrew());

export function storageCap() {
  let cap = 200;
  for (const b of S.buildings) if (working(b)) cap += (def(b.type).storage ?? 0) * b.level;
  return cap;
}
export function housing() {
  let n = 0;
  for (const b of S.buildings) if (working(b)) n += (def(b.type).housing ?? 0) * b.level;
  return n;
}
export function moraleMax() {
  let m = 72 + S.relics.length * RELIC_MORALE;
  for (const b of S.buildings) if (working(b)) m += (def(b.type).morale ?? 0) * b.level;
  return Math.min(100, m);
}
export const moraleMult = () => 0.55 + S.morale / 200;

/** 按建造顺序分配工人；返回 uid → 实际人数 */
export function staffing(): Map<number, number> {
  const m = new Map<number, number>();
  let free = atHome();
  // 先保证吃喝，再按建造顺序
  const order = [...S.buildings].filter(working).filter(b => def(b.type).workers)
    .sort((a, b) => prio(a) - prio(b) || a.uid - b.uid);
  for (const b of order) {
    const need = workersAt(b.type, b.level);
    const n = Math.min(need, free);
    m.set(b.uid, n);
    free -= n;
  }
  return m;
}
const prio = (b: Building) => (b.type === 'kitchen' || b.type === 'desal' || b.type === 'dock' ? 0 : 1);
export const idleWorkers = () => atHome() - [...staffing().values()].reduce((a, b) => a + b, 0);

export function bufCap(b: Building) {
  const d = def(b.type);
  const per = d.produce?.perMin ?? d.convert?.perMin ?? 0;
  return Math.max(10, Math.round(per * rateMult(b.level) * 2)); // 存 2 分钟的量
}
/** 一个人一趟能搬多少 */
export const carryCap = (b: Building) => Math.max(2, Math.ceil(bufCap(b) * 0.2));
export function ratePerMin(b: Building, staff = staffing()) {
  const d = def(b.type);
  const per = d.produce?.perMin ?? d.convert?.perMin ?? 0;
  const need = workersAt(b.type, b.level);
  const ratio = need ? (staff.get(b.uid) ?? 0) / need : 1;
  return per * rateMult(b.level) * ratio * moraleMult();
}
/** 积压了一半以上没人搬，才冒出收获图标 */
export const pinReady = (b: Building) => working(b) && b.buffer >= Math.max(3, bufCap(b) * 0.5);
const productOf = (b: Building): Res | undefined => def(b.type).produce?.res ?? def(b.type).convert?.res;

// ---------- 资源 ----------
export function canAfford(cost: Cost) {
  return Object.entries(cost).every(([k, v]) => (k === 'coins' ? S.coins : S.res[k as Res]) >= (v ?? 0));
}
function pay(cost: Cost) {
  for (const [k, v] of Object.entries(cost)) {
    if (k === 'coins') S.coins -= v ?? 0; else S.res[k as Res] -= v ?? 0;
  }
}
/** overflow：奖励类的收入不受仓储上限限制，免得白白丢掉 */
export function grant(cost: Cost, overflow = false) {
  const cap = storageCap();
  for (const [k, v] of Object.entries(cost)) {
    if (k === 'coins') S.coins += v ?? 0;
    else {
      const r = k as Res;
      S.res[r] = overflow ? S.res[r] + (v ?? 0) : Math.max(S.res[r], Math.min(cap, S.res[r] + (v ?? 0)));
    }
  }
}

// ---------- 建造 ----------
export type BuildCheck = { ok: true } | { ok: false; why: string };

export function canBuildType(t: BType): BuildCheck {
  const d = def(t);
  if (S.level < d.unlockLv) return { ok: false, why: `营地 ${d.unlockLv} 级解锁` };
  if (countOf(t) >= d.max(hqLevel())) return { ok: false, why: d.max(99) === 1 ? `${d.name}只能有一座` : '数量已满，先升级指挥塔' };
  if (busyBuilders() >= builders()) return { ok: false, why: '工匠都在忙，等手上的活干完' };
  if (!canAfford(levelCost(t, 1))) return { ok: false, why: '材料不够' };
  return { ok: true };
}
export const freeTile = (c: number, r: number) => isRaft(c, r) && !buildingAt(c, r);
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** 这格挨着海的方向（码头的船停在那边）；四面都是木筏就返回 null */
export function seaSide(c: number, r: number): [number, number] | null {
  for (const [dc, dr] of DIRS) if (!isRaft(c + dc, r + dr)) return [dc, dr];
  return null;
}
export const needsSea = (t: BType) => t === 'harbor' || t === 'dive';
export const canPlace = (t: BType, c: number, r: number) => freeTile(c, r) && (!needsSea(t) || !!seaSide(c, r));

export function startBuild(t: BType, c: number, r: number): boolean {
  if (!canBuildType(t).ok || !canPlace(t, c, r)) return false;
  pay(levelCost(t, 1));
  const total = levelTime(t, 1);
  S.buildings.push({ uid: S.nextUid++, type: t, c, r, level: 0, buffer: 0, prog: 0, build: { to: 1, left: total, total } });
  // 站在格子上的人挪开
  for (const w of rt.walkers) if (Math.round(w.x) === c && Math.round(w.y) === r) { w.path = []; w.wait = 0; }
  return true;
}

export function upgradeCheck(b: Building): BuildCheck & { cost?: Cost; time?: number } {
  const to = b.level + 1;
  if (b.build) return { ok: false, why: '正在施工' };
  const maxLv = b.type === 'hq' ? HQ_MAX : hqLevel();
  if (b.level >= maxLv) return { ok: false, why: b.type === 'hq' ? '已满级' : '先升级指挥塔' };
  const cost = levelCost(b.type, b.type === 'hq' ? to - 1 : to);
  const time = levelTime(b.type, b.type === 'hq' ? to - 1 : to);
  if (b.type === 'hq' && S.level < (HQ_NEED_LV[to] ?? 99)) return { ok: false, why: `营地要先升到 ${HQ_NEED_LV[to]} 级`, cost, time };
  if (busyBuilders() >= builders()) return { ok: false, why: '工匠都在忙', cost, time };
  if (!canAfford(cost)) return { ok: false, why: '材料不够', cost, time };
  return { ok: true, cost, time };
}
export function startUpgrade(b: Building): boolean {
  const chk = upgradeCheck(b);
  if (!chk.ok || !chk.cost || !chk.time) return false;
  pay(chk.cost);
  b.build = { to: b.level + 1, left: chk.time, total: chk.time };
  return true;
}
export function demolish(b: Building): boolean {
  if (b.type === 'hq') return false;
  if (b.type === 'harbor' && (S.exped || S.expedLoot)) return false; // 船还在外面 / 货还没卸
  const back = levelCost(b.type, Math.max(1, b.level));
  for (const k of Object.keys(back) as (keyof Cost)[]) back[k] = Math.floor((back[k] ?? 0) * 0.4);
  grant(back);
  S.buildings = S.buildings.filter(x => x !== b);
  return true;
}

// ---------- 扩建木筏 ----------
export function canRaft(c: number, r: number) {
  if (c < 0 || r < 0 || c >= GRID || r >= GRID || isRaft(c, r)) return false;
  return DIRS.some(([dc, dr]) => isRaft(c + dc, r + dr));
}
export const nextRaftCost = () => raftCost(S.stats.rafts);
export function buyRaft(c: number, r: number): boolean {
  const cost = nextRaftCost();
  if (!canRaft(c, r) || !canAfford(cost)) return false;
  pay(cost);
  S.rafts.push(key(c, r));
  S.stats.rafts++;
  // 新木筏把漂到这儿的东西顶开
  rt.pickups = rt.pickups.filter(p => p.hooked || Math.hypot(p.x - c, p.y - r) > 0.8);
  return true;
}

// ---------- 收获 ----------
export function collect(b: Building): number {
  const res = productOf(b);
  if (!res) return 0;
  const room = storageCap() - S.res[res];
  const n = Math.min(Math.floor(b.buffer), Math.max(0, Math.floor(room)));
  if (n <= 0) { if (b.buffer >= 1) rt.onEvent?.({ e: 'full', res }); return 0; }
  b.buffer -= n;
  S.res[res] += n;
  S.stats.made[res] = (S.stats.made[res] ?? 0) + n;
  rt.floaters.push({ c: b.c, r: b.r, res, n, t: 0 });
  rt.onEvent?.({ e: 'collect', res, n });
  return n;
}

// ---------- 订单 ----------
function genOrder(): Order {
  const hq = hqLevel();
  const pool: Res[] = ['meal', 'water', 'fish', 'wood', 'scrap'];
  if (countOf('loom')) pool.push('cloth');
  if (countOf('smelter')) pool.push('metal');
  const k = 1 + Math.floor(Math.random() * Math.min(3, 1 + hq));
  const items: Order['items'] = [];
  while (items.length < k) {
    const res = pool[Math.floor(Math.random() * pool.length)];
    if (items.some(i => i.res === res)) continue;
    const n = Math.max(2, Math.round(((6 + hq * 7) * (0.6 + Math.random() * 0.8)) / RES[res].value));
    items.push({ res, n });
  }
  const value = items.reduce((a, i) => a + RES[i.res].value * i.n, 0);
  return { items, reward: Math.round(value * 2.2 + 10), cd: 0 };
}
export function fillOrders() {
  while (S.orders.length < 3) S.orders.push(genOrder());
}
export const orderReady = (o: Order) => o.cd <= 0 && o.items.every(i => S.res[i.res] >= i.n);
export function fulfill(i: number): boolean {
  const o = S.orders[i];
  if (!o || !orderReady(o)) return false;
  for (const it of o.items) S.res[it.res] -= it.n;
  S.coins += o.reward;
  S.stats.orders++;
  addXp(XP.order(o.reward));
  S.orders[i] = { ...genOrder(), cd: 10 };
  rt.onEvent?.({ e: 'order' });
  return true;
}
export function skipOrder(i: number) {
  if (S.orders[i].cd > 0) return;
  S.orders[i] = { ...genOrder(), cd: 25 };
}

// ---------- 任务 ----------
export function questProgress(): { have: number; need: number } | null {
  const q = QUESTS[S.quest];
  if (!q) return null;
  const ch = q.check;
  switch (ch.k) {
    case 'have': return { have: S.buildings.filter(b => b.type === ch.t && working(b)).length, need: ch.n };
    case 'level': return { have: Math.max(0, ...S.buildings.filter(b => b.type === ch.t).map(b => b.level)), need: ch.n };
    case 'made': return { have: S.stats.made[ch.res] ?? 0, need: ch.n };
    case 'orders': return { have: S.stats.orders, need: ch.n };
    case 'rafts': return { have: S.stats.rafts, need: ch.n };
    case 'pop': return { have: S.pop, need: ch.n };
    case 'salvage': return { have: S.stats.salvaged, need: ch.n };
    case 'rescue': return { have: S.stats.rescued, need: ch.n };
    case 'trips': return { have: S.stats.trips, need: ch.n };
    case 'site': return { have: S.sites[ch.i] ?? 0, need: SITES[ch.i].trips };
    case 'wishes': return { have: S.stats.wishes, need: ch.n };
    case 'lv': return { have: S.level, need: ch.n };
    case 'caught': return { have: S.stats.caught, need: ch.n };
    case 'species': return { have: Object.keys(S.fishLog).filter(id => FISH.find(f => f.id === id)!.tier >= 0).length, need: ch.n };
    case 'dives': return { have: S.stats.dives, need: ch.n };
    case 'relics': return { have: S.relics.length, need: ch.n };
  }
}
export function claimQuest(): boolean {
  const p = questProgress();
  if (!p || p.have < p.need) return false;
  grant(QUESTS[S.quest].reward, true);
  addXp(XP.quest(S.quest));
  S.quest++;
  return true;
}

// ---------- 工坊排产 ----------
export const isWorkshop = (b: Building) => !!def(b.type).convert;
export const queueRoom = (b: Building) => Math.max(0, queueCap(b.level) - (b.queue ?? 0));
/** 现在最多还能下几份（看排队空位和原料） */
export function maxBatch(b: Building) {
  const from = def(b.type).convert?.from;
  if (!from || !working(b)) return 0;
  let n = queueRoom(b);
  for (const [k, v] of Object.entries(from)) n = Math.min(n, Math.floor((k === 'coins' ? S.coins : S.res[k as Res]) / (v ?? 1)));
  return Math.max(0, n);
}
/** 下单做 n 份，原料当场扣；返回实际下了几份 */
export function enqueue(b: Building, n: number): number {
  const from = def(b.type).convert?.from;
  n = Math.min(n, maxBatch(b));
  if (!from || n <= 0) return 0;
  for (let i = 0; i < n; i++) pay(from);
  b.queue = (b.queue ?? 0) + n;
  return n;
}
export const canAuto = (b: Building) => isWorkshop(b) && b.level >= AUTO_LV;
export function toggleAuto(b: Building) { if (canAuto(b)) b.auto = !b.auto; }
/** 工坊闲着、原料也够：地图上冒个「+」提醒下单 */
export const idleWorkshop = (b: Building) => isWorkshop(b) && working(b) && !b.build && !b.queue && !(b.auto && canAuto(b)) && b.buffer < 1 && maxBatch(b) > 0;

// ---------- 居民心愿 ----------
let wishId = 1;
export const wishXp = (w: Wish) => Math.round((8 + RES[w.res].value * w.n * 1.5) * (1 + 0.08 * (S.level - 1)));
export const wishCoins = (w: Wish) => RES[w.res].value * w.n * 2;
function updateWishes(dt: number) {
  for (const w of rt.wishes) w.age += dt;
  rt.wishes = rt.wishes.filter(w => w.age < WISH_LIFE && rt.walkers.some(k => k.id === w.walker));
  rt.wishT -= dt;
  if (rt.wishT > 0) return;
  rt.wishT = rnd(WISH_EVERY[0], WISH_EVERY[1]);
  if (rt.wishes.length >= wishCap(S.level)) return;
  const free = rt.walkers.filter(w => !rt.wishes.some(q => q.walker === w.id));
  const pool = WISHES.filter(d => !d.needs || S.buildings.some(b => b.type === d.needs && working(b)));
  if (!free.length || !pool.length) return;
  let roll = Math.random() * pool.reduce((a, d) => a + d.weight, 0);
  const d = pool.find(x => (roll -= x.weight) <= 0) ?? pool[0];
  const who = free[Math.floor(Math.random() * free.length)];
  const n = Math.round(rnd(d.n[0], d.n[1])) + Math.floor(S.level / 6);
  rt.wishes.push({ id: wishId++, walker: who.id, res: d.res, n, age: 0 });
}
/** 满足一个心愿：扣东西，涨经验、士气，给点金币 */
export function grantWish(id: number): HookCheck {
  const w = rt.wishes.find(q => q.id === id);
  if (!w) return { ok: false, why: '' };
  if (S.res[w.res] < w.n) return { ok: false, why: `${RES[w.res].name}不够，还差 ${Math.ceil(w.n - S.res[w.res])}` };
  const who = rt.walkers.find(k => k.id === w.walker);
  S.res[w.res] -= w.n;
  S.coins += wishCoins(w);
  S.morale = Math.min(moraleMax(), S.morale + WISH_MORALE);
  S.stats.wishes++;
  const xp = wishXp(w);
  rt.wishes = rt.wishes.filter(q => q !== w);
  if (who) rt.floaters.push({ c: who.x, r: who.y, res: 'xp', n: xp, t: 0 });
  rt.onEvent?.({ e: 'wish' });
  addXp(xp);
  return { ok: true };
}

// ---------- 钓鱼 ----------
export const dockLevel = () => Math.max(0, ...S.buildings.filter(b => b.type === 'dock' && working(b)).map(b => b.level));
export const isNight = () => { const d = (S.clock % DAY_LEN) / DAY_LEN; return d >= 0.72 && d < 0.94; };
export const species = (id: string) => FISH.find(f => f.id === id)!;
export function useBait(): boolean {
  if (S.bait < 1) return false;
  S.bait--;
  return true;
}
/** 鱼咬钩：抛得越远，越容易碰上大鱼 */
export function rollFish(power: number): FishDef {
  const night = isNight();
  const pool = FISH.filter(f => f.minPow <= power + 0.08 && (!f.night || night));
  const w = (f: FishDef) => f.weight * (f.tier > 0 ? 1 + power * f.tier * 0.9 : f.tier < 0 ? 1.2 - power * 0.6 : 1.25 - power * 0.5);
  let roll = Math.random() * pool.reduce((a, f) => a + w(f), 0);
  for (const f of pool) if ((roll -= w(f)) <= 0) return f;
  return pool[0];
}
export interface Catch { fish: FishDef; size: number; got: Cost; xp: number; first: boolean; record: boolean; note?: string }
/** 鱼拉上来了：记图鉴、给东西、给经验 */
export function landFish(f: FishDef): Catch {
  const size = Math.round(f.size[0] + (f.size[1] - f.size[0]) * Math.pow(Math.random(), 1.6)); // 大个头少见
  const big = (size - f.size[0]) / Math.max(1, f.size[1] - f.size[0]);
  const got: Cost = {};
  for (const [r, v] of Object.entries(f.reward)) got[r as keyof Cost] = Math.max(1, Math.round((v ?? 0) * (0.8 + big * 0.6)));
  const log = S.fishLog[f.id];
  const first = !log, record = !!log && size > log.best;
  S.fishLog[f.id] = { n: (log?.n ?? 0) + 1, best: Math.max(log?.best ?? 0, size) };
  if (first && f.tier >= 0) got.coins = (got.coins ?? 0) + 20 * (f.tier + 1);
  grant(got, true);
  S.stats.caught++;
  if (got.fish) S.stats.made.fish = (S.stats.made.fish ?? 0) + got.fish;
  const xp = f.xp + (first ? XP.newFish : 0);
  addXp(xp);
  return { fish: f, size, got, xp, first, record, note: f.shape === 'bottle' ? BOTTLE_NOTES[Math.floor(Math.random() * BOTTLE_NOTES.length)] : undefined };
}

// ---------- 潜水 ----------
export const diveDock = () => S.buildings.find(b => b.type === 'dive' && working(b));
export const diveLevel = () => diveDock()?.level ?? 0;
export function useTank(): boolean {
  if (S.tanks < 1 || !diveDock()) return false;
  S.tanks--;
  return true;
}
/** 还没找到的藏品里随机挑一件；都找齐了返回 null */
export function rollRelic(): string | null {
  const left = RELICS.filter(r => !S.relics.includes(r.id));
  return left.length ? left[Math.floor(Math.random() * left.length)].id : null;
}
/** 上岸结算。ok=false：氧气耗尽被拽上来，东西掉一半（藏品不会掉） */
export function finishDive(haul: Cost, relics: string[], safes: number, ok: boolean): { got: Cost; xp: number } {
  const got: Cost = {};
  for (const [k, v] of Object.entries(haul)) { const n = ok ? v ?? 0 : Math.floor((v ?? 0) / 2); if (n > 0) got[k as keyof Cost] = n; }
  for (const id of relics) {
    if (S.relics.includes(id)) continue;
    S.relics.push(id);
    got.coins = (got.coins ?? 0) + (RELICS.find(r => r.id === id)?.coins ?? 0);
  }
  grant(got, true);
  S.stats.dives++;
  const items = Object.values(got).reduce((a, v) => a + (v ?? 0), 0);
  const xp = Math.round((XP.dive + safes * XP.safe + relics.length * XP.relic + Math.min(30, items / 4)) * (ok ? 1 : 0.5));
  addXp(xp);
  return { got, xp };
}

// ---------- 出海探索 ----------
export const harbor = () => S.buildings.find(b => b.type === 'harbor' && working(b));
export const siteTrips = (i: number) => S.sites[i] ?? 0;
export const siteDone = (i: number) => siteTrips(i) >= SITES[i].trips;
export const siteUnlocked = (i: number) => i === 0 || siteDone(i - 1);
export const expedTime = (i: number) => {
  const lv = harbor()?.level ?? 1;
  return Math.round(SITES[i].time * Math.max(0.5, 1 - HARBOR_SPEED * (lv - 1)));
};
export function expedCheck(i: number): BuildCheck {
  const s = SITES[i];
  if (!s) return { ok: false, why: '没有这个地方' };
  if (!harbor()) return { ok: false, why: countOf('harbor') ? '码头还没建好' : '先建一座探索码头' };
  if (!siteUnlocked(i)) return { ok: false, why: `先把「${SITES[i - 1].name}」搜完` };
  if (hqLevel() < s.hq) return { ok: false, why: `指挥塔 ${s.hq} 级才敢去` };
  if (S.exped) return { ok: false, why: '船还没回来' };
  if (S.expedLoot) return { ok: false, why: '先去码头把货卸了' };
  if (S.pop - s.crew < 2) return { ok: false, why: `家里得留人，至少要 ${s.crew + 2} 个幸存者` };
  if (!canAfford(s.supplies)) return { ok: false, why: '路上的吃喝不够' };
  return { ok: true };
}
export function startExped(i: number): boolean {
  if (!expedCheck(i).ok) return false;
  const s = SITES[i];
  pay(s.supplies);
  const total = expedTime(i);
  S.exped = { site: i, left: total, total, crew: s.crew };
  return true;
}
function finishExped(offline: boolean) {
  const ex = S.exped!;
  const s = SITES[ex.site];
  const lv = harbor()?.level ?? 1;
  const before = siteTrips(ex.site);
  const first = before + 1 === s.trips;
  const mult = (1 + HARBOR_LOOT * (lv - 1)) * (before >= s.trips ? REPEAT_LOOT : 1);
  const loot: Cost = {};
  for (const [k, range] of Object.entries(s.loot)) loot[k as keyof Cost] = Math.round(rnd(range![0], range![1]) * mult);
  if (first) for (const [k, v] of Object.entries(s.first.reward)) loot[k as keyof Cost] = (loot[k as keyof Cost] ?? 0) + (v ?? 0);
  S.sites[ex.site] = before + 1;
  for (let i = 0; i < S.sites.length; i++) S.sites[i] ??= 0; // 补上数组里的空洞，存档才不会出 null
  S.stats.trips++;
  S.expedLoot = {
    site: ex.site, loot, first, pop: first ? s.first.pop ?? 0 : 0,
    line: first ? s.first.text : s.lines[Math.floor(Math.random() * s.lines.length)],
  };
  S.exped = null;
  if (!offline) rt.onEvent?.({ e: 'expedBack', site: ex.site });
}
/** 卸货；返回带回来的东西，以及有几个人留下、几个人没床位走了 */
export function claimExped(): (ExpedLoot & { joined: number; passed: number }) | null {
  const L = S.expedLoot;
  if (!L) return null;
  const joined = Math.min(L.pop, Math.max(0, housing() - S.pop));
  const passed = L.pop - joined;
  grant({ ...L.loot, coins: (L.loot.coins ?? 0) + passed * 50 }, true);
  S.pop += joined;
  S.stats.rescued += joined;
  S.expedLoot = null;
  addXp(XP.trip(L.site, L.first));
  return { ...L, joined, passed };
}

// ---------- 海面打捞 ----------
function raftBounds() {
  let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
  for (const k of S.rafts) {
    const [c, r] = k.split(',').map(Number);
    if (c < c0) c0 = c; if (c > c1) c1 = c; if (r < r0) r0 = r; if (r > r1) r1 = r;
  }
  return { c0, c1, r0, r1 };
}
/** 离最近一块木筏有多远（格） */
export function distToRaft(x: number, y: number) {
  let best = Infinity;
  for (const k of S.rafts) {
    const [c, r] = k.split(',').map(Number);
    const d = Math.hypot(x - c, y - r);
    if (d < best) best = d;
  }
  return best;
}
export const inReach = (p: Pickup) => distToRaft(p.x, p.y) <= HOOK_REACH;

let pickId = 1;
function rollKind(): PickKind {
  if (S.pop < housing() && S.morale >= 40 && !rt.pickups.some(p => p.kind === 'castaway') && Math.random() < CASTAWAY_CHANCE) return 'castaway';
  const hq = hqLevel();
  const pool = (Object.keys(PICKUPS) as PickKind[]).filter(k => PICKUPS[k].weight > 0 && (PICKUPS[k].minHq ?? 1) <= hq);
  let roll = Math.random() * pool.reduce((a, k) => a + PICKUPS[k].weight, 0);
  for (const k of pool) { roll -= PICKUPS[k].weight; if (roll <= 0) return k; }
  return 'log';
}
/** 水流沿 c 轴走，漂流物从木筏两侧擦过去（不会撞上木筏） */
function spawnPickup(xAt?: number) {
  const b = raftBounds();
  const off = 1.15 + Math.random() * 2.75;
  const lane = Math.random() < 0.5 ? b.r0 - off : b.r1 + off;
  rt.pickups.push({
    id: pickId++, kind: rollKind(), x: xAt ?? b.c0 - 7 - Math.random() * 2, y: lane, lane,
    speed: rnd(0.36, 0.55), seed: Math.floor(Math.random() * 1000), age: 0, hooked: false,
  });
}
/** 开局先在手边放几件，让人一上来就有东西可捞 */
export function seedPickups() {
  const b = raftBounds();
  for (let i = 0; i < 4; i++) spawnPickup(b.c0 - 2.5 + i * 2 + Math.random());
  rt.pickups.forEach((p, i) => { if (p.kind === 'castaway') p.kind = 'log'; if (i < 2) { p.lane = p.y = i ? b.r1 + 1.5 : b.r0 - 1.6; } });
}
function updatePickups(dt: number) {
  rt.pickT -= dt;
  if (rt.pickT <= 0) {
    rt.pickT = rnd(PICK_EVERY[0], PICK_EVERY[1]);
    if (rt.pickups.length < PICK_MAX) spawnPickup();
  }
  const b = raftBounds();
  for (const p of rt.pickups) {
    p.age += dt;
    if (p.hooked) continue;
    p.x += p.speed * dt;
    p.y = p.lane + Math.sin(p.age * 0.5 + p.seed) * 0.25;
  }
  rt.pickups = rt.pickups.filter(p => p.hooked || p.x < b.c1 + 9);
}

export type HookCheck = { ok: true } | { ok: false; why: string };
/** 让队长去捞这件东西（排队） */
export function orderHook(id: number): HookCheck {
  const p = rt.pickups.find(q => q.id === id);
  if (!p || p.hooked) return { ok: false, why: '' };
  if (!inReach(p)) return { ok: false, why: '太远了够不着，等它漂近一点' };
  if (p.kind === 'castaway' && S.pop >= housing()) return { ok: false, why: '没有空床位了，先搭帐篷才能救人' };
  const L = rt.leader;
  if (L.target === id || L.queue.includes(id)) return { ok: true };
  L.queue.push(id);
  if (L.phase === 'idle' || (L.phase === 'walk' && L.target === null)) { L.path = []; L.phase = 'idle'; } // 放下手上的闲事，马上去
  return { ok: true };
}
/** 让队长走到某一格 */
export function leaderGo(c: number, r: number) {
  const L = rt.leader;
  if (L.phase === 'throw' || L.phase === 'reel') return;
  const p = bfs(Math.round(L.x), Math.round(L.y), (x, y) => x === c && y === r);
  if (!p) return;
  L.queue = []; L.target = null; L.phase = p.length ? 'walk' : 'idle'; L.path = p; L.idleT = -4; L.helping = null;
}
function takePickup(p: Pickup) {
  const L = rt.leader;
  rt.pickups = rt.pickups.filter(q => q !== p);
  if (p.kind === 'castaway') {
    S.pop++;
    S.stats.rescued++;
    addXp(XP.rescue);
    rt.floaters.push({ c: L.x, r: L.y, res: 'pop', n: 1, t: 0 });
    rt.onEvent?.({ e: 'rescue' });
    return;
  }
  const d = PICKUPS[p.kind];
  const n = Math.round(rnd(d.n![0], d.n![1]) * (1 + PICK_HQ_BONUS * (hqLevel() - 1)));
  grant({ [d.res!]: n });
  S.stats.salvaged++;
  addXp(XP.salvage);
  rt.floaters.push({ c: L.x, r: L.y, res: d.res!, n, t: 0 });
  rt.onEvent?.({ e: 'salvage', kind: p.kind });
}
/** 队长的钩子现在在哪（画绳子用）；没出钩返回 null */
export function hookPos(): [number, number] | null {
  const L = rt.leader;
  const p = rt.pickups.find(q => q.id === L.target);
  if (!p) return null;
  if (L.phase === 'reel') return [p.x, p.y];
  if (L.phase === 'throw') { const k = Math.min(1, L.t / THROW_T); return [L.x + (p.x - L.x) * k, L.y + (p.y - L.y) * k]; }
  return null;
}
const THROW_T = 0.24;

function updateLeader(dt: number) {
  const L = rt.leader;
  if (L.x < 0 || !isRaft(Math.round(L.x), Math.round(L.y))) { // 第一次出场 / 脚下没木筏了
    const hq = S.buildings.find(b => b.type === 'hq')!;
    const spot = bfsBest(hq.c, hq.r, (c, r) => Math.abs(c - hq.c) + Math.abs(r - hq.r));
    L.x = spot ? spot.tile[0] : hq.c; L.y = spot ? spot.tile[1] : hq.r;
    L.path = []; L.phase = 'idle';
  }
  L.helping = null;

  if (L.path.length) {
    const [tc, tr] = L.path[0];
    if (!walkable(tc, tr)) { L.path = []; return; }
    const dx = tc - L.x, dy = tr - L.y, dist = Math.hypot(dx, dy), step = 3 * dt;
    if (Math.abs(dx - dy) > 0.01) L.face = dx - dy > 0 ? 1 : -1;
    if (dist <= step) { L.x = tc; L.y = tr; L.path.shift(); }
    else { L.x += dx / dist * step; L.y += dy / dist * step; }
    return;
  }

  const target = rt.pickups.find(p => p.id === L.target);
  if (L.phase === 'walk') {
    if (!target) { L.phase = 'idle'; L.target = null; return; }
    if (Math.hypot(target.x - L.x, target.y - L.y) > HOOK_REACH + 1.6) { // 走到了，东西却漂远了
      L.phase = 'idle'; L.target = null; rt.onEvent?.({ e: 'missed' }); return;
    }
    L.phase = 'throw'; L.t = 0;
    L.face = (target.x - L.x) - (target.y - L.y) >= 0 ? 1 : -1;
    rt.onEvent?.({ e: 'throw' });
    return;
  }
  if (L.phase === 'throw') {
    if (!target) { L.phase = 'idle'; L.target = null; return; }
    L.t += dt;
    if (L.t >= THROW_T) { target.hooked = true; L.phase = 'reel'; }
    return;
  }
  if (L.phase === 'reel') {
    if (!target) { L.phase = 'idle'; L.target = null; return; }
    const dx = L.x - target.x, dy = L.y - target.y, dist = Math.hypot(dx, dy), step = 7.5 * dt;
    if (dist <= Math.max(0.3, step)) { takePickup(target); L.phase = 'idle'; L.target = null; L.idleT = 0; }
    else { target.x += dx / dist * step; target.y += dy / dist * step; }
    return;
  }

  // 脚下被盖了房子：先挪到旁边
  if (!walkable(Math.round(L.x), Math.round(L.y))) {
    const out = bfsBest(Math.round(L.x), Math.round(L.y), (c, r) => Math.hypot(c - L.x, r - L.y));
    if (out?.path.length) { L.path = out.path; return; }
  }
  // 空闲：先看有没有排队要捞的
  while (L.queue.length) {
    const id = L.queue.shift()!;
    const p = rt.pickups.find(q => q.id === id);
    if (!p || p.hooked) continue;
    if (distToRaft(p.x, p.y) > HOOK_REACH + 0.8) { rt.onEvent?.({ e: 'missed' }); continue; }
    // 站到离它最近、走得到的那块木筏上（稍微往下游预判一点）
    const ax = p.x + p.speed * 0.8, ay = p.y;
    const best = bfsBest(Math.round(L.x), Math.round(L.y), (c, r) => Math.hypot(ax - c, ay - r));
    L.target = id; L.phase = 'walk'; L.path = best?.path ?? [];
    return;
  }
  // 没事干就去工地搭把手：队长在旁边，施工更快
  L.idleT += dt;
  const sites = S.buildings.filter(b => b.build);
  const near = sites.find(b => Math.abs(b.c - L.x) + Math.abs(b.r - L.y) <= 1.01);
  if (near) { L.helping = near.uid; L.face = (near.c - L.x) - (near.r - L.y) >= 0 ? 1 : -1; return; }
  if (sites.length && L.idleT > 1.2) {
    const b = sites[0];
    const p = bfs(Math.round(L.x), Math.round(L.y), (c, r) => Math.abs(c - b.c) + Math.abs(r - b.r) === 1);
    if (p?.length) L.path = p;
    L.idleT = -2;
  }
}

// ---------- 主循环 ----------
export function tick(dt: number, offline = false) {
  S.clock += dt;
  const staff = staffing();
  const cap = storageCap();

  // 施工
  for (const b of S.buildings) {
    if (!b.build) continue;
    b.build.left -= dt * (!offline && rt.leader.helping === b.uid ? 1.5 : 1);
    if (b.build.left <= 0) {
      b.level = b.build.to;
      b.build = undefined;
      addXp(XP.build(b.level), offline);
      if (b.type === 'dive' && b.level === 1) S.tanks = Math.max(S.tanks, tankMax(1)); // 船坞刚建好，空气瓶是满的
      if (!offline) rt.onEvent?.({ e: 'built', b });
    }
  }

  // 生产和加工
  for (const b of S.buildings) {
    if (!working(b)) continue;
    const d = def(b.type);
    if (!d.produce && !d.convert) continue;
    const bc = bufCap(b);
    if (b.buffer >= bc) continue;
    const amount = ratePerMin(b, staff) * dt / 60;
    if (d.produce) b.buffer = Math.min(bc, b.buffer + amount);
    else if (d.convert) {
      // 工坊只做下了单的份数；开了循环生产就自己一份一份接着下
      if (!b.queue && b.auto && b.level >= AUTO_LV && canAfford(d.convert.from)) { pay(d.convert.from); b.queue = 1; }
      if (b.queue) {
        b.prog += amount;
        while (b.prog >= 1 && b.queue > 0 && b.buffer < bc) { b.buffer += 1; b.queue--; b.prog -= 1; }
        if (!b.queue) b.prog = 0;
      }
    }
    // 离线时当作幸存者自己搬完了
    if (offline && b.buffer >= 1) stash(b, Math.floor(b.buffer), cap);
  }

  // 鱼饵、压缩空气慢慢恢复
  const bm = baitMax(dockLevel());
  if (S.bait < bm) { S.baitT += dt; while (S.baitT >= BAIT_EVERY && S.bait < bm) { S.baitT -= BAIT_EVERY; S.bait++; } } else S.baitT = 0;
  const tm = tankMax(diveLevel());
  if (S.tanks < tm) { S.tankT += dt; while (S.tankT >= TANK_EVERY && S.tanks < tm) { S.tankT -= TANK_EVERY; S.tanks++; } } else S.tankT = 0;

  // 探索船
  if (S.exped) {
    S.exped.left -= dt;
    if (S.exped.left <= 0) finishExped(offline);
  }

  // 士气：靠满足居民心愿往上涨，没人管就慢慢回到平常水平（不会因为缺吃少喝掉下去）
  S.morale = Math.max(0, Math.min(moraleMax(), S.morale + (MORALE_REST - S.morale) * Math.min(1, 0.003 * dt)));

  // 来人 / 走人
  if (S.pop < housing() && S.morale >= 45) {
    rt.arriveT += dt;
    if (rt.arriveT >= ARRIVE_EVERY) { rt.arriveT = 0; S.pop++; if (!offline) rt.onEvent?.({ e: 'arrive' }); }
  } else rt.arriveT = 0;
  if (S.pop > housing() + 2) S.pop = Math.max(awayCrew() + 1, housing() + 2); // 拆了帐篷，挤不下的人走掉

  // 订单冷却
  for (const o of S.orders) if (o.cd > 0) o.cd = Math.max(0, o.cd - dt);

  if (!offline) {
    updatePickups(dt);
    updateLeader(dt);
    updateWalkers(dt, staff);
    updateWishes(dt);
    for (const f of rt.floaters) f.t += dt;
    rt.floaters = rt.floaters.filter(f => f.t < 1.3);
  }
}

/** 把建筑里的货直接记进仓库（不走小人） */
function stash(b: Building, n: number, cap = storageCap()) {
  const res = productOf(b);
  if (!res) return 0;
  const got = Math.min(n, Math.floor(b.buffer), Math.max(0, Math.floor(cap - S.res[res])));
  if (got <= 0) return 0;
  b.buffer -= got; S.res[res] += got; S.stats.made[res] = (S.stats.made[res] ?? 0) + got;
  return got;
}

// ---------- 寻路 ----------
const walkable = (c: number, r: number) => isRaft(c, r) && !buildingAt(c, r);

function bfs(sc: number, sr: number, goal: (c: number, r: number) => boolean): [number, number][] | null {
  const prev = new Map<string, string | null>();
  const q: [number, number][] = [[sc, sr]];
  prev.set(key(sc, sr), null);
  while (q.length) {
    const [c, r] = q.shift()!;
    if (goal(c, r)) return trace(prev, sc, sr, c, r);
    for (const [dc, dr] of DIRS) {
      const nc = c + dc, nr = r + dr;
      if (!walkable(nc, nr) || prev.has(key(nc, nr))) continue;
      prev.set(key(nc, nr), key(c, r));
      q.push([nc, nr]);
    }
  }
  return null;
}
function trace(prev: Map<string, string | null>, sc: number, sr: number, c: number, r: number) {
  const path: [number, number][] = [];
  let k: string | null = key(c, r);
  while (k && k !== key(sc, sr)) { const [x, y] = k.split(',').map(Number); path.unshift([x, y]); k = prev.get(k) ?? null; }
  return path;
}
/** 走得到的格子里，score 最小的那一格（起点不能站人时不算起点） */
function bfsBest(sc: number, sr: number, score: (c: number, r: number) => number): { tile: [number, number]; path: [number, number][] } | null {
  const prev = new Map<string, string | null>();
  const q: [number, number][] = [[sc, sr]];
  prev.set(key(sc, sr), null);
  let best: [number, number] | null = null, bestS = Infinity;
  while (q.length) {
    const [c, r] = q.shift()!;
    if (walkable(c, r)) { const s = score(c, r); if (s < bestS - 1e-6) { bestS = s; best = [c, r]; } }
    for (const [dc, dr] of DIRS) {
      const nc = c + dc, nr = r + dr;
      if (!walkable(nc, nr) || prev.has(key(nc, nr))) continue;
      prev.set(key(nc, nr), key(c, r));
      q.push([nc, nr]);
    }
  }
  return best ? { tile: best, path: trace(prev, sc, sr, best[0], best[1]) } : null;
}

// ---------- 幸存者小人：上工、把货搬回仓库 ----------
const WALKER_MAX = 40;
let walkerId = 1;
const adjacent = (b: Building) => (x: number, y: number) => Math.abs(x - b.c) + Math.abs(y - b.r) === 1;

function deliver(w: Walker) {
  if (!w.carry) return;
  const { res, n } = w.carry;
  const got = Math.min(n, Math.max(0, Math.floor(storageCap() - S.res[res])));
  w.carry = null;
  if (got <= 0) return;
  S.res[res] += got;
  S.stats.made[res] = (S.stats.made[res] ?? 0) + got;
  rt.floaters.push({ c: w.x, r: w.y, res, n: got, t: 0, small: true });
}
function goWork(w: Walker, home: Building) {
  w.phase = 'toWork';
  w.path = bfs(Math.round(w.x), Math.round(w.y), adjacent(home)) ?? [];
}
/** 从岗位上拿一趟货，往最近的指挥塔 / 仓库送 */
function tryHaul(w: Walker, home: Building): boolean {
  const res = productOf(home);
  if (!res) return false;
  const cc = carryCap(home);
  const n = Math.min(Math.floor(home.buffer), cc, Math.floor(storageCap() - S.res[res]));
  const lastBit = !!def(home.type).convert && !home.queue; // 工坊做完一批，剩一两份也搬走
  if (n < (lastBit ? 1 : Math.min(3, cc))) return false;
  home.buffer -= n;
  w.carry = { res, n };
  const drops = S.buildings.filter(b => working(b) && (b.type === 'hq' || b.type === 'storage'))
    .sort((a, b) => Math.abs(a.c - home.c) + Math.abs(a.r - home.r) - Math.abs(b.c - home.c) - Math.abs(b.r - home.r));
  for (const d of drops) {
    const p = bfs(Math.round(w.x), Math.round(w.y), adjacent(d));
    if (p) { w.path = p; w.phase = 'toDrop'; return true; }
  }
  deliver(w); // 走不到仓库（被围住了）就当场入库
  return true;
}

function updateWalkers(dt: number, staff: Map<number, number>) {
  const want = Math.min(atHome(), WALKER_MAX);
  while (rt.walkers.length < want) {
    const tiles = S.rafts.map(k => k.split(',').map(Number) as [number, number]).filter(([c, r]) => walkable(c, r));
    if (!tiles.length) break;
    const [c, r] = tiles[Math.floor(Math.random() * tiles.length)];
    rt.walkers.push({ id: walkerId++, x: c, y: r, path: [], wait: Math.random() * 2, home: null, look: Math.floor(Math.random() * 1000), phase: 'idle', carry: null });
  }
  while (rt.walkers.length > want) deliver(rt.walkers.pop()!);

  // 给小人分配岗位：有几个工人名额就派几个人过去
  const slots: number[] = [];
  for (const [uid, n] of staff) for (let i = 0; i < n; i++) slots.push(uid);
  const byUid = new Map(S.buildings.map(b => [b.uid, b]));
  const manned = new Set<number>();
  rt.walkers.forEach((w, i) => {
    const home = slots[i] ?? null;
    if (home !== null) manned.add(home);
    if (w.home !== home) { w.home = home; if (w.phase !== 'toDrop') { w.phase = 'idle'; w.path = []; w.wait = 0; } }
  });
  // 人太多画不下的那些岗位：货直接入库
  for (const [uid, n] of staff) {
    const b = byUid.get(uid);
    if (b && n > 0 && !manned.has(uid) && b.buffer >= carryCap(b)) stash(b, Math.floor(b.buffer));
  }

  for (const w of rt.walkers) {
    if (w.path.length) {
      const [tc, tr] = w.path[0];
      if (!walkable(tc, tr)) { w.path = []; continue; }
      const dx = tc - w.x, dy = tr - w.y, dist = Math.hypot(dx, dy), step = (w.carry ? 1.45 : 1.7) * dt;
      if (dist <= step) { w.x = tc; w.y = tr; w.path.shift(); }
      else { w.x += dx / dist * step; w.y += dy / dist * step; }
      continue;
    }
    const c = Math.round(w.x), r = Math.round(w.y);
    if (!walkable(c, r)) { // 脚下被盖了房子
      const t = bfs(c, r, walkable);
      if (t?.length) { w.path = t; continue; }
    }
    const home = w.home !== null ? byUid.get(w.home) : undefined;
    if (w.phase === 'toDrop') {
      deliver(w);
      if (home && working(home)) goWork(w, home); else w.phase = 'idle';
      continue;
    }
    if (home && working(home)) {
      if (w.phase === 'idle') { goWork(w, home); continue; }
      if (w.phase === 'toWork') { w.phase = 'work'; w.wait = 1.5 + Math.random() * 3; continue; }
      w.wait -= dt;
      if (w.wait > 0) continue;
      if (!tryHaul(w, home)) w.wait = 1.5 + Math.random() * 2;
      continue;
    }
    // 没岗位：到处转转
    w.phase = 'idle';
    w.wait -= dt;
    if (w.wait > 0) continue;
    const hq = S.buildings.find(b => b.type === 'hq')!;
    const pick = Math.random() < 0.4 ? hq : S.buildings[Math.floor(Math.random() * S.buildings.length)];
    w.path = bfs(c, r, (x, y) => Math.abs(x - pick.c) + Math.abs(y - pick.r) === 1 && Math.random() < 0.7) ?? [];
    w.wait = 1.5 + Math.random() * 4;
  }
}

export { BUILDINGS, BUILDABLE };
