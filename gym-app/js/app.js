import { BUILTIN, SPLITS, fromLibrary, norm } from './exercises.js';
import { fromKg, toKg, round, LB, e1rm } from './parse.js';
import { parseRenpho, mergeBody } from './renpho.js';
import { weeklyTable, weightFactors, confidence, movingAvg, slopePerWeek, strengthSeries, summary, dayKey } from './insights.js';
import { lineChart, bars, esc } from './charts.js';
import { load, save as saveState, persist, uid, DEFAULTS } from './store.js';
import { createCoach } from './coach.js';
import { demoData } from './demo.js';
import * as ai from './ai.js';

{
const LIB_URL = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/dist/exercises.json';
const IMG_URL = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/';
const DAY = 86400000;
const $ = s => document.querySelector(s);
let state = DEFAULTS(), lib = null, libLoading = null, tab = 'coach', installEvt = null;

// ---------- Helpers ----------
const unit = () => state.settings.unit;
const fmtNum = (v, d = 1) => Number(v).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: 0 });
const fmtW = (kg, d = 1) => `${fmtNum(round(fromKg(kg, unit()), d ? 0.1 : 1), d)} ${unit()}`;
const unitStep = () => (unit() === 'lb' ? { kg: 5 * LB, label: '5 lb' } : { kg: 2.5, label: '2.5 kg' });
const save = () => saveState(state);
const time = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const date = (t, o = { weekday: 'short', month: 'short', day: 'numeric' }) => new Date(t).toLocaleDateString(undefined, o);
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const signed = (v, f) => (v > 0 ? '+' : v < 0 ? '−' : '') + f(Math.abs(v));

function exList() {
  const seen = new Set(BUILTIN.map(e => e.id));
  return BUILTIN.concat(state.customEx.filter(e => !seen.has(e.id)));
}
function exById(id) {
  return BUILTIN.find(e => e.id === id) || state.customEx.find(e => e.id === id) || lib?.find(e => e.id === id) || null;
}
function addCustom(name) {
  const clean = String(name).trim().slice(0, 60);
  if (!clean) return null;
  const hit = exList().find(e => norm(e.name) === norm(clean)) || lib?.find(e => norm(e.name) === norm(clean));
  if (hit) return ensureSaved(hit);
  const ex = { id: 'c:' + norm(clean).replace(/ /g, '-'), name: clean[0].toUpperCase() + clean.slice(1), group: 'core', muscles: [], aliases: [] };
  state.customEx.push(ex); save();
  return ex;
}
/** Library exercises are copied into the person's list when used, so they work offline. */
function ensureSaved(ex) {
  if (!ex.lib || state.customEx.some(e => e.id === ex.id)) return ex;
  const { instructions, ...keep } = ex;
  state.customEx.push(keep); save();
  return ex;
}
function loadLib() {
  return libLoading ||= fetch(LIB_URL).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => (lib = d.map(fromLibrary)))
    .catch(e => { libLoading = null; throw e; });
}

function facts() {
  const s = summary(state, exById, kg => fmtW(kg));
  const rows = weeklyTable(state, exById);
  const f = weightFactors(rows, id => exById(id)?.name || id).find(x => x.r < -0.3 && x.key !== 'kcal');
  const today = state.foods.filter(x => x.t >= startOfToday());
  return {
    ...s,
    trendPerWeek: s.trendPerWeek == null ? null : +fromKg(s.trendPerWeek, unit()).toFixed(2),
    trendUnit: unit(),
    topFactor: f ? f.label : null,
    goalWeight: state.settings.goalW ? fmtW(state.settings.goalW) : null,
    kcalTarget: state.settings.kcalTarget, proteinTarget: state.settings.proteinTarget,
    kcalToday: today.reduce((a, x) => a + (x.kcal || 0), 0),
    recentWorkouts: state.workouts.slice(-3).map(w => ({ day: date(w.start), split: w.split, lifts: w.entries.map(e => `${e.name} ${e.sets.length} sets, best ${e.sets.reduce((b, s) => (s.w > b.w ? s : b), e.sets[0]).reps}x${fmtW(e.sets.reduce((b, s) => (s.w > b.w ? s : b), e.sets[0]).w)}`) })),
  };
}

// ---------- Coach chat ----------
const chatEl = $('#chat');
function push(m) {
  m.id = uid('m'); m.t = Date.now();
  state.chat.push(m);
  if (state.chat.length > 80) state.chat.splice(0, state.chat.length - 80);
  renderChat(); save();
  return m;
}
function update(m) { const i = state.chat.findIndex(x => x.id === m.id); if (i >= 0) state.chat[i] = m; renderChat(); save(); }
function remove(m) { state.chat = state.chat.filter(x => x.id !== m.id); renderChat(); }
function renderChat() {
  const lastCoach = state.chat.map(m => m.from).lastIndexOf('coach');
  chatEl.innerHTML = state.chat.map((m, i) => {
    const cls = ['msg', m.from, m.pr && 'pr', m.summary && 'summary', m.thinking && 'thinking'].filter(Boolean).join(' ');
    const chips = m.chips?.length ? `<div class="chips${i === lastCoach && i === state.chat.length - 1 ? '' : ' old'}">${m.chips.map((c, j) => `<button class="chip" data-m="${i}" data-c="${j}">${esc(c.l)}</button>`).join('')}</div>` : '';
    return `<div class="${cls}">${esc(m.text)}</div>${chips}`;
  }).join('');
  if (tab === 'coach') requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight }));
  renderPad();
}
chatEl.addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  const m = state.chat[+b.dataset.m], c = m?.chips?.[+b.dataset.c];
  if (c) { m.chips = []; coach.act(c.a, c.d, c.l); }
});
$('#composer').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#msg').value; $('#msg').value = '';
  const last = state.chat[state.chat.length - 1]; if (last?.chips) last.chips = [];
  coach.text(v);
});

// ---------- Set pad ----------
function renderPad() {
  const S = coach?.state;
  const ex = S?.mode === 'set' && S.exId ? exById(S.exId) : null;
  const show = !!ex && !ex.cardio && !!state.active;
  $('#pad').hidden = !show;
  if (!show) { $('#pad').dataset.ex = ''; return; }
  $('#padUnit').textContent = unit();
  const entry = state.active.entries.find(e => e.exId === ex.id);
  $('#padEx').textContent = `${ex.name} · set ${(entry?.sets.length || 0) + 1}`;
  if ($('#pad').dataset.ex !== ex.id + ':' + (entry?.sets.length || 0)) {
    $('#pad').dataset.ex = ex.id + ':' + (entry?.sets.length || 0);
    const s = coach.lastSet() || coach.history(ex.id)?.sets[0];
    $('#padReps').value = s?.reps || 8;
    $('#padW').value = s ? fmtNum(round(fromKg(s.w, unit()), 0.25), 2).replace(/,/g, '') : 0;
  }
}
$('#pad').addEventListener('click', e => {
  const b = e.target.closest('[data-step]'); if (!b) return;
  const d = +b.dataset.d;
  if (b.dataset.step === 'reps') $('#padReps').value = Math.max(0, (parseInt($('#padReps').value) || 0) + d);
  else { const step = unit() === 'lb' ? 5 : 2.5; $('#padW').value = Math.max(0, round((parseFloat($('#padW').value) || 0) + d * step, 0.25)); }
});
$('#padLog').addEventListener('click', () => {
  const reps = parseInt($('#padReps').value) || 0;
  const w = parseFloat(String($('#padW').value).replace(',', '.')) || 0;
  if (reps <= 0) return $('#padReps').focus();
  const last = state.chat[state.chat.length - 1]; if (last?.chips) last.chips = [];
  coach.padLog(reps, toKg(w, unit()), w === 0 && !!exById(coach.state.exId)?.bw);
});

// ---------- Rest timer ----------
let restEnd = 0, restTick = null;
function startRest(sec = state.settings.rest) {
  if (!sec) return;
  restEnd = Date.now() + sec * 1000;
  $('#rest').hidden = false; $('#rest').classList.remove('done');
  clearInterval(restTick); restTick = setInterval(tickRest, 250); tickRest();
}
function tickRest() {
  const left = Math.ceil((restEnd - Date.now()) / 1000);
  if (left <= 0) {
    clearInterval(restTick);
    $('#restT').textContent = 'Go';
    $('#rest').classList.add('done');
    try { navigator.vibrate?.([200, 100, 200]); } catch {}
    beep();
    setTimeout(() => { if (Date.now() >= restEnd) $('#rest').hidden = true; }, 6000);
    return;
  }
  $('#restT').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}
let actx = null;
function beep() {
  try {
    actx ||= new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.15, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.5);
    o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.5);
  } catch {}
}
$('#restAdd').addEventListener('click', () => { restEnd = Math.max(restEnd, Date.now()) + 30000; $('#rest').classList.remove('done'); clearInterval(restTick); restTick = setInterval(tickRest, 250); tickRest(); });
$('#restSkip').addEventListener('click', () => { clearInterval(restTick); $('#rest').hidden = true; });

// ---------- Header stats ----------
function renderStats() {
  const b = state.body, last = b[b.length - 1];
  const recent = b.filter(x => x.t > Date.now() - 28 * DAY).map(x => ({ t: x.t, v: x.w }));
  const slope = slopePerWeek(recent);
  const kcal = state.foods.filter(x => x.t >= startOfToday()).reduce((a, x) => a + (x.kcal || 0), 0);
  const wk = state.workouts.filter(w => w.start >= Date.now() - 7 * DAY).length;
  $('#stats').innerHTML =
    `<div class="stat"><b>${last ? esc(fmtW(last.w)) : '—'}</b><small>${slope == null ? 'weight' : `<span class="${slope < 0 ? 'dn' : 'up'}">${esc(signed(slope, v => fmtW(v)))}</span>/wk`}</small></div>` +
    `<div class="stat"><b>${fmtNum(kcal, 0)}</b><small>of ${fmtNum(state.settings.kcalTarget, 0)} kcal</small></div>` +
    `<div class="stat"><b>${wk}</b><small>workouts 7d</small></div>`;
}

// ---------- Tabs ----------
function go(t) {
  tab = t;
  document.querySelectorAll('.view').forEach(v => (v.hidden = v.dataset.view !== t));
  document.querySelectorAll('#tabs button').forEach(b => (b.dataset.tab === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
  renderTab();
  if (t === 'coach') window.scrollTo({ top: document.body.scrollHeight }); else window.scrollTo({ top: 0 });
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); });
function renderTab() {
  renderStats();
  if (tab === 'log') renderLog();
  if (tab === 'food') renderFood();
  if (tab === 'body') renderBody();
  if (tab === 'progress') renderProgress();
}
function refresh() { renderStats(); renderPad(); if (tab !== 'coach') renderTab(); }

// ---------- Workouts ----------
const setTxt = s => (s.min ? `${fmtNum(s.min, 0)} min${s.kcal ? ` · ${s.kcal} kcal` : ''}` : `${s.reps} × ${s.bw && !s.w ? 'BW' : fmtW(s.w)}`);
const vol = w => w.entries.reduce((a, e) => a + e.sets.reduce((b, s) => b + (s.w || 0) * (s.reps || 0), 0), 0);
let histShown = 20;
function renderLog() {
  const a = state.active;
  $('#activeCard').innerHTML = a
    ? `<h2>Workout in progress</h2><p class="note">${esc(SPLITS[a.split]?.label || 'Custom')} · started ${time(a.start)}</p>
      ${a.entries.map((e, ei) => `<div class="item"><div class="grow"><b>${esc(e.name)}</b>${e.sets.map((s, si) => `<div class="set-row"><span class="sets">Set ${si + 1}: ${esc(setTxt(s))}</span><button class="x" data-del-set="${ei}:${si}" aria-label="Delete set">×</button></div>`).join('') || '<small>No sets yet</small>'}</div></div>`).join('') || '<p class="note">No exercises yet.</p>'}
      <div class="chips" style="margin-top:12px"><button class="btn primary" data-do="continue">Continue in coach</button><button class="btn" data-do="finish">Finish and save</button><button class="btn danger" data-do="discard">Discard</button></div>`
    : `<h2>Ready to train?</h2><p class="note">The coach walks you through it: pick a split, pick exercises, log sets.</p><button class="btn primary" data-do="start">Start a workout</button>`;
  const ws = state.workouts.slice().reverse();
  $('#history').innerHTML = ws.length ? ws.slice(0, histShown).map(w => `
    <details class="wk"><summary><div class="grow" style="flex:1"><b>${esc(date(w.start))}</b> <span class="tag ${esc(w.split)}">${esc(SPLITS[w.split]?.label || 'Custom')}</span><br><small class="sets">${w.entries.length} exercises · ${w.entries.reduce((x, e) => x + e.sets.length, 0)} sets · ${esc(fmtW(vol(w), 0))}${w.end ? ` · ${Math.round((w.end - w.start) / 60000)} min` : ''}${w.demo ? ' · sample' : ''}</small></div></summary>
    <div class="in">${w.entries.map(e => `<div class="item"><div class="grow"><b>${esc(e.name)}</b><div class="sets">${e.sets.map(s => esc(setTxt(s))).join(' · ')}</div></div></div>`).join('')}
    <button class="btn danger small" data-del-w="${esc(w.id)}">Delete workout</button></div></details>`).join('') +
    (ws.length > histShown ? `<button class="btn ghost" data-do="more">Show more</button>` : '')
    : `<div class="empty">No workouts yet. Start one from the coach, or load sample data in settings to look around.</div>`;
}
$('#v-log').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.delSet) { const [ei, si] = t.dataset.delSet.split(':').map(Number); state.active.entries[ei].sets.splice(si, 1); save(); renderLog(); renderPad(); }
  if (t.dataset.delW && confirm('Delete this workout?')) { state.workouts = state.workouts.filter(w => w.id !== t.dataset.delW); save(); refresh(); }
  const d = t.dataset.do;
  if (d === 'more') { histShown += 20; renderLog(); }
  if (d === 'continue') { go('coach'); coach.act('resume'); }
  if (d === 'start') { go('coach'); coach.act('start', null, 'Start a workout'); }
  if (d === 'finish') { go('coach'); coach.act('finish', null, 'Finish workout'); }
  if (d === 'discard' && confirm('Discard this workout? Its sets will be lost.')) { state.active = null; save(); coach.greet(); refresh(); }
});
$('#libBtn').addEventListener('click', () => openLibrary());

// ---------- Exercise library ----------
const sheet = $('#sheet'), sheetIn = $('#sheetIn');
function openSheet(html) { sheetIn.innerHTML = html; if (!sheet.open) sheet.showModal(); sheetIn.scrollTop = 0; }
sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });

function openLibrary(pick) {
  let q = '', g = 'all';
  const draw = () => {
    const all = lib ? exList().filter(e => !e.lib).concat(lib) : exList();
    const used = new Set(state.workouts.flatMap(w => w.entries.map(e => e.exId)));
    const nq = norm(q);
    const list = all.filter(e => (g === 'all' || (g === 'mine' ? used.has(e.id) : e.group === g)) && (!nq || norm(e.name).includes(nq) || (e.aliases || []).some(a => norm(a).includes(nq)) || (e.equip && norm(e.equip).includes(nq))));
    $('#libList').innerHTML = list.slice(0, 80).map(e => `<button class="lib-item" data-id="${esc(e.id)}">${e.images?.length ? `<img loading="lazy" alt="" src="${esc(IMG_URL + e.images[0])}">` : '<span class="ph"></span>'}<span class="grow"><b>${esc(e.name)}</b><br><small class="sets">${esc([e.group, e.equip, e.level].filter(Boolean).join(' · '))}</small></span></button>`).join('')
      + (list.length > 80 ? `<p class="note">${list.length - 80} more. Search to narrow the list.</p>` : '') + (list.length ? '' : '<p class="note">No match. Type the name in the coach to add it as your own exercise.</p>');
  };
  openSheet(`<div class="sheet-top"><h2>${pick ? 'Pick an exercise' : 'Exercise library'}</h2><button class="btn small" data-close>Close</button></div>
    <input id="libQ" type="search" placeholder="Search 876 exercises" aria-label="Search exercises">
    <div class="filters">${['all', 'mine', 'push', 'pull', 'legs', 'core', 'cardio'].map(x => `<button class="chip" data-g="${x}" aria-pressed="${x === 'all'}">${x === 'all' ? 'All' : x === 'mine' ? 'Used' : x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div>
    <p class="note" id="libNote">${lib ? '' : 'Loading the full library…'}</p><div class="lib-list" id="libList"></div>`);
  draw();
  if (!lib) loadLib().then(() => { $('#libNote') && ($('#libNote').textContent = ''); sheet.open && $('#libList') && draw(); })
    .catch(() => { $('#libNote') && ($('#libNote').textContent = 'The full library could not load (no connection?). Showing the built-in list.'); });
  $('#libQ').addEventListener('input', e => { q = e.target.value; draw(); });
  sheetIn.querySelector('.filters').addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (!b) return; g = b.dataset.g;
    sheetIn.querySelectorAll('[data-g]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw();
  });
  $('#libList').addEventListener('click', e => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    const ex = exById(b.dataset.id) || lib?.find(x => x.id === b.dataset.id);
    if (pick) { ensureSaved(ex); sheet.close(); pick(ex.id); } else showExercise(ex);
  });
}
function showExercise(ex) {
  const full = lib?.find(x => x.id === ex.id) || ex;
  const series = strengthSeries(state.workouts, ex.id);
  openSheet(`<div class="sheet-top"><h2>${esc(full.name)}</h2><button class="btn small" data-close>Close</button></div>
    ${full.images?.length ? `<div class="lib-imgs">${full.images.map(i => `<img loading="lazy" alt="${esc(full.name)}" src="${esc(IMG_URL + i)}">`).join('')}</div>` : ''}
    <p class="note">${esc([full.group, full.equip, full.level, (full.muscles || []).join(', ')].filter(Boolean).join(' · '))}</p>
    ${series.length > 1 ? '<h3>Your estimated 1RM</h3><div class="fig short" id="exChart"></div>' : series.length ? `<p>Best estimated 1RM: <b>${esc(fmtW(series[0].v))}</b></p>` : ''}
    ${full.instructions?.length ? `<h3>How to do it</h3><ol class="steps">${full.instructions.map(i => `<li>${esc(i)}</li>`).join('')}</ol>` : ''}
    <button class="btn primary" id="exLog">Log this now</button>`);
  if (series.length > 1) lineChart($('#exChart'), [{ points: series.map(p => ({ t: p.t, v: fromKg(p.v, unit()) })), cls: 'blue', dots: true }], { fmt: v => fmtNum(v, 0) });
  $('#exLog').addEventListener('click', () => { ensureSaved(ex); sheet.close(); go('coach'); coach.act('ex', ex.id, ex.name); });
}

// ---------- Food ----------
function renderFood() {
  const t0 = startOfToday();
  const today = state.foods.filter(f => f.t >= t0).sort((a, b) => a.t - b.t);
  const kcal = today.reduce((a, f) => a + (f.kcal || 0), 0), p = today.reduce((a, f) => a + (f.p || 0), 0);
  const { kcalTarget: kt, proteinTarget: pt } = state.settings;
  $('#foodToday').innerHTML = `<h2>Today</h2>
    <div class="kpis"><div class="kpi"><small>Eaten</small><b>${fmtNum(kcal, 0)}</b> <span>kcal</span><div class="meter"><i class="${kcal > kt ? 'over' : ''}" style="width:${Math.min(100, kcal / kt * 100)}%"></i></div><span>${kcal <= kt ? `${fmtNum(kt - kcal, 0)} left of ${fmtNum(kt, 0)}` : `${fmtNum(kcal - kt, 0)} over ${fmtNum(kt, 0)}`}</span></div>
    <div class="kpi"><small>Protein</small><b>${fmtNum(p, 0)}</b> <span>g</span><div class="meter"><i style="width:${Math.min(100, p / pt * 100)}%"></i></div><span>target ${fmtNum(pt, 0)} g</span></div></div>
    <div style="margin-top:10px">${today.map(f => `<div class="item"><div class="grow">${esc(f.name)}<small>${time(f.t)}${f.p ? ` · ${f.p} g protein` : ''}</small></div><span class="num">${fmtNum(f.kcal, 0)}</span><button class="x" data-del-f="${esc(f.id)}" aria-label="Delete">×</button></div>`).join('') || '<div class="empty">Nothing logged today. Add food below, or tell the coach "ate oats 450 kcal 30p".</div>'}</div>`;
  $('#favs').innerHTML = state.myFoods.length ? state.myFoods.slice(0, 12).map((f, i) => `<button class="chip" data-fav="${i}">${esc(f.name)} · ${f.kcal}</button><button class="x" data-unfav="${i}" aria-label="Remove favourite">×</button>`).join('') : '';
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(t0 - i * DAY + 12 * 3600000), k = dayKey(d.getTime());
    const v = state.foods.filter(f => dayKey(f.t) === k).reduce((a, f) => a + (f.kcal || 0), 0);
    days.push({ label: i === 0 ? 'Today' : date(d.getTime(), { weekday: 'short', day: 'numeric' }), value: v, text: v ? fmtNum(v, 0) : '—', cls: v > kt * 1.05 ? 'over' : v ? 'good' : '' });
  }
  $('#foodDays').innerHTML = bars(days, Math.max(kt * 1.3, ...days.map(d => d.value))) + `<p class="note">Green: at or under your ${fmtNum(kt, 0)} kcal target. Red: over it.</p>`;
}
$('#v-food').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.delF) { state.foods = state.foods.filter(f => f.id !== t.dataset.delF); save(); refresh(); }
  if (t.dataset.fav) { const f = state.myFoods[+t.dataset.fav]; state.foods.push({ id: uid('f'), t: Date.now(), name: f.name, kcal: f.kcal, p: f.p || 0 }); save(); refresh(); }
  if (t.dataset.unfav) { state.myFoods.splice(+t.dataset.unfav, 1); save(); renderFood(); }
});
$('#foodForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const item = { name: String(f.get('name')).trim().slice(0, 60), kcal: Math.round(+f.get('kcal') || 0), p: Math.round(+f.get('p') || 0) };
  if (!item.name || !item.kcal) return;
  state.foods.push({ id: uid('f'), t: Date.now(), ...item });
  if (f.get('fav') && !state.myFoods.some(x => x.name === item.name)) state.myFoods.unshift(item);
  save(); e.target.reset(); refresh();
});

// ---------- Body ----------
function renderBody() {
  const b = state.body, last = b[b.length - 1];
  const pts = b.map(x => ({ t: x.t, v: fromKg(x.w, unit()) }));
  const avg = movingAvg(pts, 7);
  const slope = slopePerWeek(pts.filter(p => p.t > Date.now() - 28 * DAY));
  const lastBf = [...b].reverse().find(x => x.bf), lastMu = [...b].reverse().find(x => x.muscle);
  $('#bodyHead').innerHTML = last ? `<div class="kpis">
      <div class="kpi"><small>Latest · ${esc(date(last.t))}</small><b>${esc(fmtNum(round(fromKg(last.w, unit())), 1))}</b> <span>${unit()}</span></div>
      <div class="kpi"><small>7-day average</small><b>${esc(fmtNum(avg[avg.length - 1].v, 1))}</b> <span>${unit()}</span></div>
      <div class="kpi"><small>4-week trend</small><b class="${slope < 0 ? 'dn' : 'up'}">${slope == null ? '—' : esc(signed(slope, v => fmtNum(v, 2)))}</b> <span>${unit()}/wk</span></div>
      ${lastBf ? `<div class="kpi"><small>Body fat</small><b>${esc(fmtNum(lastBf.bf, 1))}</b> <span>%</span></div>` : ''}
      ${lastMu ? `<div class="kpi"><small>Muscle mass</small><b>${esc(fmtNum(fromKg(lastMu.muscle, unit()), 1))}</b> <span>${unit()}</span></div>` : ''}</div>`
    : `<div class="empty">No weigh-ins yet. Import your Renpho file or add one below.</div>`;
  lineChart($('#wChart'), [{ points: pts, cls: 'raw', dots: true }, { points: avg, cls: 'avg' }], { fmt: v => fmtNum(v, 1), goal: state.settings.goalW ? fromKg(state.settings.goalW, unit()) : null });
  const bf = b.filter(x => x.bf).map(x => ({ t: x.t, v: x.bf }));
  $('#bfBand').hidden = bf.length < 2;
  if (bf.length >= 2) lineChart($('#bfChart'), [{ points: bf, cls: 'raw', dots: true }, { points: movingAvg(bf, 7), cls: 'blue' }], { fmt: v => fmtNum(v, 1) });
  $('#bodyForm').querySelector('[name=w]').placeholder = unit() === 'lb' ? '182.4' : '82.4';
  $('#bodyList').innerHTML = b.slice(-20).reverse().map(x => `<div class="item"><div class="grow">${esc(date(x.t))}<small>${time(x.t)} · ${x.src === 'renpho' ? 'Renpho' : 'manual'}${x.bf ? ` · ${x.bf}% fat` : ''}${x.demo ? ' · sample' : ''}</small></div><span class="num">${esc(fmtW(x.w))}</span><button class="x" data-del-b="${esc(x.id)}" aria-label="Delete">×</button></div>`).join('') || '<p class="note">None yet.</p>';
}
$('#v-body').addEventListener('click', e => {
  const t = e.target.closest('[data-del-b]'); if (!t) return;
  state.body = state.body.filter(x => x.id !== t.dataset.delB); save(); refresh();
});
$('#renphoFile').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const note = $('#importNote');
  try {
    const r = parseRenpho(await file.text(), unit());
    const m = mergeBody(state.body, r.entries);
    state.body = m.body; save(); refresh();
    note.textContent = `Imported ${m.added} new weigh-ins (${r.entries.length - m.added} already here${r.skipped ? `, ${r.skipped} rows without a weight skipped` : ''}). File unit: ${r.unit}.`;
    coach.act('home');
  } catch (err) { note.textContent = 'Import failed: ' + err.message; }
});
$('#bodyForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const w = parseFloat(String(f.get('w')).replace(',', '.')), bf = parseFloat(String(f.get('bf')).replace(',', '.'));
  if (!(w > 20)) return;
  state.body.push({ id: uid('b'), t: Date.now(), w: +toKg(w, unit()).toFixed(2), ...(bf > 0 && { bf }), src: 'manual' });
  state.body.sort((a, b) => a.t - b.t); save(); e.target.reset(); refresh();
});

// ---------- Progress ----------
function renderProgress() {
  const b = state.body;
  const rows = weeklyTable(state, exById);
  const pts = b.map(x => ({ t: x.t, v: x.w }));
  const slope = slopePerWeek(pts.filter(p => p.t > Date.now() - 28 * DAY));
  let head = 'Log a few weeks of weigh-ins and workouts to see your progress.';
  if (pts.length >= 2) {
    const first = movingAvg(pts, 7)[Math.min(6, pts.length - 1)], lastAvg = movingAvg(pts, 7).at(-1);
    const d = lastAvg.v - first.v, wks = Math.max(1, Math.round((lastAvg.t - first.t) / (7 * DAY)));
    head = `${d < 0 ? 'Down' : 'Up'} ${fmtW(Math.abs(d))} in ${wks} week${wks > 1 ? 's' : ''}`;
  }
  const last4 = state.workouts.filter(w => w.start > Date.now() - 28 * DAY).length;
  const f = facts();
  $('#progHead').innerHTML = `<p class="headline">${esc(head)}</p>
    <div class="kpis"><div class="kpi"><small>Trend (4 weeks)</small><b class="${slope < 0 ? 'dn' : 'up'}">${slope == null ? '—' : esc(signed(fromKg(slope, unit()), v => fmtNum(v, 2)))}</b> <span>${unit()}/wk</span></div>
    <div class="kpi"><small>Workouts a week</small><b>${fmtNum(last4 / 4, 1)}</b> <span>last 4 wks</span></div>
    <div class="kpi"><small>Calories a day</small><b>${f.kcalAvg7d ? fmtNum(f.kcalAvg7d, 0) : '—'}</b> <span>last 7 days</span></div></div>`;

  const factors = weightFactors(rows, id => exById(id)?.name || id);
  const usable = rows.filter(r => r.change != null).length;
  if (usable < 4 || !factors.length) {
    $('#factors').innerHTML = `<div class="empty">This needs at least 4 weeks that have weigh-ins in back-to-back weeks, plus workouts. You have ${usable}. Keep logging, or load sample data in settings to see how it works.</div>`;
  } else {
    const good = factors.filter(x => x.r < -0.15).slice(0, 4), bad = factors.filter(x => x.r > 0.15).slice(-2).reverse();
    const ch = v => (v == null ? '—' : `${signed(fromKg(v, unit()), x => fmtNum(x, 2))} ${unit()}/wk`);
    const card = x => {
      const mx = Math.max(Math.abs(x.hiChange || 0), Math.abs(x.loChange || 0), 0.01);
      return `<div class="factor"><span class="conf ${confidence(x)}">${confidence(x)} link</span><b>${esc(x.label)}</b>
      <p>Weeks with more of this were followed by a weight change of <b>${esc(ch(x.hiChange))}</b>, against <b>${esc(ch(x.loChange))}</b> in weeks with less.</p>
      <div class="vs"><span>More</span><span class="bar-track"><span class="bar ${x.hiChange < 0 ? 'good' : 'over'}" style="width:${Math.abs(x.hiChange || 0) / mx * 100}%"></span></span><span>${x.hiN} wks</span>
      <span>Less</span><span class="bar-track"><span class="bar ${x.loChange < 0 ? 'good' : 'over'}" style="width:${Math.abs(x.loChange || 0) / mx * 100}%"></span></span><span>${x.loN} wks</span></div></div>`;
    };
    $('#factors').innerHTML = (good.length ? '<h3 style="margin-top:0">Linked to losing weight</h3>' + good.map(card).join('') : '<p>No habit lines up with weight loss yet.</p>')
      + (bad.length ? '<h3>Linked to gaining or holding</h3>' + bad.map(card).join('') : '')
      + `<p class="note">Based on ${usable} weeks. This shows what moved together, not what caused it. Calories in versus out drive most fat loss; training mostly protects muscle and burns some extra. Results firm up after about 12 weeks of data.</p>`;
  }

  const counts = {};
  for (const w of state.workouts) for (const e of w.entries) if (!exById(e.exId)?.cardio) counts[e.exId] = (counts[e.exId] || 0) + 1;
  const lifts = Object.entries(counts).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  const sel = $('#liftSel');
  const keep = sel.value;
  sel.innerHTML = lifts.map(([id]) => `<option value="${esc(id)}">${esc(exById(id)?.name || id)}</option>`).join('');
  if (keep && lifts.some(([id]) => id === keep)) sel.value = keep;
  const id = sel.value;
  const series = id ? strengthSeries(state.workouts, id) : [];
  lineChart($('#sChart'), [{ points: series.map(p => ({ t: p.t, v: fromKg(p.v, unit()) })), cls: 'blue', dots: true }], { fmt: v => fmtNum(v, 0) });
  $('#lifts').innerHTML = lifts.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Lift</th><th>Best est. 1RM</th><th>4-week change</th><th>Sessions</th></tr></thead><tbody>${lifts.slice(0, 10).map(([lid, n]) => {
    const s = strengthSeries(state.workouts, lid), best = Math.max(...s.map(p => p.v));
    const old = s.filter(p => p.t < Date.now() - 28 * DAY).at(-1), now = s.at(-1);
    return `<tr><td>${esc(exById(lid)?.name || lid)}</td><td>${esc(fmtW(best))}</td><td>${old ? esc(signed(now.v - old.v, v => fmtW(v))) : '—'}</td><td>${n}</td></tr>`;
  }).join('')}</tbody></table></div>` : '';

  const wk = rows.slice(-12).reverse();
  $('#weeks').innerHTML = `<thead><tr><th>Week of</th><th>Avg weight</th><th>Next-week change</th><th>Workouts</th><th>Sets</th><th>Cardio</th><th>kcal/day</th></tr></thead><tbody>${wk.map(r => `<tr><td>${esc(date(r.week, { month: 'short', day: 'numeric' }))}</td><td>${r.avgW ? esc(fmtW(r.avgW)) : '—'}</td><td>${r.change == null ? '—' : esc(signed(r.change, v => fmtW(v)))}</td><td>${r.sessions}</td><td>${r.sets}</td><td>${r.cardioMin ? fmtNum(r.cardioMin, 0) + ' min' : '—'}</td><td>${r.avgKcal ? fmtNum(r.avgKcal, 0) : '—'}</td></tr>`).join('') || '<tr><td colspan="7">No data yet.</td></tr>'}</tbody>`;
}
$('#liftSel').addEventListener('change', renderProgress);

// ---------- Settings ----------
async function openSettings() {
  const s = state.settings;
  const sup = await ai.support();
  const has = sup.ok ? await ai.cached(s.model) : false;
  const hasDemo = state.workouts.some(w => w.demo) || state.body.some(b => b.demo);
  openSheet(`<div class="sheet-top"><h2>Settings</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="setForm">
      <label>Units<select name="unit"><option value="kg"${s.unit === 'kg' ? ' selected' : ''}>kg</option><option value="lb"${s.unit === 'lb' ? ' selected' : ''}>lb</option></select></label>
      <label>Goal weight (${s.unit})<input name="goalW" inputmode="decimal" value="${s.goalW ? round(fromKg(s.goalW, s.unit), 0.1) : ''}" placeholder="optional"></label>
      <label>Calories a day<input name="kcalTarget" inputmode="numeric" value="${s.kcalTarget}"></label>
      <label>Protein a day (g)<input name="proteinTarget" inputmode="numeric" value="${s.proteinTarget}"></label>
      <label>Rest timer (seconds, 0 = off)<input name="rest" inputmode="numeric" value="${s.rest}"></label>
      <button class="btn primary">Save</button>
    </form>
    <h3>AI coach (runs on this phone)</h3>
    <div class="ai-box">
      ${sup.ok ? `<label class="note">Model<select id="aiModel">${Object.entries(ai.MODELS).map(([k, m]) => `<option value="${k}"${k === s.model ? ' selected' : ''}>${esc(m.label)}: ${esc(m.size)}, ${esc(m.ram)}</option>`).join('')}</select></label>
      <p class="note">${ai.ready() ? 'Running now.' : has ? 'Downloaded. Tap Start to load it.' : 'Not downloaded yet. The first start downloads it once (use Wi-Fi); after that it works offline.'} It reads your notes, estimates food calories and answers questions. Your data never leaves the phone.</p>
      <div class="chips" style="margin-top:8px"><button class="btn primary" id="aiStart"${ai.ready() ? ' disabled' : ''}>${ai.ready() ? 'Running' : has ? 'Start AI coach' : 'Download and start'}</button>
      ${has ? '<button class="btn danger" id="aiDel">Delete model</button>' : ''}</div>
      <label class="check" style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="aiAuto" style="width:22px;min-height:22px"${s.aiAuto ? ' checked' : ''}> Start the AI coach when the app opens</label>
      <div class="progress" id="aiProg" hidden><i></i></div><p class="note" id="aiNote"></p>`
      : `<p class="note">${esc(sup.why)} The coach still works without it: chips, the set pad and short notes like "bench 3x8 @ 60".</p>`}
    </div>
    <h3>Your data</h3>
    <p class="note">Everything is stored on this phone only. Export a backup now and then.</p>
    <div class="chips" style="margin-top:8px">
      <button class="btn" id="exportBtn">Export backup</button>
      <label class="btn file">Import backup<input type="file" id="importFile" accept=".json,application/json" hidden></label>
      ${installEvt ? '<button class="btn" id="installBtn">Install app</button>' : ''}
      ${hasDemo ? '<button class="btn" id="demoOff">Remove sample data</button>' : '<button class="btn" id="demoOn">Load sample data</button>'}
      <button class="btn danger" id="wipe">Delete all data</button>
    </div>
    <p class="note" id="dataNote"></p>
    <h3>Credits</h3>
    <p class="note">Exercise library and photos: free-exercise-db (public domain). On-device AI: WebLLM (Apache-2.0) running Qwen3 (Apache-2.0). Estimated 1RM: Epley formula.</p>`);

  $('#setForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target), u = f.get('unit');
    const gw = parseFloat(String(f.get('goalW')).replace(',', '.'));
    Object.assign(s, { goalW: gw > 0 ? toKg(gw, s.unit) : null, unit: u, kcalTarget: Math.max(800, +f.get('kcalTarget') || 2200), proteinTarget: Math.max(0, +f.get('proteinTarget') || 0), rest: Math.max(0, Math.min(600, +f.get('rest') || 0)) });
    save(); sheet.close(); refresh(); renderTab();
  });
  if (sup.ok) {
    $('#aiModel').addEventListener('change', e => { s.model = e.target.value; save(); openSettings(); });
    $('#aiAuto').addEventListener('change', e => { s.aiAuto = e.target.checked; save(); });
    $('#aiStart').addEventListener('click', async () => {
      $('#aiStart').disabled = true; $('#aiProg').hidden = false;
      try {
        await loadAI(p => { $('#aiProg i').style.width = p.pct + '%'; $('#aiNote').textContent = `${p.pct}% · ${p.text.slice(0, 120)}`; });
        $('#aiNote').textContent = 'The AI coach is running.'; $('#aiStart').textContent = 'Running';
      } catch (err) { $('#aiNote').textContent = 'Could not start: ' + err.message; $('#aiStart').disabled = false; }
    });
    $('#aiDel')?.addEventListener('click', async () => {
      if (!confirm('Delete the downloaded AI model from this phone?')) return;
      const { deleteModelAllInfoInCache } = await import('https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm');
      const m = ai.MODELS[s.model]; await deleteModelAllInfoInCache(m[sup.f16 ? 'f16' : 'f32']).catch(() => {});
      s.aiAuto = false; save(); openSettings();
    });
  }
  $('#exportBtn').addEventListener('click', () => {
    const { chat, ...data } = state;
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `spotter-backup-${dayKey(Date.now())}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!Array.isArray(d.workouts) || !Array.isArray(d.body)) throw new Error('This is not a Spotter backup.');
      if (!confirm('Replace all data on this phone with the backup?')) return;
      state = { ...DEFAULTS(), ...d, settings: { ...DEFAULTS().settings, ...d.settings }, chat: [] }; coach = makeCoach();
      save(); sheet.close(); coach.greet(); refresh();
    } catch (err) { $('#dataNote').textContent = 'Import failed: ' + err.message; }
  });
  $('#installBtn')?.addEventListener('click', async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; openSettings(); });
  $('#demoOn')?.addEventListener('click', () => {
    const d = demoData();
    state.body = mergeBody(state.body, d.body).body.map(x => ({ ...x, demo: x.demo || d.body.some(y => y.t === x.t) }));
    state.workouts = state.workouts.concat(d.workouts).sort((a, b) => a.start - b.start);
    state.foods = state.foods.concat(d.foods).sort((a, b) => a.t - b.t);
    save(); sheet.close(); go('progress');
  });
  $('#demoOff')?.addEventListener('click', () => {
    state.body = state.body.filter(x => !x.demo); state.workouts = state.workouts.filter(x => !x.demo); state.foods = state.foods.filter(x => !x.demo);
    save(); sheet.close(); refresh();
  });
  $('#wipe').addEventListener('click', () => {
    if (!confirm('Delete all workouts, food, weigh-ins and settings on this phone? This cannot be undone.')) return;
    state = DEFAULTS(); coach = makeCoach(); save(); sheet.close(); coach.greet(); go('coach');
  });
}
$('#settingsBtn').addEventListener('click', openSettings);

async function loadAI(onProgress) {
  await ai.load(state.settings.model, onProgress);
  state.settings.aiAuto = true; save();
}

// ---------- Start ----------
const api = {
  get state() { return state; }, save, push, update, remove, fmtW, unitStep, exList, exById, addCustom, startRest, go, refresh, facts, loadAI,
  openPicker: cb => openLibrary(cb),
  importRenpho: () => $('#renphoFile').click(),
};
const makeCoach = () => createCoach(api);
let coach = makeCoach();

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (['coach', 'log', 'food', 'body', 'progress'].includes(t) && t !== tab) go(t); });

(async () => {
  state = await load();
  state.chat = state.chat.filter(m => !m.thinking);
  coach = makeCoach();
  renderChat();
  const last = state.chat[state.chat.length - 1];
  if (!last || Date.now() - last.t > 120000) {
    if (!state.chat.length) push({ from: 'coach', text: 'I am Spotter, your gym coach. I log workouts, food and weigh-ins, and show what is working. Tap an answer or type a short note.' });
    coach.greet();
  }
  const t = location.hash.slice(1);
  go(['coach', 'log', 'food', 'body', 'progress'].includes(t) ? t : 'coach');
  persist();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (state.settings.aiAuto && (await ai.cached(state.settings.model))) ai.load(state.settings.model).catch(() => {});
})();
}
