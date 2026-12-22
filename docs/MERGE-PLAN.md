# Merge cycla into ryda (plan v2, 2026-12-22, after Neon's review)

ryda stays the app; cycla's heart-rate analysis and its missing screens move into it. Choices were
Claude's, on Fadi's standing instruction, and each is a decision record in the vault.

## Decisions

| # | Decision |
|---|----------|
| D1 | ryda is the base, keeps its name, and stays on Vercel + Neon at `ryda-nine.vercel.app`. |
| D2 | `load` everywhere means the **primary load**: heart-rate load (hrTSS) when the ride has heart rate and a threshold HR is set, otherwise the power-based load. `load_source` says which. |
| D3 | **Each side computes its own numbers.** The server never stores a browser's figures; it analyses the samples itself. |
| D4 | An **analysis key** (model version + rider settings) is stored on every summary. A summary with another key is stale and is re-derived: in the browser when the library is opened (the page says so while it runs), on the server after a settings change and in the daily job. |
| D5 | Threshold HR, max HR, resting HR and sex are plain settings. The app suggests values from the rides; it never changes them on its own. cycla's rolling auto-threshold is not ported. |
| D6 | Routes, heatmap, best efforts and peak heart rate live in the browser's ride summaries (compact track per ride). No server tables. |
| D7 | Segments are server-side: `segment_efforts`, ids as text, keyed to the Strava activity and not to the ride id (which changes when a file replaces a Strava copy). |
| D8 | Strava's `average_watts` comes from the activity list (no extra requests) and is shown next to ryda's estimate. It is **not** used to calibrate. |
| D9 | The site syncs itself on open when signed in, so a ride Strava delivered to the server shows up without pressing a button. |
| D10 | cycla is retired once this is live: services stopped and disabled, data and backups kept, repo kept. |

Not ported: cycla's server and store, demo mode, dashboard page, rolling threshold timeline, its
separate decoupling and zone definitions (ryda's stay), and climbing efficiency over time (none of
the 18 rides contains a qualifying climb). Climbs themselves are shown on the ride page.

## What Neon changed

- Stale browser numbers would have overwritten the server's (v1 assumed an automatic re-derive that does not exist) → D3, D4.
- Threshold estimation needs the whole history, not one ride → D5.
- Routes and heatmap could not be read from stored samples on every visit → D6.
- 64-bit effort ids, and efforts lost when a ride id changes → D7.
- cycla's code finds pauses from gaps in time; ryda's samples are a uniform 1 Hz with a pause flag → ported against ryda's `restingMask`.
- `/api/rides/:id/streams` was missing from the list of places that report load.
- Existing bug: `source` in `GET /api/rides` was overwritten with `file`/`strava`, which the iOS app cannot decode. The ride's origin moves to `origin`.
- Settings were pushed, and every ride recomputed, on each keystroke → debounced.
- Neon suggested leaving segments for later. Kept: Fadi asked for the apps to be merged, cycla holds 1,660 efforts, and for 17 rides the cost is 17 requests.
