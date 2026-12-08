// 所有数值集中在这里，调平衡只改这个文件。

export const GRID = 16;               // 海面是 GRID×GRID 的菱形格
export const START_RAFT = { c0: 6, r0: 6, size: 4 }; // 开局的 4×4 木筏
export const SAVE_KEY = 'floatcity-save-v1';
export const SAVE_V = 4;              // 存档格式版本（v2：打捞、搬运、探索；v3：营地等级、心愿、排产；v4：钓鱼、潜水）
export const OFFLINE_CAP = 2 * 3600;   // 离线收益最多算 2 小时

export type Res = 'fish' | 'water' | 'wood' | 'scrap' | 'cloth' | 'metal' | 'meal';
export const RES_IDS: Res[] = ['meal', 'water', 'fish', 'wood', 'scrap', 'cloth', 'metal'];
export const RES: Record<Res, { name: string; value: number }> = {
  meal: { name: '鱼餐', value: 3 },
  water: { name: '淡水', value: 1 },
  fish: { name: '鲜鱼', value: 1 },
  wood: { name: '木材', value: 1 },
  scrap: { name: '废品', value: 1 },
  cloth: { name: '布料', value: 3 },
  metal: { name: '金属', value: 4 },
};

export type Cost = Partial<Record<Res | 'coins', number>>;

export type BKind = 'hq' | 'house' | 'prod' | 'conv' | 'store' | 'care' | 'explore' | 'dive';

export interface BuildingDef {
  name: string;
  desc: string;
  kind: BKind;
  unlockLv: number;     // 营地几级解锁
  cost: Cost;           // 建造（升到 1 级）的花费，之后每级 ×1.55
  time: number;         // 建造秒数，之后每级 ×1.45
  workers: number;      // 1 级需要几个人，之后每 2 级 +1
  produce?: { res: Res; perMin: number };            // 生产：凭空产出
  convert?: { from: Cost; res: Res; perMin: number }; // 工坊：玩家下单才做，每份消耗 from
  housing?: number;     // 每级住几个人
  storage?: number;     // 每级加多少仓储
  morale?: number;      // 每级加多少士气上限
  max: (hq: number) => number; // 最多能建几个
}

export const BUILDINGS = {
  hq: {
    name: '指挥塔', desc: '浮城的心脏。等级决定其他建筑能升多高、能盖多少',
    kind: 'hq', unlockLv: 99, cost: { coins: 250, wood: 70, scrap: 50 }, time: 40, workers: 0,
    housing: 4, storage: 60, max: () => 1,
  },
  tent: {
    name: '帐篷', desc: '给幸存者住的地方，人多了才有人干活',
    kind: 'house', unlockLv: 1, cost: { wood: 25, scrap: 10 }, time: 12, workers: 0,
    housing: 4, max: hq => 2 + hq * 2,
  },
  dock: {
    name: '捕鱼台', desc: '撒网捕鱼，产出鲜鱼',
    kind: 'prod', unlockLv: 1, cost: { coins: 40, wood: 25 }, time: 15, workers: 2,
    produce: { res: 'fish', perMin: 18 }, max: hq => 1 + hq,
  },
  desal: {
    name: '海水提取厂', desc: '把海水变成能喝的淡水',
    kind: 'prod', unlockLv: 1, cost: { coins: 40, wood: 20, scrap: 15 }, time: 15, workers: 2,
    produce: { res: 'water', perMin: 10 }, max: hq => 1 + hq,
  },
  salvage: {
    name: '打捞站', desc: '从海里捞起漂来的废品',
    kind: 'prod', unlockLv: 1, cost: { coins: 30, wood: 25 }, time: 15, workers: 2,
    produce: { res: 'scrap', perMin: 14 }, max: hq => 1 + hq,
  },
  drift: {
    name: '漂木站', desc: '收集海上的漂流木',
    kind: 'prod', unlockLv: 2, cost: { coins: 40, scrap: 20 }, time: 15, workers: 2,
    produce: { res: 'wood', perMin: 14 }, max: hq => 1 + hq,
  },
  kitchen: {
    name: '厨房', desc: '把鲜鱼做成鱼餐。居民最爱点的就是这个',
    kind: 'conv', unlockLv: 2, cost: { coins: 60, wood: 30, scrap: 15 }, time: 20, workers: 2,
    convert: { from: { fish: 2 }, res: 'meal', perMin: 9 }, max: hq => Math.ceil(hq / 2) + 1,
  },
  loom: {
    name: '织布坊', desc: '把废品里的旧布料拆洗重织',
    kind: 'conv', unlockLv: 6, cost: { coins: 80, wood: 40, scrap: 20 }, time: 25, workers: 2,
    convert: { from: { scrap: 2 }, res: 'cloth', perMin: 4 }, max: hq => Math.ceil(hq / 2),
  },
  smelter: {
    name: '熔炼炉', desc: '把废品熔成可用的金属',
    kind: 'conv', unlockLv: 7, cost: { coins: 100, wood: 50, scrap: 40 }, time: 30, workers: 2,
    convert: { from: { scrap: 3 }, res: 'metal', perMin: 3 }, max: hq => Math.ceil(hq / 2),
  },
  storage: {
    name: '仓库', desc: '所有资源的存储上限都会提高',
    kind: 'store', unlockLv: 4, cost: { coins: 80, wood: 60, metal: 10 }, time: 25, workers: 0,
    storage: 120, max: hq => hq,
  },
  clinic: {
    name: '医疗站', desc: '照顾伤病员，士气能涨得更高',
    kind: 'care', unlockLv: 9, cost: { coins: 150, cloth: 40, metal: 20 }, time: 35, workers: 1,
    morale: 8, max: () => 2,
  },
  harbor: {
    name: '探索码头', desc: '停着一条小船，可以派人出海，去搜被淹没的旧世界。要建在木筏边上',
    kind: 'explore', unlockLv: 5, cost: { coins: 120, wood: 80, scrap: 40 }, time: 30, workers: 0,
    max: () => 1,
  },
  dive: {
    name: '潜水船坞', desc: '梯子、铜头盔和几瓶压缩空气。队长亲自潜下去，摸旧城里的金属、布料和保险箱。要建在木筏边上',
    kind: 'dive', unlockLv: 3, cost: { coins: 90, wood: 50, scrap: 30 }, time: 25, workers: 0,
    max: () => 1,
  },
} satisfies Record<string, BuildingDef>;

export type BType = keyof typeof BUILDINGS;
export const BTYPES = Object.keys(BUILDINGS) as BType[];
export const BUILDABLE = BTYPES.filter(t => t !== 'hq');
export const def = (t: BType): BuildingDef => BUILDINGS[t];

export const HQ_MAX = 8;

/** 升到 level 级的花费 / 时间 */
export function levelCost(t: BType, level: number): Cost {
  const k = Math.pow(1.55, level - 1);
  const c: Cost = {};
  for (const [r, v] of Object.entries(def(t).cost)) c[r as keyof Cost] = Math.round((v ?? 0) * k);
  // 指挥塔 3 级起要用到熔炼和织布的产物；第一级只用基础材料，避免卡死
  if (t === 'hq' && level >= 2) { c.metal = 20 * (level - 1); c.cloth = 15 * (level - 1); }
  // 其他建筑高等级也要金属
  else if (t !== 'hq' && level >= 4) c.metal = (c.metal ?? 0) + 6 * (level - 3);
  return c;
}
export const levelTime = (t: BType, level: number) => Math.round(def(t).time * Math.pow(1.45, level - 1));
export const workersAt = (t: BType, level: number) => def(t).workers ? def(t).workers + Math.floor((level - 1) / 2) : 0;
export const rateMult = (level: number) => 1 + 0.35 * (level - 1);

// ---------- 营地等级 ----------
export const LEVEL_MAX = 30;
/** 从 lv 级升到下一级要多少经验 */
export const xpNeed = (lv: number) => Math.round(30 * Math.pow(lv, 1.4));
/** 指挥塔升到第 N 级，营地至少要几级（下标 = 指挥塔目标等级） */
export const HQ_NEED_LV = [0, 1, 4, 8, 12, 16, 20, 24, 28];
export const XP = {
  salvage: 1, rescue: 10,
  build: (level: number) => 10 * level,
  quest: (i: number) => 10 + 2 * i,
  order: (reward: number) => Math.round(reward * 0.25),
  trip: (site: number, first: boolean) => (15 + 10 * site) * (first ? 2 : 1),
  newFish: 15, dive: 8, safe: 6, relic: 25,
};

// ---------- 钓鱼（捕鱼台上亲手钓）----------
export const BAIT_EVERY = 75;                       // 每隔几秒长出一份鱼饵
export const baitMax = (dockLv: number) => dockLv > 0 ? 4 + dockLv : 0;
export type FishShape = 'plain' | 'stripe' | 'puff' | 'spots' | 'tuna' | 'sword' | 'lantern' | 'eyes' | 'boot' | 'bottle';
export interface FishDef {
  id: string; name: string; desc: string;
  tier: -1 | 0 | 1 | 2 | 3;       // -1 杂物 / 常见 / 少见 / 稀有 / 传说
  weight: number;                  // 出现的权重
  minPow: number;                  // 抛竿要多远才可能碰上（0~1）
  night?: boolean;                 // 只在夜里咬钩
  strength: number;                // 力气：越大越难拉
  size: [number, number];          // 体长（厘米）
  reward: Cost; xp: number;
  color: string; belly: string; shape: FishShape;
}
export const TIER_NAME = { [-1]: '杂物', 0: '常见', 1: '少见', 2: '稀有', 3: '传说' } as Record<number, string>;
export const FISH: FishDef[] = [
  { id: 'sardine', name: '沙丁鱼', desc: '成群结队，一网能捞一船。一个人钓就慢多了', tier: 0, weight: 30, minPow: 0, strength: 0.5, size: [12, 20], reward: { fish: 3 }, xp: 3, color: '#8fb3d1', belly: '#e3eef6', shape: 'plain' },
  { id: 'mackerel', name: '鲭鱼', desc: '背上一道道蓝绿花纹，游得飞快', tier: 0, weight: 24, minPow: 0.1, strength: 0.65, size: [25, 40], reward: { fish: 4 }, xp: 4, color: '#4f86a8', belly: '#dfe9ee', shape: 'stripe' },
  { id: 'puffer', name: '刺豚', desc: '一紧张就鼓成个球。别吃它', tier: 1, weight: 9, minPow: 0.25, strength: 0.7, size: [20, 35], reward: { fish: 2, coins: 12 }, xp: 7, color: '#e3c25a', belly: '#fff3c4', shape: 'puff' },
  { id: 'bass', name: '海鲈', desc: '肉白刺少，厨房最喜欢', tier: 1, weight: 12, minPow: 0.3, strength: 0.85, size: [40, 70], reward: { fish: 7 }, xp: 8, color: '#8a9aa6', belly: '#e9edf0', shape: 'plain' },
  { id: 'grouper', name: '石斑', desc: '爱躲在沉船底下，一身斑点', tier: 1, weight: 8, minPow: 0.45, strength: 1.0, size: [45, 80], reward: { fish: 9 }, xp: 10, color: '#a36a4a', belly: '#e8cdb6', shape: 'spots' },
  { id: 'lantern', name: '灯笼鱼', desc: '头上挂着一盏小灯，只在夜里上来', tier: 2, weight: 7, minPow: 0.35, night: true, strength: 0.9, size: [15, 30], reward: { fish: 3, coins: 30 }, xp: 14, color: '#3a3f6e', belly: '#6c71a8', shape: 'lantern' },
  { id: 'tuna', name: '金枪鱼', desc: '浑身是劲，拉上来要半条命', tier: 2, weight: 5, minPow: 0.62, strength: 1.35, size: [90, 180], reward: { fish: 16 }, xp: 16, color: '#2f4f7a', belly: '#cfd9e6', shape: 'tuna' },
  { id: 'sword', name: '旗鱼', desc: '嘴像一把剑，背鳍像一面帆', tier: 2, weight: 3, minPow: 0.78, strength: 1.6, size: [150, 260], reward: { fish: 20, coins: 20 }, xp: 22, color: '#3d6fa6', belly: '#d8e4f0', shape: 'sword' },
  { id: 'threeeye', name: '三眼鲤', desc: '洪水之后才有人见过。三只眼睛一起盯着你', tier: 3, weight: 1.2, minPow: 0.7, strength: 1.8, size: [60, 110], reward: { fish: 25, coins: 80 }, xp: 40, color: '#d0643f', belly: '#f6d3a8', shape: 'eyes' },
  { id: 'boot', name: '旧靴子', desc: '左脚的。右脚那只大概还在海底', tier: -1, weight: 6, minPow: 0, strength: 0.3, size: [26, 30], reward: { scrap: 4 }, xp: 1, color: '#6b4a32', belly: '#8a6446', shape: 'boot' },
  { id: 'bottle', name: '漂流瓶', desc: '里面塞着一张纸条', tier: -1, weight: 4, minPow: 0.15, strength: 0.35, size: [20, 24], reward: { coins: 18 }, xp: 3, color: '#7fc4a8', belly: '#cdeee0', shape: 'bottle' },
];
export const BOTTLE_NOTES = [
  '「如果有人捡到：我们在北边的电视塔上，有淡水，欢迎来。」',
  '「今天钓到一条三只眼睛的鱼。没人信我。」',
  '「致未来的人：别忘了涂防晒。」',
  '「第 214 天。木筏又扩建了一块，孩子们在上面跳房子。」',
  '「谁要是找到我的另一只靴子，请留着。」',
];

// ---------- 潜水（潜水船坞里亲自下水）----------
export const TANK_EVERY = 150;                      // 每隔几秒灌满一瓶压缩空气
export const tankMax = (lv: number) => lv > 0 ? 2 + Math.floor(lv / 2) : 0;
export const o2Secs = (lv: number) => 40 + 6 * (Math.max(1, lv) - 1); // 一瓶气能撑多久
export type DiveKind = 'scrap' | 'metal' | 'cloth' | 'shell' | 'safe';
export const DIVE_ITEMS: Record<DiveKind, { name: string; res: Res | 'coins'; n: [number, number]; zone: [number, number]; count: [number, number] }> = {
  scrap: { name: '废品', res: 'scrap', n: [3, 6], zone: [0.05, 0.7], count: [8, 11] },
  cloth: { name: '布料', res: 'cloth', n: [2, 3], zone: [0.2, 0.85], count: [4, 6] },
  metal: { name: '金属', res: 'metal', n: [2, 4], zone: [0.4, 1], count: [5, 7] },
  shell: { name: '珍珠贝', res: 'coins', n: [8, 16], zone: [0.55, 1], count: [3, 5] },
  safe: { name: '保险箱', res: 'coins', n: [40, 80], zone: [0.65, 1], count: [2, 3] },
};
export const SAFE_OPEN = 1.1;          // 待在保险箱旁边几秒才撬得开
export const RELIC_CHANCE = 0.65;      // 撬开保险箱时找到藏品的概率（还有没找到的才算）
export const JELLY_HIT = 6;            // 被水母蜇一下少几秒氧气
export const RELICS: { id: string; name: string; desc: string; coins: number }[] = [
  { id: 'watch', name: '防水手表', desc: '指针还在走，只是不知道该对哪个时区', coins: 60 },
  { id: 'radio', name: '老式收音机', desc: '拧开只有沙沙声。也许哪天会有人说话', coins: 70 },
  { id: 'marbles', name: '一袋玻璃弹珠', desc: '孩子们在木筏上弹，总有几颗滚进海里', coins: 50 },
  { id: 'harmonica', name: '生锈的口琴', desc: '吹出来全走音，大家还是爱听', coins: 60 },
  { id: 'trophy', name: '游泳比赛奖杯', desc: '冠军。现在每个人都得会游泳', coins: 90 },
  { id: 'photo', name: '全家福相框', desc: '照片泡花了，笑脸还看得出来', coins: 80 },
  { id: 'train', name: '玩具小火车', desc: '上了发条还会跑一小圈', coins: 70 },
  { id: 'globe', name: '地球仪', desc: '上面的陆地，现在大多是蓝色的了', coins: 120 },
];
export const RELIC_MORALE = 2;         // 每件藏品让士气上限 +2
export const levelCoins = (lv: number) => 20 * lv; // 升级送的金币

// ---------- 工坊排产 ----------
export const queueCap = (level: number) => 4 + 2 * Math.max(1, level); // 一次最多排几份
export const AUTO_LV = 2;                                             // 工坊几级起可以开「循环生产」

// ---------- 居民心愿 ----------
export const WISHES: { res: Res; n: [number, number]; weight: number; needs?: BType }[] = [
  { res: 'fish', n: [2, 4], weight: 2 },
  { res: 'water', n: [2, 4], weight: 2 },
  { res: 'meal', n: [1, 3], weight: 4, needs: 'kitchen' },
  { res: 'cloth', n: [1, 2], weight: 1, needs: 'loom' },
];
export const WISH_EVERY: [number, number] = [9, 16]; // 每隔几秒冒出一个新心愿
export const WISH_LIFE = 120;                         // 没人理，过这么久就自己消失（不罚）
export const wishCap = (lv: number) => Math.min(5, 2 + Math.floor(lv / 4));
export const WISH_MORALE = 5;                         // 满足一个心愿涨多少士气
export const MORALE_REST = 55;                        // 没人管时士气慢慢回到这个数
export const ARRIVE_EVERY = 32;   // 有空床位且士气够时，每隔几秒来一个新幸存者
export const START = {
  coins: 250,
  survivors: 5,
  res: { meal: 20, water: 20, fish: 10, wood: 60, scrap: 30, cloth: 16, metal: 10 } as Record<Res, number>,
};

/** 扩建木筏的花费：越扩越贵 */
export const raftCost = (extra: number): Cost => ({ wood: 10 + extra * 3, coins: 10 + extra * 5 });

// ---------- 海面打捞 ----------
export type PickKind = 'log' | 'crate' | 'barrel' | 'cooler' | 'chest' | 'bale' | 'castaway';
export const PICKUPS: Record<PickKind, { name: string; res?: Res | 'coins'; n?: [number, number]; weight: number; minHq?: number }> = {
  log: { name: '漂流木', res: 'wood', n: [4, 7], weight: 30 },
  crate: { name: '废品箱', res: 'scrap', n: [4, 7], weight: 28 },
  barrel: { name: '淡水桶', res: 'water', n: [3, 6], weight: 13 },
  cooler: { name: '保鲜箱', res: 'fish', n: [3, 6], weight: 13 },
  chest: { name: '密封箱', res: 'coins', n: [18, 36], weight: 6 },
  bale: { name: '布包', res: 'cloth', n: [2, 4], weight: 5, minHq: 2 },
  castaway: { name: '落水的幸存者', weight: 0 }, // 单独按概率出现
};
export const HOOK_REACH = 3.4;                    // 钩子能够到离木筏几格远
export const PICK_EVERY: [number, number] = [4.5, 8]; // 每隔几秒漂来一件
export const PICK_MAX = 11;
export const CASTAWAY_CHANCE = 0.16;              // 有空床位时，漂来的是落水者的概率
export const PICK_HQ_BONUS = 0.2;                 // 指挥塔每高一级，打捞多拿两成
export const DAY_LEN = 300;                       // 一昼夜多少秒（只影响光线和天数）

// ---------- 出海探索 ----------
export type SiteArt = 'boat' | 'boxes' | 'station' | 'roof' | 'tower' | 'rig' | 'liner' | 'ruin';
export interface SiteDef {
  name: string; desc: string; art: SiteArt;
  hq: number;            // 指挥塔几级才敢去
  crew: number;          // 带走几个人
  time: number;          // 来回秒数
  supplies: Cost;        // 路上吃喝
  loot: Partial<Record<Res | 'coins', [number, number]>>;
  trips: number;         // 去几趟算搜完
  first: { reward: Cost; pop?: number; text: string }; // 搜完那一趟的额外收获
  lines: string[];       // 每趟回来随机说一句
}
export const SITES: SiteDef[] = [
  {
    name: '搁浅的渔船', desc: '卡在礁石上的小渔船，离得最近', art: 'boat', hq: 2, crew: 2, time: 45,
    supplies: { meal: 3, water: 3 },
    loot: { fish: [15, 25], wood: [20, 35], scrap: [10, 20], coins: [20, 40] }, trips: 2,
    first: { reward: { coins: 80, cloth: 10 }, pop: 1, text: '底舱里还躲着一个人。他说只要有口热饭，去哪都行。' },
    lines: ['渔网里还缠着几条活蹦乱跳的鱼。', '甲板的木板一块块撬下来，都还结实。', '驾驶舱抽屉里翻出一小袋硬币。'],
  },
  {
    name: '漂流的集装箱', desc: '货轮沉了，箱子还漂着，用缆绳串成一片', art: 'boxes', hq: 2, crew: 2, time: 70,
    supplies: { meal: 4, water: 4 },
    loot: { scrap: [30, 50], cloth: [8, 16], coins: [30, 60] }, trips: 3,
    first: { reward: { coins: 120, metal: 15 }, text: '撬开最后一只箱子——整箱没拆封的工具。' },
    lines: ['这一箱全是泡了水的衣服，晒干还能用。', '箱门锈死了，费了半天劲才撬开。', '有只箱子里住了一窝海鸟，只好绕过去。'],
  },
  {
    name: '半沉的加油站', desc: '只剩顶棚露在水面上', art: 'station', hq: 3, crew: 3, time: 100,
    supplies: { meal: 6, water: 6 },
    loot: { metal: [10, 20], scrap: [30, 50], coins: [40, 70] }, trips: 3,
    first: { reward: { coins: 160, metal: 30 }, text: '站长室的保险柜还锁着——现在不锁了。' },
    lines: ['顶棚的铁皮拆下来好几张。', '潜下去摸到了一排货架，全是罐子。', '油早漏光了，铁管倒是能用。'],
  },
  {
    name: '超市的屋顶', desc: '三层楼的超市，水刚好淹到屋顶边', art: 'roof', hq: 3, crew: 3, time: 130,
    supplies: { meal: 6, water: 8 },
    loot: { meal: [20, 35], water: [20, 35], cloth: [12, 22], coins: [50, 90] }, trips: 3,
    first: { reward: { coins: 200, cloth: 30 }, pop: 2, text: '水箱后面有两个人，靠罐头撑到了现在。他们收拾东西的速度比谁都快。' },
    lines: ['天窗下面那层还没全淹，罐头成箱地搬。', '找到一整排瓶装水。', '货架倒了一片，在底下扒拉出不少布料。'],
  },
  {
    name: '倾斜的写字楼', desc: '歪着插在海里，上面二十层还干着', art: 'tower', hq: 4, crew: 4, time: 170,
    supplies: { meal: 10, water: 10 },
    loot: { metal: [20, 35], cloth: [15, 28], coins: [80, 140] }, trips: 4,
    first: { reward: { coins: 300, metal: 50 }, pop: 2, text: '顶层会议室里有人用桌布拼了个 SOS。人还在。' },
    lines: ['一层一层往上搜，窗框都拆了下来。', '电梯井里吊着根缆绳，正好拿走。', '有间办公室的地毯居然是干的。'],
  },
  {
    name: '废弃的钻井平台', desc: '钢铁的孤岛，风一吹就嘎吱响', art: 'rig', hq: 5, crew: 5, time: 220,
    supplies: { meal: 14, water: 14 },
    loot: { metal: [40, 70], scrap: [60, 100], coins: [120, 200] }, trips: 4,
    first: { reward: { coins: 450, metal: 80 }, text: '平台的备件库没人动过，整整齐齐。' },
    lines: ['钢板太沉，一趟只能运这么多。', '吊机还能转，省了不少力气。', '生活区的柜子里全是工装。'],
  },
  {
    name: '搁浅的邮轮', desc: '十二层甲板，像一座横躺着的城', art: 'liner', hq: 6, crew: 6, time: 280,
    supplies: { meal: 18, water: 18 },
    loot: { cloth: [40, 70], meal: [40, 60], coins: [200, 320] }, trips: 5,
    first: { reward: { coins: 700, cloth: 80 }, pop: 4, text: '宴会厅里住着一小群人，守着最后一台发电机。他们决定跟你走。' },
    lines: ['客房的床单窗帘拆了一船。', '厨房冷库早停了，干货还在。', '赌场的筹码没用，收银台里的倒是真钱。'],
  },
  {
    name: '水下的旧城', desc: '退潮时能看见楼顶。得潜下去', art: 'ruin', hq: 7, crew: 8, time: 360,
    supplies: { meal: 24, water: 24 },
    loot: { metal: [60, 100], cloth: [30, 50], coins: [300, 500] }, trips: 5,
    first: { reward: { coins: 1200, metal: 150 }, text: '地铁站的防水门后面，是一整间没进过水的仓库。' },
    lines: ['潜了三次才摸清路。', '路牌还立着，字已经看不清了。', '带上来的东西都长了一层贝壳。'],
  },
];
export const HARBOR_SPEED = 0.07;   // 码头每高一级，来回快 7%
export const HARBOR_LOOT = 0.15;    // 码头每高一级，多带回 15%
export const REPEAT_LOOT = 0.7;     // 搜完的地方再去，只剩七成

// ---------- 主线任务 ----------
export type QuestCheck =
  | { k: 'have'; t: BType; n: number }
  | { k: 'level'; t: BType; n: number }
  | { k: 'made'; res: Res; n: number }
  | { k: 'orders'; n: number }
  | { k: 'rafts'; n: number }
  | { k: 'pop'; n: number }
  | { k: 'salvage'; n: number }
  | { k: 'rescue'; n: number }
  | { k: 'trips'; n: number }
  | { k: 'site'; i: number }
  | { k: 'wishes'; n: number }
  | { k: 'lv'; n: number }
  | { k: 'caught'; n: number }
  | { k: 'species'; n: number }
  | { k: 'dives'; n: number }
  | { k: 'relics'; n: number };

/** since：哪一版存档加进来的任务（读旧存档时用来换算任务进度） */
export interface Quest { text: string; check: QuestCheck; reward: Cost; since?: number }

export const QUESTS: Quest[] = [
  { text: '点海上的漂流物，让队长捞 4 件', check: { k: 'salvage', n: 4 }, reward: { coins: 40, wood: 15 } },
  { text: '建造一座打捞站', check: { k: 'have', t: 'salvage', n: 1 }, reward: { coins: 60, wood: 20 } },
  { text: '点捕鱼台上的鱼竿，亲手钓 3 条鱼', check: { k: 'caught', n: 3 }, reward: { coins: 50, fish: 10 }, since: 4 },
  { text: '点居民头上的气泡，满足 2 个心愿', check: { k: 'wishes', n: 2 }, reward: { coins: 50, fish: 10 } },
  { text: '营地升到 2 级', check: { k: 'lv', n: 2 }, reward: { coins: 60, scrap: 15 } },
  { text: '建造一间厨房', check: { k: 'have', t: 'kitchen', n: 1 }, reward: { coins: 60, fish: 20 } },
  { text: '点厨房下单，做出 6 份鱼餐', check: { k: 'made', res: 'meal', n: 6 }, reward: { coins: 80, water: 20 } },
  { text: '建造一座漂木站', check: { k: 'have', t: 'drift', n: 1 }, reward: { coins: 60, scrap: 20 } },
  { text: '再搭一顶帐篷', check: { k: 'have', t: 'tent', n: 2 }, reward: { coins: 80, wood: 30 } },
  { text: '救起 1 名落水的幸存者', check: { k: 'rescue', n: 1 }, reward: { coins: 80, meal: 10 } },
  { text: '完成 2 个货轮订单', check: { k: 'orders', n: 2 }, reward: { coins: 100, cloth: 10 } },
  { text: '扩建 3 块木筏', check: { k: 'rafts', n: 3 }, reward: { coins: 100, wood: 30 } },
  { text: '建造潜水船坞', check: { k: 'have', t: 'dive', n: 1 }, reward: { coins: 80, scrap: 30 }, since: 4 },
  { text: '潜一次水，平安回到船上', check: { k: 'dives', n: 1 }, reward: { coins: 100, metal: 10 }, since: 4 },
  { text: '营地升到 4 级', check: { k: 'lv', n: 4 }, reward: { coins: 120, wood: 40 } },
  { text: '指挥塔升到 2 级', check: { k: 'level', t: 'hq', n: 2 }, reward: { coins: 150, metal: 15 } },
  { text: '建造探索码头', check: { k: 'have', t: 'harbor', n: 1 }, reward: { coins: 100, meal: 15, water: 15 } },
  { text: '派船出海，完成 1 次探索', check: { k: 'trips', n: 1 }, reward: { coins: 120, wood: 40 } },
  { text: '建造一间织布坊', check: { k: 'have', t: 'loom', n: 1 }, reward: { coins: 120, scrap: 40 } },
  { text: '建造一座熔炼炉', check: { k: 'have', t: 'smelter', n: 1 }, reward: { coins: 120, scrap: 40 } },
  { text: '幸存者达到 15 人', check: { k: 'pop', n: 15 }, reward: { coins: 150, meal: 30 } },
  { text: '把「搁浅的渔船」搜完', check: { k: 'site', i: 0 }, reward: { coins: 150, wood: 50 } },
  { text: '满足 20 个居民的心愿', check: { k: 'wishes', n: 20 }, reward: { coins: 200, fish: 40 } },
  { text: '图鉴里集齐 6 种鱼', check: { k: 'species', n: 6 }, reward: { coins: 200, fish: 40 }, since: 4 },
  { text: '建造一座仓库', check: { k: 'have', t: 'storage', n: 1 }, reward: { coins: 150, metal: 20 } },
  { text: '完成 10 个货轮订单', check: { k: 'orders', n: 10 }, reward: { coins: 250, cloth: 30 } },
  { text: '指挥塔升到 3 级', check: { k: 'level', t: 'hq', n: 3 }, reward: { coins: 300, metal: 30 } },
  { text: '建造一座医疗站', check: { k: 'have', t: 'clinic', n: 1 }, reward: { coins: 250, cloth: 30 } },
  { text: '累计打捞 60 件漂流物', check: { k: 'salvage', n: 60 }, reward: { coins: 300, scrap: 60 } },
  { text: '从保险箱里找到 3 件旧世界藏品', check: { k: 'relics', n: 3 }, reward: { coins: 300, cloth: 40 }, since: 4 },
  { text: '把「半沉的加油站」搜完', check: { k: 'site', i: 2 }, reward: { coins: 300, metal: 40 } },
  { text: '海水提取厂升到 4 级', check: { k: 'level', t: 'desal', n: 4 }, reward: { coins: 300, scrap: 60 } },
  { text: '幸存者达到 30 人', check: { k: 'pop', n: 30 }, reward: { coins: 400, meal: 60 } },
  { text: '扩建 12 块木筏', check: { k: 'rafts', n: 12 }, reward: { coins: 400, wood: 80 } },
  { text: '指挥塔升到 4 级', check: { k: 'level', t: 'hq', n: 4 }, reward: { coins: 500, metal: 50 } },
  { text: '完成 12 次探索', check: { k: 'trips', n: 12 }, reward: { coins: 500, cloth: 50 } },
  { text: '满足 100 个居民的心愿', check: { k: 'wishes', n: 100 }, reward: { coins: 600, meal: 80 } },
  { text: '完成 30 个货轮订单', check: { k: 'orders', n: 30 }, reward: { coins: 600, cloth: 50 } },
  { text: '幸存者达到 50 人', check: { k: 'pop', n: 50 }, reward: { coins: 800, meal: 100 } },
  { text: '指挥塔升到 5 级', check: { k: 'level', t: 'hq', n: 5 }, reward: { coins: 1000, metal: 80 } },
];
