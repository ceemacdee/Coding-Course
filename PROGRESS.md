# CodeForge — development progress

_Last updated: 2026-12-20_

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

Track layout (2026-12-20): C# teaches simple 2D games in **Godot** right after the foundations (chapters 73–76, next to
the first-games and first-mods chapters 66–67), and more complex 3D games in **Unity** after the Advanced tier
(chapters 77–80), before "Advanced games & mods". Python teaches 2D games with **pygame** after its foundations
(chapters 63–66). Engine code runs against simulated engine APIs: `runtimes/csharp/CodeForge.Runner/Embedded/GodotShim.cs`,
`UnityShim.cs` (compiled into the CodeForge.Testing assembly, referenced for RUN and SUBMIT) and
`site/js/runtime/python/pygame.py`.

| Course | Chapters | Lessons | Projects | Validated (Node/native) | Validated (browser runtime) |
|---|---|---|---|---|---|
| Python | 66 / 66 | 286 | 21 | ✅ 561/561 checks | ✅ 202/202 code lessons (Pyodide) before the games chapters; ✅ Pygame chapters 63–66 (11/11); chapters 58–62 not yet run in the browser validator |
| C# | 80 / 80 | 292 | 26 | ✅ 539/539 checks | ✅ 181/181 code lessons (.NET WebAssembly) before the games chapters; ✅ Godot and Unity chapters 73–80 (22/22); chapters 66–72 not yet run in the browser validator |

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

## Games focus (latest, 2026-12-20)

The platform is now game-development focused, with C# as the main track and Python second.

- Each course gained two tiers (`level: games` and `level: gamesadv` in chapter files; tier titles in `course.json`):
  - **Games & mods: the basics**, placed right after Foundations (C# ch. 66–67, Python ch. 58–59), using only
    foundation-level language features (C# uses arrays rather than collections there).
  - **Games & mods: advanced**, at the end (C# ch. 68–72, Python ch. 60–62): ECS, event bus, state machines,
    command/undo, A*, behaviour trees, procedural caves, versioned saves, mod loader, dependency order, reflection
    discovery, semantic versions, prefix/postfix patching, cancellable hooks, a sandboxed mod script, monkey patching,
    and a moddable-arena capstone in each language.
- Chapter files keep their numbers (lesson ids such as `cs-66-01`), but the learning order follows `course.json` and
  the roadmap numbers chapters by position, so the new chapters show as 19–20 in each course.
- C# is listed first everywhere and is the default course for new learners; site title, manifest, course
  descriptions and certificates were updated for the new tiers.
- Fixed: the Python test runner crashed (KeyError) when learner code raised an error whose location isn't a project
  file (for example a `SyntaxError` inside `exec`).

## Feedback, AI tutor and look

- **Wrong answers reveal nothing**: a failed submission says only "Not correct yet". No test names, messages,
  expected values or diffs are shown. Learners read their program's output (Run) and any errors in the console. The
  rule-based guide no longer explains failed tests.
- **AI tutor** (Tutor tab): after a failed submission, a learner can unlock an AI tutor for that lesson at the cost of
  half its XP (confirmed first, charged only once the model has loaded, free on completed lessons). It runs
  Qwen2.5-Coder in the browser with WebLLM/WebGPU: 3B on devices reporting 8 GB+ memory (falls back to 1.5B if it
  can't load), 1.5B otherwise; selectable in Settings. It is given the task, the learner's code and the private check
  results, never the reference solution, and asked for a three-part hint (what the code does now, where to look, a
  guiding question). `redactLeaks()` strips every code block, long inline code, expected values and reference-solution
  lines from replies; a reply that is mostly removed code is regenerated once in words only.
  - Evaluation (same prompt, context, filter and retry, run on CPU with Transformers.js on 9 real Python/C# lesson
    failures): 0.5B was rejected (invented errors, called wrong code correct); 1.5B usable; 3B gives the best hints.
    Final answers contained 0 expected values, 0 solution lines and 0 code blocks in every run.
  - Tests: `npm run test:tutor` (14 guard tests, in CI), `npm run test:tutor-ui` (UI flow with a fake engine: cost,
    charge-after-load, streaming, filtering, retry, half XP, no charge on load failure), `tools/tutor-e2e.mjs`
    (needs a real GPU: Chrome's software WebGPU loads the model but loses the device while generating).
- **Look**: VS Code's Dark High Contrast is the default theme, with colours taken from VS Code's own definitions
  (`hc_black.json` and the workbench's hcDark colour defaults). The editor uses a highlighter that maps syntax to VS
  Code's scopes (control-flow keywords, functions, types, variables, …).

## Performance (measured in headless Chromium)

| Measure | Before | After |
|---|---|---|
| C# Run/Submit, typical lesson (runtime already started) | ~1.3–2 s | ~0.06–0.5 s, depending on the lesson's size |
| C# runtime start (local server; download + start + warm-up) | ~4.7 s | ~3 s |
| Browser validation of all 181 C# lessons (solution + starter each) | 571 s | 179 s |
| Python Submit (runtime already started) | 2–8 ms | unchanged |

What changed: a submission compiles the learner's code and the tests in **one** compilation (previously two); the
shared syntax trees are parsed once; and the CF test helpers are a prebuilt assembly (`runtimes/csharp/CodeForge.Testing`)
instead of being recompiled with every submission. The Playground now preloads its runtime (lessons already did), and
the service worker is registered at the start of loading.

Measured but not changed: GitHub Pages already serves the WebAssembly runtime files gzip-compressed (about 35–40% of
their raw size). .NET ahead-of-time compilation would make C# code run faster but makes the download much larger, so
it was not adopted.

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
