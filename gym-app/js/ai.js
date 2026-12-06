// On-device AI coach. The model runs in Chrome with WebGPU: no account, no API key, no server.
// Model weights download once from Hugging Face and then stay in the browser cache.
const WEBLLM = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm';

export const MODELS = {
  'Qwen3-1.7B': { f16: 'Qwen3-1.7B-q4f16_1-MLC', f32: 'Qwen3-1.7B-q4f32_1-MLC', label: 'Smart (Qwen3 1.7B)', size: 'about 1 GB', ram: 'phones with 6 GB RAM or more' },
  'Qwen3-0.6B': { f16: 'Qwen3-0.6B-q4f16_1-MLC', f32: 'Qwen3-0.6B-q4f32_1-MLC', label: 'Lite (Qwen3 0.6B)', size: 'about 400 MB', ram: 'most phones' },
};

let engine = null, loadedId = null, loading = null, lib = null;
const getLib = async () => (lib ||= await import(WEBLLM));

/** Tells whether this browser can run the model, and which build fits its GPU. */
export async function support() {
  if (!('gpu' in navigator)) return { ok: false, why: 'This browser has no WebGPU. Use Chrome 121 or later on Android.' };
  try {
    const a = await navigator.gpu.requestAdapter();
    if (!a) return { ok: false, why: 'Chrome found no usable GPU on this device.' };
    return { ok: true, f16: a.features.has('shader-f16') };
  } catch (e) { return { ok: false, why: 'WebGPU failed to start: ' + e.message }; }
}

export const ready = () => !!engine;
export const busy = () => !!loading;

export async function cached(name) {
  try {
    const s = await support(); if (!s.ok) return false;
    const { hasModelInCache } = await getLib();
    return await hasModelInCache(MODELS[name][s.f16 ? 'f16' : 'f32']);
  } catch { return false; }
}

/** Downloads (first time) and starts the model. onProgress gets { pct, text }. */
export async function load(name, onProgress = () => {}) {
  const s = await support();
  if (!s.ok) throw new Error(s.why);
  const id = MODELS[name][s.f16 ? 'f16' : 'f32'];
  if (engine && loadedId === id) return engine;
  if (loading) return loading;
  loading = (async () => {
    const { CreateWebWorkerMLCEngine } = await getLib();
    if (engine) { try { await engine.unload(); } catch {} engine = null; }
    const worker = new Worker(new URL('./llm-worker.js', import.meta.url), { type: 'module' });
    engine = await CreateWebWorkerMLCEngine(worker, id, {
      initProgressCallback: r => onProgress({ pct: Math.round((r.progress || 0) * 100), text: r.text || '' }),
    });
    loadedId = id;
    return engine;
  })();
  try { return await loading; } catch (e) { engine = null; loadedId = null; throw fail(e); } finally { loading = null; }
}

const SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['log_sets', 'log_food', 'log_body', 'start_workout', 'question', 'unclear'] },
    exercise: { type: 'string' },
    sets: { type: 'array', items: { type: 'object', properties: { reps: { type: 'integer' }, weight: { type: 'number' }, minutes: { type: 'number' } }, required: ['reps', 'weight', 'minutes'] } },
    unit: { type: 'string', enum: ['kg', 'lb'] },
    food: { type: 'string' }, kcal: { type: 'integer' }, protein: { type: 'integer' },
    bodyweight: { type: 'number' }, bodyfat: { type: 'number' },
    split: { type: 'string', enum: ['push', 'pull', 'legs', 'upper', 'lower', 'full', 'cardio', 'none'] },
  },
  required: ['action', 'exercise', 'sets', 'unit', 'food', 'kcal', 'protein', 'bodyweight', 'bodyfat', 'split'],
};

const sys = (names, unit, current) => `You are Spotter, a gym logging assistant. Turn the person's message into one JSON record.
Actions:
- log_sets: they did an exercise. Put the exercise name in "exercise" (use a name from KNOWN when it matches). One item in "sets" per set. Bodyweight exercises use weight 0. Cardio uses reps 0 and "minutes".
- log_food: they ate or drank something. "food" is a short name. If they gave no calories, estimate typical calories and protein grams for a normal portion.
- log_body: they weighed themselves. Put the number in "bodyweight" and body fat percent in "bodyfat" if given.
- start_workout: they want to start training. Put the split in "split".
- question: they ask something about training, food, or progress.
- unclear: anything else.
Use 0 or "" for fields that do not apply. Default unit: ${unit}.${current ? ` Current exercise: ${current}. Numbers alone are sets for it.` : ''}
KNOWN: ${names.join(', ')}
Examples:
"did bench 3 sets of 8 with 60" -> {"action":"log_sets","exercise":"Bench Press","sets":[{"reps":8,"weight":60,"minutes":0},{"reps":8,"weight":60,"minutes":0},{"reps":8,"weight":60,"minutes":0}],"unit":"${unit}","food":"","kcal":0,"protein":0,"bodyweight":0,"bodyfat":0,"split":"none"}
"two eggs and toast" -> {"action":"log_food","exercise":"","sets":[],"unit":"${unit}","food":"Two eggs and toast","kcal":300,"protein":15,"bodyweight":0,"bodyfat":0,"split":"none"}
"leg day today" -> {"action":"start_workout","exercise":"","sets":[],"unit":"${unit}","food":"","kcal":0,"protein":0,"bodyweight":0,"bodyfat":0,"split":"legs"}`;

/** Turns any thrown value into an Error with a readable message. If the GPU was lost, the engine is dropped so it can start again. */
function fail(e) {
  const msg = e?.message || (typeof e === 'string' ? e : '') || 'unknown error';
  if (/device|lost|instance|webgpu|gpu/i.test(msg) || !e?.message) {
    engine = null; loadedId = null;
    return new Error('the phone stopped the AI to free memory. Close other apps, then turn the AI coach on again (or pick the Lite model in settings).');
  }
  return new Error(msg);
}

/** Reads a free-text message into a structured record. The app always asks the person to confirm it. */
export async function interpret(text, opts) {
  try { return await interpretRaw(text, opts); } catch (e) { throw fail(e); }
}
async function interpretRaw(text, { names, unit, current }) {
  if (!engine) throw new Error('The AI coach is not loaded.');
  const r = await engine.chat.completions.create({
    messages: [{ role: 'system', content: sys(names, unit, current) }, { role: 'user', content: text }],
    temperature: 0, max_tokens: 400,
    response_format: { type: 'json_object', schema: JSON.stringify(SCHEMA) },
    extra_body: { enable_thinking: false },
  });
  return JSON.parse(r.choices[0].message.content);
}

/** Answers a question with the person's own numbers. Streams text to onText. */
export async function answer(question, facts, onText = () => {}) {
  try { return await answerRaw(question, facts, onText); } catch (e) { throw fail(e); }
}
async function answerRaw(question, facts, onText) {
  if (!engine) throw new Error('The AI coach is not loaded.');
  const chunks = await engine.chat.completions.create({
    messages: [
      { role: 'system', content: `You are Spotter, a friendly, direct strength and fat-loss coach inside a workout app. Answer in at most 90 words. Use the person's data below when it helps. Say when the data is too thin to tell. Do not give medical advice; for pain or health problems, tell them to see a doctor.\nDATA: ${JSON.stringify(facts)}` },
      { role: 'user', content: question },
    ],
    temperature: 0.6, max_tokens: 260, stream: true,
    extra_body: { enable_thinking: false },
  });
  let out = '';
  for await (const c of chunks) { out += c.choices[0]?.delta?.content || ''; onText(out.replace(/<\/?think>/g, '').trim()); }
  return out.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}
