// Craving SOS: its own home-screen button, same save file as FitQuest.
// No XP, no coins, nothing to win or lose. It records each craving in data/cravings.json
// and the Saturday email counts them.
//
// Where the tools come from:
//  Urge surfing: Marlatt and Gordon, Relapse Prevention (1985); Bowen and Marlatt 2009,
//    Psychology of Addictive Behaviors (urge surfing); Bowen et al. 2014, JAMA Psychiatry (MBRP).
//  Move for 5: Taylor, Ussher and Faulkner 2007, Addiction (systematic review: short bouts of exercise
//    cut cigarette cravings). Alcohol: Ussher et al. 2004, Addiction (one small study, 10 minutes of
//    moderate exercise lowered urges to drink). Later alcohol studies are mixed, so the copy says so.
//  Box breathing: slow paced breathing calms the stress response; Balban et al. 2023, Cell Reports
//    Medicine (5 minutes a day of breathwork, box breathing included, lowered anxiety and improved mood).
import { todayIn, weekStart, snapshot, applyRun, eggState } from '../core.mjs';
import { openNotes, flushNotes } from '../notes.mjs';
import { svgOf, heroRows, petRows, fireRows, paletteFor } from '../wardrobe.mjs';

const OWNER = 'mattlymanized', REPO = 'fitquest-data';
const API = `https://api.github.com/repos/${OWNER}/${REPO}/contents/`;
const FILE = 'data/cravings.json';
const LS = { token: 'fq.token', cache: 'fq.cache', look: 'fq.sos.look', pending: 'fq.sos.pending', seen: 'fq.sos.seen', mute: 'fq.mute' };
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ---------- sound ---------- */
let ac;
const muted = () => store.get(LS.mute, false);
function blip(freqs, dur = 0.09) {
  if (muted()) return;
  try {
    ac ??= new (window.AudioContext || window.webkitAudioContext)();
    let t = ac.currentTime;
    for (const f of freqs) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur); t += dur;
    }
  } catch {}
}
const SFX = { tap: [440, 554], start: [330, 440, 554], end: [523, 659, 784], soft: [392] };

/* ---------- the look: hero, pet, level, timezone ---------- */
// Use the main app's cache when this button shares its storage. iPhone home-screen
// apps usually get their own storage, so with a token we fetch the save file instead.
let token = store.get(LS.token, null);
let look = store.get(LS.look, null) || lookFromCache();
function lookFromCache() {
  const c = store.get(LS.cache, null);
  if (!c?.cfg) return null;
  return buildLook(c.cfg, c.log, c.strava, c.shop);
}
function buildLook(cfg, log, strava, shop) {
  const raw = {};
  const L = log?.days || {}, S = strava?.days || {};
  for (const k of new Set([...Object.keys(L), ...Object.keys(S)])) raw[k] = { ...(L[k] || {}), ...(S[k] || {}) };
  const tz = cfg.timezone || 'America/Los_Angeles';
  const today = todayIn(tz);
  const run = applyRun(cfg, raw, { run: log?.run ?? null });
  let level = 1;
  try { level = snapshot(run.days, run.cfg, today).level; } catch {}
  let egg = { stage: 'none' };
  try { egg = eggState(raw, cfg, today); } catch {}
  if (shop?.hatched) egg = { ...egg, stage: 'hatched' };
  return { tz, level, name: cfg.name || 'PLAYER', eq: shop?.equipped || {}, egg };
}
const tz = () => look?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
const eq = () => look?.eq || {};
const heroSvg = size => svgOf(heroRows(look?.level || 1, eq()), size, paletteFor(eq().palette));
// No pet yet? A cat keeps you company here anyway. It's not a shop item, just a friend.
const petSvg = size => svgOf(petRows(eq().pet || 'cat', eq().pet ? eq() : {}, look?.egg), size, paletteFor(eq().palette));
const fireSvg = (s, size) => svgOf(fireRows(s), size);

/* ---------- GitHub save file ---------- */
const gh = (path, opts = {}) => fetch(API + path, {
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
async function loadLook() {
  if (!token) return;
  try {
    const [c, l, s, sh, cr] = await Promise.all(['config.json', 'data/log.json', 'data/strava.json', 'data/shop.json', FILE].map(getFile));
    if (c.json) { look = buildLook(c.json, l.json, s.json, sh.json); store.set(LS.look, look); }
    if (cr.json) store.set(LS.seen, cr.json.events || []);
    if (screen === 'rate') render();
  } catch (e) { if (e.auth) { tokenBad = true; if (screen === 'rate') render(); } }
}

// Every craving is saved on the phone first, then merged into the file by id.
// A record can change after it's saved (a second round, a trigger tag), so merges replace by id.
let saving = false, again = false, tokenBad = false;
function queue(rec) {
  const p = store.get(LS.pending, {});
  p[rec.id] = rec;
  store.set(LS.pending, p);
  const seen = store.get(LS.seen, []).filter(e => e.id !== rec.id);
  store.set(LS.seen, [...seen, rec]);
  flush();
}
async function flush() {
  if (!token) return;
  const p = store.get(LS.pending, {});
  if (!Object.keys(p).length) return;
  if (saving) { again = true; return; }
  saving = true;
  try {
    for (let i = 0; i < 4; i++) {
      const remote = await getFile(FILE);
      const events = (remote.json?.events || []).filter(e => !p[e.id]);
      const merged = [...events, ...Object.values(p)].sort((a, b) => a.at.localeCompare(b.at));
      const r = await gh(FILE, { method: 'PUT', body: JSON.stringify({ message: 'craving', content: enc({ events: merged }), ...(remote.sha ? { sha: remote.sha } : {}) }) });
      if (r.ok) {
        const left = store.get(LS.pending, {});
        for (const id of Object.keys(p)) if (JSON.stringify(left[id]) === JSON.stringify(p[id])) delete left[id];
        store.set(LS.pending, left);
        store.set(LS.seen, merged);
        tokenBad = false;
        return;
      }
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { auth: true });
      if (r.status !== 409 && r.status !== 422) throw new Error(`PUT ${r.status}`);
    }
  } catch (e) { if (e.auth) tokenBad = true; }
  finally { saving = false; if (again) { again = false; flush(); } }
}

/* ---------- the session ---------- */
const TOOLS = {
  surf: {
    name: 'RIDE THE WAVE', mins: 10, tag: '10 MIN · URGE SURFING',
    why: 'Cravings rise, peak and fall like a wave. Most fade within 15 to 30 minutes if you don\'t feed them. You don\'t fight it. You watch it.',
    lines: [
      'FIND IT IN YOUR BODY. CHEST? THROAT? HANDS?',
      'JUST NOTICE IT. NO NEED TO PUSH IT AWAY.',
      'BREATHE INTO THE SPOT WHERE IT SITS.',
      'RATE IT IN YOUR HEAD. CLIMBING, OR LEVELING OFF?',
      'URGES FEEL LIKE THEY\'LL LAST FOREVER. THEY DON\'T.',
      'THE STORM IS LOUD. IT\'S STILL JUST WEATHER.',
      'IF YOUR MIND WANDERS, COME BACK TO THE FEELING.',
      'IS IT THE SAME AS A MINUTE AGO? BIGGER? SMALLER?',
      'A GLASS OF WATER WOULDN\'T HURT RIGHT NOW.',
      'WAVES PEAK, THEN FALL. THIS ONE WILL TOO.',
      'STILL HERE. THAT\'S THE WHOLE SKILL.',
      'ALMOST THROUGH. NOTICE HOW IT FEELS NOW.',
    ],
  },
  move: {
    name: 'MOVE FOR 5', mins: 5, tag: '5 MIN · GET THE BLOOD MOVING',
    why: 'Most of this research is on smoking, where 5 to 15 minutes of brisk movement cut cravings. One small study found the same for urges to drink, and later ones are mixed. Five minutes is a cheap way to find out if it works for you.',
    lines: ['MARCH IN PLACE. KNEES UP.', 'SLOW SQUATS. AS MANY AS FEELS GOOD.', 'WALL PUSH-UPS OR COUNTER PUSH-UPS.', 'WALK. A LAP OF THE HOUSE OR THE BLOCK.', 'JUMPING JACKS OR STEP-UPS. FINISH STRONG.'],
  },
  breathe: {
    name: 'BOX BREATHING', mins: 2, tag: '2 MIN · 4 IN, 4 HOLD, 4 OUT, 4 HOLD',
    why: 'Slow breathing settles the stress response, and stress drives a lot of cravings. Follow the square.',
    lines: [],
  },
};
const TRIGGERS = ['STRESS', 'BORED', 'TIRED', 'SOCIAL', 'TIME OF DAY', 'CELEBRATING', 'LONELY', 'OTHER'];

let screen = 'rate';
let rec = null;          // the craving being worked on
let tool = null, startedAt = 0, tick = null, wake = null;

function newRec(strength) {
  const now = new Date();
  // time and weekday are local, so the file reads easily in the repo. at is the exact moment, in UTC.
  return { id: `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now.toISOString(), date: todayIn(tz()), time: localTime(now.toISOString()).hm, weekday: localTime(now.toISOString()).wd, strength, tools: [], minutes: 0, after: null, triggers: [], note: '' };
}

/* ---------- patterns ---------- */
// Shown once there are enough cravings to mean something. Last 60 days.
const PATTERN_MIN = 10;
const WD = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
function localTime(iso) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz(), hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  const h = Number(parts.hour) % 24;
  return { h, hm: `${String(h).padStart(2, '0')}:${parts.minute}`, wd: parts.weekday.toUpperCase() };
}
const SLOTS = [['MORNING', '5-11', h => h >= 5 && h < 12], ['AFTERNOON', '12-4', h => h >= 12 && h < 17], ['EVENING', '5-8', h => h >= 17 && h < 21], ['LATE', '9-4', h => h >= 21 || h < 5]];
const TOOLNAME = { surf: 'RIDE THE WAVE', move: 'MOVE FOR 5', breathe: 'BOX BREATHING' };
function patterns() {
  const cut = new Date(Date.now() - 60 * 864e5).toISOString();
  const ev = store.get(LS.seen, []).filter(e => e.at >= cut);
  const n = ev.length;
  if (n < PATTERN_MIN) return `<section class="box pat"><h2>PATTERNS <span>${n}/${PATTERN_MIN}</span></h2>
    <p class="sos-p">After ${PATTERN_MIN} cravings, this shows when they hit, what sets them off and which tool works best for you.</p>
    <div class="xp"><i style="width:${(n / PATTERN_MIN) * 100}%"></i></div></section>`;
  const t = ev.map(e => ({ ...e, lt: localTime(e.at) }));
  const bars = (rows, max) => rows.map(([label, c, sub]) => `<div class="pbar"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><b><i style="width:${max ? (c / max) * 100 : 0}%"></i></b><em>${c}</em></div>`).join('');
  const slot = SLOTS.map(([l, sub, f]) => [l, t.filter(e => f(e.lt.h)).length, sub]);
  const days = WD.map(d => [d, t.filter(e => e.lt.wd === d).length]);
  const trig = {};
  for (const e of ev) for (const x of e.triggers || []) trig[x] = (trig[x] || 0) + 1;
  const top = Object.entries(trig).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const tools = Object.keys(TOOLNAME).map(k => { const used = ev.filter(e => e.tools?.[e.tools.length - 1] === k); return [k, used.length, used.filter(e => e.after === 'passed').length]; }).filter(x => x[1]);
  const best = tools.filter(x => x[1] >= 3).sort((a, b) => b[2] / b[1] - a[2] / a[1])[0];
  const peak = (rows, f) => { const m = Math.max(...rows.map(r => r[1])); return rows.filter(r => r[1] === m).map(f).join(' + '); };
  const half = Math.floor(n / 2), avg = a => a.reduce((s, e) => s + e.strength, 0) / a.length;
  const sorted = [...ev].sort((a, b) => a.at.localeCompare(b.at));
  const a1 = avg(sorted.slice(0, half)), a2 = avg(sorted.slice(half));
  return `<section class="box pat">
    <h2>PATTERNS <span>LAST 60 DAYS · ${n}</span></h2>
    <p class="sos-p">Most hit ${peak(slot, r => r[0].toLowerCase())}, on ${peak(days, r => r[0].charAt(0) + r[0].slice(1).toLowerCase())}.${top.length ? ` Top trigger: ${top[0][0].toLowerCase()}.` : ''}${best ? ` ${TOOLNAME[best[0]].charAt(0) + TOOLNAME[best[0]].slice(1).toLowerCase()} works best for you.` : ''}</p>
    <h3>WHEN</h3>${bars(slot, Math.max(...slot.map(r => r[1])))}
    <h3>DAYS</h3><div class="pdays">${days.map(([d, c]) => `<div><b><i style="height:${(c / Math.max(1, ...days.map(r => r[1]))) * 100}%"></i></b><em>${c}</em><span>${d.charAt(0)}</span></div>`).join('')}</div>
    ${top.length ? `<h3>TRIGGERS</h3>${bars(top, top[0][1])}` : ''}
    ${tools.length ? `<h3>WHAT WORKS</h3>${tools.map(([k, u, p]) => `<p class="ptool">${TOOLNAME[k]}<span>PASSED ${p} OF ${u}</span></p>`).join('')}` : ''}
    <h3>STRENGTH</h3><p class="ptool">FIRST ${half} → LATEST ${n - half}<span>${a1.toFixed(1)} → ${a2.toFixed(1)}</span></p>
  </section>`;
}

function weekStats() {
  const ws = weekStart(todayIn(tz()));
  const ev = store.get(LS.seen, []).filter(e => e.date >= ws);
  return { n: ev.length, passed: ev.filter(e => e.after === 'passed').length };
}
const allPassed = () => store.get(LS.seen, []).filter(e => e.after === 'passed').length;

/* ---------- screens ---------- */
function camp({ storm = 0, fire = 'lit', cls = '' } = {}) {
  return `<div class="camp sos-camp ${cls}" style="--storm:${storm}">
    <div class="sky">${storm > 0 ? '<div class="rain"></div><div class="cloud"></div>' : ''}</div>
    <div class="hero">${heroSvg(84)}</div>
    <div class="fire ${fire === 'lit' ? 'lit' : ''}">${fire === 'lit' ? `<i>${fireSvg('lit')}</i><i>${fireSvg('lit2')}</i>` : fireSvg('out')}</div>
    <div class="pet">${petSvg(84)}</div>
  </div>`;
}

function render() {
  clearInterval(tick); tick = null;
  if (screen === 'rate') return renderRate();
  if (screen === 'pick') return renderPick();
  if (screen === 'run') return renderRun();
  if (screen === 'ask') return renderAsk();
  if (screen === 'after') return renderAfter();
  if (screen === 'token') return renderToken();
}

function renderRate() {
  const w = weekStats();
  app.innerHTML = `
    <section class="box top sos-top">
      <div class="title"><h1>CRAVING SOS</h1><div class="lv"><span>NO SCORE. JUST HELP.</span></div></div>
      ${camp()}
    </section>
    <section class="box">
      <h2>HOW STRONG, 1 TO 5?</h2>
      <p class="sos-p">Naming it gives you a little distance from it.</p>
      <div class="scale">${[1, 2, 3, 4, 5].map(n => `<button data-n="${n}" aria-label="Strength ${n}">${n}</button>`).join('')}</div>
      <div class="scale-l"><span>A NUDGE</span><span>RIGHT NOW</span></div>
    </section>
    <p class="sos-foot">${w.n ? `THIS WEEK: ${w.n} CRAVING${w.n === 1 ? '' : 'S'} FACED, ${w.passed} RIDDEN OUT.` : 'EVERY CRAVING YOU FACE HERE SHOWS UP IN YOUR SATURDAY EMAIL.'}</p>
    ${patterns()}
    <footer class="sos-links">
      <a href="../" class="btnlink">OPEN FITQUEST</a>
      <button id="note">NOTE / BUG</button>
      ${!token || tokenBad ? `<button id="conn">${tokenBad ? 'FIX SAVE' : 'CONNECT SAVE'}</button>` : ''}
    </footer>`;
  app.querySelectorAll('.scale button').forEach(b => b.onclick = () => { rec = newRec(Number(b.dataset.n)); blip(SFX.tap); screen = 'pick'; render(); window.scrollTo({ top: 0 }); });
  $('#note').onclick = () => openNotes({ token, tz: tz(), page: 'sos', context: 'sos start screen' });
  const c = $('#conn'); if (c) c.onclick = () => { screen = 'token'; render(); };
}

function renderPick() {
  const again = rec.tools.length > 0;
  app.innerHTML = `
    <section class="box sos-pick">
      <h2>${again ? 'ANOTHER ROUND' : 'PICK ONE'} <span>STRENGTH ${rec.strength}</span></h2>
      ${Object.entries(TOOLS).map(([id, t]) => `
        <button class="tool" data-t="${id}">
          <b>${t.name}</b><small>${t.tag}</small>
          <span>${esc(t.why)}</span>
        </button>`).join('')}
    </section>
    <footer class="sos-links"><button id="back">BACK</button></footer>`;
  app.querySelectorAll('.tool').forEach(b => b.onclick = () => start(b.dataset.t));
  $('#back').onclick = () => { if (again) { screen = 'ask'; } else { rec = null; screen = 'rate'; } render(); };
}

async function start(id) {
  tool = id; startedAt = Date.now(); screen = 'run';
  blip(SFX.start);
  try { wake = await navigator.wakeLock?.request('screen'); } catch {}
  render(); window.scrollTo({ top: 0 });
}
async function stop() {
  const secs = Math.round((Date.now() - startedAt) / 1000);
  rec.tools.push(tool);
  rec.minutes = Math.round((rec.minutes + secs / 60) * 10) / 10;
  try { await wake?.release(); } catch {}
  wake = null;
  screen = 'ask'; render(); window.scrollTo({ top: 0 });
}

const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function renderRun() {
  const t = TOOLS[tool], total = t.mins * 60;
  const body = tool === 'breathe'
    ? `<div class="boxbreath"><div class="sq"><i class="dot"></i></div><p class="phase" id="phase">BREATHE IN</p><p class="count" id="count">4</p></div>`
    : `${camp({ storm: tool === 'surf' ? 1 : 0, cls: tool === 'move' ? 'moving' : '' })}<p class="sos-line" id="line">${t.lines[0]}</p>`;
  app.innerHTML = `
    <section class="box sos-run ${tool}">
      <h2>${t.name} <span id="left">${mmss(total)}</span></h2>
      ${body}
      <div class="xp"><i id="bar" style="width:0%"></i></div>
    </section>
    ${tool === 'breathe' ? `<div class="sos-mini">${camp()}</div>` : ''}
    <footer class="sos-links"><button id="done">I'M DONE</button></footer>`;
  $('#done').onclick = stop;
  let lastPhase = -1;
  const step = () => {
    const el = Math.min(total, (Date.now() - startedAt) / 1000);
    const left = Math.ceil(total - el);
    $('#left').textContent = mmss(left);
    $('#bar').style.width = `${(el / total) * 100}%`;
    if (tool === 'surf') {
      // The storm thins out as the minutes pass, and the stars come back.
      const storm = Math.max(0, 1 - el / total);
      app.querySelector('.sos-camp')?.style.setProperty('--storm', storm.toFixed(3));
      const i = Math.min(t.lines.length - 1, Math.floor((el / total) * t.lines.length));
      const ln = $('#line'); if (ln && ln.textContent !== t.lines[i]) ln.textContent = t.lines[i];
    } else if (tool === 'move') {
      const i = Math.min(t.lines.length - 1, Math.floor(el / 60));
      const ln = $('#line'); if (ln && ln.textContent !== t.lines[i]) { ln.textContent = t.lines[i]; if (el > 1) blip(SFX.soft); }
    } else {
      const cyc = el % 16, ph = Math.floor(cyc / 4);
      const names = ['BREATHE IN', 'HOLD', 'BREATHE OUT', 'HOLD'];
      $('#phase').textContent = names[ph];
      $('#count').textContent = 4 - Math.floor(cyc % 4);
      if (ph !== lastPhase) { lastPhase = ph; app.querySelector('.boxbreath').dataset.ph = ph; }
    }
    if (el >= total) { clearInterval(tick); blip(SFX.end, 0.14); stop(); }
  };
  step();
  tick = setInterval(step, 250);
}

function renderAsk() {
  app.innerHTML = `
    <section class="box top sos-top">${camp()}</section>
    <section class="box">
      <h2>STILL WANT IT?</h2>
      <p class="sos-p">Either answer is fine. This is just for you.</p>
      <div class="ans">
        <button data-a="passed">NO. IT PASSED</button>
        <button data-a="less">A LITTLE. IT'S SMALLER</button>
        <button data-a="still">YES. STILL STRONG</button>
      </div>
    </section>`;
  app.querySelectorAll('.ans button').forEach(b => b.onclick = () => { rec.after = b.dataset.a; queue({ ...rec }); blip(rec.after === 'passed' ? SFX.end : SFX.tap); screen = 'after'; render(); window.scrollTo({ top: 0 }); });
}

const REPLY = {
  passed: ['YOU RODE IT OUT.', 'The urge came, peaked and left, and you were still standing at the end of it. Every one you ride out is practice for the next.'],
  less: ['SMALLER THAN IT WAS.', 'That\'s the wave coming down. Another round often finishes it off, or just give it a few more minutes.'],
  still: ['THAT\'S OKAY.', 'You stopped and gave it time before deciding, and that counts. Try another round if you want. If you do have a drink, log it. Real data beats a pretty week.'],
};
function renderAfter() {
  const [h, p] = REPLY[rec.after];
  app.innerHTML = `
    <section class="box top sos-top">${camp({ cls: rec.after === 'passed' ? 'cheer' : '' })}</section>
    <section class="box">
      <h2>${h}</h2>
      <p class="sos-p">${p}</p>
      ${rec.after !== 'passed' ? '<button class="big go" id="again">ANOTHER ROUND</button>' : ''}
    </section>
    <section class="box">
      <h2>WHAT SET IT OFF? <span>OPTIONAL</span></h2>
      <div class="chips">${TRIGGERS.map(t => `<button class="chip ${rec.triggers.includes(t) ? 'on' : ''}" data-t="${t}">${t}</button>`).join('')}</div>
      <textarea id="note" rows="3" maxlength="280" placeholder="Any thoughts? Where you were, what helped...">${esc(rec.note)}</textarea>
    </section>
    <footer class="sos-links"><a href="../" class="btnlink" id="open">OPEN FITQUEST</a><button class="go" id="fin">DONE</button></footer>
    <p class="sos-foot">${token && !tokenBad ? (allPassed() ? `${allPassed()} CRAVING${allPassed() === 1 ? '' : 'S'} RIDDEN OUT SO FAR.` : 'SAVED TO YOUR GAME.') : 'SAVED ON THIS PHONE. CONNECT YOUR SAVE FILE ON THE FIRST SCREEN AND IT SHOWS UP IN FITQUEST TOO.'}</p>`;
  app.querySelectorAll('.chip').forEach(b => b.onclick = () => {
    const t = b.dataset.t;
    rec.triggers = rec.triggers.includes(t) ? rec.triggers.filter(x => x !== t) : [...rec.triggers, t];
    b.classList.toggle('on'); blip(SFX.tap);
  });
  const keep = () => { rec.note = $('#note').value.trim().slice(0, 280); queue({ ...rec }); };
  $('#note').onchange = keep;
  const ag = $('#again'); if (ag) ag.onclick = () => { keep(); screen = 'pick'; render(); window.scrollTo({ top: 0 }); };
  $('#open').onclick = keep;
  $('#fin').onclick = () => { keep(); rec = null; screen = 'rate'; render(); window.scrollTo({ top: 0 }); };
}

function renderToken() {
  app.innerHTML = `
    <section class="box setup">
      <h2>CONNECT SAVE FILE</h2>
      <p>The tools work without this. Connecting lets FitQuest and your Saturday email count the cravings you ride out.</p>
      <p>Paste the same GitHub token you use in FitQuest. It stays on this phone only.</p>
      ${tokenBad ? '<p class="err">TOKEN REJECTED. CHECK IT HAS CONTENTS READ AND WRITE ON fitquest-data.</p>' : ''}
      <input id="tok" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_...">
      <button class="big go" id="save">CONNECT</button>
      <button class="big" id="cancel">BACK</button>
    </section>`;
  $('#cancel').onclick = () => { screen = 'rate'; render(); };
  $('#save').onclick = async () => {
    const v = $('#tok').value.trim(); if (!v) return;
    const prev = token; token = v; $('#save').textContent = 'CHECKING...';
    try { await getFile('config.json'); store.set(LS.token, token); tokenBad = false; screen = 'rate'; await loadLook(); flush(); render(); blip(SFX.end); }
    catch (e) { token = prev; tokenBad = true; renderToken(); }
  };
}

render();
loadLook().then(flush);
flushNotes(token);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { flush(); if (screen === 'rate') loadLook(); } });
window.addEventListener('online', flush);
