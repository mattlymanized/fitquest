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
    },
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
