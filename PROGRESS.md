# CodeForge — development progress

_Last updated: 2026-12-18_

## Phase status

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture, visual identity, navigation, dashboard, progress system | ✅ Done |
| 2 | Real Python (Pyodide) and C# (Roslyn + .NET WASM) execution in Web Workers | ✅ Done, verified in Chromium |
| 3 | Lesson engine, marking system, editor, hints, solutions, submissions | ✅ Done |
| 4 | Beginner curriculum (Python ch. 1–17, C# ch. 1–18) | ✅ Done |
| 5 | Intermediate curriculum (Python ch. 18–34, C# ch. 19–39) | ✅ Done |
| 6 | Advanced curriculum (Python ch. 35–57, C# ch. 40–65) | ✅ Done |
| 7 | Projects, achievements, gamification, practice, revision | ✅ Done — 17 Python and 21 C# projects |
| 8 | Performance, offline support, testing, deployment | ✅ Service worker, PWA, CI workflow, E2E test, browser validator |

## Curriculum

| Course | Chapters | Lessons | Projects | Validated (Node/native) | Validated (browser runtime) |
|---|---|---|---|---|---|
| Python | 57 / 57 | 251 | 17 | ✅ 494/494 checks | ✅ 202/202 code lessons (Pyodide) |
| C# | 65 / 65 | 233 | 21 | ✅ 431/431 checks | ✅ 181/181 code lessons (.NET WebAssembly) |

Quiz and exam lessons have no code to submit; their predict-the-output snippets are run by `validate.mjs`.

## Verified behaviour (automated)

- `node tools/validate.mjs` — every reference solution passes its tests, every starter fails, predict snippets run
  (Python in Pyodide under Node, C# with the native validator sharing the browser engine's code).
- `node tools/browser-validate.mjs <url> <python|csharp>` — the same solution-passes / starter-fails check, run through
  the real in-browser runtimes (Pyodide and .NET WebAssembly in Web Workers) exactly as SUBMIT does.
- `node tools/e2e.mjs <url>` — dashboard; cross-origin isolation via service worker; Python run/submit (fail then pass);
  diff view; syntax error traceback; stopping an infinite loop and reusing the runtime; autosave across reload;
  progress persistence; locked lesson panel; predict-the-output graded by running code; quiz completion;
  C# run, compiler error (CS1002) and passing submission; XP awarded; all main pages render without errors.

## Outstanding tasks

- Confirm the first GitHub Actions run on `main` deploys successfully (needs Pages source set to "GitHub Actions").

## Known issues / limitations

- .NET on WebAssembly is single-threaded: `new Thread` and blocking waits are unsupported; `Task.Run`/`Parallel`
  work but run one piece at a time (explained in the multithreading chapter).
- Python's offline `hashlib` lacks OpenSSL-backed functions (e.g. `pbkdf2_hmac`); the password lesson builds PBKDF2
  from `hmac` instead.
- First visit reloads once so the service worker can enable cross-origin isolation.
- Without cross-origin isolation (e.g. if service workers are blocked), program input comes from the pre-filled
  "Input" box and Stop restarts the runtime instead of interrupting it.

## Continuation point

The planned curriculum is complete. To extend it, add `site/content/<course>/NN-name.cfl`, register it in
`course.json` (`chapters: [{"file", "n"}]`), and run `node tools/validate.mjs <course>` plus
`node tools/browser-validate.mjs <url> <course> --only <chapter-prefix>`.
