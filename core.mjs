// FitQuest rules. An identical copy lives in the public fitquest repo (core.mjs). Edit both.
const pad = n => String(n).padStart(2, '0');
const ymd = t => `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };

export const addDays = (s, n) => { const t = parse(s); t.setUTCDate(t.getUTCDate() + n); return ymd(t); };
export const dow = s => parse(s).getUTCDay(); // 0 = Sunday
export const weekStart = s => addDays(s, -dow(s)); // weeks run Sunday to Saturday
export const weekDates = s => Array.from({ length: 7 }, (_, i) => addDays(weekStart(s), i));
export const todayIn = tz => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const hourIn = tz => Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(new Date()));

// A day is "logged" once drinks is a number. Zero counts. Blank does not.
export const isLogged = d => !!d && Number.isInteger(d.drinks);
export const isActive = (d, cfg) => !!d && (!!d.manualWorkout || (d.stravaMinutes || 0) >= cfg.workoutMinMinutes);

export function weekDrinks(days, ws) {
  let total = 0, logged = 0;
  for (const dt of weekDates(ws)) {
    const d = days[dt];
    if (isLogged(d)) { total += d.drinks; logged++; }
  }
  return { total, logged };
}
// Days in a week that count toward the run. A run that starts mid-week has a short first week.
export const weekNeed = (ws, cfg) => weekDates(ws).filter(dt => dt >= cfg.startDate).length;

// A reset starts a new run: days before the run start drop out of every calculation (they stay in the log).
export function applyRun(cfg, days, meta) {
  const start = meta?.run?.start;
  if (!start) return { cfg, days };
  return { cfg: { ...cfg, startDate: start }, days: Object.fromEntries(Object.entries(days).filter(([dt]) => dt >= start)) };
}

export const weekActive = (days, ws, cfg) => weekDates(ws).filter(dt => isActive(days[dt], cfg)).length;

// The cap steps down only after a fully logged, finished week at or under the cap.
// Missing days earn no credit. Going over holds the cap; it never goes back up.
export function capFor(ws, days, cfg, today) {
  let cap = cfg.startCap;
  for (let w = weekStart(cfg.startDate); w < ws; w = addDays(w, 7)) {
    if (addDays(w, 6) >= today) break;
    const { total, logged } = weekDrinks(days, w);
    if (logged >= weekNeed(w, cfg) && total <= cap) cap = Math.max(cfg.floorCap, cap - cfg.step);
  }
  return cap;
}
export const ceilingFor = cap => Math.ceil(cap / 7);

function streak(days, today, pred, counted = isLogged) {
  let d = counted(days[today]) ? today : addDays(today, -1); // a today that has not happened yet never breaks a streak
  let n = 0;
  while (pred(days[d])) { n++; d = addDays(d, -1); }
  return n;
}
function questStreak(days, cfg, today) {
  let ws = weekStart(today), n = 0;
  if (weekActive(days, ws, cfg) >= cfg.workoutTarget) n++;
  ws = addDays(ws, -7);
  while (weekActive(days, ws, cfg) >= cfg.workoutTarget) { n++; ws = addDays(ws, -7); }
  return n;
}

// XP only goes up. Slips reset streaks, never points.
export function xpTotal(days, cfg, today) {
  let xp = 0;
  const weeks = new Set(), caps = {};
  const cap = ws => (caps[ws] ??= capFor(ws, days, cfg, today));
  for (const [dt, d] of Object.entries(days)) {
    const ws = weekStart(dt);
    weeks.add(ws);
    if (isLogged(d)) {
      xp += 10;
      if (d.drinks === 0) xp += 40;
      else if (d.drinks <= ceilingFor(cap(ws))) xp += 20;
    }
    if (isActive(d, cfg)) xp += 30;
  }
  xp += COMEBACK_XP * comebackDays(days, cfg, today).size;
  for (const ws of weeks) {
    if (weekActive(days, ws, cfg) >= cfg.workoutTarget) xp += 100;
    const { total, logged } = weekDrinks(days, ws);
    if (addDays(ws, 6) < today && addDays(ws, 6) >= cfg.startDate && logged >= weekNeed(ws, cfg) && total <= cap(ws)) xp += 150;
  }
  return xp;
}
export const XP_PER_LEVEL = 250;
export const levelOf = xp => ({ level: Math.floor(xp / XP_PER_LEVEL) + 1, into: xp % XP_PER_LEVEL, size: XP_PER_LEVEL });

export function snapshot(days, cfg, today) {
  const ws = weekStart(today);
  const cap = capFor(ws, days, cfg, today);
  const { total, logged } = weekDrinks(days, ws);
  const xp = xpTotal(days, cfg, today);
  return {
    today, weekStart: ws, cap, ceiling: ceilingFor(cap),
    drinks: total, drinksLeft: cap - total, loggedDays: logged,
    active: weekActive(days, ws, cfg), target: cfg.workoutTarget,
    daysLeft: 7 - dow(today), // including today
    pips: weekDates(ws).map(dt => ({
      date: dt, active: isActive(days[dt], cfg), logged: isLogged(days[dt]),
      drinks: days[dt]?.drinks ?? null, future: dt > today,
    })),
    streaks: {
      checkin: streak(days, today, isLogged),
      dry: streak(days, today, d => isLogged(d) && d.drinks === 0),
      active: streak(days, today, d => isActive(d, cfg), d => isActive(d, cfg)),
      quest: questStreak(days, cfg, today),
      weeks: steadyWeeks(days, cfg, today),
    },
    comebacks: comebackDays(days, cfg, today).size,
    comebackToday: comebackDays(days, cfg, today).has(today),
    xp, ...levelOf(xp),
  };
}

// Whole drinks a day for the baseline. 25 or 28 a week both mean 4 a day, so every dollar figure is a multiple of the drink price.
export const perDay = cfg => Math.ceil((cfg.baselineWeekly ?? 28) / 7);
// Starting cap is about 80% of the baseline. It steps down 1 a week to a floor of 10, or to the start if that is already lower.
export const deriveCaps = baseline => {
  const startCap = Math.max(1, Math.min(baseline, Math.round(baseline * 0.8)));
  return { startCap, floorCap: Math.min(10, startCap), step: 1 };
};

// Money and calories saved versus your starting baseline. Only days you log count.
// A logged dry day banks baseline/7 drinks. Drinking over the daily baseline subtracts.
export function savings(days, cfg, today, date = today) {
  const per = perDay(cfg);
  const price = cfg.pricePerDrink ?? 5, cal = cfg.caloriesPerDrink ?? 200;
  const ws = weekStart(today);
  let wk = 0, all = 0, uWk = 0, uAll = 0;
  let bDay = 0, bWk = 0, bAll = 0, lDay = 0, lWk = 0, lAll = 0;
  for (const [dt, d] of Object.entries(days)) {
    if (dt < cfg.startDate || dt > today) continue;
    // calories burned (from Strava) count on every day, logged or not
    const burn = d.calories || 0;
    bAll += burn; if (dt >= ws) bWk += burn; if (dt === date) bDay += burn;
    if (!isLogged(d)) continue;
    const gap = per - d.drinks;
    all += gap; uAll += d.drinks; lAll += burn;
    if (dt >= ws) { wk += gap; uWk += d.drinks; lWk += burn; }
    if (dt === date) lDay += burn;
  }
  const f = g => ({ drinks: g, dollars: g * price, calories: g * cal });
  const counted = isLogged(days[date]) && date >= cfg.startDate;
  const day = counted ? per - days[date].drinks : 0;
  // spent: what the drinks actually cost and weighed, next to the saved/over figures above
  // burned: all Strava calories. burnedL: only on logged days, so a net of burned vs drunk stays honest
  return { day: f(day), week: f(wk), total: f(all), perDay: f(per),
    spent: { day: f(counted ? days[date].drinks : 0), week: f(uWk), total: f(uAll) },
    burned: { day: bDay, week: bWk, total: bAll }, burnedL: { day: lDay, week: lWk, total: lAll } };
}

// ---------- comeback loop ----------
// The first log after 2+ blank days in a row pays a bonus, once per week.
// The blank days still earn nothing. It needs an earlier log in the run, so day one is not a comeback.
export const COMEBACK_XP = 75;
export function comebackDays(days, cfg, today) {
  const out = new Set(), weeks = new Set();
  let seen = false;
  for (let dt = cfg.startDate; dt <= today; dt = addDays(dt, 1)) {
    if (!isLogged(days[dt])) continue;
    const a = addDays(dt, -1), b = addDays(dt, -2);
    if (seen && b >= cfg.startDate && !isLogged(days[a]) && !isLogged(days[b]) && !weeks.has(weekStart(dt))) {
      weeks.add(weekStart(dt)); out.add(dt);
    }
    seen = true;
  }
  return out;
}

// "Never miss twice": weeks in a row with no two blank days back to back.
// One blank day is fine. Today is still open, so it never counts as blank.
export function steadyWeeks(days, cfg, today) {
  const blank = dt => dt >= cfg.startDate && dt < today && !isLogged(days[dt]);
  const double = ws => weekDates(ws).some(dt => blank(dt) && blank(addDays(dt, -1)));
  let n = 0;
  for (let ws = weekStart(today); addDays(ws, 6) >= cfg.startDate; ws = addDays(ws, -7)) {
    if (double(ws)) break;
    n++;
  }
  return n;
}

// ---------- coins ----------
// Worked out from the log, like XP. Purchases are saved separately and subtracted.
export const COIN = { log: 5, dry: 10, active: 10 };
export function coinsEarned(days, cfg, today) {
  const back = comebackDays(days, cfg, today);
  let c = 0;
  for (const [dt, d] of Object.entries(days)) {
    if (dt < cfg.startDate || dt > today) continue;
    let n = 0;
    if (isLogged(d)) { n += COIN.log; if (d.drinks === 0) n += COIN.dry; }
    if (isActive(d, cfg)) n += COIN.active;
    c += back.has(dt) ? n * 2 : n;
  }
  return c;
}

// ---------- dragon egg ----------
// Drops the first week the quest clears, on the day the last needed active day lands.
// Every logged day from then on warms it, over-max days included. Blank days never cool it.
export const EGG = { crack1: 10, crack2: 20, hatch: 30 };
export function eggState(days, cfg, today) {
  let drop = null;
  for (let ws = weekStart(cfg.startDate); ws <= today && !drop; ws = addDays(ws, 7)) {
    let n = 0;
    for (const dt of weekDates(ws)) {
      if (dt < cfg.startDate || dt > today) continue;
      if (isActive(days[dt], cfg) && ++n === cfg.workoutTarget) { drop = dt; break; }
    }
  }
  if (!drop) return { stage: 'none', warmth: 0, drop: null };
  let warmth = 0;
  for (let dt = drop; dt <= today; dt = addDays(dt, 1)) if (isLogged(days[dt])) warmth++;
  const stage = warmth >= EGG.hatch ? 'hatched' : warmth >= EGG.crack2 ? 'crack2' : warmth >= EGG.crack1 ? 'crack1' : 'egg';
  return { stage, warmth, drop };
}

// ---------- body today ----------
// One line a day, picked from the log. Positive only. Every health claim has a source:
//  REM / back-half sleep: Ebrahim et al. 2013, Alcoholism: Clinical & Experimental Research ("Alcohol and Sleep I")
//  Mood after one workout: Weinstein et al. 2024, Psychosomatic Medicine (meta-analysis of acute exercise)
//  Sleep as an immediate benefit, 150 min/week, any amount counts: Physical Activity Guidelines for Americans, 2nd ed. (HHS 2018)
//  Resting heart rate: Reimers et al. 2018, Journal of Clinical Medicine (meta-analysis)
// Nothing about the liver, disease or damage. Over-max days get thanks, not a fact.
export function bodyLine(days, cfg, today) {
  const d = days[today], ws = weekStart(today);
  const ceiling = ceilingFor(capFor(ws, days, cfg, today));
  if (isLogged(d) && d.drinks > ceiling) return 'Logged. Real data beats a pretty week.';
  if (comebackDays(days, cfg, today).has(today)) return 'Welcome back. The campfire is lit, and today pays double coins.';
  const mins = dt => Math.max(days[dt]?.stravaMinutes || 0, days[dt]?.manualWorkout ? cfg.workoutMinMinutes : 0);
  if (isActive(d, cfg)) {
    if (weekActive(days, ws, cfg) === 3) return 'Third active day this week. Steady cardio like this lowers resting heart rate over time.';
    return 'That session pays twice. Mood lifts right after a workout, and sleep tends to be better tonight.';
  }
  const m = mins(today);
  if (m > 0) return `${m} minutes still counts. Any amount of movement has some benefit.`;
  let k = 0;
  for (let dt = addDays(today, -1); isLogged(days[dt]) && days[dt].drinks === 0; dt = addDays(dt, -1)) k++;
  if (k >= 2) return `${k} dry days in a row. That's ${k} nights of unbroken back-half sleep.`;
  if (k === 1) return 'No alcohol pushing back your REM sleep last night.';
  const weekMin = weekDates(ws).filter(dt => dt <= today).reduce((a, dt) => a + mins(dt), 0);
  if (weekMin >= 150) return `${weekMin} minutes this week. That clears the federal guideline of 150.`;
  if (weekMin >= 60) return `${weekMin} of 150 minutes this week. ${150 - weekMin} more puts you at the federal guideline.`;
  const dry = weekDates(ws).filter(dt => dt <= today && dt >= cfg.startDate && isLogged(days[dt]) && days[dt].drinks === 0).length;
  if (dry) {
    const per = perDay(cfg), usd = dry * per * (cfg.pricePerDrink ?? 5), cal = dry * per * (cfg.caloriesPerDrink ?? 200);
    return `${dry} dry day${dry === 1 ? '' : 's'} this week: $${usd} and ${cal.toLocaleString('en-US')} calories you kept.`;
  }
  return 'Any amount of movement has some benefit. A walk counts.';
}
