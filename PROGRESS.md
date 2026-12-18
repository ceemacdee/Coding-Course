# CodeForge — development progress

_Last updated: 2026-12-18_

## Phase status

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture, visual identity, navigation, dashboard, progress system | ✅ Done |
| 2 | Real Python (Pyodide) and C# (Roslyn + .NET WASM) execution in Web Workers | ✅ Done, verified in Chromium |
| 3 | Lesson engine, marking system, editor, hints, solutions, submissions | ✅ Done |
| 4 | Beginner curriculum (Python ch. 1–17, C# ch. 1–18) | ✅ Done — 205 lessons, all validated |
| 5 | Intermediate curriculum (Python ch. 18–34, C# ch. 19–39) | ✅ Done — all validated |
| 6 | Advanced curriculum | ⏳ Not started |
| 7 | Projects, achievements, gamification, practice, revision | ✅ Systems done; project content follows the curriculum |
| 8 | Performance, offline support, testing, deployment | ✅ Service worker, PWA, CI workflow, E2E test |

## Curriculum

Only chapters listed here exist; every other planned chapter appears on the roadmap as "In development".

| Course | Chapters written | Lessons | Validated |
|---|---|---|---|
| Python | 1–34 (Foundations + Intermediate complete) | 174 | ✅ |
| C# | 1–39 (Foundations + Intermediate complete) | 149 | ✅ |

## Verified behaviour (automated)

- `node tools/validate.mjs` — every reference solution passes its tests, every starter fails, predict snippets run.
- `node tools/e2e.mjs <url>` — dashboard; cross-origin isolation via service worker; Python run/submit (fail then pass);
  diff view; syntax error traceback; stopping an infinite loop and reusing the runtime; autosave across reload;
  progress persistence; locked lesson panel; predict-the-output graded by running code; quiz completion;
  C# run, compiler error (CS1002) and passing submission; all main pages render without errors.

## Outstanding tasks

- Write the remaining beginner, intermediate and advanced chapters for both courses (largest remaining task).
- Add project definitions (`projects` in course.json) as project chapters are written.
- Confirm the first GitHub Actions run on `main` deploys successfully (needs Pages source set to "GitHub Actions").

## Known issues / limitations

- .NET on WebAssembly is single-threaded: blocking waits and `new Thread` are unsupported (documented in lessons).
- First visit reloads once so the service worker can enable cross-origin isolation.
- Without cross-origin isolation (e.g. if service workers are blocked), program input comes from the pre-filled
  "Input" box and Stop restarts the runtime instead of interrupting it.

## Continuation point

Continue writing curriculum chapters in `site/content/<course>/NN-name.cfl`, register each in `course.json`
(`chapters: [{"file", "n"}]`), and run `node tools/validate.mjs <course>`.
