import './style.css';
import {
  RES, RES_IDS, BUILDABLE, QUESTS, SITES, HQ_MAX, DAY_LEN, HARBOR_SPEED, HARBOR_LOOT, HQ_NEED_LV, LEVEL_MAX, AUTO_LV, XP,
  FISH, RELICS, TIER_NAME, BAIT_EVERY, TANK_EVERY, baitMax, tankMax, o2Secs, RELIC_MORALE,
  def, levelCost, workersAt, xpNeed, levelCoins, queueCap, wishCap, type Cost, type Res, type BType,
} from './data';
import {
  S, rt, load, save, resetGame, tick, hqLevel, housing, storageCap, moraleMax, staffing, idleWorkers, bufCap, ratePerMin,
  canAfford, canBuildType, canPlace, freeTile, startBuild, upgradeCheck, startUpgrade, demolish, buildingAt, isRaft, collect, countOf,
  canRaft, buyRaft, nextRaftCost, fulfill, skipOrder, orderReady, questProgress, claimQuest, builders, busyBuilders, working,
  awayCrew, orderHook, leaderGo, grantWish, enqueue, maxBatch, toggleAuto, canAuto, isWorkshop,
  harbor, siteTrips, siteDone, siteUnlocked, expedTime, expedCheck, startExped, claimExped,
  dockLevel, diveLevel, diveDock, useTank, isNight,
  type Building,
} from './game';
import { initRender, draw, view, toTile, zoomAt, clampCamera, hits, centerOn, resize, dayTime } from './render';
import { iconURL, buildingURL, siteURL, boatURL, fishURL, relicURL, drawBuilding, drawRaft, type IconKind } from './art';
import { openFishing, openDiving } from './minigame';
import { sfx, audio, unlockAudio, setSound, setMusic } from './sfx';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const canvas = $<HTMLCanvasElement>('#cv'), sheet = $('#sheet'), modal = $('#modal'), hintEl = $('#hint'), questEl = $('#quest');

type Tab = 'build' | 'orders' | 'explore' | 'city' | 'log' | 'building' | null;
let tab: Tab = null;
let paused = true;
let hintTimer = 0;

// ---------- 小工具 ----------
const ico = (k: IconKind, cls = 'ico') => `<img class="${cls}" src="${iconURL(k)}" alt="">`;
const bimg = (t: BType, cls = 'thumb') => `<img class="${cls}" src="${buildingURL(t)}" alt="">`;
const resKey = (k: string) => (k === 'coins' ? 'coins' : k) as IconKind;
const have = (k: string) => (k === 'coins' ? S.coins : S.res[k as Res]);
function costHTML(cost: Cost, check = true) {
  return Object.entries(cost).map(([k, v]) =>
    `<span class="${check && have(k) < (v ?? 0) ? 'lack' : ''}">${ico(resKey(k))}${v}</span>`).join('');
}
const fmtTime = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}分${s % 60 ? `${s % 60}秒` : ''}` : `${s}秒`);
function hint(text: string, kind: '' | 'sticky' | 'bad' = '') {
  if (kind === 'bad') sfx.error();
  hintEl.textContent = text;
  hintEl.className = (text ? 'show ' : '') + kind;
  hintTimer = kind === 'sticky' ? Infinity : 2.6;
}
function lackText(cost: Cost) {
  const lack = Object.entries(cost).filter(([k, v]) => have(k) < (v ?? 0)).map(([k]) => (k === 'coins' ? '金币' : RES[k as Res].name));
  return lack.length ? `${lack.join('、')}不够` : '';
}

// ---------- HUD ----------
const shown: Record<string, number> = {};
function bumpIf(key: string, v: number, el: HTMLElement) {
  if (shown[key] !== undefined && v > shown[key]) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  shown[key] = v;
}
function dayText() {
  const d = dayTime();
  const part = d < 0.2 ? '清晨' : d < 0.62 ? '白天' : d < 0.76 ? '黄昏' : d < 0.92 ? '夜里' : '黎明';
  return `第 ${Math.floor(S.clock / DAY_LEN) + 1} 天 · ${part}`;
}
function renderHUD() {
  $('#hqbadge b').textContent = String(S.level);
  $('#xpbar').style.width = `${S.level >= LEVEL_MAX ? 100 : Math.min(100, (S.xp / xpNeed(S.level)) * 100)}%`;
  const pop = $('#pop'), coins = $('#coins');
  pop.innerHTML = `<img src="${iconURL('pop')}" alt=""><b>${S.pop}</b><small>/${housing()}</small>`;
  coins.innerHTML = `<img src="${iconURL('coins')}" alt=""><b>${S.coins}</b>`;
  bumpIf('coins', S.coins, coins);
  const m = Math.round(S.morale);
  const bar = $('#moralebar');
  bar.style.width = `${m}%`;
  bar.className = m < 30 ? 'low' : m < 55 ? 'mid' : '';
  $('#moraleicon').innerHTML = `<img src="${iconURL('morale')}" alt="">`;
  $('#moraletext').textContent = `士气 ${m}`;
  $('#daytext').textContent = dayText();

  const cap = storageCap();
  const rb = $('#resbar');
  if (!rb.children.length) rb.innerHTML = RES_IDS.map(r => `<div data-r="${r}"><img src="${iconURL(r)}" alt=""><b></b></div>`).join('');
  for (const r of RES_IDS) {
    const el = rb.querySelector<HTMLElement>(`[data-r="${r}"]`)!;
    const v = Math.floor(S.res[r]);
    el.querySelector('b')!.textContent = String(v);
    el.classList.toggle('full', v >= cap);
    bumpIf(r, v, el);
  }

  // 任务横幅
  const q = QUESTS[S.quest], p = questProgress();
  if (!q || !p) questEl.className = 'hidden';
  else {
    const done = p.have >= p.need;
    questEl.className = done ? 'done' : '';
    const html = `<span class="clip"></span><div class="qt"><b>${q.text}</b>
      <small>${done ? '完成了！点领取奖励' : `进度 ${Math.min(p.have, p.need)}/${p.need}`} · 奖励 ${costHTML(q.reward, false).replace(/<span class="">/g, '<span>')}</small>
      ${done ? '' : `<div class="qbar"><i style="width:${(Math.min(p.have, p.need) / p.need) * 100}%"></i></div>`}</div>
      ${done ? '<button class="btn go" data-q="claim">领取</button>' : ''}`;
    if (questEl.dataset.h !== html) { questEl.innerHTML = html; questEl.dataset.h = html; }
  }
  const ready = S.orders.filter(orderReady).length;
  const badge = $('.n-orders .badge');
  badge.textContent = String(ready);
  badge.classList.toggle('show', ready > 0);
  // 探索：船回来了 / 船闲着且有地方可去
  const exBadge = $('.n-explore .badge');
  const canGo = !!harbor() && !S.exped && !S.expedLoot && SITES.some((_, i) => expedCheck(i).ok);
  exBadge.textContent = S.expedLoot ? '!' : '';
  exBadge.classList.toggle('show', !!S.expedLoot || canGo);
  exBadge.classList.toggle('dot', !S.expedLoot && canGo);
}

// ---------- 面板 ----------
let lastSheet = '';
const head = (title: string, extra = '') => `<header class="sh">${extra}<h3>${title}</h3><button class="x" data-act="close" aria-label="关闭">✕</button></header>`;

function renderSheet(force = false) {
  if (!tab) { sheet.classList.remove('open'); lastSheet = ''; return; }
  let html = '';
  if (tab === 'build') html = buildHTML();
  else if (tab === 'orders') html = ordersHTML();
  else if (tab === 'explore') html = exploreHTML();
  else if (tab === 'city') html = cityHTML();
  else if (tab === 'log') html = logHTML();
  else if (tab === 'building') {
    const b = S.buildings.find(x => x.uid === view.selected);
    if (!b) return openTab(null);
    html = buildingHTML(b);
  }
  if (force || html !== lastSheet) {
    const st = sheet.scrollTop;
    sheet.innerHTML = html; lastSheet = html;
    sheet.scrollTop = st;
  }
  sheet.classList.add('open');
}

function info(t: BType) {
  const d = def(t);
  if (d.produce) return `产出 ${ico(d.produce.res, 'ico sm')} ${d.produce.perMin}/分 · ${d.workers}人`;
  if (d.convert) return `下单生产：${Object.entries(d.convert.from).map(([k, v]) => `${v}${ico(k as Res, 'ico sm')}`).join('')} → 1${ico(d.convert.res, 'ico sm')} · ${d.workers}人`;
  if (d.housing) return `住 ${d.housing} 人`;
  if (d.storage) return `仓储 +${d.storage}`;
  if (d.morale) return `士气上限 +${d.morale}`;
  if (d.kind === 'explore') return '派船出海，带回物资和幸存者';
  return '';
}

function buildHTML() {
  const cards = BUILDABLE.map(t => {
    const d = def(t), chk = canBuildType(t), max = d.max(hqLevel());
    const locked = S.level < d.unlockLv;
    return `<button class="card ${chk.ok ? '' : 'no'}" data-act="pick" data-id="${t}">
      <div class="pic">${bimg(t)}</div>
      ${locked ? `<span class="lock">🔒 营地 ${d.unlockLv} 级</span>` : ''}
      <div class="nm">${d.name}<small>${countOf(t)}/${max}</small></div>
      <div class="d">${info(t)}</div>
      <div class="cost">${costHTML(levelCost(t, 1))}</div></button>`;
  }).join('');
  return `${head('建造', '')}
    <p class="tip" style="margin:-4px 2px 10px">工匠 ${busyBuilders()}/${builders()} 在忙 · 队长站在工地旁边，施工快一半</p>
    <div class="grid">${cards}</div>`;
}

function ordersHTML() {
  const rows = S.orders.map((o, i) => {
    if (o.cd > 0) return `<div class="order cool">新的订单还有 ${Math.ceil(o.cd)} 秒送到…</div>`;
    const ready = orderReady(o);
    return `<div class="order ${ready ? 'ready' : ''}">
      <div class="items">${o.items.map(it => {
        const ok = S.res[it.res] >= it.n;
        return `<span class="it ${ok ? 'ok' : 'no'}">${ico(it.res, 'ico lg')}${Math.floor(Math.min(S.res[it.res], 9999))}/${it.n}</span>`;
      }).join('')}</div>
      <div class="foot"><span class="rw">${ico('coins')} ${o.reward} <span class="xp">${ico('xp')}${XP.order(o.reward)}</span></span>
        <button class="btn ghost" data-act="skip" data-id="${i}">换一个</button>
        <button class="btn go" data-act="deliver" data-id="${i}" ${ready ? '' : 'disabled'}>交付</button></div></div>`;
  }).join('');
  return `${head('货轮订单')}${rows}
    <p class="tip">路过的货轮想换点物资。交付后拿金币和经验；经验攒够营地就升级，解锁新建筑。</p>`;
}

function exploreHTML() {
  const hb = harbor(), ex = S.exped, loot = S.expedLoot;
  let top: string;
  if (!hb) {
    top = `<p class="tip warn">${countOf('harbor') ? '探索码头还在施工，建好就能出海。'
      : S.level >= def('harbor').unlockLv ? '还没有码头。去「建造」里盖一座<b>探索码头</b>，就能派船出海。'
        : `营地升到 ${def('harbor').unlockLv} 级后，可以建造<b>探索码头</b>派船出海。`}</p>`;
  } else if (loot) {
    top = `<div class="exnow ready"><img src="${boatURL()}" alt=""><div class="t"><b>船回来了！</b><small>${SITES[loot.site].name} · 货还在船上</small></div>
      <button class="btn go" data-act="unload">卸货</button></div>`;
  } else if (ex) {
    top = `<div class="exnow"><img src="${boatURL()}" alt=""><div class="t"><b>正在搜「${SITES[ex.site].name}」</b>
      <small>${ex.crew} 人在船上 · 还要 ${fmtTime(Math.ceil(ex.left))}</small>
      <div class="qbar"><i style="width:${(1 - ex.left / ex.total) * 100}%"></i></div></div></div>`;
  } else {
    const lv = hb.level;
    top = `<div class="exnow"><img src="${boatURL()}" alt=""><div class="t"><b>船停在码头，随时能走</b>
      <small>码头 Lv${lv}${lv > 1 ? ` · 来回快 ${Math.round(HARBOR_SPEED * (lv - 1) * 100)}% · 多带 ${Math.round(HARBOR_LOOT * (lv - 1) * 100)}%` : ' · 升级码头，船更快、带回更多'}</small></div></div>`;
  }
  const idle = !!hb && !ex && !loot;
  const hidden = SITES.filter((_, i) => !siteUnlocked(i)).length;
  const rows = SITES.map((s, i) => {
    if (!siteUnlocked(i)) {
      if (siteUnlocked(i - 1)) return `<div class="site locked"><div class="pic"><span>?</span></div>
        <div class="body"><b>未知海域</b><small>把「${SITES[i - 1].name}」搜完，海图上才会标出下一处${hidden > 1 ? `。更远的地方还有 ${hidden - 1} 处` : ''}</small></div></div>`;
      return '';
    }
    const chk = expedCheck(i), trips = siteTrips(i), done = siteDone(i), going = ex?.site === i;
    const pips = Array.from({ length: s.trips }, (_, k) => `<i class="${k < trips ? 'on' : ''}"></i>`).join('');
    const lootIcons = Object.keys(s.loot).map(k => ico(resKey(k))).join('');
    return `<div class="site ${done ? 'done' : ''} ${going ? 'going' : ''}">
      <div class="pic"><img src="${siteURL(s.art)}" alt=""></div>
      <div class="body"><b>${s.name}${done ? '<em>已搜完</em>' : ''}</b><small>${s.desc}</small>
        <div class="meta"><span>${ico('pop', 'ico sm')}${s.crew} 人</span><span>来回 ${fmtTime(expedTime(i))}</span><span class="pips">${pips}</span></div>
        <div class="meta"><span class="lbl">带上</span><span class="cost">${costHTML(s.supplies)}</span></div>
        <div class="meta"><span class="lbl">带回</span><span class="loot">${lootIcons}${s.first.pop && !done ? ico('pop') : ''}</span></div>
        ${idle && !chk.ok ? `<div class="why">${chk.why}</div>` : ''}
      </div>
      <button class="btn go" data-act="depart" data-id="${i}" ${chk.ok ? '' : 'disabled'}>${going ? '探索中' : '出发'}</button>
    </div>`;
  }).join('');
  return `${head('海图')}${top}${rows}
    <p class="tip">出海的人自己带干粮，这段时间不在家干活。一个地方要去几趟才能搜完，搜完那趟有额外收获，海图上也会标出下一处；搜完的地方还能再去，只是东西少了。</p>`;
}

function cityHTML() {
  const nextHq = hqLevel() + 1;
  const unlocks = BUILDABLE.filter(t => def(t).unlockLv > S.level).sort((a, b) => def(a).unlockLv - def(b).unlockLv).slice(0, 3)
    .map(t => `<span>${def(t).name} <b>${def(t).unlockLv} 级</b></span>`).join('');
  return `${head('我的浮城')}
    <div class="lvcard"><div class="lvnum">${S.level}<small>级</small></div><div class="t"><b>营地等级</b>
      <small>${S.level >= LEVEL_MAX ? '已经满级' : `经验 ${Math.floor(S.xp)}/${xpNeed(S.level)} · 升级送 ${levelCoins(S.level + 1)} 金币`}</small>
      <div class="qbar"><i style="width:${S.level >= LEVEL_MAX ? 100 : (S.xp / xpNeed(S.level)) * 100}%"></i></div></div></div>
    <p class="tip" style="margin:0 2px 8px">经验来自：满足居民心愿、交货轮订单、做任务、盖楼升级、出海和打捞。${unlocks ? `接下来解锁：<span class="unl">${unlocks}</span>` : ''}${nextHq <= HQ_MAX ? `　指挥塔 ${nextHq} 级需要营地 ${HQ_NEED_LV[nextHq]} 级。` : ''}</p>
    <div class="stats">
      <div><b>${S.pop}/${housing()}</b><small>幸存者${awayCrew() ? ` · ${awayCrew()} 人出海` : ''}</small></div>
      <div><b>${idleWorkers()}</b><small>闲着的人</small></div>
      <div><b>${Math.round(S.morale)}/${moraleMax()}</b><small>士气</small></div>
      <div><b>${storageCap()}</b><small>仓储上限</small></div>
      <div><b>${S.rafts.length}</b><small>木筏</small></div>
      <div><b>${S.stats.wishes}</b><small>满足心愿</small></div>
      <div><b>${S.stats.orders}</b><small>货轮订单</small></div>
      <div><b>${S.stats.salvaged}</b><small>打捞</small></div>
      <div><b>${S.stats.trips}</b><small>出海</small></div>
    </div>
    <button class="btn big logbtn" data-act="log">图鉴 · 鱼 ${Object.keys(S.fishLog).length}/${FISH.length} · 藏品 ${S.relics.length}/${RELICS.length}</button>
    <p class="tip">居民头上会冒出心愿气泡（现在最多同时 ${wishCap(S.level)} 个），点一下把东西给他：涨经验、涨士气，还有点金币。士气越高大家干活越快；不理也没关系，过一阵心愿会自己消失，不会有人饿着或离开。</p>
    <div class="sub">设置</div>
    <div class="row"><div class="main"><b>音效</b></div><button class="toggle ${audio.sound ? 'on' : ''}" data-act="sound"><i></i></button></div>
    <div class="row"><div class="main"><b>背景音乐</b></div><button class="toggle ${audio.music ? 'on' : ''}" data-act="music"><i></i></button></div>
    <div class="actions"><button class="btn danger" data-act="reset">重新开始</button></div>`;
}

/** 图鉴：钓到过的鱼、潜水找到的藏品 */
function logHTML() {
  const known = FISH.filter(f => S.fishLog[f.id]);
  const fish = FISH.map(f => {
    const e = S.fishLog[f.id];
    return `<div class="lg ${e ? '' : 'unk'}"><img src="${fishURL(f, 96, !!e)}" alt=""><b>${e ? f.name : '？？？'}</b>
      <small>${e ? (f.tier >= 0 ? `最大 ${e.best} 厘米 · ${e.n} 条` : `捞上来 ${e.n} 次`) : TIER_NAME[f.tier]}${!e && f.night ? ' · 夜里' : ''}</small></div>`;
  }).join('');
  const relics = RELICS.map(r => {
    const has = S.relics.includes(r.id);
    return `<div class="lg ${has ? '' : 'unk'}"><img src="${relicURL(r.id, 80)}" alt=""><b>${has ? r.name : '？？？'}</b><small>${has ? r.desc : '在海底的保险箱里'}</small></div>`;
  }).join('');
  return `${head('图鉴')}
    <div class="sub" style="margin-top:0">鱼 ${known.length}/${FISH.length}</div>
    <div class="lgrid">${fish}</div>
    <p class="tip">在捕鱼台亲手钓。抛得越远越容易碰上大鱼；有的鱼只在夜里咬钩。</p>
    <div class="sub">旧世界藏品 ${S.relics.length}/${RELICS.length}</div>
    <div class="lgrid">${relics}</div>
    <p class="tip">潜水时撬开海底的保险箱，有机会找到。每件藏品让士气上限 +${RELIC_MORALE}。</p>`;
}

// ---------- 小游戏 ----------
function playFishing() {
  if (!dockLevel()) return hint('先要有一座建好的捕鱼台', 'bad');
  if (S.bait < 1) return hint(`鱼饵用完了，每 ${BAIT_EVERY} 秒长一份`, 'bad');
  setMode('none'); openTab(null);
  paused = true;
  openFishing(() => { paused = false; last = performance.now(); save(); renderHUD(); });
}
function playDiving() {
  if (!diveDock()) return hint('先建一座潜水船坞', 'bad');
  if (!useTank()) return hint(`空气瓶还没灌满，每 ${TANK_EVERY} 秒灌一瓶`, 'bad');
  setMode('none'); openTab(null);
  paused = true;
  sfx.splash();
  openDiving(() => { paused = false; last = performance.now(); save(); renderHUD(); });
}

function buildingHTML(b: Building) {
  const d = def(b.type), staff = staffing();
  const lvTxt = b.level ? `Lv${b.level}` : '建造中';
  let body = '';
  if (b.build) {
    body = `<div class="uprow"><span>${b.level ? `正在升到 Lv${b.build.to}` : '正在建造'}<small>还要 ${fmtTime(Math.ceil(b.build.left))}${rt.leader.helping === b.uid ? ' · 队长在帮忙，快一半' : ''}</small></span></div>`;
  }
  if (isWorkshop(b) && d.convert) {
    const need = workersAt(b.type, Math.max(1, b.level)), got = staff.get(b.uid) ?? 0;
    const res = d.convert.res, q = b.queue ?? 0, cap = queueCap(b.level), room = maxBatch(b);
    const rate = ratePerMin(b, staff), secs = rate > 0 ? Math.max(1, Math.round(60 / rate)) : 0;
    const full = S.res[res] >= storageCap();
    const recipe = Object.entries(d.convert.from).map(([k, v]) => `${v}${ico(k as Res)}`).join(' ');
    body += `<div class="stats">
      <div><b>${secs ? `${secs}秒` : '停工'}</b><small>做一份${RES[res].name}</small></div>
      <div><b style="color:${got < need ? 'var(--red)' : 'inherit'}">${got}/${need}</b><small>工人</small></div>
      <div><b>${q}/${cap}</b><small>排队中</small></div></div>
      ${b.level ? `<div class="craft"><div class="rc">${recipe}<span class="arrow">▸</span>1${ico(res)}</div>
        <button class="btn ${room >= 2 ? '' : 'go'}" data-act="make" data-id="1" ${room >= 1 ? '' : 'disabled'}>做 1 份</button>
        ${room >= 2 ? `<button class="btn go" data-act="make" data-id="99">做 ${room} 份</button>` : ''}</div>
      ${q ? `<div class="qbar big"><i style="width:${Math.min(100, b.prog * 100)}%"></i></div>` : ''}
      ${room < 1 && q < cap ? `<p class="tip" style="margin:0 2px 8px;color:var(--red)">原料不够：${lackText(d.convert.from) || '排满了'}</p>` : ''}
      ${canAuto(b) ? `<div class="row"><div class="main"><b>循环生产</b><small>排队空了自己接着做，直到原料用完</small></div><button class="toggle ${b.auto ? 'on' : ''}" data-act="auto"><i></i></button></div>`
        : `<p class="tip" style="margin:0 2px 8px">升到 Lv${AUTO_LV} 可以开「循环生产」，不用每次手动下单。</p>`}` : ''}
      ${got < need ? `<p class="tip" style="margin:0 2px 8px;color:var(--red)">人手不够，做得慢。多搭帐篷让更多人来。</p>` : ''}
      ${full ? `<p class="tip" style="margin:0 2px 8px;color:var(--red)">${RES[res].name}的仓库满了，没地方放。建仓库或升级指挥塔。</p>` : ''}
      ${b.buffer >= 1 && !full ? `<button class="btn go big" data-act="collect" style="margin-bottom:10px">直接收走 ${Math.floor(b.buffer)} ${RES[res].name}</button>` : ''}`;
  } else if (d.produce) {
    const need = workersAt(b.type, Math.max(1, b.level)), got = staff.get(b.uid) ?? 0;
    const res = d.produce.res;
    const full = S.res[res] >= storageCap();
    body += `<div class="stats">
      <div><b>${ratePerMin(b, staff).toFixed(1)}</b><small>${RES[res].name}/分</small></div>
      <div><b style="color:${got < need ? 'var(--red)' : 'inherit'}">${got}/${need}</b><small>工人</small></div>
      <div><b>${Math.floor(b.buffer)}/${bufCap(b)}</b><small>等着搬走</small></div></div>
      ${got < need ? `<p class="tip" style="margin:0 2px 8px;color:var(--red)">人手不够，产量打折。多搭帐篷让更多人来。</p>` : ''}
      ${full ? `<p class="tip" style="margin:0 2px 8px;color:var(--red)">${RES[res].name}的仓库满了，没地方放。建仓库或升级指挥塔。</p>`
        : `<p class="tip" style="margin:0 2px 8px">工人会自己把货搬去最近的指挥塔或仓库，离得近搬得快。</p>`}
      ${b.buffer >= 1 && !full ? `<button class="btn go big" data-act="collect" style="margin-bottom:10px">直接收走 ${Math.floor(b.buffer)} ${RES[res].name}</button>` : ''}
      ${b.type === 'dock' && b.level ? `<div class="play"><img src="${iconURL('bait', 64)}" alt=""><div class="t"><b>亲手钓鱼</b>
        <small>鱼饵 ${S.bait}/${baitMax(dockLevel())}${S.bait < baitMax(dockLevel()) ? ` · ${Math.ceil(BAIT_EVERY - S.baitT)} 秒后再长一份` : ''}${isNight() ? ' · 现在是夜里，有的鱼只在夜里出来' : ''}</small></div>
        <button class="btn go" data-act="fish" ${S.bait ? '' : 'disabled'}>去钓</button></div>` : ''}`;
  } else if (b.type === 'dive') {
    const tm = tankMax(diveLevel());
    body += `<div class="stats">
      <div><b>${S.tanks}/${tm || tankMax(1)}</b><small>空气瓶</small></div><div><b>${o2Secs(Math.max(1, b.level))}秒</b><small>一瓶能撑</small></div>
      <div><b>${S.relics.length}/${RELICS.length}</b><small>藏品</small></div></div>
      <p class="tip" style="margin:0 2px 8px">${d.desc}。每升一级，一瓶气多撑 6 秒，空气瓶存得更多。${b.level && S.tanks < tm ? `下一瓶还要 ${Math.ceil(TANK_EVERY - S.tankT)} 秒。` : ''}</p>
      ${b.level ? `<button class="btn go big" data-act="dive" style="margin-bottom:10px" ${S.tanks ? '' : 'disabled'}>${S.tanks ? '背上空气瓶，下水' : '空气瓶还没灌满'}</button>` : ''}`;
  } else if (b.type === 'hq') {
    body += `<div class="stats">
      <div><b>${housing()}</b><small>总床位</small></div><div><b>${storageCap()}</b><small>仓储</small></div><div><b>${builders()}</b><small>工匠</small></div></div>
      <p class="tip" style="margin:0 2px 8px">${d.desc}。${b.level < HQ_MAX ? `升到 ${b.level + 1} 级：其他建筑上限 +1 级、每种能多盖${b.level + 1 === 3 ? '，多一个工匠' : ''}，打捞多拿两成。需要营地 ${HQ_NEED_LV[b.level + 1]} 级（现在 ${S.level} 级）。` : ''}</p>`;
  } else if (b.type === 'harbor') {
    const state = S.exped ? '出海中' : S.expedLoot ? '等卸货' : '停泊';
    body += `<div class="stats">
      <div><b>${state}</b><small>探索船</small></div><div><b>${S.stats.trips}</b><small>出海次数</small></div>
      <div><b>${SITES.filter((_, i) => siteDone(i)).length}/${SITES.length}</b><small>搜完的地方</small></div></div>
      <p class="tip" style="margin:0 2px 8px">${d.desc}。每升一级，来回快 ${Math.round(HARBOR_SPEED * 100)}%、带回的东西多 ${Math.round(HARBOR_LOOT * 100)}%。</p>
      ${b.level ? (S.expedLoot ? '<button class="btn go big" data-act="unload" style="margin-bottom:10px">卸货</button>'
        : '<button class="btn go big" data-act="chart" style="margin-bottom:10px">打开海图</button>') : ''}`;
  } else {
    body += `<p class="tip" style="margin:0 2px 8px">${d.desc}。${info(b.type)}${b.level > 1 ? `（×${b.level} 级）` : ''}</p>`;
  }
  const chk = b.build ? null : upgradeCheck(b);
  const up = chk?.cost
    ? `<div class="uprow"><span>升到 <b>Lv${b.level + 1}</b><small>用时 ${fmtTime(chk.time!)}${chk.ok ? '' : ` · ${chk.why}`}</small></span><div class="cost">${costHTML(chk.cost)}</div></div>`
    : chk && !chk.ok ? `<div class="uprow"><span><b>${chk.why}</b></span></div>` : '';
  return `${head(`${d.name} <em>${lvTxt}</em>`, bimg(b.type, 'thumb sm'))}${body}${up}
    <div class="actions">
      ${b.type !== 'hq' ? '<button class="btn danger" data-act="demolish">拆除</button>' : ''}
      ${chk?.cost ? `<button class="btn go" data-act="upgrade" ${chk.ok ? '' : 'disabled'}>升级</button>` : ''}
    </div>`;
}

function setMode(m: typeof view.mode) {
  view.mode = m;
  if (m !== 'build') view.placing = null;
  document.querySelector('.n-raft')!.classList.toggle('on', m === 'raft');
  if (m === 'raft') {
    const c = nextRaftCost();
    hint(`点海面上的「+」扩建木筏 · 每块 ${c.wood} 木材 ${c.coins} 金币`, 'sticky');
  } else if (m === 'none') hint('');
}

function openTab(t: Tab) {
  if (t && t !== tab) sfx.tap();
  tab = t;
  if (t !== 'building') view.selected = null;
  document.querySelectorAll<HTMLElement>('#bottom .nb').forEach(b => b.classList.toggle('on', b.dataset.tab === t || (b.dataset.tab === 'raft' && view.mode === 'raft')));
  renderSheet(true);
}

/** 码头卸货：弹出这一趟带回了什么 */
function unload() {
  const got = claimExped();
  if (!got) return;
  sfx.claim();
  save();
  const s = SITES[got.site], next = SITES[got.site + 1];
  const gains = Object.entries(got.loot).map(([k, v]) => `<span>${ico(resKey(k))}+${v}</span>`).join('');
  showModal(`<div class="ribbon">${got.first ? '搜完了！' : '满载而归'}</div>
    <img class="sitepic" src="${siteURL(s.art)}" alt="">
    <p class="story"><b>${s.name}</b><br>${got.line}</p>
    <div class="gains">${gains}${got.joined ? `<span>${ico('pop')}+${got.joined}</span>` : ''}</div>
    ${got.passed ? `<p class="tip">还有 ${got.passed} 个人没床位住，搭别的船走了，留下 ${got.passed * 50} 金币谢礼。</p>` : ''}
    ${got.first && next ? `<p class="tip">海图上标出了新的地方：<b>${next.name}</b></p>` : ''}`, '收下');
  renderSheet(true);
}

// ---------- 事件：按钮 ----------
document.querySelectorAll<HTMLElement>('#bottom .nb').forEach(btn => btn.addEventListener('click', () => {
  const t = btn.dataset.tab!;
  if (t === 'raft') {
    openTab(null);
    setMode(view.mode === 'raft' ? 'none' : 'raft');
    sfx.tap();
    return;
  }
  setMode('none');
  openTab(tab === t ? null : t as Tab);
}));

sheet.addEventListener('click', e => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  if (act === 'close') return openTab(null);
  if (act === 'pick') {
    const t = id as BType, chk = canBuildType(t);
    if (!chk.ok) return hint(chk.why === '材料不够' ? lackText(levelCost(t, 1)) : chk.why, 'bad');
    view.placing = t;
    view.mode = 'build';
    openTab(null);
    hint(t === 'harbor' ? '点发绿光的木筏放下「探索码头」（要挨着海）' : `点发绿光的木筏，放下「${def(t).name}」`, 'sticky');
  }
  const b = S.buildings.find(x => x.uid === view.selected);
  if (act === 'collect' && b) { collect(b); renderSheet(true); }
  if (act === 'upgrade' && b) {
    if (startUpgrade(b)) { sfx.build(); hint(`${def(b.type).name}开始升级`); save(); }
    else { const c = upgradeCheck(b); hint(c.ok ? '' : (c.why === '材料不够' && c.cost ? lackText(c.cost) : c.why), 'bad'); }
    renderSheet(true);
  }
  if (act === 'demolish' && b) {
    if (b.type === 'harbor' && (S.exped || S.expedLoot)) return hint(S.exped ? '船还在外面，等它回来再拆' : '先把船上的货卸了', 'bad');
    if (confirm(`拆掉${def(b.type).name}？只返还四成材料。`)) { demolish(b); openTab(null); hint('已拆除'); save(); }
  }
  if (act === 'deliver') { if (fulfill(Number(id))) { sfx.claim(); save(); renderSheet(true); } }
  if (act === 'skip') { skipOrder(Number(id)); renderSheet(true); }
  if (act === 'make' && b) {
    const n = enqueue(b, Number(id));
    if (n) { sfx.build(); hint(`${def(b.type).name}开工：${n} 份${RES[def(b.type).convert!.res].name}`); save(); }
    else hint(lackText(def(b.type).convert!.from) || '排满了，等做完再下单', 'bad');
    renderSheet(true);
  }
  if (act === 'auto' && b) { toggleAuto(b); sfx.tap(); save(); renderSheet(true); }
  if (act === 'fish') playFishing();
  if (act === 'dive') playDiving();
  if (act === 'log') openTab('log');
  if (act === 'chart') { setMode('none'); openTab('explore'); }
  if (act === 'unload') unload();
  if (act === 'depart') {
    const i = Number(id), chk = expedCheck(i);
    if (!chk.ok) return hint(chk.why, 'bad');
    if (startExped(i)) { sfx.build(); sfx.splash(); hint(`${SITES[i].crew} 个人出海了：${SITES[i].name}`); save(); renderSheet(true); }
  }
  if (act === 'sound') { setSound(!audio.sound); renderMute(); renderSheet(true); }
  if (act === 'music') { setMusic(!audio.music); renderMute(); renderSheet(true); }
  if (act === 'reset' && confirm('确定清空存档，重新开始？')) { resetGame(); openTab(null); centerOn(...hqPos()); }
});

questEl.addEventListener('click', e => {
  if ((e.target as HTMLElement).closest('[data-q="claim"]')) {
    if (claimQuest()) { sfx.fanfare(); hint('任务完成！奖励已到账'); save(); }
  }
});

const muteBtn = $('#mute');
function renderMute() { muteBtn.classList.toggle('off', !(audio.sound || audio.music)); }
muteBtn.addEventListener('click', () => { const on = !(audio.sound || audio.music); setSound(on); setMusic(on); renderMute(); if (tab === 'city') renderSheet(true); });
renderMute();
window.addEventListener('pointerdown', unlockAudio, { capture: true });

// ---------- 事件：地图（拖动 / 双指缩放 / 点击）----------
const pts = new Map<number, { x: number; y: number }>();
let dragged = false, startX = 0, startY = 0, pinchD = 0, pinchZ = 1;
canvas.addEventListener('pointerdown', e => {
  try { canvas.setPointerCapture(e.pointerId); } catch { /* 某些浏览器对合成事件会抛错 */ }
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 1) { dragged = false; startX = e.clientX; startY = e.clientY; }
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); pinchZ = view.zoom; dragged = true; }
});
canvas.addEventListener('pointermove', e => {
  const p = pts.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pts.size === 2) {
    const [a, b] = [...pts.values()];
    const rect = canvas.getBoundingClientRect();
    zoomAt((a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top, pinchZ * Math.hypot(a.x - b.x, a.y - b.y) / pinchD);
    return;
  }
  if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) dragged = true;
  if (dragged) { view.ox += dx; view.oy += dy; clampCamera(); }
});
const endPointer = (e: PointerEvent) => {
  const was = pts.has(e.pointerId);
  pts.delete(e.pointerId);
  if (!was || dragged || pts.size) return;
  const rect = canvas.getBoundingClientRect();
  tapAt(e.clientX - rect.left, e.clientY - rect.top);
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', e => pts.delete(e.pointerId));
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  zoomAt(e.clientX - rect.left, e.clientY - rect.top, view.zoom * (e.deltaY < 0 ? 1.1 : 0.9));
}, { passive: false });

function tapAt(x: number, y: number) {
  // 先看是不是点到了收获针 / 卸货针 / 订单气泡
  for (const p of hits.pins) if (Math.hypot(x - p.x, y - p.y) < p.r) {
    if (p.kind === 'loot') return unload();
    const b = S.buildings.find(q => q.uid === p.uid);
    if (b && p.kind === 'idle') { // 闲着的工坊：一下排满
      const n = enqueue(b, 99);
      if (n) { sfx.build(); hint(`${def(b.type).name}开工：${n} 份${RES[def(b.type).convert!.res].name}`); save(); }
      return;
    }
    if (p.kind === 'fish') return playFishing();
    if (p.kind === 'dive') return playDiving();
    if (b) collect(b);
    return;
  }
  // 居民的心愿气泡
  for (const w of hits.wishes) if (Math.hypot(x - w.x, y - w.y) < w.r) {
    const chk = grantWish(w.id);
    if (!chk.ok && chk.why) hint(chk.why, 'bad');
    return;
  }

  // 海上的漂流物：让队长去捞（离手指最近的那件）
  if (view.mode === 'none') {
    let best: { id: number; d: number } | null = null;
    for (const p of hits.picks) { const d = Math.hypot(x - p.x, y - p.y); if (d < p.r && (!best || d < best.d)) best = { id: p.id, d }; }
    if (best) {
      const chk = orderHook(best.id);
      if (chk.ok) sfx.tap(); else if (chk.why) hint(chk.why, 'bad');
      return;
    }
  }

  const [c, r] = toTile(x, y);
  if (view.mode === 'raft') {
    if (canRaft(c, r)) {
      if (buyRaft(c, r)) { sfx.build(); save(); setMode('raft'); }
      else hint(lackText(nextRaftCost()), 'bad');
    } else setMode('none');
    return;
  }
  if (view.mode === 'build' && view.placing) {
    const t = view.placing;
    if (startBuild(t, c, r)) { sfx.build(); hint(`${def(t).name}开工了！`); save(); }
    else if (buildingAt(c, r)) hint('那里已经有建筑了', 'bad');
    else if (freeTile(c, r) && !canPlace(t, c, r)) hint('码头要建在挨着海的木筏上', 'bad');
    else hint('只能建在空木筏上', 'bad');
    view.mode = 'none'; view.placing = null; // 不用 setMode，免得把提示清掉
    return;
  }
  const b = buildingAt(c, r);
  if (b) {
    if (b.buffer >= 1 && working(b) && tab !== 'building') collect(b); // 顺手把积压的货收了
    view.selected = b.uid; openTab('building');
    return;
  }
  if (tab) openTab(null);
  if (isRaft(c, r)) leaderGo(c, r); // 点空木筏：队长走过去
}

// ---------- 游戏事件 → 声音 / 提示 ----------
rt.onEvent = ev => {
  if (ev.e === 'collect') sfx.coin();
  else if (ev.e === 'full') hint(`${RES[ev.res].name}仓库满了！建仓库或升级指挥塔`, 'bad');
  else if (ev.e === 'built') { sfx.upgrade(); hint(`${def(ev.b.type).name}${ev.b.level > 1 ? `升到 Lv${ev.b.level}` : '建好了'}！`); save(); }
  else if (ev.e === 'arrive') { sfx.pop(); hint('一位新的幸存者划船来投奔了'); }
  else if (ev.e === 'wish') { sfx.claim(); save(); }
  else if (ev.e === 'levelup') {
    sfx.fanfare(); save();
    const names = ev.unlocked.map(t => `<span>${bimg(t, 'thumb sm')}${def(t).name}</span>`).join('');
    const hq = HQ_NEED_LV.indexOf(ev.level);
    showModal(`<div class="ribbon">营地 ${ev.level} 级！</div>
      <p class="story">大家越来越像一座城了。</p>
      <div class="gains"><span>${ico('coins')}+${levelCoins(ev.level)}</span></div>
      ${names ? `<p class="tip">可以盖新建筑了：</p><div class="gains unlock">${names}</div>` : ''}
      ${hq > 1 ? `<p class="tip">指挥塔可以升到 <b>${hq} 级</b>了。</p>` : ''}`, '好');
  }
  else if (ev.e === 'throw') sfx.splash();
  else if (ev.e === 'salvage') {
    sfx.pop();
    if (ev.kind === 'chest') sfx.coin();
    if (!S.tutorial) { S.tutorial = 1; hint('捞上来了！漂得近的东西都可以点'); }
  }
  else if (ev.e === 'rescue') { sfx.claim(); hint('救起了一位落水的幸存者，浮城多了一个人'); save(); }
  else if (ev.e === 'missed') hint('漂远了，没够着');
  else if (ev.e === 'expedBack') { sfx.fanfare(); hint(`探索船从「${SITES[ev.site].name}」回来了，去码头卸货`); save(); }
};

// ---------- 开始画面 ----------
const hqPos = (): [number, number] => { const h = S.buildings.find(b => b.type === 'hq')!; return [h.c, h.r]; };

function showStart(hasSave: boolean, onGo: (fresh: boolean) => void) {
  const el = document.createElement('div');
  el.id = 'start';
  el.innerHTML = `<canvas></canvas>
    <div class="title"><h1>海上<span>浮城</span></h1><p>洪水之后，在海上重建家园</p></div>
    <div class="go"><button class="btn go big" data-a="go">${hasSave ? `继续 · 营地 ${S.level} 级` : '开始求生'}</button>
    ${hasSave ? '<button class="link" data-a="new">重新开始</button>' : ''}</div>`;
  $('#app').appendChild(el);
  // 背景画一小座浮城
  const cv = el.querySelector('canvas')!, g = cv.getContext('2d')!;
  const dpr = window.devicePixelRatio || 1;
  cv.width = el.clientWidth * dpr; cv.height = el.clientHeight * dpr;
  g.scale(dpr, dpr);
  const W = el.clientWidth, H = el.clientHeight, T = Math.min(W / 3.4, 130);
  const at = (c: number, r: number): [number, number] => [W / 2 + (c - r) * T / 2, H * 0.58 + (c + r) * T / 4];
  const tiles: [number, number][] = [];
  for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) tiles.push([c, r]);
  tiles.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  for (const [c, r] of tiles) drawRaft(g, ...at(c, r), T, (c + 5) * 7 + r, { n: r > -1, e: c < 1, s: r < 1, w: c > -1 });
  const set: [BType, number, number][] = [['tent', -1, -1], ['dock', 1, -1], ['hq', 0, 0], ['kitchen', -1, 1], ['desal', 1, 1], ['salvage', 0, 1]];
  set.sort((a, b) => a[1] + a[2] - b[1] - b[2]);
  for (const [t, c, r] of set) drawBuilding(g, t, ...at(c, r), T, 2, 0.6);

  el.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'new' && !confirm('确定清空存档，重新开始？')) return;
    el.classList.add('leave');
    setTimeout(() => el.remove(), 450);
    onGo(a === 'new');
  });
}

/** 弹窗排队：升级和卸货同时发生时一个一个弹，不互相盖掉 */
const modalQueue: { html: string; btn: string; after?: () => void }[] = [];
function showModal(html: string, btn: string, after?: () => void) {
  modalQueue.push({ html, btn, after });
  if (modal.hidden) nextModal();
}
function nextModal() {
  const m = modalQueue.shift();
  if (!m) { modal.hidden = true; return; }
  modal.innerHTML = `<div class="box">${m.html}<button class="btn go big" id="mok">${m.btn}</button></div>`;
  modal.hidden = false;
  $('#mok').onclick = () => { modal.hidden = true; m.after?.(); nextModal(); };
}

// ---------- 启动 ----------
const boot = load();
initRender(canvas);
document.querySelectorAll<HTMLImageElement>('#bottom img').forEach(img => {
  img.src = img.dataset.b ? buildingURL(img.dataset.b as BType) : img.dataset.i === 'boat' ? boatURL() : iconURL(img.dataset.i as IconKind, 64);
});
showStart(boot.hasSave, fresh => {
  if (fresh) { resetGame(); centerOn(...hqPos()); }
  last = performance.now();
  if (!boot.hasSave || fresh) {
    showModal(`<div class="ribbon">欢迎来到浮城</div>
      <p>洪水淹没了陆地，你带着几个幸存者在海上搭起了一片木筏。</p>
      <p>· 戴白帽子的是<b>队长</b>，就是你。<b>点海上漂来的东西</b>，他会抛钩子捞上来<br>· 居民头上冒出<b>心愿气泡</b>，点一下把东西给他，<b>涨经验</b><br>· 经验攒够<b>营地升级</b>，解锁新建筑；厨房这类工坊要<b>点一下下单</b>才开工<br>· 跟着下面的<b>任务</b>一步步把浮城建起来，再造码头出海</p>`,
    '开工！', () => { paused = false; if (!S.tutorial) hint('点一下海上漂着的东西，队长会把它钩上来', 'sticky'); });
  } else if (boot.away > 0) {
    const gains = Object.entries(boot.gained).map(([k, v]) => `<span>${ico(k as Res)}+${v}</span>`).join('');
    showModal(`<div class="ribbon">欢迎回来</div>
      <p style="text-align:center">你离开了 ${fmtTime(Math.round(boot.away / 60) * 60 || Math.round(boot.away))}，大家没闲着：</p>
      <div class="gains">${gains || '<span>仓库已经满了，什么也没多出来</span>'}</div>
      ${S.expedLoot ? '<p class="tip" style="text-align:center">探索船也回来了，去码头卸货。</p>' : ''}`, '继续', () => { paused = false; });
  } else paused = false;
});
requestAnimationFrame(resize);

let last = performance.now(), uiAcc = 0, saveAcc = 0;
function frame(now: number) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (!paused) tick(dt);
  draw(now);
  uiAcc += dt; saveAcc += dt;
  if (hintTimer !== Infinity) { hintTimer -= dt; if (hintTimer <= 0 && hintEl.textContent) hint(''); }
  if (uiAcc > 0.25) { uiAcc = 0; renderHUD(); renderSheet(); }
  if (saveAcc > 5 && !paused) { saveAcc = 0; save(); }
  requestAnimationFrame(frame);
}
renderHUD();
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { if (document.hidden && !paused) save(); });

if (import.meta.env.PROD && location.protocol.startsWith('http') && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__fc = { tick, draw, S: () => S, rt, view, hits, save };
