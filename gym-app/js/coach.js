// The coach conversation. It asks short questions with tap-to-answer chips,
// reads typed notes with the rule parser, and uses the on-device AI for anything else.
import { SPLITS, findExercise, norm } from './exercises.js';
import { parseUtterance, parseFood, parseBody, parseSets, fromKg, toKg, round, e1rm } from './parse.js';
import { findPRs } from './insights.js';
import { uid } from './store.js';
import * as ai from './ai.js';

const chip = (l, a, d) => ({ l, a, d });
const SPLIT_WORDS = [
  ['push', /\bpush( day| workout)?$|^push\b/], ['pull', /\bpull( day| workout)?$|^pull\b/],
  ['legs', /\b(legs?|leg day)( day| workout)?$|^leg day\b/], ['upper', /\bupper( body)?( day| workout)?$/],
  ['lower', /\blower( body)?( day| workout)?$/], ['full', /\bfull body\b/], ['cardio', /\bcardio( day| session)?$/],
];

export function createCoach(api) {
  // api: { state, save, push(msg), update(msg), fmtW(kg), unitStep(), exList(), exById(id), startRest(), go(tab), openPicker(cb), loadAI(), facts(), refresh() }
  const S = { mode: 'idle', exId: null, foodDraft: null, pending: null };
  const st = () => api.state;
  const unit = () => st().settings.unit;
  const say = (text, chips = [], extra = {}) => api.push({ from: 'coach', text, chips, ...extra });
  const me = text => api.push({ from: 'me', text });

  const active = () => st().active;
  const curEntry = () => active()?.entries.find(e => e.exId === S.exId);
  const lastSet = () => { const e = curEntry(); return e?.sets[e.sets.length - 1] || null; };

  /** Sets from the last earlier workout that had this exercise. */
  function history(exId) {
    const ws = st().workouts;
    for (let i = ws.length - 1; i >= 0; i--) {
      const e = ws[i].entries.find(x => x.exId === exId);
      if (e && e.sets.length) return { sets: e.sets, t: ws[i].start };
    }
    return null;
  }
  const lastKgFor = id => { const h = history(id); return h ? h.sets[h.sets.length - 1].w : null; };
  const setText = s => (s.min ? `${s.min} min` : `${s.reps} × ${s.bw && !s.w ? 'BW' : api.fmtW(s.w)}`);

  function greet() {
    S.mode = 'idle'; S.exId = null;
    const a = active();
    const h = new Date().getHours();
    const hi = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    if (a) {
      const n = a.entries.reduce((x, e) => x + e.sets.length, 0);
      return say(`${hi}. Your ${SPLITS[a.split]?.label || 'workout'} session is still open: ${n} sets logged. Carry on?`,
        [chip('Resume workout', 'resume'), chip('Finish it', 'finish'), chip('Log food', 'food'), chip('Log weigh-in', 'body')]);
    }
    say(`${hi}. What are we doing today?`,
      [chip('Start a workout', 'start'), chip('Log food', 'food'), chip('Log weigh-in', 'body'), chip('How am I doing?', 'how')]);
  }

  function askSplit() {
    S.mode = 'split';
    say('What are you training?', Object.entries(SPLITS).map(([k, v]) => chip(v.label, 'split', k)).concat(chip('Pick an exercise', 'search')));
  }

  function startWorkout(split) {
    if (!active()) {
      st().active = { id: uid('w'), start: Date.now(), split, entries: [] };
      api.save();
    } else if (split && active().split === 'custom') active().split = split;
    suggest();
  }

  /** Exercises for the chosen split. The ones used most come first. */
  function suggest() {
    S.mode = 'pick'; S.exId = null;
    const a = active();
    const groups = SPLITS[a.split]?.groups;
    const done = new Set(a.entries.map(e => e.exId));
    const count = {};
    for (const w of st().workouts) for (const e of w.entries) count[e.exId] = (count[e.exId] || 0) + 1;
    const list = api.exList().filter(e => !done.has(e.id) && (!groups || groups.includes(e.group)))
      .sort((x, y) => (count[y.id] || 0) - (count[x.id] || 0)).slice(0, 8);
    const chips = list.map(e => chip(e.name, 'ex', e.id)).concat(chip('Search all 876', 'search'));
    if (a.entries.length) chips.push(chip('Finish workout', 'finish'));
    say(a.entries.length ? 'Nice. Which exercise is next?' : `${SPLITS[a.split]?.label || 'Workout'} day. Which exercise first?`, chips);
  }

  function setExercise(id) {
    if (!active()) startWorkout('custom');
    const ex = api.exById(id);
    if (!ex) return say('I could not find that exercise.', [chip('Search', 'search')]);
    S.mode = 'set'; S.exId = id;
    let e = curEntry();
    if (!e) { e = { exId: id, name: ex.name, sets: [] }; active().entries.push(e); api.save(); }
    const h = history(id);
    const last = h ? `Last time: ${h.sets.map(setText).join(', ')}.` : 'First time logging this one.';
    const how = ex.cardio ? 'How many minutes? (add calories if you know them, e.g. "30 min 250 kcal")' : 'Use the pad below, or type it like "8 x 60" or "3x8 @ 60".';
    say(`${ex.name}: set ${e.sets.length + 1}. ${last} ${how}`, setChips(h));
    api.refresh();
  }

  function setChips(h) {
    const ls = lastSet();
    const step = api.unitStep();
    const c = [];
    if (ls && !ls.min) { c.push(chip(`Same again (${setText(ls)})`, 'same')); if (ls.w) c.push(chip(`+${step.label}`, 'adj', step.kg)); }
    else if (h && !h.sets[0].min) c.push(chip(`Repeat ${setText(h.sets[0])}`, 'log', { reps: h.sets[0].reps, w: h.sets[0].w }));
    c.push(chip('Next exercise', 'next'), chip('Finish workout', 'finish'));
    if (ls) c.push(chip('Undo last set', 'undo'));
    return c;
  }

  /** Adds sets to the current exercise, starts the rest timer and asks for the next set. */
  function logSets(sets, exId = S.exId) {
    if (!sets.length) return;
    if (exId !== S.exId || !curEntry()) setExerciseQuiet(exId);
    const e = curEntry();
    const t = Date.now();
    for (const s of sets) e.sets.push({ ...s, t });
    api.save();
    const ex = api.exById(exId);
    const best = Math.max(...sets.map(s => e1rm(s.w, s.reps)));
    const prev = Math.max(0, ...st().workouts.flatMap(w => w.entries.filter(x => x.exId === exId).flatMap(x => x.sets.map(s => e1rm(s.w, s.reps)))));
    const pr = prev > 0 && best > prev + 0.01 ? ' New best for this lift.' : '';
    const what = sets.length > 1 ? `${sets.length} sets of ${setText(sets[0])}` : setText(sets[0]);
    if (!ex?.cardio && !sets[0].min) api.startRest();
    say(`Logged ${ex?.name || 'set'}: ${what}.${pr} Set ${e.sets.length + 1} when you're ready.`, setChips(null), { pr: !!pr });
    api.refresh();
  }
  function setExerciseQuiet(id) {
    if (!active()) { st().active = { id: uid('w'), start: Date.now(), split: 'custom', entries: [] }; }
    const ex = api.exById(id);
    S.mode = 'set'; S.exId = id;
    if (!curEntry()) active().entries.push({ exId: id, name: ex?.name || id, sets: [] });
  }

  function finish() {
    const a = active();
    if (!a) return greet();
    a.entries = a.entries.filter(e => e.sets.length);
    if (!a.entries.length) { st().active = null; api.save(); say('No sets were logged, so I closed the workout without saving it.'); return greet(); }
    a.end = Date.now();
    st().workouts.push(a); st().active = null;
    api.save();
    const sets = a.entries.reduce((x, e) => x + e.sets.length, 0);
    const vol = a.entries.reduce((x, e) => x + e.sets.reduce((y, s) => y + (s.w || 0) * (s.reps || 0), 0), 0);
    const mins = Math.max(1, Math.round((a.end - a.start) / 60000));
    const prs = findPRs(st().workouts, a);
    S.mode = 'idle'; S.exId = null;
    const lines = [`Workout saved: ${a.entries.length} exercises, ${sets} sets, ${api.fmtW(vol, 0)} total volume, ${mins} min.`];
    if (prs.length) lines.push('New bests: ' + prs.map(p => `${p.name} (est. 1RM ${api.fmtW(p.best)})`).join(', ') + '.');
    say(lines.join(' '), [chip('Log food', 'food'), chip('Log weigh-in', 'body'), chip('How am I doing?', 'how')], { summary: true });
    api.refresh();
  }

  function undo() {
    const e = curEntry();
    if (!e || !e.sets.length) return say('Nothing to undo.', setChips(null));
    const s = e.sets.pop(); api.save();
    say(`Removed ${setText(s)}.`, setChips(null)); api.refresh();
  }

  // Food
  function askFood() {
    S.mode = 'food';
    const fav = st().myFoods.slice(0, 6).map((f, i) => chip(`${f.name} (${f.kcal})`, 'myfood', i));
    say(`What did you eat? For example "chicken and rice 650 kcal 45g protein".${ai.ready() ? ' Without calories, I will estimate them.' : ''}`, fav.concat(chip('Done', 'home')));
  }
  function logFood(f, note = '') {
    st().foods.push({ id: uid('f'), t: Date.now(), name: f.name, kcal: f.kcal || 0, p: f.p || 0 });
    api.save();
    const today = todayKcal();
    S.mode = 'food';
    say(`${note}Logged ${f.name}: ${f.kcal} kcal${f.p ? `, ${f.p} g protein` : ''}. Today: ${today.kcal} of ${st().settings.kcalTarget} kcal, ${today.p} g protein.`,
      [chip('Add more food', 'food'), chip('Save as favourite', 'fav', f), chip('Done', 'home')]);
    api.refresh();
  }
  function todayKcal() {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const f = st().foods.filter(x => x.t >= d.getTime());
    return { kcal: f.reduce((a, x) => a + (x.kcal || 0), 0), p: f.reduce((a, x) => a + (x.p || 0), 0) };
  }
  async function foodText(t) {
    const f = parseFood(t);
    if (f.kcal) return logFood(f);
    if (ai.ready()) return aiRun(t, 'food');
    S.mode = 'foodKcal'; S.foodDraft = f;
    say(`About how many calories was "${f.name}"? (Turn on the AI coach and I can estimate it.)`,
      [200, 350, 500, 700, 900].map(n => chip(`${n} kcal`, 'kcal', n)).concat(chip('Turn on AI coach', 'ai-on')));
  }

  // Body
  function askBody() {
    S.mode = 'body';
    const last = st().body[st().body.length - 1];
    const c = [];
    if (last) { const v = round(fromKg(last.w, unit()), 0.1); c.push(chip(`Same as last (${v} ${unit()})`, 'bodyq', last.w)); }
    c.push(chip('Import Renpho file', 'import'), chip('Done', 'home'));
    say(`Type today's weight (and body fat % if you have it), e.g. "${unit() === 'lb' ? '182.4' : '82.4'}" or "${unit() === 'lb' ? '182.4 lb 21%' : '82.4 kg 21%'}".`, c);
  }
  function logBody(b) {
    st().body.push({ id: uid('b'), t: Date.now(), w: +b.w.toFixed(2), ...(b.bf && { bf: b.bf }), src: 'manual' });
    st().body.sort((x, y) => x.t - y.t); api.save();
    const f = api.facts();
    const trend = f.trendPerWeek == null ? '' : ` Your 4-week trend is ${f.trendPerWeek > 0 ? '+' : ''}${api.fmtW(f.trendPerWeek)} a week.`;
    S.mode = 'idle';
    say(`Logged ${api.fmtW(b.w)}${b.bf ? `, ${b.bf}% body fat` : ''}.${trend}`, [chip('Start a workout', 'start'), chip('Log food', 'food'), chip('How am I doing?', 'how')]);
    api.refresh();
  }

  function how() {
    const f = api.facts();
    const parts = [];
    if (f.weight) parts.push(`Latest weight ${f.weight}${f.bodyFat ? ` at ${f.bodyFat}% body fat` : ''}.`);
    if (f.trendPerWeek != null) parts.push(`Over 4 weeks you are ${f.trendPerWeek < -0.05 ? 'losing' : f.trendPerWeek > 0.05 ? 'gaining' : 'holding at'} ${api.fmtW(Math.abs(f.trendPerWeek))} a week.`);
    parts.push(`Last 7 days: ${f.workouts7d} workouts, ${f.sets7d} sets.`);
    if (f.kcalAvg7d) parts.push(`Food: ${Math.round(f.kcalAvg7d)} kcal a day on ${f.foodDays7d} logged days.`);
    if (f.topFactor) parts.push(`Strongest link to weight loss so far: ${f.topFactor}.`);
    S.mode = 'idle';
    say(parts.join(' '), [chip('Open progress', 'progress'), chip('Start a workout', 'start'), chip(ai.ready() ? 'Ask the AI coach' : 'Turn on AI coach', ai.ready() ? 'ask' : 'ai-on')]);
  }

  // AI
  async function aiRun(text, hint) {
    const exs = api.exList();
    const used = new Set(st().workouts.flatMap(w => w.entries.map(e => e.exId)));
    const names = exs.filter(e => !e.lib || used.has(e.id)).map(e => e.name);
    const m = say('Thinking…', [], { thinking: true });
    try {
      const r = await ai.interpret(text, { names, unit: unit(), current: S.exId ? api.exById(S.exId)?.name : null });
      api.remove(m);
      return aiResult(r, text, hint);
    } catch (e) {
      api.remove(m);
      say(`The AI could not read that (${e.message}). Try a short note like "bench 3x8 60".`, [chip('Done', 'home')]);
    }
  }
  function aiResult(r, text, hint) {
    const u = r.unit === 'lb' || r.unit === 'kg' ? r.unit : unit();
    if (hint === 'food' && r.action !== 'log_food') r.action = 'log_food';
    if (r.action === 'log_sets' && r.sets?.length) {
      let ex = findExercise(r.exercise || '', api.exList())?.ex || api.exList().find(e => norm(e.name) === norm(r.exercise));
      if (!ex && r.exercise) ex = api.addCustom(r.exercise);
      if (!ex && S.exId) ex = api.exById(S.exId);
      if (!ex) return say('Which exercise was that?', [chip('Search', 'search')]);
      const sets = r.sets.slice(0, 20).filter(s => s.reps > 0 || s.minutes > 0).map(s => (s.minutes ? { reps: 0, w: 0, min: s.minutes } : { reps: Math.max(0, s.reps | 0), w: toKg(Math.max(0, +s.weight || 0), u), ...(s.weight ? {} : { bw: true }) }));
      if (!sets.length) return setExercise(ex.id);
      S.pending = { kind: 'sets', exId: ex.id, sets };
      return say(`Log ${ex.name}: ${sets.map(setText).join(', ')}?`, [chip('Yes, log it', 'ok'), chip('No', 'no')]);
    }
    if (r.action === 'log_food') {
      const f = { name: (r.food || parseFood(text).name).slice(0, 60), kcal: Math.max(0, r.kcal | 0), p: Math.max(0, r.protein | 0) };
      if (!f.kcal) { S.mode = 'foodKcal'; S.foodDraft = f; return say(`About how many calories was "${f.name}"?`, [200, 350, 500, 700, 900].map(n => chip(`${n} kcal`, 'kcal', n))); }
      S.pending = { kind: 'food', f };
      return say(`Log "${f.name}": about ${f.kcal} kcal and ${f.p} g protein? (This is an estimate.)`,
        [chip('Yes, log it', 'ok'), ...[-150, 150].map(d => chip(`${d > 0 ? '+' : ''}${d} kcal`, 'fadj', d)), chip('No', 'no')]);
    }
    if (r.action === 'log_body' && r.bodyweight > 20) {
      S.pending = { kind: 'body', b: { w: toKg(r.bodyweight, u), bf: r.bodyfat || null } };
      return say(`Log a weigh-in of ${api.fmtW(S.pending.b.w)}${r.bodyfat ? `, ${r.bodyfat}% fat` : ''}?`, [chip('Yes, log it', 'ok'), chip('No', 'no')]);
    }
    if (r.action === 'start_workout') return startWorkout(SPLITS[r.split] ? r.split : 'custom');
    if (r.action === 'question') return askAI(text);
    help();
  }
  async function askAI(q) {
    const m = say('…', [], { thinking: true });
    try {
      const out = await ai.answer(q, api.facts(), t => { m.text = t || '…'; api.update(m); });
      m.text = out; m.thinking = false; m.chips = [chip('Start a workout', 'start'), chip('Log food', 'food')]; api.update(m);
    } catch (e) { m.text = 'The AI could not answer: ' + e.message; m.thinking = false; api.update(m); }
  }
  async function aiOn() {
    const m = say('Starting the AI coach…', [], { thinking: true });
    try {
      await api.loadAI(p => { m.text = `Loading the AI coach: ${p.pct}%. ${p.pct < 100 ? 'The first time downloads the model; after that it loads from this phone.' : ''}`; api.update(m); });
      m.thinking = false; m.text = 'The AI coach is on. Type anything, e.g. "did 3 sets of squats at 100 for 5" or "two slices of pizza".';
      m.chips = [chip('Start a workout', 'start'), chip('Log food', 'food')]; api.update(m);
    } catch (e) { m.thinking = false; m.text = `The AI coach could not start: ${e.message}`; m.chips = [chip('Done', 'home')]; api.update(m); }
  }

  function help() {
    say('I did not catch that. Try one of these: "bench 3x8 @ 60", "8 x 100" (during an exercise), "ate oats 450 kcal 30p", "weighed 82.4".',
      [chip('Start a workout', 'start'), chip('Log food', 'food'), chip('Log weigh-in', 'body'), ...(ai.ready() ? [] : [chip('Turn on AI coach', 'ai-on')])]);
  }

  // Chip taps
  function act(a, d, label) {
    if (label) me(label);
    switch (a) {
      case 'home': return greet();
      case 'start': return active() ? suggest() : askSplit();
      case 'resume': return S.exId ? setExercise(S.exId) : suggest();
      case 'split': return startWorkout(d);
      case 'ex': return setExercise(d);
      case 'search': return api.openPicker(id => { me(api.exById(id)?.name || id); setExercise(id); });
      case 'same': { const s = lastSet(); return s && logSets([{ reps: s.reps, w: s.w, ...(s.bw && { bw: true }) }]); }
      case 'adj': { const s = lastSet(); return s && logSets([{ reps: s.reps, w: Math.max(0, s.w + d) }]); }
      case 'log': return logSets([{ reps: d.reps, w: d.w }]);
      case 'next': return active() ? suggest() : askSplit();
      case 'finish': return finish();
      case 'undo': return undo();
      case 'food': return askFood();
      case 'myfood': { const f = st().myFoods[d]; return f && logFood({ ...f }); }
      case 'fav': { if (!st().myFoods.some(x => x.name === d.name)) { st().myFoods.unshift({ name: d.name, kcal: d.kcal, p: d.p }); api.save(); } return say(`Saved "${d.name}" to your favourites.`, [chip('Add more food', 'food'), chip('Done', 'home')]); }
      case 'kcal': { const f = { ...S.foodDraft, kcal: d }; S.foodDraft = null; return logFood(f); }
      case 'body': return askBody();
      case 'bodyq': return logBody({ w: d });
      case 'import': api.go('body'); return api.importRenpho();
      case 'how': return how();
      case 'progress': return api.go('progress');
      case 'ask': S.mode = 'ask'; return say('Ask me anything about your training, food or progress.');
      case 'ai-on': return aiOn();
      case 'ok': { const p = S.pending; S.pending = null; if (!p) return; if (p.kind === 'sets') return logSets(p.sets, p.exId); if (p.kind === 'food') return logFood(p.f); if (p.kind === 'body') return logBody(p.b); return; }
      case 'fadj': { const p = S.pending; if (p?.kind !== 'food') return; p.f.kcal = Math.max(0, p.f.kcal + d); return say(`Log "${p.f.name}": ${p.f.kcal} kcal and ${p.f.p} g protein?`, [chip('Yes, log it', 'ok'), chip('−150 kcal', 'fadj', -150), chip('+150 kcal', 'fadj', 150), chip('No', 'no')]); }
      case 'no': S.pending = null; return say('OK, not logged.', S.mode === 'set' ? setChips(null) : [chip('Done', 'home')]);
    }
  }

  // Typed messages
  async function text(t) {
    t = t.trim(); if (!t) return;
    me(t);
    const n = norm(t);
    if (/^(undo|oops)\b/.test(n)) return undo();
    if (/^(finish|done|end)( workout| session)?$/.test(n) && active()) return finish();
    if (/^(next|next exercise)$/.test(n) && active()) return suggest();
    if (S.mode === 'foodKcal') {
      const k = n.match(/\d+/); if (k) { const f = { ...S.foodDraft, kcal: +k[0] }; S.foodDraft = null; return logFood(f); }
    }
    if (S.mode === 'body') { const b = parseBody(n, unit()); if (b && b.w > 20) return logBody(b); }
    if (S.mode === 'ask' && ai.ready()) return askAI(t);

    const cur = S.exId ? api.exById(S.exId) : null;
    const u = parseUtterance(t, { exercises: api.exList(), unit: unit(), currentEx: cur, lastKg: lastSet()?.w ?? lastKgFor(S.exId), lastKgFor });
    if ((S.mode === 'food' || S.mode === 'foodKcal') && u.intent !== 'body' && !(u.intent === 'sets' && u.ex !== cur)) return foodText(t);
    if (u.intent === 'sets' && u.sets.length) return logSets(u.sets, u.ex.id);
    if (u.intent === 'sets') return setExercise(u.ex.id);
    if (u.intent === 'body' && u.w > 20) return logBody(u);
    if (u.intent === 'food') return u.kcal ? logFood(u) : foodText(t);

    if (!/\?$/.test(t)) {
      for (const [k, re] of SPLIT_WORDS) if (re.test(n)) return startWorkout(k);
      if (/\b(start|begin)( a)? (workout|session|training)\b|^(gym|workout|train|training)$/.test(n)) return active() ? suggest() : askSplit();
    }
    if (/\b(how am i|progress|am i losing|summary)\b/.test(n)) return how();
    if (ai.ready()) return /\?$/.test(t) || /^(what|how|why|should|can|is|do|does|which|when)\b/.test(n) ? askAI(t) : aiRun(t);
    if (/\?$/.test(t)) return how();
    // Numbers with no exercise in progress: ask which exercise.
    if (parseSets(n, unit())) return say('Which exercise was that?', [chip('Pick an exercise', 'search'), chip('Start a workout', 'start')]);
    help();
  }

  /** Logs a set from the set pad. */
  const padLog = (reps, kg, bw) => { me(`${reps} × ${bw && !kg ? 'BW' : api.fmtW(kg)}`); logSets([{ reps, w: kg, ...(bw && { bw: true }) }]); };

  return { greet, act, text, padLog, state: S, lastSet, history };
}
