// Progress maths. Every function is pure: data in, numbers out.
import { e1rm } from './parse.js';

const DAY = 86400000;

/** Local day key, e.g. "2026-12-06". */
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Monday 00:00 local time of the week that holds t. */
export function weekStart(t) {
  const d = new Date(t); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** Trailing moving average over `days` days for a sorted list of { t, v }. */
export function movingAvg(points, days = 7) {
  const out = []; let j = 0, sum = 0;
  for (let i = 0; i < points.length; i++) {
    sum += points[i].v;
    while (points[i].t - points[j].t > days * DAY) { sum -= points[j].v; j++; }
    out.push({ t: points[i].t, v: sum / (i - j + 1) });
  }
  return out;
}

/** Slope of a least-squares line through { t, v }, in units per week. */
export function slopePerWeek(points) {
  if (points.length < 2) return null;
  const n = points.length, xs = points.map(p => p.t / (7 * DAY)), ys = points.map(p => p.v);
  const mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  return sxx === 0 ? null : sxy / sxx;
}

export function pearson(a, b) {
  const n = a.length; if (n < 3) return null;
  const ma = a.reduce((x, y) => x + y) / n, mb = b.reduce((x, y) => x + y) / n;
  let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
  return sa === 0 || sb === 0 ? null : s / Math.sqrt(sa * sb);
}

const setsOf = w => w.entries.flatMap(e => e.sets.map(s => ({ ...s, e })));

/**
 * Builds one row per week: average weight, weight change to the next week, and training and food totals.
 * exById: map from exercise id to exercise (for muscle groups).
 */
export function weeklyTable(state, exById) {
  const weeks = new Map();
  const row = t => {
    const k = weekStart(t);
    if (!weeks.has(k)) weeks.set(k, { week: k, weights: [], sessions: 0, sets: 0, volume: 0, cardioMin: 0, kcal: [], groups: {}, ex: {} });
    return weeks.get(k);
  };
  for (const b of state.body) row(b.t).weights.push(b.w);
  for (const w of state.workouts) {
    const r = row(w.start); r.sessions++;
    for (const e of w.entries) {
      const ex = exById(e.exId);
      const g = ex?.group || 'other';
      for (const s of e.sets) {
        if (ex?.cardio || s.min) { r.cardioMin += s.min || 0; continue; }
        r.sets++; r.volume += (s.w || 0) * (s.reps || 0);
        r.groups[g] = (r.groups[g] || 0) + 1;
        r.ex[e.exId] = (r.ex[e.exId] || 0) + 1;
      }
    }
  }
  const byDay = new Map();
  for (const f of state.foods) { const k = dayKey(f.t); byDay.set(k, (byDay.get(k) || 0) + (f.kcal || 0)); }
  for (const [k, v] of byDay) { const [y, m, d] = k.split('-').map(Number); row(new Date(y, m - 1, d, 12).getTime()).kcal.push(v); }
  const rows = [...weeks.values()].sort((a, b) => a.week - b.week);
  for (const r of rows) {
    r.avgW = r.weights.length ? r.weights.reduce((a, b) => a + b) / r.weights.length : null;
    r.avgKcal = r.kcal.length ? r.kcal.reduce((a, b) => a + b) / r.kcal.length : null;
  }
  // Change from this week's average weight to next week's.
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i], b = rows[i + 1];
    a.change = a.avgW != null && b?.avgW != null && Math.round((b.week - a.week) / (7 * DAY)) === 1 ? b.avgW - a.avgW : null;
  }
  return rows;
}

/**
 * Finds which training habits line up with weight change. This is correlation, not proof.
 * Returns factors sorted with the strongest link to weight loss first.
 */
export function weightFactors(rows, exName) {
  const usable = rows.filter(r => r.change != null);
  const factors = [];
  const add = (key, label, get) => {
    const xs = usable.map(get), ys = usable.map(r => r.change);
    const nz = xs.filter(x => x > 0).length;
    if (usable.length < 4 || nz < 2) return;
    const r = pearson(xs, ys);
    if (r == null) return;
    const med = [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const hi = usable.filter((_, i) => xs[i] >= med && xs[i] > 0), lo = usable.filter((_, i) => !(xs[i] >= med && xs[i] > 0));
    const avg = a => (a.length ? a.reduce((s, x) => s + x.change, 0) / a.length : null);
    const hiChange = avg(hi), loChange = avg(lo);
    // Keep a factor only when the two groups of weeks really differ (0.05 kg a week or more) in the same direction as r.
    if (hiChange == null || loChange == null || Math.abs(hiChange - loChange) < 0.05 || Math.sign(hiChange - loChange) !== Math.sign(r)) return;
    factors.push({ key, label, r, n: usable.length, hiChange, loChange, hiN: hi.length, loN: lo.length });
  };
  add('sessions', 'Workouts per week', r => r.sessions);
  add('sets', 'Total hard sets', r => r.sets);
  add('volume', 'Total volume lifted', r => r.volume);
  add('cardio', 'Cardio minutes', r => r.cardioMin);
  add('kcal', 'Average daily calories', r => r.avgKcal ?? 0);
  for (const g of ['push', 'pull', 'legs', 'core']) add('g:' + g, `${g[0].toUpperCase() + g.slice(1)} sets`, r => r.groups[g] || 0);
  const exIds = new Set(usable.flatMap(r => Object.keys(r.ex)));
  for (const id of exIds) add('ex:' + id, exName(id), r => r.ex[id] || 0);
  // Factors that split the weeks the same way (e.g. "Legs sets" and "Back Squat" when squats are the only leg lift)
  // say the same thing: keep the first, which is the broader one.
  const seen = new Set();
  return factors.filter(f => { const k = `${f.hiChange.toFixed(3)}|${f.loChange.toFixed(3)}|${f.hiN}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.r - b.r);
}

/** How sure we are, from sample size and strength. */
export function confidence(f) {
  const a = Math.abs(f.r);
  if (f.n >= 12 && a >= 0.5) return 'strong';
  if (f.n >= 8 && a >= 0.35) return 'moderate';
  return 'weak';
}

/** Best estimated 1RM per workout for one exercise: [{ t, v }]. */
export function strengthSeries(workouts, exId) {
  const out = [];
  for (const w of workouts) {
    let best = 0;
    for (const e of w.entries) if (e.exId === exId) for (const s of e.sets) best = Math.max(best, e1rm(s.w || 0, s.reps || 0));
    if (best > 0) out.push({ t: w.start, v: best });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Personal records in a finished workout compared with all earlier ones. */
export function findPRs(workouts, w) {
  const prs = [];
  for (const e of w.entries) {
    const best = Math.max(0, ...e.sets.map(s => e1rm(s.w || 0, s.reps || 0)));
    if (!best) continue;
    const prev = Math.max(0, ...workouts.filter(x => x.id !== w.id && x.start < w.start)
      .flatMap(x => x.entries.filter(y => y.exId === e.exId).flatMap(y => y.sets.map(s => e1rm(s.w || 0, s.reps || 0)))));
    if (prev > 0 && best > prev + 0.01) prs.push({ exId: e.exId, name: e.name, best, prev });
  }
  return prs;
}

/** Short text summary for the AI coach and the "How am I doing?" answer. */
export function summary(state, exById, unitFmt) {
  const now = Date.now();
  const pts = state.body.map(b => ({ t: b.t, v: b.w }));
  const recent = pts.filter(p => p.t > now - 28 * DAY);
  const slope = slopePerWeek(recent);
  const last = state.body[state.body.length - 1];
  const wk = state.workouts.filter(w => w.start > now - 7 * DAY);
  const foodDays = new Map();
  for (const f of state.foods.filter(f => f.t > now - 7 * DAY)) foodDays.set(dayKey(f.t), (foodDays.get(dayKey(f.t)) || 0) + (f.kcal || 0));
  const kcalAvg = foodDays.size ? [...foodDays.values()].reduce((a, b) => a + b) / foodDays.size : null;
  return {
    weight: last ? unitFmt(last.w) : null,
    bodyFat: last?.bf ?? null,
    trendPerWeek: slope,
    workouts7d: wk.length,
    sets7d: wk.reduce((a, w) => a + setsOf(w).length, 0),
    kcalAvg7d: kcalAvg,
    foodDays7d: foodDays.size,
  };
}
