import { snapshot, addDays, dow, todayIn, weekStart, isActive, isLogged, ceilingFor, capFor, savings, applyRun, perDay, deriveCaps, coinsEarned, eggState, bodyLine, comebackDays, EGG, COMEBACK_XP } from './core.mjs';
import { openNotes, flushNotes } from './notes.mjs';
import { PAL, svgOf, heroRows, petRows, fireRows, paletteFor, ITEMS, itemById, weeklyItem, previewRows } from './wardrobe.mjs';

const OWNER = 'mattlymanized';
const REPO = 'fitquest-data';
const API = `https://api.github.com/repos/${OWNER}/${REPO}/contents/`;
const ACTIONS = `https://api.github.com/repos/${OWNER}/${REPO}/actions/`;
const LS = { token: 'fq.token', cache: 'fq.cache', dirty: 'fq.dirty', mute: 'fq.mute', hit: 'fq.hit', metaDirty: 'fq.metaDirty', shopDirty: 'fq.shopDirty' };

const $ = s => document.querySelector(s);
const app = $('#app');
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del: k => { try { localStorage.removeItem(k); } catch {} },
};

/* ---------- pixel sprites ---------- */
const SPR = {
  heart: ['.rr..rr.', 'rrrrrrrr', 'rrrrrrrr', 'rrrrrrrr', '.rrrrrr.', '..rrrr..', '...rr...', '........'],
  flame: ['...o....', '...oo...', '..ooo.o.', '.oooooo.', '.ooyyoo.', 'ooyyyyoo', '.oyyyyo.', '..oooo..'],
  star: ['...yy...', '...yy...', 'yyyyyyyy', '.yyyyyy.', '..yyyy..', '.yyyyyy.', '.yy..yy.', 'yy....yy'],
  mug: ['.##.###.##..', '##########..', '##########..', 'yyyyyyyyyymm', 'yEEyyyyEEy.m', 'yyEEyyEEyy.m', 'yyyyyyyyyy.m', 'yyEEEEEEyy.m', 'yy#E#E#Eyy.m', 'yyyyyyyyyymm', 'oooooooooo..', 'oooooooooo..', '..kk....kk..', '..kk....kk..'],
  trophy: ['yyyyyyyy', 'y.yyyy.y', 'y.yyyy.y', '.yyyyyy.', '..yyyy..', '...yy...', '..yyyy..', '.yyyyyy.'],
  boot: ['..bb....', '..bb....', '..bb....', '..bbbb..', '.bbbbbb.', 'bbbbbbbb', '........', '........'],
  coin: ['.yyyy.', 'yGGGGy', 'yGyyGy', 'yGyyGy', 'yGGGGy', '.yyyy.'],
};
const spr = (rows, size) => svgOf(rows, size);

/* ---------- gear and wardrobe ---------- */
// Level gear is the prestige track. Shop items go in the same slots; an empty slot shows level gear.
const GEAR = { 2: 'RED HEADBAND', 3: 'RUNNING SHOES', 4: 'HERO CAPE', 5: 'STEEL ARMOR', 7: 'PLUMED HELMET', 10: 'GOLD CROWN' };
const heroEq = () => shop.equipped || {};
const heroSvg = (level, size = 70, eq = heroEq()) => svgOf(heroRows(level, eq), size, paletteFor(eq.palette));
const petSvg = (size = 84, eq = heroEq(), egg = eggNow()) => svgOf(petRows(eq.pet, eq, egg), size, paletteFor(eq.palette));
const fireSvg = (state, size = 84) => svgOf(fireRows(state), size);

/* ---------- sound (tiny square-wave blips) ---------- */
let ac, muted = store.get(LS.mute, false);
function blip(freqs, dur = 0.08) {
  if (muted) return;
  try {
    ac ??= new (window.AudioContext || window.webkitAudioContext)();
    let t = ac.currentTime;
    for (const f of freqs) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur); t += dur;
    }
  } catch {}
}
const SFX = { hit: [110, 82], tap: [440, 660], down: [330, 262], win: [523, 659, 784, 1047], level: [392, 523, 659, 784, 1047, 1319], zero: [523, 784, 1047] };

/* ---------- state ---------- */
let token = store.get(LS.token, null);
let baseCfg = store.get(LS.cache, {}).cfg || { name: 'PLAYER', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, startDate: '2026-12-07', startCap: 22, step: 1, floorCap: 10, workoutTarget: 4, workoutMinMinutes: 30, baselineWeekly: 28, pricePerDrink: 5, caloriesPerDrink: 200 };
let meta = store.get(LS.cache, {}).meta || { run: null, history: [] };
let metaDirty = store.get(LS.metaDirty, false);
let cfg = applyRun(baseCfg, {}, meta).cfg;
let log = store.get(LS.cache, {}).log || { days: {} };
let strava = store.get(LS.cache, {}).strava || { days: {} };
let dirty = new Set(store.get(LS.dirty, []));
let status = { text: token ? 'LOADING' : '', cls: '' };
let today = todayIn(cfg.timezone);
let view = today;
let setupError = '';
let cfgFresh = false, onboardOpen = false, obError = '';
let syncing = false, syncedAt = null, syncBlocked = false;
let shop = normShop(store.get(LS.cache, {}).shop);
let shopDirty = store.get(LS.shopDirty, false);
let shopOpen = false, shopTab = 'hero', armed = null, armTimer;

const allDays = () => {
  const out = {};
  for (const k of new Set([...Object.keys(log.days), ...Object.keys(strava.days)])) out[k] = { ...(log.days[k] || {}), ...(strava.days[k] || {}) };
  return meta.run?.start ? applyRun(baseCfg, out, meta).days : out;
};
const persist = () => { store.set(LS.cache, { cfg: baseCfg, log, strava, meta, shop }); store.set(LS.dirty, [...dirty]); store.set(LS.metaDirty, metaDirty); store.set(LS.shopDirty, shopDirty); };
// Every day ever logged, ignoring resets. Coins and the egg belong to the player, not the run.
function rawDays() {
  const out = {};
  for (const k of new Set([...Object.keys(log.days), ...Object.keys(strava.days)])) out[k] = { ...(log.days[k] || {}), ...(strava.days[k] || {}) };
  return out;
}
function normShop(x) { return { purchases: Array.isArray(x?.purchases) ? x.purchases : [], equipped: x?.equipped && typeof x.equipped === 'object' ? x.equipped : {}, hatched: x?.hatched || null }; }
function mergeShop(remote, local) {
  const seen = new Set();
  const purchases = [...normShop(remote).purchases, ...local.purchases].filter(p => !seen.has(p.id) && seen.add(p.id));
  return { purchases, equipped: local.equipped, hatched: local.hatched || remote?.hatched || null };
}
const spent = () => shop.purchases.reduce((a, p) => a + (p.price || 0), 0);
const coins = () => Math.max(0, coinsEarned(rawDays(), baseCfg, today) - spent());
// Once hatched, the dragon stays hatched even if old days get edited.
function eggNow() { const e = eggState(rawDays(), baseCfg, today); return shop.hatched ? { ...e, stage: 'hatched' } : e; }
const owns = id => shop.purchases.some(p => p.id === id) || (id === 'dragon' && eggNow().stage !== 'none') || (id === 'scarf' && eggNow().stage === 'hatched');
const mugOn = () => baseCfg.mugMonster !== false;

/* ---------- GitHub storage ---------- */
const gh = (path, opts = {}) => ghx(API + path, opts);
const ghx = (url, opts = {}) => fetch(url, {
  ...opts, cache: 'no-store',
  headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.headers || {}) },
});
const dec = b64 => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0))));
const enc = obj => { let s = ''; new TextEncoder().encode(JSON.stringify(obj, null, 2) + '\n').forEach(b => (s += String.fromCharCode(b))); return btoa(s); };
async function getFile(path) {
  const r = await gh(path);
  if (r.status === 404) return { json: null, sha: null };
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { auth: true });
  if (!r.ok) throw new Error(`GET ${path} ${r.status}`);
  const j = await r.json();
  return { json: dec(j.content), sha: j.sha };
}
async function pull() {
  const [l, s, c, sh] = await Promise.all([getFile('data/log.json'), getFile('data/strava.json'), getFile('config.json'), getFile('data/shop.json')]);
  shop = shopDirty ? mergeShop(sh.json, shop) : normShop(sh.json);
  if (c.json) baseCfg = c.json;
  cfgFresh = true;
  if (!metaDirty) meta = { run: l.json?.run ?? null, history: l.json?.history ?? [] };
  cfg = applyRun(baseCfg, {}, meta).cfg;
  strava = s.json || { days: {} };
  const remote = l.json?.days || {};
  for (const dt of dirty) remote[dt] = { ...(remote[dt] || {}), drinks: log.days[dt]?.drinks ?? null, manualWorkout: !!log.days[dt]?.manualWorkout };
  log = { days: remote };
  today = todayIn(cfg.timezone);
  persist();
}
let saving = false, again = false, saveTimer;
const scheduleSave = () => { clearTimeout(saveTimer); setStatus('SAVING...', ''); saveTimer = setTimeout(push, 700); };
async function push() {
  if ((!dirty.size && !metaDirty) || !token) return;
  if (saving) { again = true; return; }
  saving = true;
  try {
    for (let i = 0; i < 4; i++) {
      const remote = await getFile('data/log.json');
      const base = remote.json?.days || {};
      const sent = [...dirty];
      for (const dt of sent) base[dt] = { ...(base[dt] || {}), drinks: log.days[dt]?.drinks ?? null, manualWorkout: !!log.days[dt]?.manualWorkout };
      const sorted = Object.fromEntries(Object.entries(base).sort());
      const r = await gh('data/log.json', { method: 'PUT', body: JSON.stringify({ message: 'log', content: enc({ ...(remote.json || {}), days: sorted, ...(metaDirty ? { run: meta.run, history: meta.history } : {}) }), ...(remote.sha ? { sha: remote.sha } : {}) }) });
      if (r.ok) {
        sent.forEach(d => dirty.delete(d));
        metaDirty = false;
        log = { days: sorted };
        persist();
        setStatus('SAVED', 'ok');
        return;
      }
      if (r.status !== 409 && r.status !== 422) throw new Error(`PUT ${r.status}`);
    }
    throw new Error('conflict');
  } catch (e) {
    persist();
    setStatus(e.auth ? 'TOKEN REJECTED' : 'OFFLINE. KEPT ON PHONE', 'bad');
  } finally {
    saving = false;
    if (again) { again = false; push(); }
  }
}
let shopSaving = false, shopAgain = false;
async function saveShop() {
  if (!shopDirty || !token) return;
  if (shopSaving) { shopAgain = true; return; }
  shopSaving = true;
  try {
    for (let i = 0; i < 4; i++) {
      const remote = await getFile('data/shop.json');
      const merged = mergeShop(remote.json, shop);
      const r = await gh('data/shop.json', { method: 'PUT', body: JSON.stringify({ message: 'shop', content: enc(merged), ...(remote.sha ? { sha: remote.sha } : {}) }) });
      if (r.ok) { shop = merged; shopDirty = false; persist(); setStatus('SAVED', 'ok'); return; }
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { auth: true });
      if (r.status !== 409 && r.status !== 422) throw new Error(`PUT shop ${r.status}`);
    }
    throw new Error('conflict');
  } catch (e) {
    persist();
    setStatus(e.auth ? 'TOKEN REJECTED' : 'OFFLINE. KEPT ON PHONE', 'bad');
  } finally {
    shopSaving = false;
    if (shopAgain) { shopAgain = false; saveShop(); }
  }
}
const shopChanged = () => { shopDirty = true; persist(); setStatus('SAVING...', ''); saveShop(); };
function setStatus(text, cls) {
  status = { text, cls };
  const el = $('#status');
  if (el) { el.textContent = text; el.className = `status ${cls}`; }
}

/* ---------- actions ---------- */
const before = () => snapshot(allDays(), cfg, today);
function edit(date, patch) {
  const prev = before(), e0 = eggNow();
  const old = log.days[date]?.drinks;
  log.days[date] = { ...(log.days[date] || {}), ...patch };
  dirty.add(date);
  persist();
  const next = before(), e1 = eggNow();
  render();
  celebrate(prev, next, patch, old, date);
  eggNews(e0, e1);
  scheduleSave();
}
function celebrate(prev, next, patch, old, date) {
  const gain = next.xp - prev.xp;
  // The mug monster is a setting, on by default. The 5th drink of a day crosses the line. It hits once per day, no XP lost.
  if (mugOn() && patch.drinks > 4 && (old ?? 0) <= 4) {
    const done = store.get(LS.hit, {});
    if (!done[date]) { done[date] = 1; store.set(LS.hit, done); hitScene(patch.drinks, next.level); return; }
  }
  if (next.comebacks > prev.comebacks) { blip(SFX.level, 0.1); overlay('THE HERO RETURNS', `+${COMEBACK_XP} XP FOR COMING BACK. TODAY PAYS DOUBLE COINS.`, null, () => flames(30), { comeback: true }); return; }
  if (next.level > prev.level) { blip(SFX.level, 0.1); jump(); overlay('LEVEL UP!', GEAR[next.level] ? `LEVEL ${next.level}. NEW GEAR: ${GEAR[next.level]}.` : `LEVEL ${next.level}. KEEP GOING.`, next.level); return; }
  if (next.active >= next.target && prev.active < prev.target) { blip(SFX.win, 0.1); jump(); overlay('QUEST CLEAR!', `${next.target} active days this week. +100 XP bonus.`, null, () => flames(34)); return; }
  // Honest logging: a day over the daily max still pays its +10, and the number gets a thank-you.
  if (patch.drinks > ceilingFor(capFor(weekStart(date), allDays(), cfg, today))) { blip(SFX.tap); toast('LOGGED. REAL DATA BEATS A PRETTY WEEK.', 2200); return; }
  if (patch.drinks === 0) blip(SFX.zero, 0.09);
  else if (patch.drinks !== undefined) blip(patch.drinks > (old ?? 0) ? SFX.down : SFX.tap);
  else blip(gain > 0 ? SFX.win : SFX.down);
  if (gain > 0) { toast(patch.strava ? `RIDE FOUND +${gain} XP` : `+${gain} XP`); jump(); }
  // Flames for anything worth celebrating. Dry days and workouts get the big burst.
  const boost = next.streaks.dry >= 7 || next.streaks.weeks >= 4 || next.streaks.active >= 7 ? 10 : 0;
  if (patch.drinks === 0 && old !== 0) flames(26 + boost);
  else if (patch.manualWorkout === true || (patch.strava && gain > 0)) flames(26 + boost);
  else if (patch.drinks !== undefined && patch.drinks > 0 && old == null) flames(12 + boost);
}

// The dragon egg: drops on the first quest-clear week, cracks at 10 and 20 logs, hatches at 30.
function eggNews(a, b) {
  if (a.stage === b.stage) return;
  if (a.stage === 'none' && b.stage !== 'none') {
    if (!shop.equipped.pet) { shop.equipped = { ...shop.equipped, pet: 'dragon' }; shopChanged(); }
    overlay('A DRAGON EGG!', `SOMETHING WAS LEFT BY THE FIRE. EVERY DAY YOU LOG WARMS IT, EVEN THE MESSY ONES. ${EGG.hatch} LOGS TO HATCH.`, null, () => render(), { pet: 'dragon', egg: b });
  } else if (b.stage === 'hatched' && !shop.hatched) {
    shop.hatched = today;
    shop.equipped = { ...shop.equipped, pet: 'dragon', petwear: 'scarf' };
    shopChanged();
    blip(SFX.level, 0.1);
    overlay('IT HATCHED!', 'A BABY DRAGON. IT CAME WITH A SCARF NOTHING ELSE CAN WEAR.', null, () => { render(); flames(34); }, { pet: 'dragon', egg: b });
  } else if (b.stage === 'crack1' || b.stage === 'crack2') setTimeout(() => toast(b.stage === 'crack1' ? 'THE EGG CRACKED' : 'MORE CRACKS. ALMOST THERE', 2200), 1300);
}

function hitScene(n, level) {
  blip(SFX.hit, 0.13);
  try { navigator.vibrate?.([90, 50, 140]); } catch {}
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const W = window.innerWidth;
  const el = document.createElement('div');
  el.className = 'hitscene';
  el.innerHTML = `<div class="hs-flash"></div><div class="hs-hero">${heroSvg(level, 112)}</div><div class="hs-mug">${spr(SPR.mug, 112)}</div><p class="hs-msg ${reduced ? 'on' : ''}">OUCH. ${n} DRINKS.<br>OVER THE 4 A DAY LINE.</p>`;
  document.body.appendChild(el);
  el.onclick = () => el.remove();
  if (reduced) { setTimeout(() => el.remove(), 2400); return; }
  const mug = el.querySelector('.hs-mug'), hero = el.querySelector('.hs-hero'), flash = el.querySelector('.hs-flash');
  const heroX = Math.round(W * 0.14), dist = W - heroX - 90;
  mug.style.left = `${W}px`;
  mug.animate([{ transform: 'translateX(0)' }, { transform: `translateX(-${dist}px)` }], { duration: 600, easing: 'steps(8)', fill: 'forwards' });
  setTimeout(() => {
    $('#app').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(9px)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 320, easing: 'steps(6)' });
    flash.animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: 360, easing: 'steps(4)' });
    hero.animate([{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }], { duration: 160, iterations: 6 });
    hero.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-16px)' }, { transform: 'translateX(0)' }], { duration: 520, easing: 'steps(6)' });
    mug.animate([{ transform: `translateX(-${dist}px)` }, { transform: `translate(-${dist - 40}px, -46px) rotate(18deg)` }, { transform: 'translateX(0)' }], { duration: 760, easing: 'steps(9)', fill: 'forwards' });
  }, 600);
  setTimeout(() => el.querySelector('.hs-msg').classList.add('on'), 1000);
  setTimeout(() => el.remove(), 3200);
}

function flames(n) {
  const layer = document.createElement('div');
  layer.className = 'flames';
  for (let i = 0; i < n; i++) {
    const size = 20 + Math.floor(Math.random() * 5) * 6;
    const f = document.createElement('div');
    f.className = 'fl';
    f.style.cssText = `left:${Math.random() * 96}%;width:${size}px;height:${size}px;animation-duration:${0.9 + Math.random() * 0.9}s;animation-delay:${Math.random() * 0.4}s`;
    f.innerHTML = spr(SPR.flame, size);
    layer.appendChild(f);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 2600);
}

// An original pixel unicorn, two gallop frames.
function unicornRows(frame) {
  const W = 18, H = 13;
  const g = Array.from({ length: H }, () => Array(W).fill('.'));
  const box = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j][i] = c; };
  box(3, 5, 9, 4, '#'); box(10, 3, 3, 4, '#'); box(12, 2, 4, 3, '#'); box(15, 3, 2, 2, '#');
  g[0][14] = 'y'; g[1][14] = 'y'; g[1][12] = '#'; g[3][14] = 'E';
  g[2][11] = 'b'; g[3][10] = 'r'; g[4][10] = 'o'; g[5][10] = 'y'; g[6][10] = 'g';
  [[2, 5, 'r'], [1, 5, 'r'], [0, 6, 'o'], [1, 6, 'o'], [2, 6, 'y'], [0, 7, 'g'], [1, 7, 'g'], [2, 7, 'b'], [1, 8, 'b']].forEach(([x, y, c]) => (g[y][x] = c));
  const legs = frame === 0
    ? [[11, 9], [12, 10], [13, 11], [10, 9], [10, 10], [10, 11], [3, 9], [2, 10], [1, 11], [5, 9], [5, 10], [5, 11]]
    : [[11, 9], [11, 10], [11, 11], [9, 9], [8, 10], [8, 11], [3, 9], [3, 10], [3, 11], [5, 9], [6, 10], [7, 11]];
  legs.forEach(([x, y], i) => (g[y][x] = i % 3 === 2 ? 'd' : '#'));
  return g.map(r => r.join(''));
}
const RAINBOW = ['#b13e53', '#ef7d57', '#ffcd75', '#38b764', '#41a6f6', '#7a5fd6'];
const jump = () => { const h = $('.hero'); if (h) { h.classList.remove('jump'); void h.offsetWidth; h.classList.add('jump'); } };
let toastTimer;
function toast(t, ms = 1200) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), ms); }
let uniTimer;
const overlayQueue = [];
function overlay(h, p, level, after, opts = {}) {
  const o = $('#overlay');
  if (!o.classList.contains('hidden')) { overlayQueue.push([h, p, level, after, opts]); return; }
  const figure = level ? `<div class="bighero ${level >= 10 ? 'glow' : ''}">${heroSvg(level, 140)}</div>`
    : opts.comeback ? `<div class="cbscene"><div class="cb-hero">${heroSvg(snapshot(allDays(), cfg, today).level, 112)}</div><div class="cb-fire" id="cbfire">${fireSvg('out', 112)}</div></div>`
    : opts.pet ? `<div class="bighero">${svgOf(petRows(opts.pet, opts.pet === 'dragon' && opts.egg?.stage === 'hatched' ? { petwear: 'scarf' } : {}, opts.egg), 140)}</div>`
    : `<div class="stars">${spr(SPR.star)}${spr(SPR.star)}${spr(SPR.star)}</div>`;
  const scene = level ? `<div class="sky">
      ${Array.from({ length: 14 }, () => `<span class="sp" style="left:${Math.random() * 94}%;top:${Math.random() * 90}%;animation-delay:${Math.random() * 1.2}s">${spr(SPR.star, 14)}</span>`).join('')}
      <div class="trail">${RAINBOW.map(c => `<i style="background:${c}"></i>`).join('')}</div>
      <div class="unicorn" id="uni"></div></div>` : '';
  o.innerHTML = `${scene}<div class="card box ${level ? 'late' : ''}">${figure}<h2>${h}</h2><p>${p}</p><button class="go" id="ok">CONTINUE</button></div>`;
  o.classList.remove('hidden');
  clearInterval(uniTimer);
  if (level) {
    let fr = 0;
    const draw = () => { const u = $('#uni'); if (u) u.innerHTML = spr(unicornRows(fr ^= 1), 96); };
    draw(); uniTimer = setInterval(draw, 140); setTimeout(() => clearInterval(uniTimer), 2800);
  }
  // The campfire relights, then the hero stands up.
  if (opts.comeback) {
    setTimeout(() => { const f = $('#cbfire'); if (f) { f.innerHTML = fireSvg('lit', 112); f.classList.add('on'); blip(SFX.zero, 0.09); } }, 700);
    setTimeout(() => { const hh = $('.cb-hero'); if (hh) hh.classList.add('up'); }, 1300);
  }
  $('#ok').onclick = () => {
    clearInterval(uniTimer); o.classList.add('hidden');
    if (after) after();
    if (overlayQueue.length) overlay(...overlayQueue.shift());
  };
}

/* ---------- reset: archive this run, start the next ---------- */
function confirmReset() {
  const days = allDays();
  const n = meta.run?.number ?? 1;
  const o = $('#overlay');
  o.innerHTML = `<div class="card box"><h2>START OVER?</h2>
    <p>RUN ${n} ENDS TODAY AND GOES INTO YOUR HISTORY. NOTHING IS DELETED.</p>
    <p>RUN ${n + 1} STARTS NOW: LEVEL 1, NO GEAR, CAP BACK TO ${baseCfg.startCap}, SAVINGS AT $0.</p>
    <button class="warn" id="yes">START OVER</button><button id="no">KEEP GOING</button></div>`;
  o.classList.remove('hidden');
  let armed = false, t;
  $('#no').onclick = () => { clearTimeout(t); o.classList.add('hidden'); };
  $('#yes').onclick = () => {
    if (!armed) { armed = true; $('#yes').textContent = 'TAP AGAIN TO CONFIRM'; t = setTimeout(() => { armed = false; const y = $('#yes'); if (y) y.textContent = 'START OVER'; }, 4000); return; }
    clearTimeout(t);
    resetRun(days);
  };
}
function resetRun(days) {
  const s = snapshot(days, cfg, today), sv = savings(days, cfg, today);
  const vals = Object.values(days);
  const num = meta.run?.number ?? 1;
  const entry = { run: num, start: cfg.startDate, end: today, level: s.level, xp: s.xp, dollars: Math.round(sv.total.dollars), calories: Math.round(sv.total.calories), daysLogged: vals.filter(isLogged).length, dryDays: vals.filter(d => isLogged(d) && d.drinks === 0).length };
  meta = { run: { start: today, number: num + 1 }, history: [...(meta.history || []), entry] };
  metaDirty = true;
  cfg = applyRun(baseCfg, {}, meta).cfg;
  view = today;
  persist();
  render();
  scheduleSave();
  overlay(`RUN ${num + 1} BEGINS`, 'FRESH START. SAME HERO. THE LAST RUN STAYS ON THE RECORD.');
}

/* ---------- render ---------- */
const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const label = s => { const [y, m, d] = s.split('-').map(Number); return `${DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${MON[m - 1]} ${d}`; };
const usd = n => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString()}`;
const kcal = n => `${n < 0 ? '-' : ''}${Math.abs(Math.round(n)).toLocaleString()}`;
const short = s => { const [, m, d] = s.split('-').map(Number); return `${MON[m - 1]} ${d}`; };
const LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function hint(s, days) {
  const y = addDays(today, -1);
  if (view !== today) return 'EDITING A PAST DAY. XP COUNTS.';
  if (!isLogged(days[today]) && comebackDays({ ...days, [today]: { ...(days[today] || {}), drinks: 0 } }, cfg, today).has(today)) return `WELCOME BACK. LOG TODAY FOR +${COMEBACK_XP} XP AND DOUBLE COINS.`;
  if (!isLogged(days[y]) && y >= cfg.startDate) return 'YESTERDAY IS STILL OPEN. TAP ◀ TO ADD IT.';
  if (!isLogged(days[today])) return 'LOG TODAY\'S DRINKS FOR +10 XP.';
  if (!isActive(days[today], cfg) && s.active < s.target) return 'MOVE 30 MIN FOR +30 XP.';
  return 'DAY BANKED. NICE.';
}

function render() {
  if (!token) return renderSetup();
  if (onboardOpen || (cfgFresh && baseCfg.onboarded !== true)) return renderOnboard();
  if (shopOpen) return renderShop();
  const days = allDays();
  const s = snapshot(days, cfg, today);
  const d = days[view] || {};
  const viewWs = weekStart(view);
  const viewCap = capFor(viewWs, days, cfg, today);
  const ceiling = ceilingFor(viewCap);
  const pct = Math.max(0, Math.min(100, (s.drinksLeft / s.cap) * 100));
  const over = s.drinksLeft < 0;
  const hpCls = over ? 'over low' : pct > 50 ? '' : pct > 25 ? 'mid' : 'low';
  const logged = isLogged(d);
  const stravaOn = (d.stravaMinutes || 0) >= cfg.workoutMinMinutes;
  const active = isActive(d, cfg);
  const canBack = view > addDays(today, -30) && (!meta.run?.start || view > meta.run.start);
  const sv = savings(days, cfg, today, view);
  const price = cfg.pricePerDrink ?? 5, cal = cfg.caloriesPerDrink ?? 200, per = perDay(cfg);
  const gap = logged ? per - d.drinks : 0;
  // 4 week routine strip: minutes moved per day, active days per week, and which weekday you keep showing up on
  const mv = x => !x ? 0 : Math.max(x.stravaMinutes || 0, x.manualWorkout ? cfg.workoutMinMinutes : 0);
  const stripWeeks = [3, 2, 1, 0].map(i => {
    const ws0 = addDays(weekStart(today), -7 * i);
    const cells = Array.from({ length: 7 }, (_, k) => {
      const date = addDays(ws0, k), m = mv(days[date]);
      return { date, m, future: date > today, act: isActive(days[date], cfg), lvl: date > today ? 0 : m <= 0 ? 0 : m < cfg.workoutMinMinutes ? 1 : m < 60 ? 2 : m < 90 ? 3 : 4 };
    });
    return { cells, n: cells.filter(c => c.act).length, mins: cells.reduce((a, c) => a + (c.future ? 0 : c.m), 0) };
  });
  const minToday = mv(days[today]), minWeek = stripWeeks[3].mins;
  const minAll = Object.keys(days).reduce((a, dt) => a + (dt <= today ? mv(days[dt]) : 0), 0);
  const fmt = n => n.toLocaleString('en-US');
  const stripCols = Array.from({ length: 7 }, (_, k) => stripWeeks.filter(w => w.cells[k].act).length);
  const topCount = Math.max(...stripCols), topDay = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][stripCols.indexOf(topCount)];
  const stripNote = topCount >= 2 ? `YOUR ANCHOR DAY: ${topDay}, ${topCount} OF THE LAST 4. BRIGHTER MEANS MORE MINUTES. TAP A DAY TO OPEN IT.` : 'A PATTERN SHOWS UP AFTER A FEW WEEKS. BRIGHTER MEANS MORE MINUTES. TAP A DAY TO OPEN IT.';
  const stats = [['weeks', 'WEEKS, NO 2', 'BLANKS IN A ROW'], ['active', 'ACTIVE DAYS', 'IN A ROW'], ['dry', 'DRY DAYS', 'IN A ROW'], ['quest', 'WEEKS', 'QUEST CLEAR']];
  // The campfire burns while you keep logging. Two blank days in a row and it goes out, until you come back.
  const lit = isLogged(days[today]) || isLogged(days[addDays(today, -1)]) || addDays(today, -1) < cfg.startDate;

  app.innerHTML = `
    <section class="box top">
      <div class="title">
        <h1>FITQUEST</h1>
        <div class="lv"><span>${(cfg.name || 'PLAYER').toUpperCase()}${meta.run?.number > 1 ? ` · RUN ${meta.run.number}` : ''}</span><span>LV ${s.level}</span></div>
        <div class="xp"><i style="width:${(s.into / s.size) * 100}%"></i></div>
      </div>
      <div class="camp">
        <div class="hero ${s.level >= 10 ? 'glow' : ''}">${heroSvg(s.level, 84)}${mugOn() && (days[today]?.drinks ?? 0) > 4 ? `<div class="dizzy">${spr(SPR.star, 12)}${spr(SPR.star, 12)}</div>` : ''}</div>
        <div class="fire ${lit ? 'lit' : ''}">${lit ? `<i>${fireSvg('lit')}</i><i>${fireSvg('lit2')}</i>` : fireSvg('out')}</div>
        <div class="pet">${petSvg()}</div>
      </div>
      <p class="body">${esc(bodyLine(days, cfg, today)).toUpperCase()}</p>
      <div class="shoprow">
        <span class="badges">${s.streaks.dry >= 3 || s.streaks.weeks >= 2 || s.streaks.active >= 3 ? spr(SPR.flame, 16) : ''}${s.active >= s.target ? spr(SPR.trophy, 16) : ''}</span>
        <span class="coins">${spr(SPR.coin, 14)}${coins()}</span>
        <button id="shop">SHOP</button>
      </div>
    </section>
    <p class="hint ${syncing || (view === today && !isLogged(days[today])) ? 'blink' : ''} ${syncing ? 'scan' : ''}">${syncing ? 'SCANNING STRAVA FOR WORKOUTS...' : hint(s, days)}</p>

    <nav class="nav">
      <button id="back" ${canBack ? '' : 'disabled'} aria-label="Previous day">◀</button>
      <div class="date">${label(view)}<small>${view === today ? 'TODAY' : `<a id="jt" style="color:var(--blue)">BACK TO TODAY</a>`}</small></div>
      <button id="fwd" ${view < today ? '' : 'disabled'} aria-label="Next day">▶</button>
    </nav>

    <section class="box">
      <h2>DRINK BUDGET <span>WEEK CAP ${s.cap}</span></h2>
      <div class="hp ${hpCls}"><i style="width:${over ? 0 : pct}%"></i></div>
      <div class="hp-label"><span>${over ? `OVER BY ${-s.drinksLeft}` : `${s.drinksLeft} LEFT`}</span><span>${s.drinks} USED</span></div>
      <div class="counter">
        <button id="minus" aria-label="One fewer">-</button>
        <div class="n ${logged && d.drinks > 4 ? 'bad' : ''}">${logged ? d.drinks : '--'}<small>TODAY MAX ${ceiling}</small></div>
        <button id="plus" aria-label="One more">+</button>
      </div>
      <button class="big ${logged && d.drinks === 0 ? 'go' : ''}" id="zero">${logged && d.drinks === 0 ? 'DRY DAY LOGGED ✓ TAP TO UNDO' : `DRY DAY +${usd(per * price)}`}</button>
      <p class="note">${!logged ? 'NOT LOGGED YET. BLANK DAYS EARN NO SAVINGS.' : view < cfg.startDate ? 'BEFORE YOUR START DATE. LOGGED, BUT NOT COUNTED IN SAVINGS.' : `SPENT ${usd(d.drinks * price)}. ${gap > 0 ? `${usd(gap * price)} UNDER BASELINE` : gap < 0 ? `${usd(-gap * price)} OVER BASELINE` : 'RIGHT ON BASELINE'}`}</p>
      <a class="sosbtn" href="sos/">CRAVING? OPEN SOS</a>
    </section>

    <section class="box">
      <h2>STREAKS</h2>
      <div class="streaks">
        ${stats.map(([k, a, b]) => `<div>${spr(s.streaks[k] > 0 ? SPR.flame : SPR.heart, 28)}<b>${s.streaks[k]}</b><small>${a}<br>${b}</small></div>`).join('')}
      </div>
      <p class="note">ONE BLANK DAY IS FINE. TWO IN A ROW RESTARTS THE WEEK COUNT. STREAKS NEVER TAKE XP.</p>
    </section>

    <section class="box">
      <h2>QUEST: MOVE 30+ MIN <span>${s.active}/${s.target}</span></h2>
      <div class="pips">
        ${s.pips.map((p, i) => `<button class="pip ${p.future ? 'future' : ''} ${p.date === today ? 'today' : ''} ${p.date === view ? 'sel' : ''} ${p.active ? 'hit' : ''}" data-d="${p.date}" ${p.future ? 'disabled' : ''}>
          ${p.active ? spr(SPR.star) : `<div class="dot ${p.logged ? 'on' : ''}"></div>`}<small>${LETTER[i]}</small></button>`).join('')}
      </div>
      <button class="big ${active && !stravaOn ? 'go' : ''}" id="moved" ${stravaOn ? 'disabled' : ''}>${stravaOn ? 'STRAVA LOGGED IT ✓' : active ? 'MOVED ✓ (TAP TO UNDO)' : 'I MOVED 30+ MIN +30 XP'}</button>
      <p class="note">${d.stravaMinutes ? `STRAVA: ${d.stravaMinutes} MIN${d.activities?.length ? ' / ' + d.activities.join(' + ').toUpperCase() : ''}` : 'STRAVA CATCHES RIDES, RUNS AND ZWIFT. TAP FOR EVERYTHING ELSE.'}${syncAgo()}</p>
    </section>

    <section class="box">
      <h2>ROUTINE <span>LAST 4 WEEKS</span></h2>
      <div class="strip">
        ${LETTER.map(l => `<small>${l}</small>`).join('')}<small></small>
        ${stripWeeks.map(w => w.cells.map(c => `<button class="sq l${c.lvl} ${c.date === view ? 'sel' : ''} ${c.date === today ? 'today' : ''}" data-d="${c.date}" ${c.future ? 'disabled' : ''} aria-label="${c.date}"></button>`).join('') + `<div class="wk ${w.n >= cfg.workoutTarget ? 'hit' : ''}"><b>${w.n}/${cfg.workoutTarget}</b><i>${w.mins} MIN</i></div>`).join('')}
        ${stripCols.map(n => `<small class="cnt">${n}</small>`).join('')}<small></small>
      </div>
      <div class="mins">
        <div><b class="${minToday >= cfg.workoutMinMinutes ? 'hit' : ''}">${minToday}<i>/${cfg.workoutMinMinutes}</i></b><small>TODAY</small></div>
        <div><b>${fmt(minWeek)}</b><small>THIS WEEK</small></div>
        <div><b>${fmt(minAll)}</b><small>ALL TIME</small></div>
      </div>
      <p class="note">${stripNote} ONLY THE FIRST ${cfg.workoutMinMinutes} MIN PAY XP. THE REST JUST COUNTS.</p>
    </section>

    <section class="box">
      <h2>SPENT <span>SINCE ${label(cfg.startDate)}</span></h2>
      <div class="saved">
        <small class="col">${view === today ? 'TODAY' : label(view)}</small><small class="col">THIS WEEK</small><small class="col">SINCE START</small>
        ${['day', 'week', 'total'].map(k => { const g = sv[k].dollars, none = k === 'day' && !(logged && view >= cfg.startDate); return `<b class="${g < 0 ? 'neg' : ''}">${usd(sv.spent[k].dollars)}<i class="${none ? '' : g > 0 ? 'up' : g < 0 ? 'dn' : ''}">${none ? 'NOT LOGGED' : g > 0 ? `${usd(g)} UNDER` : g < 0 ? `${usd(-g)} OVER` : 'ON BASELINE'}</i></b>`; }).join('')}
        ${['day', 'week', 'total'].map(k => { const g = sv[k].calories, none = k === 'day' && !(logged && view >= cfg.startDate); return `<b class="cal ${g < 0 ? 'neg' : ''}">${kcal(sv.spent[k].calories)}<i class="${none ? '' : g > 0 ? 'up' : g < 0 ? 'dn' : ''}">${none ? 'NOT LOGGED' : g > 0 ? `${kcal(g)} CAL UNDER` : g < 0 ? `${kcal(-g)} CAL OVER` : 'ON BASELINE'}</i></b>`; }).join('')}
      </div>
      <p class="note">DRINKS COST $${price} AND ${cal} CAL. BASELINE IS ${per} A DAY (${usd(per * price)}), FROM ${cfg.baselineWeekly ?? 28} A WEEK. UNDER MEANS YOU BEAT IT. ONLY LOGGED DAYS COUNT.</p>
    </section>

    <section class="box">
      <h2>ENERGY <span>BURNED VS DRANK</span></h2>
      <div class="saved">
        <small class="col">${view === today ? 'TODAY' : label(view)}</small><small class="col">THIS WEEK</small><small class="col">SINCE START</small>
        ${['day', 'week', 'total'].map(k => `<b class="${sv.burned[k] > 0 ? '' : 'dim'}">${kcal(sv.burned[k])}<i>${sv.burned[k] > 0 ? 'CAL BURNED' : k === 'day' ? 'NO WORKOUT DATA' : 'CAL BURNED'}</i></b>`).join('')}
        ${['day', 'week', 'total'].map(k => `<b class="cal">${kcal(sv.spent[k].calories)}<i>${k === 'day' && !(logged && view >= cfg.startDate) ? 'NOT LOGGED' : 'CAL DRANK'}</i></b>`).join('')}
        ${['day', 'week', 'total'].map(k => { const n = sv.burned[k] / cal; return `<b class="beer ${n > 0 ? '' : 'dim'}"><span>${spr(SPR.mug, 14)}${n.toFixed(1)}</span><i>BEERS BURNED</i><em><u style="width:${Math.round((n % 1) * 100)}%"></u></em></b>`; }).join('')}
        ${['day', 'week', 'total'].map(k => { const none = k === 'day' && !(logged && view >= cfg.startDate); const n = sv.burnedL[k] / cal - sv.spent[k].drinks; return `<b class="${none ? 'dim' : n > 0.05 ? 'up' : n < -0.05 ? 'dn' : ''}">${none ? '-' : `${n > 0.05 ? '+' : ''}${Math.abs(n) < 0.05 ? '0.0' : n.toFixed(1)}`}<i>${none ? 'LOG TO SEE NET' : n > 0.05 ? 'BEERS AHEAD' : n < -0.05 ? 'BEERS BEHIND' : 'EVEN'}</i></b>`; }).join('')}
      </div>
      <p class="note">CALORIES BURNED COME FROM STRAVA. ONE BEER IS ${cal} CAL. NET IS BEERS BURNED MINUS BEERS DRANK, ON DAYS YOU LOGGED. THIS IS A SCOREBOARD ONLY. IT NEVER CHANGES YOUR CAP, XP OR STREAKS.</p>
    </section>

    ${meta.history?.length ? `<section class="box">
      <h2>PAST RUNS</h2>
      ${meta.history.map(h => `<p class="run"><b>RUN ${h.run}</b> ${short(h.start)} - ${short(h.end)}<br>LV ${h.level} · ${usd(h.dollars)} SAVED · ${kcal(h.calories)} CAL · ${h.dryDays} DRY DAYS</p>`).join('')}
    </section>` : ''}
    <footer>
      <span id="status" class="status ${status.cls}">${status.text}</span>
      <span class="btns"><button id="mute">${muted ? 'SOUND OFF' : 'SOUND ON'}</button><button id="out">SIGN OUT</button></span>
    </footer>
    <footer class="sub">
      <div class="row"><button id="settings">SETTINGS</button><button id="syncnow">SYNC NOW</button></div>
      <div class="row"><span>SPOTTED A BUG OR AN IDEA?</span><button id="note">NOTE / BUG</button></div>
      <div class="row"><span>MUG MONSTER ON 5TH DRINK</span><button id="mug">${mugOn() ? 'ON' : 'OFF'}</button></div>
      <div class="row"><span>NEED A FRESH START?</span><button id="reset">RESET RUN</button></div>
    </footer>`;

  document.querySelectorAll('.sq').forEach(b => b.onclick = () => { view = b.dataset.d; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  $('#back').onclick = () => { view = addDays(view, -1); render(); };
  $('#fwd').onclick = () => { view = addDays(view, 1); render(); };
  const jt = $('#jt'); if (jt) jt.onclick = () => { view = today; render(); };
  $('#plus').onclick = () => edit(view, { drinks: (logged ? d.drinks : 0) + 1 });
  $('#minus').onclick = () => { if (logged) edit(view, { drinks: d.drinks > 1 ? d.drinks - 1 : null }); };
  $('#zero').onclick = () => edit(view, { drinks: logged && d.drinks === 0 ? null : 0 });
  $('#moved').onclick = () => edit(view, { manualWorkout: !d.manualWorkout });
  document.querySelectorAll('.pip').forEach(b => (b.onclick = () => { view = b.dataset.d; render(); }));
  $('#mute').onclick = () => { muted = !muted; store.set(LS.mute, muted); render(); blip(SFX.tap); };
  $('#reset').onclick = confirmReset;
  $('#shop').onclick = () => { shopOpen = true; armed = null; render(); window.scrollTo({ top: 0 }); blip(SFX.tap); };
  $('#mug').onclick = async () => {
    baseCfg = { ...baseCfg, mugMonster: !mugOn() }; persist(); render(); blip(SFX.tap);
    try { baseCfg = await saveConfig({ mugMonster: baseCfg.mugMonster }); persist(); setStatus('SAVED', 'ok'); }
    catch (e) { setStatus(e.auth ? 'TOKEN REJECTED' : 'COULD NOT SAVE SETTING', 'bad'); }
  };
  $('#syncnow').onclick = () => syncStrava(true);
  $('#note').onclick = () => notes();
  $('#settings').onclick = () => { onboardOpen = true; obError = ''; render(); };
  $('#out').onclick = () => { if (confirm('Remove the token from this device?')) { store.del(LS.token); token = null; render(); } };
}

/* ---------- wardrobe shop ---------- */
const SLOTS = {
  hero: [['hat', 'HATS', 'LEVEL GEAR'], ['hair', 'HAIR', 'CLASSIC'], ['outfit', 'OUTFITS', 'LEVEL GEAR'], ['cape', 'CAPES', 'LEVEL GEAR'], ['palette', 'COLORS', 'CLASSIC']],
  pet: [['pet', 'PETS', 'NO PET'], ['petwear', 'PET CLOTHES', 'NONE'], ['toy', 'TOYS', 'NONE'], ['bed', 'BEDS', 'NONE']],
};
function renderShop() {
  const lv = snapshot(allDays(), cfg, today).level;
  const eq = heroEq(), egg = eggNow(), have = coins(), wk = weeklyItem(today);
  const isHero = shopTab === 'hero';
  const card = (it, extra = '') => {
    const own = owns(it.id), on = eq[it.slot] === it.id;
    const rows = previewRows(it, lv, eq, eq.pet, egg);
    const pal = it.slot === 'palette' ? paletteFor(it.id) : ['hat', 'hair', 'outfit', 'cape'].includes(it.slot) ? paletteFor(eq.palette) : PAL;
    let btn;
    if (on) btn = `<button class="go" data-off="${it.slot}">WEARING</button>`;
    else if (own) btn = `<button data-wear="${it.id}">${it.slot === 'pet' ? 'PICK' : it.slot === 'palette' ? 'USE' : 'WEAR'}</button>`;
    else if (it.id === 'dragon') btn = `<button disabled>EARN IT</button>`;
    else if (it.id === 'scarf') btn = `<button disabled>HATCH IT</button>`;
    else if (armed === it.id) btn = `<button class="warn" data-buy="${it.id}">TAP TO BUY</button>`;
    else btn = `<button data-buy="${it.id}" ${have >= it.price ? '' : 'disabled'}>${spr(SPR.coin, 10)}${it.price}</button>`;
    return `<div class="item ${on ? 'on' : ''}"><div class="prev">${svgOf(rows, 56, pal)}</div><b>${it.name}</b>${extra}${btn}</div>`;
  };
  const none = (slot, label) => {
    const on = !eq[slot];
    const rows = ['hat', 'hair', 'outfit', 'cape', 'palette'].includes(slot) ? heroRows(lv, { ...eq, [slot]: null }) : petRows(slot === 'pet' ? null : eq.pet, { ...eq, [slot]: null }, egg);
    return `<div class="item ${on ? 'on' : ''}"><div class="prev">${svgOf(rows, 56, slot === 'palette' ? PAL : paletteFor(eq.palette))}</div><b>${label}</b>${on ? `<button class="go" disabled>WEARING</button>` : `<button data-off="${slot}">${slot === 'pet' ? 'PICK' : 'WEAR'}</button>`}</div>`;
  };
  const eggNote = egg.stage === 'none' ? `<small>CLEAR A QUEST WEEK (${cfg.workoutTarget} ACTIVE DAYS) AND AN EGG SHOWS UP.</small>`
    : egg.stage === 'hatched' ? '<small>HATCHED.</small>'
    : `<small>EGG WARMING: ${egg.warmth}/${EGG.hatch} LOGS. EVERY LOGGED DAY COUNTS.</small>`;
  const slotItems = slot => [...ITEMS.filter(i => i.slot === slot), ...(isHero ? ALL_WEEKLY().filter(i => i.slot === slot && owns(i.id)) : [])];
  app.innerHTML = `
    <section class="box top">
      <div class="title"><h1>WARDROBE</h1><div class="lv"><span>${spr(SPR.coin, 12)} ${have} COINS</span><span>LV ${lv}</span></div></div>
      <div class="camp">
        <div class="hero">${heroSvg(lv, 84)}</div>
        <div class="fire lit"><i>${fireSvg('lit')}</i><i>${fireSvg('lit2')}</i></div>
        <div class="pet">${petSvg()}</div>
      </div>
      <div class="tabs"><button id="t-hero" class="${isHero ? 'go' : ''}">HERO</button><button id="t-pet" class="${isHero ? '' : 'go'}">PET</button><button id="done">DONE</button></div>
      <p class="note">COINS: +5 ANY LOG, +10 DRY, +10 ACTIVE, DOUBLE ON A COMEBACK DAY. WHAT YOU BUY IS YOURS FOR GOOD.</p>
    </section>
    ${isHero ? `<section class="box weekly">
      <h2>THIS WEEK <span>${wk.month}</span></h2>
      <div class="shopgrid">${card(wk, owns(wk.id) ? '' : '<small>LEAVES SAT NIGHT</small>')}</div>
    </section>` : ''}
    ${SLOTS[shopTab].map(([slot, title, base]) => `<section class="box">
      <h2>${title}</h2>
      <div class="shopgrid">${none(slot, base)}${slotItems(slot).filter(i => !(i.weekly && i.id === wk.id && !owns(i.id))).map(i => card(i, i.id === 'dragon' ? eggNote : '')).join('')}</div>
      ${slot === 'hat' && lv < 10 ? '<p class="note">THE GOLD CROWN AT LEVEL 10 CAN\'T BE BOUGHT.</p>' : ''}
    </section>`).join('')}
    <footer><span id="status" class="status ${status.cls}">${status.text}</span><span class="btns"><button id="done2">DONE</button></span></footer>`;
  const close = () => { shopOpen = false; armed = null; render(); window.scrollTo({ top: 0 }); };
  $('#done').onclick = close; $('#done2').onclick = close;
  $('#t-hero').onclick = () => { shopTab = 'hero'; armed = null; render(); };
  $('#t-pet').onclick = () => { shopTab = 'pet'; armed = null; render(); };
  document.querySelectorAll('[data-wear]').forEach(b => b.onclick = () => { const it = itemById(b.dataset.wear); shop.equipped = { ...shop.equipped, [it.slot]: it.id }; shopChanged(); blip(SFX.tap); render(); });
  document.querySelectorAll('[data-off]').forEach(b => b.onclick = () => { shop.equipped = { ...shop.equipped, [b.dataset.off]: null }; shopChanged(); blip(SFX.down); render(); });
  document.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
    const it = itemById(b.dataset.buy);
    if (!it || owns(it.id) || coins() < it.price) return;
    if (it.weekly && it.id !== weeklyItem(today).id) return;
    // Two taps to spend coins, like the reset button.
    if (armed !== it.id) { armed = it.id; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; if (shopOpen) render(); }, 4000); render(); blip(SFX.tap); return; }
    armed = null; clearTimeout(armTimer);
    shop.purchases = [...shop.purchases, { id: it.id, price: it.price, date: today }];
    shop.equipped = { ...shop.equipped, [it.slot]: it.id };
    shopChanged();
    blip(SFX.win, 0.1); flames(14); render(); toast(`${it.name} IS YOURS`, 1600);
  });
}
const ALL_WEEKLY = () => [...new Set(shop.purchases.map(p => p.id))].map(itemById).filter(i => i?.weekly);

function renderSetup() {
  app.innerHTML = `
    <section class="box top"><div class="herowrap"><div class="hero">${heroSvg(1)}</div></div><div class="title"><h1>FITQUEST</h1><div class="lv"><span>PRESS START</span></div></div></section>
    <section class="box setup">
      <h2>CONNECT SAVE FILE</h2>
      <p>Paste your GitHub token. It stays in this browser only.</p>
      <ol>
        <li>GitHub → Settings → Developer settings → Fine-grained tokens</li>
        <li>Repository access: only ${REPO}</li>
        <li>Permissions: Contents, read and write. Actions, read and write (for SYNC NOW)</li>
      </ol>
      ${setupError ? `<p class="err">${setupError}</p>` : ''}
      <input id="tok" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_...">
      <button class="big go" id="connect">START</button>
    </section>`;
  $('#connect').onclick = async () => {
    const v = $('#tok').value.trim();
    if (!v) return;
    token = v;
    $('#connect').textContent = 'LOADING...';
    try { await pull(); store.set(LS.token, token); setupError = ''; today = todayIn(cfg.timezone); view = today; setStatus('SAVED', 'ok'); render(); blip(SFX.win, 0.1); }
    catch (e) { token = null; setupError = e.auth ? 'TOKEN REJECTED. CHECK THE REPO AND PERMISSION.' : 'COULD NOT REACH THE REPO. CHECK THE NAME.'; renderSetup(); }
  };
}


/* ---------- new player setup ---------- */
const nextSunday = t => { const n = dow(t); return n === 0 ? t : addDays(t, 7 - n); };
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function saveConfig(next) {
  for (let i = 0; i < 4; i++) {
    const remote = await getFile('config.json');
    const merged = { ...(remote.json || {}), ...next };
    const r = await gh('config.json', { method: 'PUT', body: JSON.stringify({ message: 'setup', content: enc(merged), ...(remote.sha ? { sha: remote.sha } : {}) }) });
    if (r.ok) return merged;
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { auth: true });
    if (r.status !== 409 && r.status !== 422) throw new Error(`PUT config ${r.status}`);
  }
  throw new Error('conflict');
}
function renderOnboard() {
  const c = baseCfg, first = c.onboarded !== true;
  const tz0 = c.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  let zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
  if (!zones.includes(tz0)) zones = [tz0, ...zones];
  const start0 = first ? nextSunday(todayIn(tz0)) : c.startDate;
  app.innerHTML = `
    <section class="box top"><div class="herowrap"><div class="hero">${heroSvg(1)}</div></div><div class="title"><h1>FITQUEST</h1><div class="lv"><span>${first ? 'NEW PLAYER' : 'SETTINGS'}</span></div></div></section>
    <section class="box setup">
      <h2>${first ? 'SET UP YOUR GAME' : 'YOUR SETTINGS'}</h2>
      <p>${first ? 'Five answers and you are in. Your drinking goal and savings are built from these.' : 'Changing the baseline or start date changes which days count and what they saved.'}</p>
      <label for="ob-name">NAME</label>
      <input id="ob-name" maxlength="12" value="${esc(c.name === 'PLAYER' && first ? '' : c.name)}" placeholder="PLAYER" autocomplete="off">
      <label for="ob-base">DRINKS IN A TYPICAL WEEK</label>
      <input id="ob-base" type="number" inputmode="numeric" min="1" max="200" value="${esc(c.baselineWeekly)}">
      <label for="ob-price">COST OF ONE DRINK ($)</label>
      <input id="ob-price" type="number" inputmode="decimal" min="0" step="0.5" value="${esc(c.pricePerDrink ?? 5)}">
      <label for="ob-cal">CALORIES IN ONE DRINK</label>
      <input id="ob-cal" type="number" inputmode="numeric" min="0" value="${esc(c.caloriesPerDrink ?? 200)}">
      <label for="ob-target">ACTIVE DAYS A WEEK GOAL</label>
      <input id="ob-target" type="number" inputmode="numeric" min="1" max="7" value="${esc(c.workoutTarget ?? 4)}">
      <label for="ob-tz">TIME ZONE</label>
      <select id="ob-tz">${zones.map(z => `<option${z === tz0 ? ' selected' : ''}>${esc(z)}</option>`).join('')}</select>
      <label for="ob-start">START DATE (A SUNDAY IS CLEANEST)</label>
      <input id="ob-start" type="date" value="${esc(start0)}">
      <p class="note" id="ob-prev"></p>
      <p class="err" id="ob-err">${esc(obError)}</p>
      <button class="big go" id="ob-save">${first ? 'START' : 'SAVE'}</button>
      ${first ? '' : '<button class="big" id="ob-cancel">CANCEL</button>'}
    </section>`;
  const val = id => $('#' + id).value.trim();
  const read = () => ({ base: Math.round(Number(val('ob-base'))), price: Number(val('ob-price')), cal: Math.round(Number(val('ob-cal'))), target: Math.round(Number(val('ob-target'))), start: val('ob-start'), tz: val('ob-tz') });
  const preview = () => {
    const v = read();
    if (!(v.base >= 1) || !(v.price >= 0)) { $('#ob-prev').textContent = ''; return; }
    const per = Math.ceil(v.base / 7), k = deriveCaps(v.base);
    $('#ob-prev').textContent = `${v.base} A WEEK IS ${per} A DAY. A DRY DAY SAVES $${+(per * v.price).toFixed(2)}. WEEKLY CAP STARTS AT ${k.startCap} AND DROPS 1 A WEEK TO ${k.floorCap}.`;
  };
  document.querySelectorAll('.setup input, .setup select').forEach(el => el.addEventListener('input', preview));
  preview();
  const cancel = $('#ob-cancel'); if (cancel) cancel.onclick = () => { onboardOpen = false; render(); };
  $('#ob-save').onclick = async () => {
    const v = read();
    const bad = !(v.base >= 1 && v.base <= 200) ? 'DRINKS A WEEK: ENTER 1 TO 200.'
      : !(v.price >= 0) ? 'COST: ENTER A NUMBER.'
      : !(v.cal >= 0) ? 'CALORIES: ENTER A NUMBER.'
      : !(v.target >= 1 && v.target <= 7) ? 'ACTIVE DAYS: ENTER 1 TO 7.'
      : !/^\d{4}-\d{2}-\d{2}$/.test(v.start) ? 'PICK A START DATE.' : '';
    if (bad) { obError = bad; $('#ob-err').textContent = bad; return; }
    $('#ob-save').textContent = 'SAVING...';
    try {
      const merged = await saveConfig({ name: val('ob-name').toUpperCase() || 'PLAYER', timezone: v.tz, startDate: v.start, baselineWeekly: v.base, pricePerDrink: v.price, caloriesPerDrink: v.cal, workoutTarget: v.target, ...deriveCaps(v.base), onboarded: true });
      baseCfg = merged; cfg = applyRun(baseCfg, {}, meta).cfg; today = todayIn(cfg.timezone); view = today;
      onboardOpen = false; obError = ''; persist(); render(); blip(SFX.win, 0.1);
    } catch (e) { obError = e.auth ? 'TOKEN REJECTED. COULD NOT SAVE.' : 'COULD NOT SAVE. TRY AGAIN.'; renderOnboard(); }
  };
}


/* ---------- strava sync ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SYNC_FLOWS = ['.github/workflows/sync.yml', '.github/workflows/tick.yml'];
async function syncRuns() {
  const r = await ghx(ACTIONS + 'runs?per_page=20');
  if (r.status === 403 || r.status === 404) return { blocked: true };
  if (!r.ok) throw new Error(`runs ${r.status}`);
  const runs = ((await r.json()).workflow_runs || []).filter(x => SYNC_FLOWS.includes(x.path));
  const running = runs.some(x => x.status !== 'completed');
  const done = runs.find(x => x.status === 'completed' && x.conclusion === 'success');
  return { running, last: done ? Date.parse(done.updated_at) : null };
}
function syncAgo() {
  if (!syncedAt) return '';
  const m = Math.max(0, Math.round((Date.now() - syncedAt) / 60000));
  return ` LAST SYNC ${m < 1 ? 'JUST NOW' : m < 60 ? `${m} MIN AGO` : `${Math.round(m / 60)} H AGO`}.`;
}
async function syncStrava(manual = false) {
  if (!token || syncing || onboardOpen || (cfgFresh && baseCfg.onboarded !== true)) return;
  try {
    let info = await syncRuns();
    if (info.blocked) { syncBlocked = true; setStatus('ADD ACTIONS PERMISSION TO SYNC', 'bad'); return; }
    syncBlocked = false; syncedAt = info.last;
    if (!manual && !info.running && info.last && Date.now() - info.last < 5 * 60000) { render(); return; }
    syncing = true; const prev = before(), e0 = eggNow(), t0 = Date.now(); render();
    if (!info.running) {
      const r = await ghx(ACTIONS + 'workflows/sync.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
      if (!r.ok) throw Object.assign(new Error('dispatch'), { blocked: r.status === 403 || r.status === 404 });
    }
    let finished = false;
    for (let i = 0; i < 24 && !finished; i++) {
      await sleep(POLL_MS);
      info = await syncRuns();
      finished = !info.running && info.last && info.last >= t0 - 3000;
    }
    if (!finished) throw new Error('timeout');
    syncedAt = info.last;
    if (dirty.size) await push();
    await pull();
    syncing = false;
    const next = before();
    render();
    if (next.xp > prev.xp || next.level > prev.level) celebrate(prev, next, { strava: true }, undefined, today);
    eggNews(e0, eggNow());
  } catch (e) {
    syncing = false; render();
    if (e.blocked) { syncBlocked = true; setStatus('ADD ACTIONS PERMISSION TO SYNC', 'bad'); }
    else if (e.message === 'timeout') setStatus('SYNC IS SLOW. TRY AGAIN', 'bad');
    else setStatus('SYNC FAILED. TRY AGAIN', 'bad');
  }
}
const POLL_MS = Number(store.get('fq.pollms', 4000));

/* ---------- boot ---------- */
async function refresh() {
  if (!token) return;
  try { if (dirty.size) await push(); if (shopDirty) await saveShop(); const e0 = eggNow(); await pull(); render(); eggNews(e0, eggNow()); setStatus(dirty.size ? 'OFFLINE. KEPT ON PHONE' : 'SAVED', dirty.size ? 'bad' : 'ok'); syncStrava(); }
  catch (e) { setStatus(e.auth ? 'TOKEN REJECTED' : 'OFFLINE. SHOWING LAST SAVE', 'bad'); }
}
// Tester notes. The daily notes ping links to #notes, which opens the box straight away.
const notes = () => openNotes({ token, tz: () => cfg.timezone, page: 'main', context: `viewing ${view}${shopOpen ? ', shop open' : ''}` });
const notesFromLink = () => { if (location.hash === '#notes' && token) { history.replaceState(null, '', location.pathname + location.search); notes(); } };
render();
refresh();
notesFromLink();
flushNotes(token);
window.addEventListener('hashchange', notesFromLink);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { const t = todayIn(cfg.timezone); if (t !== today) { today = t; view = t; } refresh(); } });
window.addEventListener('online', () => { refresh(); flushNotes(token); });
