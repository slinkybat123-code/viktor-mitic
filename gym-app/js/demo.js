// Ten weeks of sample data, so the charts and insights can be seen before real data exists.
// Every record has demo: true, so "Remove sample data" can take it all out.
import { uid } from './store.js';

export function demoData() {
  const DAY = 86400000, now = new Date(); now.setHours(7, 10, 0, 0);
  const start = now.getTime() - 70 * DAY;
  let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const body = [], workouts = [], foods = [];
  let w = 92.4, bf = 24.8, sq = 90, bp = 70, dl = 120, row = 60;
  const plan = [
    ['push', [['bench-press', 'Bench Press', () => bp], ['ohp', 'Overhead Press', () => bp * 0.62], ['lateral-raise', 'Lateral Raise', () => 10], ['tricep-pushdown', 'Tricep Pushdown', () => 30]]],
    ['pull', [['deadlift', 'Deadlift', () => dl], ['barbell-row', 'Barbell Row', () => row], ['lat-pulldown', 'Lat Pulldown', () => 55], ['barbell-curl', 'Barbell Curl', () => 30]]],
    ['legs', [['squat', 'Back Squat', () => sq], ['rdl', 'Romanian Deadlift', () => dl * 0.7], ['leg-press', 'Leg Press', () => sq * 1.8], ['calf-raise', 'Calf Raise', () => 60]]],
  ];
  let k = 0;
  for (let d = 0; d <= 70; d++) {
    const t = start + d * DAY;
    const week = Math.floor(d / 7);
    const legsHeavy = week % 3 !== 1;
    const lastWeekLegs = (week - 1) % 3 !== 1; // weight follows last week's training
    const loss = (lastWeekLegs ? 0.085 : 0.03) + (rnd() - 0.5) * 0.02;
    w -= loss; bf -= loss * 0.22;
    if (rnd() > 0.12) body.push({ id: uid('b'), t, w: +(w + (rnd() - 0.5) * 0.7).toFixed(2), bf: +bf.toFixed(1), muscle: +(w * 0.71 + d * 0.004).toFixed(2), src: 'renpho', demo: true });
    const dow = new Date(t).getDay();
    if ([1, 2, 4, 5].includes(dow) || (legsHeavy && dow === 6)) {
      const [split, list] = plan[k++ % 3];
      const ws = t + 10 * 3600000;
      const entries = list.map(([exId, name, wt]) => ({ exId, name, sets: Array.from({ length: split === 'legs' && legsHeavy ? 4 : 3 }, (_, i) => ({ reps: 8 - (i > 1 ? 1 : 0), w: Math.round(wt() / 2.5) * 2.5, t: ws + i * 150000 })) }));
      if (rnd() > 0.5) entries.push({ exId: 'run', name: 'Running', sets: [{ reps: 0, w: 0, min: 20 + Math.round(rnd() * 15), t: ws + 3600000 }] });
      workouts.push({ id: uid('w'), start: ws, end: ws + 70 * 60000, split, entries, demo: true });
      sq += 0.6; bp += 0.25; dl += 0.7; row += 0.3;
    }
    const meals = [['Oats, whey and banana', 520, 42], ['Chicken, rice and veg', 680, 52], ['Greek yogurt and berries', 220, 20], ['Salmon and potatoes', 640, 44]];
    const extra = rnd() > 0.75 ? [['Pizza slice', 300 + Math.round(rnd() * 300), 12]] : [];
    for (const [i, [name, kcal, p]] of [...meals, ...extra].entries()) foods.push({ id: uid('f'), t: t + (1 + i * 4) * 3600000, name, kcal: kcal + Math.round((rnd() - 0.5) * 80), p, demo: true });
  }
  const past = x => (x.start ?? x.t) <= Date.now();
  return { body: body.filter(past), workouts: workouts.filter(past), foods: foods.filter(past) };
}
