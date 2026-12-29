# Cialdella frontend benchmark

Against c1d6d87. Medians from seven alternating pairs after a warmup.

| Metric | Before | Vite |
|---|---:|---:|
| First visit | 1,115 ms | 520 ms |
| Return visit | 414 ms | 195 ms |
| Gzip HTML, JS and CSS | 158,024 B | 115,631 B |
| JS and CSS files | 4 | 2 |

Chromium 156, 390 × 844 viewport, reduced motion, synthetic 60 ms latency, 4 Mbit/s down and 2 Mbit/s up. Each sample opens a clean browser context then navigates again with cached assets. The same local HTTP server policy and gzip level apply to both builds. External HTTPS requests are blocked. Times end when a DOM marker appears, not at full paint. Encoded sizes include cached resource sizes and exclude headers, fonts, images and APIs. They describe the initial code payload, not bytes transferred on repeat visits.

The marker is the mounted Vue login title. The original CDN scripts were mirrored locally to remove CDN variability. The benchmark switches the selected person and opens recovery without sending email. It does not measure live Supabase queries.

## Reproduce

Use Python with Playwright, Chromium, Bun 1.5.0 and Node 24. From the repository root with Git history available:

```sh
bun install --frozen-lockfile
bun run check
base=$(mktemp -d)
git archive c1d6d87 | tar -xf - -C "$base"
curl -fsSL 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2' -o "$base/supa.js"
curl -fsSL 'https://unpkg.com/vue@3/dist/vue.global.prod.js' -o "$base/vue.js"
python tools/benchmark_ui.py "$base"
```

Rows give pair number (0 is warmup), variant (0 is original) and two triples of milliseconds, resource count and encoded size.

```
156.0.8078.79
0 0 [1085, 4, 158024, 369, 4, 158024]
0 1 [542, 2, 115631, 145, 2, 115631]
1 1 [520, 2, 115631, 212, 2, 115631]
1 0 [1069, 4, 158024, 410, 4, 158024]
2 0 [1115, 4, 158024, 335, 4, 158024]
2 1 [508, 2, 115631, 165, 2, 115631]
3 1 [501, 2, 115631, 195, 2, 115631]
3 0 [1060, 4, 158024, 493, 4, 158024]
4 0 [1082, 4, 158024, 414, 4, 158024]
4 1 [578, 2, 115631, 167, 2, 115631]
5 1 [512, 2, 115631, 155, 2, 115631]
5 0 [1128, 4, 158024, 405, 4, 158024]
6 0 [1281, 4, 158024, 578, 4, 158024]
6 1 [762, 2, 115631, 715, 2, 115631]
7 1 [758, 2, 115631, 489, 2, 115631]
7 0 [1703, 4, 158024, 415, 4, 158024]
median [1115, 4, 158024, 414, 4, 158024]
median [520, 2, 115631, 195, 2, 115631]
```


## PocketBase authenticated startup (2026-12-29)

Compared with `611dd1a`. Five pairs in Chromium at 390 × 844 using the committed Pages snapshots, 71 synthetic posts and an intercepted PocketBase API with 300 ms of simulated response latency per request. No production credentials, network queries or actual content are used. The marker is the first visible post title after a cold navigation with a valid stored session.

| Metric | Before | Optimized |
|---|---:|---:|
| Median first visible post | 1,483 ms | 815 ms |
| API calls on startup | 7 | 2 |
| Protected file token calls on startup | 3 | 0 |

Raw paired milliseconds: 1563/815, 1483/784, 1272/656, 1660/950, 1397/834. The median improves by 45%; this is a controlled comparison, not live-site latency. The optimized route verifies the session and requests the projected posts index concurrently. Media tokens, likes and restaurants are loaded only when needed. The real API still enforces the same collection rules.

Reproduce with Python Playwright, a Chromium installation, and local directories containing each committed static snapshot:

```sh
python tools/benchmark_initial_load.py /path/to/before /path/to/after --chromium /path/to/chromium
```

Omit `--chromium` to use Playwright's installed Chromium. `--latency` accepts seconds per API request and `--pairs` controls repetitions.
