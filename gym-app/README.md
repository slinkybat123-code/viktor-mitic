# Spotter

A gym app for your phone. It keeps your workouts, food, weight and body data in one place. An AI coach that runs on the phone helps you log them.

Spotter is a web app. Open it in Chrome on Android and install it to the home screen. It needs no account and no server, and all data stays on the phone.

## What it does

| Part | What you get |
|---|---|
| **Coach** | Asks what you are training today, with tap-to-answer chips (Push, Pull, Legs and so on). It suggests exercises, shows what you did last time, and has a set pad (reps and weight steppers) and a rest timer. You can also type short notes, such as `bench 3x8 @ 60`, `8 x 100`, `ate oats 450 kcal 30p` or `weighed 82.4 21%`. |
| **AI coach** (optional) | Qwen3 runs on the phone through WebLLM and WebGPU. It reads free text ("did 3 sets of squats at 100 for 5", "two slices of pizza"), estimates food calories and answers questions about your own data. It always asks you to confirm before it logs something. |
| **Workouts** | Shows the workout in progress and your history. The library has 876 exercises with photos and instructions. |
| **Food** | Shows today's calories and protein against your targets, favourite foods and the last 14 days. |
| **Body** | Imports a Renpho Health CSV export (weight, body fat, muscle, water, visceral fat, BMR) or takes manual weigh-ins. It shows the weight trend with a 7-day average, and body fat over time. |
| **Progress** | Shows which habits line up with your weight loss, week by week, with a confidence label. It also shows estimated 1RM per lift, PRs and a weekly table. |

### "What lines up with your weight loss": how it works

1. Each week gets an average weight, and the change to the next week's average.
2. For each habit (sets per muscle group, each exercise, cardio minutes, workouts, calories), weeks with more of the habit are compared with weeks with less.
3. A habit is shown only when the two groups differ by 0.05 kg a week or more. Habits that divide the weeks the same way are merged.

This shows correlation, not cause. It needs at least 4 weeks of data and is more reliable after 12.

## Run it

Service workers and WebGPU work only on `https://` or `localhost`, so the app needs HTTPS hosting.

- **On a computer:** run `python -m http.server 8000` in this folder, then open http://localhost:8000.
- **On your phone:** host the folder on any static HTTPS host, such as GitHub Pages, Cloudflare Pages or Netlify. Open the address in Chrome, then use **⋮ → Add to Home screen**.

To use the AI coach, open **Settings → AI coach → Download and start**. The first start downloads the model once, so use Wi-Fi:

| Model | Download | Suits |
|---|---|---|
| Smart (Qwen3 1.7B) | about 1 GB | phones with 6 GB RAM or more |
| Lite (Qwen3 0.6B) | about 400 MB | most phones |

The AI coach needs Chrome 121 or later with WebGPU. Without WebGPU, everything else still works.

## Renpho

Renpho has no public API, so the app can't read your account directly. Use the CSV export instead:

1. In Renpho Health, open your profile (Me) and find **Export data**.
2. Save the CSV to the phone.
3. In Spotter, go to **Body → Import Renpho CSV**.

The importer finds the columns by name and handles kg or lb. A second import skips weigh-ins that are already in the app.

## Open-source parts used

| Project | Use | Licence |
|---|---|---|
| [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) | 876 exercises, photos and instructions (loaded from the jsDelivr CDN) | Unlicense (public domain) |
| [mlc-ai/web-llm](https://github.com/mlc-ai/web-llm) 0.2.89 | Runs the language model in the browser with WebGPU | Apache-2.0 |
| [Qwen3](https://huggingface.co/Qwen) 0.6B / 1.7B (MLC builds) | The AI coach model | Apache-2.0 |

Other projects reviewed:
- [wger](https://github.com/wger-project/wger): full self-hosted workout and nutrition manager; it needs a server.
- [powerliftme/parser-qwen3-0.6b](https://huggingface.co/powerliftme/parser-qwen3-0.6b): a gym-log parser model. It is only available as a GGUF file, which needs llama.cpp or Ollama on a computer and can't run in a browser.

## Code

```
index.html          page and views
css/app.css         styles (light and dark)
js/app.js           views, set pad, rest timer, settings
js/coach.js         the coach conversation
js/parse.js         rule parser for sets, food and weigh-ins (no AI needed)
js/exercises.js     built-in exercises and nicknames, library loader
js/renpho.js        Renpho CSV import
js/insights.js      trends, weekly table, weight-loss factors, PRs
js/ai.js            WebLLM wrapper (load, interpret, answer)
js/llm-worker.js    runs the model in a background thread
js/charts.js        SVG charts
js/store.js         IndexedDB storage
js/demo.js          10 weeks of sample data
sw.js               offline cache
tests/              unit tests: npm test (Node 20+)
```
