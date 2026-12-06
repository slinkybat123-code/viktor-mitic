// Rule parser: turns short gym notes into data. It needs no AI and no network.
// Weights come back in kilograms (w) with the unit the person typed (unit).
import { findExercise, norm } from './exercises.js';

export const LB = 0.45359237;
export const toKg = (v, unit) => (unit === 'lb' ? v * LB : v);
export const fromKg = (kg, unit) => (unit === 'lb' ? kg / LB : kg);
export const round = (v, step = 0.1) => Math.round(v / step) * step;

const UNIT = { kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb' };
const NUM = '(\\d+(?:\\.\\d+)?)';

function take(state, re) {
  const m = state.t.match(re);
  if (m) state.t = (state.t.slice(0, m.index) + ' ' + state.t.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
  return m;
}

/**
 * Parses set notes such as "3x8 @ 60kg", "8 reps 135 lb", "100x5", "8,8,6 at 60", "8 60", "bw 12", "30 min 250 kcal".
 * defUnit: the unit to use when the text names none. lastKg: weight to reuse when only reps are given.
 * Returns { sets: [{ reps, w, rpe, min, kcal, bw }], unit } or null.
 */
export function parseSets(text, defUnit = 'kg', lastKg = null) {
  const s = { t: ' ' + norm(text).replace(/×/g, 'x').replace(/(\d)\s*x\s*(\d)/g, '$1x$2') + ' ' };
  let w = null, unit = defUnit, rpe = null, min = null, kcal = null, bw = false;

  let m = take(s, new RegExp('rpe\\s*' + NUM));
  if (m) rpe = +m[1];
  m = take(s, new RegExp(NUM + '\\s*(kcal|cals?|calories)\\b'));
  if (m) kcal = Math.round(+m[1]);
  m = take(s, new RegExp(NUM + '\\s*(minutes|mins?)\\b'));
  if (m) min = +m[1];
  m = take(s, new RegExp(NUM + '\\s*(kgs?|kilos?|lbs?|pounds?)\\b'));
  if (m) { w = +m[1]; unit = UNIT[m[2]]; }
  if (w === null) {
    m = take(s, new RegExp('(?:@|\\bat\\b|\\bwith\\b)\\s*' + NUM));
    if (m) w = +m[1];
  }
  if (take(s, /\b(bw|bodyweight|body weight)\b/)) bw = true;

  let sets = 1, reps = null, repList = null;

  m = take(s, new RegExp(NUM + 'x' + NUM + '(?:x' + NUM + ')?'));
  if (m) {
    const a = +m[1], b = +m[2], c = m[3] != null ? +m[3] : null;
    if (c != null) { sets = a; reps = b; if (w === null) w = c; }
    else if (w !== null || bw) { sets = a; reps = b; }
    else if (a > 20 && b <= 20) { w = a; reps = b; }          // "100x5" = weight x reps
    else if (b > 20 && a <= 20) { reps = a; w = b; }          // "8x60" = reps x weight
    else { sets = a; reps = b; }                               // "3x8" = sets x reps
  }
  if (reps === null) {
    m = take(s, /\b(\d+)(?:\s*,\s*\d+)+\b/);
    if (m) repList = m[0].split(',').map(x => +x.trim());
  }
  if (reps === null && !repList) {
    m = take(s, /\b(\d+)\s*sets?\b/);
    if (m) sets = +m[1];
    m = take(s, /\b(\d+)\s*(reps?|times)\b/);
    if (m) reps = +m[1];
    m = take(s, /\bsets?\s*(?:of\s*)?(\d+)\b/);
    if (m && reps === null) reps = +m[1];
  }
  const nums = (s.t.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  if (reps === null && !repList && nums.length) {
    if (nums.length === 1) {
      if (w === null && !bw && min === null && nums[0] > 30) w = nums[0];
      else reps = nums[0];
    } else {
      const [a, b] = nums;
      if (w === null && !bw) {
        if (a > 30 && b <= 30) { w = a; reps = b; } else { reps = a; w = b; }
      } else reps = a;
    }
  } else if (w === null && !bw && nums.length) {
    w = nums[0];
  }

  if (reps === null && !repList && min === null) return null;
  if (w === null && !bw && lastKg != null && min === null) { w = round(fromKg(lastKg, unit), 0.25); }
  const kg = w === null ? 0 : toKg(w, unit);
  const one = r => ({ reps: r, w: kg, ...(rpe != null && { rpe }), ...(bw && { bw: true }) });
  let out;
  if (repList) out = repList.map(one);
  else if (reps === null) out = [{ reps: 0, w: kg, min, ...(kcal != null && { kcal }) }];
  else out = Array.from({ length: Math.min(sets, 20) }, () => one(reps));
  if (reps !== null && min != null) out = out.map(x => ({ ...x, min }));
  return { sets: out, unit };
}

/** Parses food notes such as "chicken and rice 650 kcal 45g protein". */
export function parseFood(text) {
  const t = norm(text);
  const k = t.match(/(\d+(?:\.\d+)?)\s*(k?cals?|calories|kcal)\b/);
  const p = t.match(/(\d+(?:\.\d+)?)\s*g?\s*(?:of\s*)?(protein|prot|p)\b/) || t.match(/\b(?:protein|p)\s*(\d+(?:\.\d+)?)/);
  const name = t
    .replace(/(\d+(?:\.\d+)?)\s*(k?cals?|calories|kcal)\b/, '')
    .replace(/(\d+(?:\.\d+)?)\s*g?\s*(?:of\s*)?(protein|prot|p)\b/, '')
    .replace(/\b(protein|p)\s*\d+(?:\.\d+)?/, '')
    .replace(/^(i\s+)?(ate|had|eat|food|log food|breakfast:|lunch:|dinner:)\s*/, '')
    .replace(/\s+/g, ' ').trim();
  return { name: name || 'Food', kcal: k ? Math.round(+k[1]) : null, p: p ? Math.round(+p[1]) : null };
}

/** Parses weigh-in notes such as "weighed 82.4", "weight 181.6 lb 18% fat". */
export function parseBody(text, defUnit = 'kg') {
  const t = norm(text);
  const m = t.match(/(\d{2,3}(?:\.\d+)?)\s*(kgs?|kilos?|lbs?|pounds?)?/);
  if (!m) return null;
  const unit = m[2] ? UNIT[m[2]] : defUnit;
  const bf = t.match(/(\d{1,2}(?:\.\d+)?)\s*%/);
  return { w: toKg(+m[1], unit), unit, ...(bf && { bf: +bf[1] }) };
}

const FOOD_WORDS = /\b(ate|eat|had|breakfast|lunch|dinner|snack|meal|kcal|calories|cals?|protein shake)\b/;
const BODY_WORDS = /\b(weigh|weighed|weighing|weight is|my weight|scale|weigh in|weigh-in)\b/;

/**
 * Works out what a message means.
 * ctx: { exercises, unit, currentEx, lastKg }
 * Returns { intent: 'sets'|'food'|'body'|'unknown', ... }
 */
export function parseUtterance(text, ctx) {
  const t = norm(text);
  if (!t) return { intent: 'unknown' };
  const found = findExercise(t, ctx.exercises || []);
  if (!found && BODY_WORDS.test(t)) {
    const b = parseBody(t.replace(BODY_WORDS, ''), ctx.unit);
    if (b) return { intent: 'body', ...b };
  }
  if (!found && FOOD_WORDS.test(t) && !/\b(sets?|reps?|x\d)\b/.test(t)) return { intent: 'food', ...parseFood(t) };
  if (found) {
    const lastKg = found.ex.id === ctx.currentEx?.id ? ctx.lastKg : (ctx.lastKgFor?.(found.ex.id) ?? null);
    const p = parseSets(found.rest, ctx.unit, lastKg);
    return { intent: 'sets', ex: found.ex, sets: p ? p.sets : [], unit: p ? p.unit : ctx.unit };
  }
  if (ctx.currentEx) {
    const p = parseSets(t, ctx.unit, ctx.lastKg);
    if (p) return { intent: 'sets', ex: ctx.currentEx, sets: p.sets, unit: p.unit };
  }
  return { intent: 'unknown' };
}

/** Estimated one-rep max (Epley). */
export const e1rm = (kg, reps) => (reps <= 0 || kg <= 0 ? 0 : reps === 1 ? kg : kg * (1 + reps / 30));
