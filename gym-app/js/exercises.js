// Built-in exercise list. It works offline and gives the parser its nicknames.
// The full library (800+ exercises with photos) loads from free-exercise-db (Unlicense).

const B = (id, name, group, muscles, aliases = [], extra = {}) => ({ id, name, group, muscles, aliases, ...extra });

export const BUILTIN = [
  // Push
  B('bench-press', 'Bench Press', 'push', ['chest', 'triceps', 'shoulders'], ['bench', 'flat bench', 'barbell bench', 'bb bench', 'bp']),
  B('incline-bench', 'Incline Bench Press', 'push', ['chest', 'shoulders', 'triceps'], ['incline bench', 'incline press', 'incline bb']),
  B('db-bench', 'Dumbbell Bench Press', 'push', ['chest', 'triceps'], ['db bench', 'dumbbell bench', 'dumbbell press']),
  B('incline-db', 'Incline Dumbbell Press', 'push', ['chest', 'shoulders'], ['incline db', 'incline dumbbell']),
  B('ohp', 'Overhead Press', 'push', ['shoulders', 'triceps'], ['ohp', 'overhead press', 'military press', 'shoulder press', 'press']),
  B('db-shoulder', 'Dumbbell Shoulder Press', 'push', ['shoulders', 'triceps'], ['db shoulder press', 'seated db press', 'arnold press']),
  B('lateral-raise', 'Lateral Raise', 'push', ['shoulders'], ['laterals', 'lat raise', 'side raise', 'lateral raises']),
  B('dips', 'Dips', 'push', ['chest', 'triceps'], ['dip', 'chest dips', 'tricep dips'], { bw: true }),
  B('pushup', 'Push-up', 'push', ['chest', 'triceps'], ['push up', 'push ups', 'pushups', 'push-ups'], { bw: true }),
  B('chest-fly', 'Chest Fly', 'push', ['chest'], ['fly', 'flys', 'flies', 'pec deck', 'cable fly', 'cable crossover']),
  B('tricep-pushdown', 'Tricep Pushdown', 'push', ['triceps'], ['pushdown', 'pushdowns', 'tricep pushdown', 'rope pushdown']),
  B('skullcrusher', 'Skull Crusher', 'push', ['triceps'], ['skull crushers', 'skullcrushers', 'lying tricep extension']),
  B('overhead-ext', 'Overhead Tricep Extension', 'push', ['triceps'], ['overhead extension', 'tricep extension']),
  B('machine-chest', 'Machine Chest Press', 'push', ['chest'], ['chest press', 'machine press']),
  // Pull
  B('deadlift', 'Deadlift', 'pull', ['hamstrings', 'glutes', 'lower back'], ['deadlift', 'deadlifts', 'dl', 'conventional deadlift']),
  B('pullup', 'Pull-up', 'pull', ['lats', 'biceps'], ['pull up', 'pull ups', 'pullups', 'chin up', 'chin ups', 'chinups'], { bw: true }),
  B('lat-pulldown', 'Lat Pulldown', 'pull', ['lats', 'biceps'], ['pulldown', 'pulldowns', 'lat pull', 'lat pulldowns']),
  B('barbell-row', 'Barbell Row', 'pull', ['middle back', 'lats'], ['row', 'rows', 'bent over row', 'bb row', 'pendlay row']),
  B('db-row', 'Dumbbell Row', 'pull', ['middle back', 'lats'], ['db row', 'one arm row', 'dumbbell rows']),
  B('cable-row', 'Seated Cable Row', 'pull', ['middle back', 'lats'], ['cable row', 'seated row', 'low row']),
  B('face-pull', 'Face Pull', 'pull', ['shoulders', 'traps'], ['face pulls', 'facepull']),
  B('rear-delt-fly', 'Rear Delt Fly', 'pull', ['shoulders'], ['rear delt', 'reverse fly', 'rear delts']),
  B('shrug', 'Shrug', 'pull', ['traps'], ['shrugs']),
  B('barbell-curl', 'Barbell Curl', 'pull', ['biceps'], ['curl', 'curls', 'bb curl', 'bicep curl', 'bicep curls']),
  B('db-curl', 'Dumbbell Curl', 'pull', ['biceps'], ['db curl', 'dumbbell curls', 'db curls']),
  B('hammer-curl', 'Hammer Curl', 'pull', ['biceps', 'forearms'], ['hammer curls', 'hammers']),
  // Legs
  B('squat', 'Back Squat', 'legs', ['quadriceps', 'glutes'], ['squat', 'squats', 'back squat', 'bb squat']),
  B('front-squat', 'Front Squat', 'legs', ['quadriceps'], ['front squats']),
  B('leg-press', 'Leg Press', 'legs', ['quadriceps', 'glutes'], ['leg press', 'legpress']),
  B('rdl', 'Romanian Deadlift', 'legs', ['hamstrings', 'glutes'], ['rdl', 'rdls', 'romanian deadlift', 'stiff leg deadlift', 'sldl']),
  B('lunge', 'Lunge', 'legs', ['quadriceps', 'glutes'], ['lunges', 'walking lunge', 'walking lunges']),
  B('bulgarian', 'Bulgarian Split Squat', 'legs', ['quadriceps', 'glutes'], ['bulgarian', 'split squat', 'bss', 'bulgarians']),
  B('hip-thrust', 'Hip Thrust', 'legs', ['glutes'], ['hip thrusts', 'glute bridge']),
  B('leg-ext', 'Leg Extension', 'legs', ['quadriceps'], ['leg extensions', 'leg ext', 'quad extension']),
  B('leg-curl', 'Leg Curl', 'legs', ['hamstrings'], ['leg curls', 'hamstring curl', 'lying leg curl', 'seated leg curl']),
  B('calf-raise', 'Calf Raise', 'legs', ['calves'], ['calf raises', 'calves', 'calf']),
  B('goblet-squat', 'Goblet Squat', 'legs', ['quadriceps', 'glutes'], ['goblet squats', 'goblet']),
  B('hack-squat', 'Hack Squat', 'legs', ['quadriceps'], ['hack squats', 'hack']),
  // Core
  B('plank', 'Plank', 'core', ['abdominals'], ['planks'], { bw: true, timed: true }),
  B('crunch', 'Crunch', 'core', ['abdominals'], ['crunches', 'sit up', 'sit ups', 'situps'], { bw: true }),
  B('hanging-leg-raise', 'Hanging Leg Raise', 'core', ['abdominals'], ['leg raise', 'leg raises', 'hanging leg raises'], { bw: true }),
  B('cable-crunch', 'Cable Crunch', 'core', ['abdominals'], ['cable crunches']),
  B('ab-wheel', 'Ab Wheel Rollout', 'core', ['abdominals'], ['ab wheel', 'rollouts', 'ab rollout'], { bw: true }),
  // Cardio
  B('run', 'Running', 'cardio', ['cardio'], ['run', 'ran', 'running', 'jog', 'jogging', 'treadmill'], { cardio: true }),
  B('bike', 'Cycling', 'cardio', ['cardio'], ['bike', 'cycling', 'cycle', 'spin', 'stationary bike', 'biked'], { cardio: true }),
  B('rower', 'Rowing Machine', 'cardio', ['cardio'], ['rower', 'rowing', 'erg', 'rowing machine'], { cardio: true }),
  B('elliptical', 'Elliptical', 'cardio', ['cardio'], ['elliptical', 'cross trainer'], { cardio: true }),
  B('stairs', 'Stair Climber', 'cardio', ['cardio'], ['stairmaster', 'stair climber', 'stairs', 'stepmill'], { cardio: true }),
  B('walk', 'Walking', 'cardio', ['cardio'], ['walk', 'walked', 'walking', 'incline walk'], { cardio: true }),
  B('swim', 'Swimming', 'cardio', ['cardio'], ['swim', 'swam', 'swimming'], { cardio: true }),
];

export const SPLITS = {
  push: { label: 'Push', groups: ['push'] },
  pull: { label: 'Pull', groups: ['pull'] },
  legs: { label: 'Legs', groups: ['legs', 'core'] },
  upper: { label: 'Upper body', groups: ['push', 'pull'] },
  lower: { label: 'Lower body', groups: ['legs', 'core'] },
  full: { label: 'Full body', groups: ['push', 'pull', 'legs', 'core'] },
  cardio: { label: 'Cardio', groups: ['cardio'] },
};

// Muscle names from free-exercise-db mapped to our groups.
const MUSCLE_GROUP = {
  chest: 'push', shoulders: 'push', triceps: 'push',
  lats: 'pull', 'middle back': 'pull', traps: 'pull', biceps: 'pull', forearms: 'pull', 'lower back': 'pull', neck: 'pull',
  quadriceps: 'legs', hamstrings: 'legs', glutes: 'legs', calves: 'legs', adductors: 'legs', abductors: 'legs',
  abdominals: 'core',
};

export const norm = s => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[-_/]/g, ' ').replace(/\s+/g, ' ').trim();

/** Converts a free-exercise-db record to our shape. */
export function fromLibrary(x) {
  const muscles = [...(x.primaryMuscles || []), ...(x.secondaryMuscles || [])];
  const group = x.category === 'cardio' ? 'cardio' : (MUSCLE_GROUP[(x.primaryMuscles || [])[0]] || 'core');
  return {
    id: 'lib:' + x.id, name: x.name, group, muscles, aliases: [],
    equip: x.equipment || '', level: x.level || '', images: x.images || [], instructions: x.instructions || [],
    cardio: x.category === 'cardio', lib: true,
  };
}

/**
 * Finds the exercise named in the text. The longest name or nickname wins.
 * Returns { ex, rest } where rest is the text without the matched words, or null.
 */
export function findExercise(text, list) {
  const t = ' ' + norm(text) + ' ';
  let best = null;
  for (const ex of list) {
    for (const a of [ex.name, ...(ex.aliases || [])]) {
      const n = norm(a);
      if (!n || n.length < 2) continue;
      const i = t.indexOf(' ' + n + ' ');
      if (i >= 0 && (!best || n.length > best.len)) best = { ex, len: n.length, i, n };
    }
  }
  if (!best) return null;
  const rest = (t.slice(0, best.i) + ' ' + t.slice(best.i + best.n.length + 1)).replace(/\s+/g, ' ').trim();
  return { ex: best.ex, rest };
}
