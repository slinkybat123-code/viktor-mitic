// Reads a Renpho Health CSV export (or any weight CSV) into body entries.
// Renpho column names change between app versions and languages, so columns are found by pattern.
import { LB } from './parse.js';

/** Splits CSV text into rows. Handles quotes, commas in quotes and CRLF. */
export function csvRows(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(x => x.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(x => x.trim() !== '')) rows.push(row);
  return rows;
}

const COLS = [
  ['date', /^(time of measurement|measurement time|date ?time|date|time|timestamp|measured at)/],
  ['time', /^time$/],
  ['w', /^(weight|body weight)\b/],
  ['bf', /^body ?fat/],
  ['muscle', /^(muscle mass|skeletal muscle mass|muscle)\b(?!.*%)/],
  ['water', /^body ?water/],
  ['visceral', /^visceral/],
  ['bmr', /^bmr|basal/],
  ['bmi', /^bmi/],
];

const num = v => {
  const m = String(v || '').replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? +m[0] : null;
};

/** Parses a date such as "2026-11-30 07:12:00", "11/30/2026 7:12 AM", "30.11.2026", "Nov 30, 2026 07:12". */
export function parseDate(d, t = '') {
  const s = (String(d).trim() + ' ' + String(t).trim()).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i);
  let y, mo, da, h = 12, mi = 0;
  if (m) { [y, mo, da] = [+m[1], +m[2], +m[3]]; if (m[4]) { h = +m[4]; mi = +m[5]; if (m[7]) h = h % 12 + (/pm/i.test(m[7]) ? 12 : 0); } }
  else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ ,]+(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?)?/i))) {
    let a = +m[1], b = +m[2];
    // Dots mean day.month.year. Slashes mean month/day/year unless the first number is over 12.
    if (s.includes('.') || a > 12) [da, mo] = [a, b]; else [mo, da] = [a, b];
    y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    if (m[4]) { h = +m[4]; mi = +m[5]; if (m[6]) h = h % 12 + (/pm/i.test(m[6]) ? 12 : 0); }
  } else {
    const x = Date.parse(s);
    return Number.isNaN(x) ? null : x;
  }
  const dt = new Date(y, mo - 1, da, h, mi);
  return Number.isNaN(dt.getTime()) || mo < 1 || mo > 12 ? null : dt.getTime();
}

/**
 * Returns { entries: [{ t, w (kg), bf, muscle (kg), water, visceral, bmr, src }], skipped, unit } or throws with a plain message.
 */
export function parseRenpho(text, defUnit = 'kg') {
  const rows = csvRows(text);
  if (rows.length < 2) throw new Error('The file has no data rows.');
  const head = rows[0].map(h => h.trim().toLowerCase());
  const idx = {};
  head.forEach((h, i) => {
    for (const [k, re] of COLS) if (idx[k] == null && re.test(h)) { idx[k] = i; break; }
  });
  if (idx.date == null) throw new Error('No date column found. Export the CSV from Renpho Health again.');
  if (idx.w == null) throw new Error('No weight column found.');
  const wHead = head[idx.w];
  const unit = /lb/.test(wHead) ? 'lb' : /kg/.test(wHead) ? 'kg' : defUnit;
  const mHead = idx.muscle != null ? head[idx.muscle] : '';
  const mUnit = /lb/.test(mHead) ? 'lb' : /kg/.test(mHead) ? 'kg' : unit;
  const toKg = (v, u) => (v == null ? null : u === 'lb' ? v * LB : v);
  const entries = []; let skipped = 0;
  for (const r of rows.slice(1)) {
    const t = parseDate(r[idx.date], idx.time != null && idx.time !== idx.date ? r[idx.time] : '');
    let w = num(r[idx.w]);
    // A weight value can carry its own unit, such as "182.4lb".
    const u = /lb/i.test(r[idx.w] || '') ? 'lb' : /kg/i.test(r[idx.w] || '') ? 'kg' : unit;
    if (!t || w == null || w <= 0) { skipped++; continue; }
    const e = { t, w: +toKg(w, u).toFixed(2), src: 'renpho' };
    const get = k => (idx[k] != null ? num(r[idx[k]]) : null);
    const bf = get('bf'); if (bf != null && bf > 0) e.bf = bf;
    const mu = get('muscle'); if (mu != null && mu > 0) e.muscle = +toKg(mu, mUnit).toFixed(2);
    const wa = get('water'); if (wa != null && wa > 0) e.water = wa;
    const vi = get('visceral'); if (vi != null && vi > 0) e.visceral = vi;
    const bm = get('bmr'); if (bm != null && bm > 0) e.bmr = bm;
    entries.push(e);
  }
  if (!entries.length) throw new Error('No rows had a date and a weight.');
  entries.sort((a, b) => a.t - b.t);
  return { entries, skipped, unit };
}

/** Adds new entries, skipping any within 2 minutes of one already stored. */
export function mergeBody(existing, incoming) {
  const out = existing.slice();
  let added = 0;
  for (const e of incoming) {
    if (out.some(x => Math.abs(x.t - e.t) < 120000)) continue;
    out.push({ id: 'b' + e.t.toString(36) + Math.random().toString(36).slice(2, 6), ...e });
    added++;
  }
  out.sort((a, b) => a.t - b.t);
  return { body: out, added };
}
