import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN, findExercise } from '../js/exercises.js';
import { parseSets, parseFood, parseBody, parseUtterance, LB } from '../js/parse.js';
import { parseRenpho, parseDate, mergeBody } from '../js/renpho.js';
import { weeklyTable, weightFactors, movingAvg, slopePerWeek, findPRs } from '../js/insights.js';

const near = (a, b, e = 0.05) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);
const ctx = (extra = {}) => ({ exercises: BUILTIN, unit: 'kg', ...extra });

test('findExercise prefers the longest name', () => {
  assert.equal(findExercise('leg press 3x10 100kg', BUILTIN).ex.id, 'leg-press');
  assert.equal(findExercise('incline bench 3x8', BUILTIN).ex.id, 'incline-bench');
  assert.equal(findExercise('did some RDLs 3x8 80', BUILTIN).ex.id, 'rdl');
  assert.equal(findExercise('bench 3x8 @ 60', BUILTIN).rest, '3x8 @ 60');
  assert.equal(findExercise('hello there', BUILTIN), null);
});

test('parseSets: sets x reps @ weight', () => {
  const p = parseSets('3x8 @ 60kg');
  assert.equal(p.sets.length, 3);
  assert.deepEqual([p.sets[0].reps, p.sets[0].w], [8, 60]);
});

test('parseSets: pounds convert to kg', () => {
  const p = parseSets('5 reps 225 lbs');
  assert.equal(p.sets.length, 1);
  near(p.sets[0].w, 225 * LB);
  assert.equal(p.unit, 'lb');
});

test('parseSets: weight x reps and reps x weight', () => {
  assert.deepEqual([parseSets('100x5').sets[0].w, parseSets('100x5').sets[0].reps], [100, 5]);
  assert.deepEqual([parseSets('8x60').sets[0].reps, parseSets('8x60').sets[0].w], [8, 60]);
  const s = parseSets('3x8x70');
  assert.equal(s.sets.length, 3); assert.equal(s.sets[2].w, 70);
});

test('parseSets: rep list and bare numbers', () => {
  const p = parseSets('8,8,6 at 60');
  assert.deepEqual(p.sets.map(s => s.reps), [8, 8, 6]);
  const q = parseSets('8 60');
  assert.deepEqual([q.sets[0].reps, q.sets[0].w], [8, 60]);
  const r = parseSets('60 8');
  assert.deepEqual([r.sets[0].reps, r.sets[0].w], [8, 60]);
});

test('parseSets: reps only reuses last weight; bodyweight; rpe', () => {
  assert.equal(parseSets('10', 'kg', 50).sets[0].w, 50);
  const b = parseSets('bw 12');
  assert.equal(b.sets[0].bw, true); assert.equal(b.sets[0].reps, 12);
  assert.equal(parseSets('5 @ 100 rpe 8.5').sets[0].rpe, 8.5);
  assert.equal(parseSets('hello'), null);
});

test('parseSets: cardio minutes and calories', () => {
  const c = parseSets('30 min 250 kcal');
  assert.equal(c.sets[0].min, 30); assert.equal(c.sets[0].kcal, 250);
});

test('parseFood and parseBody', () => {
  assert.deepEqual(parseFood('ate chicken and rice 650 kcal 45g protein'), { name: 'chicken and rice', kcal: 650, p: 45 });
  assert.equal(parseFood('2 eggs').kcal, null);
  near(parseBody('181.6 lb 18.5%').w, 181.6 * LB);
  assert.equal(parseBody('181.6 lb 18.5%').bf, 18.5);
  assert.equal(parseBody('82.4', 'kg').w, 82.4);
});

test('parseUtterance routes intents', () => {
  assert.equal(parseUtterance('bench 3x8 60', ctx()).intent, 'sets');
  assert.equal(parseUtterance('weighed 82.4 this morning', ctx()).intent, 'body');
  assert.equal(parseUtterance('had lunch 700 kcal', ctx()).intent, 'food');
  assert.equal(parseUtterance('what should I do', ctx()).intent, 'unknown');
  const cur = BUILTIN.find(e => e.id === 'squat');
  const u = parseUtterance('5 @ 100', ctx({ currentEx: cur }));
  assert.equal(u.ex.id, 'squat'); assert.equal(u.sets[0].w, 100);
  const v = parseUtterance('ran 30 min', ctx());
  assert.equal(v.ex.id, 'run'); assert.equal(v.sets[0].min, 30);
});

test('parseDate handles Renpho formats', () => {
  const a = new Date(parseDate('2026-11-30 07:12:00'));
  assert.deepEqual([a.getFullYear(), a.getMonth(), a.getDate(), a.getHours()], [2026, 10, 30, 7]);
  const b = new Date(parseDate('11/30/2026 7:12 PM'));
  assert.deepEqual([b.getMonth(), b.getDate(), b.getHours()], [10, 30, 19]);
  const c = new Date(parseDate('30.11.2026'));
  assert.deepEqual([c.getMonth(), c.getDate()], [10, 30]);
  assert.equal(parseDate('nonsense'), null);
});

test('parseRenpho reads a Renpho export in pounds', () => {
  const csv = '﻿Time of Measurement,Weight(lb),BMI,Body Fat(%),Fat-free Body Weight(lb),Subcutaneous Fat(%),Visceral Fat,Body Water(%),Skeletal Muscle(%),Muscle Mass(lb),Bone Mass(lb),Protein(%),BMR(kcal),Metabolic Age\r\n' +
    '"2026-11-30 07:12:00",182.4,26.1,22.3,141.7,19.8,9,55.1,50.2,134.6,7.1,17.9,1789,34\r\n' +
    '"2026-11-29 07:05:00",183.0,26.2,22.5,141.8,19.9,9,55.0,50.1,134.7,7.1,17.8,1790,34\r\n' +
    'bad row,,,\r\n';
  const r = parseRenpho(csv);
  assert.equal(r.entries.length, 2); assert.equal(r.skipped, 1); assert.equal(r.unit, 'lb');
  near(r.entries[1].w, 182.4 * LB, 0.01);
  assert.equal(r.entries[1].bf, 22.3);
  near(r.entries[1].muscle, 134.6 * LB, 0.01);
  assert.equal(r.entries[1].visceral, 9);
  assert.ok(r.entries[0].t < r.entries[1].t);
});

test('parseRenpho reads separate date and time columns in kg', () => {
  const r = parseRenpho('Date,Time,Weight(kg),Body Fat(%)\n2026-12-01,06:30,82.5,20.1\n');
  assert.equal(r.entries[0].w, 82.5);
  assert.equal(new Date(r.entries[0].t).getHours(), 6);
  assert.throws(() => parseRenpho('Foo,Bar\n1,2\n'), /date/);
});

test('mergeBody skips duplicates', () => {
  const a = [{ id: 'x', t: 1000000, w: 80 }];
  const { body, added } = mergeBody(a, [{ t: 1000000 + 60000, w: 80 }, { t: 9000000, w: 79 }]);
  assert.equal(added, 1); assert.equal(body.length, 2);
});

test('movingAvg and slope', () => {
  const D = 86400000;
  const pts = Array.from({ length: 28 }, (_, i) => ({ t: i * D, v: 90 - i * 0.1 }));
  near(slopePerWeek(pts), -0.7, 0.001);
  assert.equal(movingAvg(pts, 7).length, 28);
});

test('weeklyTable and weightFactors find the linked habit', () => {
  const D = 86400000, W = 7 * D;
  const base = new Date(2026, 0, 5, 9).getTime(); // a Monday
  const state = { body: [], workouts: [], foods: [] };
  let w = 95;
  for (let i = 0; i < 12; i++) {
    const legs = i % 2 === 0; // leg weeks are followed by more loss
    for (let d = 0; d < 7; d++) state.body.push({ t: base + i * W + d * D, w });
    w -= legs ? 0.8 : 0.1;
    state.workouts.push({ id: 'w' + i, start: base + i * W + D, entries: [
      { exId: 'bench-press', name: 'Bench Press', sets: [{ reps: 8, w: 60 }, { reps: 8, w: 60 }] },
      ...(legs ? [{ exId: 'squat', name: 'Back Squat', sets: [{ reps: 5, w: 100 }, { reps: 5, w: 100 }, { reps: 5, w: 100 }] }] : []),
    ] });
  }
  const byId = id => BUILTIN.find(e => e.id === id);
  const rows = weeklyTable(state, byId);
  assert.equal(rows.length, 12);
  near(rows[0].change, -0.8, 0.001);
  const f = weightFactors(rows, id => byId(id)?.name || id);
  // Sets, volume, legs and squat all split these weeks the same way, so only the first one stays.
  const linked = f.filter(x => ['sets', 'volume', 'g:legs', 'ex:squat'].includes(x.key));
  assert.equal(linked.length, 1);
  assert.ok(linked[0].r < -0.9);
  assert.ok(linked[0].hiChange < linked[0].loChange);
  assert.equal(f.find(x => x.key === 'ex:bench-press'), undefined); // same every week: no signal
});

test('findPRs detects a better estimated 1RM', () => {
  const a = { id: 'a', start: 1, entries: [{ exId: 'squat', name: 'Back Squat', sets: [{ reps: 5, w: 100 }] }] };
  const b = { id: 'b', start: 2, entries: [{ exId: 'squat', name: 'Back Squat', sets: [{ reps: 5, w: 105 }] }] };
  assert.equal(findPRs([a, b], b).length, 1);
  assert.equal(findPRs([a, b], a).length, 0);
});
