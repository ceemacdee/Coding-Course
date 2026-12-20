# CodeForge

**Learn to make games and game mods in C# and Python, from zero to advanced, by writing real code in your browser.**

CodeForge is a free, gamified, hands-on course platform focused on **game development and modding**. C# is the main
track (the language of Unity, Godot .NET and most PC game mods); Python is a second, independent track. Every lesson
follows the same loop:
read a short explanation → study an example → write code → **Run** it → read the console → debug → **Submit** →
pass automated tests → earn XP and unlock the next lesson.

- **Real execution, no servers.** Python runs on [Pyodide](https://pyodide.org) (CPython 3.14 compiled to WebAssembly).
  C# is compiled by **Roslyn** (the official C# compiler) and executed on **.NET 10 for WebAssembly**. Both run in
  Web Workers inside your browser. Nothing is faked, translated or pattern-matched.
- **No accounts, no API keys, no paid services.** Progress is saved locally in IndexedDB, with export/import.
- **Works on Chromebooks, Windows and macOS**, installs as a PWA, and works offline once the runtimes are cached.
- **Deploys for free to GitHub Pages** via GitHub Actions — you never run a build on your own computer.

---

## Deploying to GitHub Pages (step by step)

You only need a GitHub account and a web browser.

1. **Put the code in a GitHub repository.** If you're reading this on GitHub, it already is. (To use your own copy,
   click **Fork**, or create a new repository and upload the project files.)
2. **Merge the work into `main`.** The deploy job only runs for the `main` branch. If this code is on another branch,
   open a pull request into `main` and merge it.
3. **Turn on GitHub Pages with GitHub Actions:**
   1. Open the repository on github.com.
   2. Go to **Settings → Pages** (left sidebar, under "Code and automation").
   3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. **Run the workflow.** Go to the **Actions** tab. A run named **"Build, validate & deploy"** starts automatically
   after every push to `main`. To start one manually, choose the workflow and click **Run workflow** (branch `main`).
5. **Wait about 5–10 minutes.** The workflow:
   - installs Node.js and the .NET 10 SDK on GitHub's machines,
   - bundles the editor and copies the Python runtime,
   - compiles the C# runtime (Roslyn + .NET) to WebAssembly,
   - **validates the entire curriculum** (every reference solution must pass its tests, every starter must fail them),
   - publishes the site to GitHub Pages.
6. **Open your site.** When the run turns green, the deploy job shows the URL — normally
   `https://<your-user-name>.github.io/<repository-name>/`. It's also shown under **Settings → Pages**.

**Downloadable ZIP:** every workflow run also uploads the complete built site as an artifact named `codeforge-site`
(open the run in the **Actions** tab and scroll to **Artifacts**). You can host that folder on any static web host.

> **First visit:** the page reloads itself once. The service worker adds the security headers (COOP/COEP) that GitHub
> Pages can't set itself; they unlock interactive console input and instant Stop for Python. Each runtime downloads
> the first time it's used (Python ≈ 13 MB, C# ≈ 43 MB uncompressed) and is cached after that.

---

## Curriculum

Each course has five tiers. Learners start making games straight after the foundations, and finish with advanced
game architecture and real mod-system internals:

| Tier | C# | Python |
|---|---|---|
| Foundations | Types, control flow, strings, arrays, methods, exceptions | Variables, control flow, lists, dicts, functions, errors |
| **Games & mods: the basics** | Dice and damage, turn-based battle, tic-tac-toe, tile-map movement, a health bar, the *Treasure hunt* game; what mods are, item data files, balance mods, load order and conflicts, config mods, the *Moddable shop* | Dice and damage, tic-tac-toe, tile maps, inventories, a *Text adventure*; Python in modding, patching item data, merging mods with conflict reports, config mods, the *Moddable bestiary* |
| Intermediate | OOP, interfaces, generics, collections, files, JSON, testing, LINQ | Scope, modules, files, JSON/CSV, OOP, testing, regex, APIs |
| Advanced | Delegates, events, async, memory, algorithms, DI, SOLID, patterns, reflection, performance, game loop and physics | Algorithms, generators, decorators, async, concurrency, architecture, patterns, performance |
| **Games & mods: advanced** | Entity-component system, event bus, state machines, command/undo; A*, behaviour trees, cellular-automata caves, versioned saves; a mod loader (mod API, dependency order, reflection discovery, semantic versions); Harmony-style prefix/postfix patches, cancellable hooks, a sandboxed mod script; capstone *Moddable arena* | Entity-component system, decorator event bus, A* with heapq, procedural caves; a mod registry with graphlib load order, loading mods from source, reversible monkey patching; capstone *Moddable arena* |

| Course | Chapters | Lessons | Projects |
|---|---|---|---|
| C# (main track) | 72 | 268 | 24 |
| Python | 62 | 274 | 20 |

Lessons run in the browser, so they teach engine-independent game and modding logic, and explain how each idea maps to
Unity, Godot and real modding tools (BepInEx with Harmony, tModLoader, SMAPI, Sims 4 script mods, Ren'Py).

Projects also include the original engineering, robotics and electronics builds (logic-gate toolkits, a robot movement
simulator, a pathfinding visualizer, PID loops, a digital logic simulator and more), calculators, a REST API, a task
manager and a file organizer.

Every coding lesson's reference solution is checked to pass all of its tests and every starter to fail, both with fast
Node/native tooling (`npm run validate`) and inside the real browser runtimes (`tools/browser-validate.mjs`).

## Features

| Area | What you get |
|---|---|
| Lesson types | Coding exercises, debugging, fill-in, multiple choice, code reading, predict-the-output (checked by actually running the code), challenges, chapter exams, boss challenges, guided and independent projects |
| Editor | CodeMirror 6: syntax highlighting, line numbers, auto-indent, bracket matching, autocomplete, inline error underlines, undo/redo, find, font size, multiple files, fullscreen, autosave, reset, copy, download (.py/.cs or .zip) |
| Console | Live streaming output, interactive `input()` / `Console.ReadLine()`, optional pre-filled input, runtime status, clear |
| Buttons | **Run**, **Submit**, **Hint** (three progressive hints), **Solution** (after confirmation), **Reset**, **Stop** |
| Safety | Web Workers, execution time limits, output limits, Stop button, automatic runtime restart after crashes or stack overflows |
| Marking | Output comparison, function return values, unit tests, multiple and hidden test cases, edge cases, class/object behaviour, structural checks. A wrong answer only says **Not correct yet**: learners work it out from their program's output and errors (or ask the AI tutor); the tests and expected values stay hidden |
| Gamification | XP and levels, Flux currency, daily streaks with streak shields, first-try bonuses and perfect-run streaks, daily quests, daily challenge, 39 achievements, milestone rewards, cosmetic rewards (accents, avatar frames, titles), certificates |
| Learning science | Skill mastery tracking, spaced-repetition reviews, weakness-based practice, previously-failed exercises, timed challenges, unlimited practice |
| Forge Guide | Offline, **rule-based** assistant (clearly labelled, not an AI): explains Python errors and C# compiler/runtime errors, suggests likely fixes ("did you mean…"), checks code for common beginner mistakes, searches a glossary, and links back to relevant lessons. It does not explain failed tests |
| AI tutor | After a wrong submission, learners can spend **half the lesson's XP** to chat with an AI tutor that explains what isn't right and how to think about it — **without giving the answer**. It runs an open model (Qwen2.5-Coder 3B, or 1.5B on devices with less memory) **on the learner's device** with WebGPU via WebLLM: free, no account or API key, nothing sent to a server. The model never sees the reference solution, and every reply is filtered to remove solution code and expected values |
| Look | VS Code's **Dark High Contrast** theme by default (exact colours from VS Code's own theme and workbench definitions, including syntax colours); classic dark and light themes remain in Settings |
| Pages | Dashboard, Courses, Roadmap, Lesson workspace, Practice, Projects, Playground, Profile, Workshop, Settings, Certificates |
| Accessibility | Keyboard shortcuts (`?` lists them), focus styles, screen-reader labels, light/dark/system themes, high contrast, reduced motion, wider text spacing, adjustable interface and editor size |

There is **no energy system**: attempts are unlimited and every lesson is free. Lessons unlock in order by default
(you can open any locked lesson with **Open anyway**, or turn locking off in Settings).

---

## Project structure

```
site/                      ← the static web app (deployed as-is)
  index.html, css/app.css   app shell and design system
  js/app.js                 router, shell, settings
  js/views/                 dashboard, courses, roadmap, lesson, practice, projects, playground, profile, shop, settings, certificate
  js/ui/                    workspace (editor + console), overlays, charts
  js/runtime/               runtime manager + Web Workers for Python and C#
  js/runtime/python/        cf_runtime.py (harness) and cf.py (Python test helpers)
  js/store/                 IndexedDB storage and the progression engine
  js/assistant/             Forge Guide knowledge base and rules
  js/content/               lesson-file parser and course loader
  content/python|csharp/    curriculum (*.cfl lesson files + course.json)
  vendor/codemirror.js      bundled editor (generated by npm run build:editor)
  sw.js, manifest.webmanifest
runtimes/csharp/CodeForge.Runner/   .NET WebAssembly project: Roslyn compiler host
runtimes/csharp/CodeForge.Testing/  the C# test helpers (CF), prebuilt and referenced by every lesson's tests
tools/                     build-index, validate, csharp-validator, e2e test, editor bundle entry
.github/workflows/deploy.yml
```

## Writing lessons

Curriculum lives in plain-text `.cfl` files, separate from the app code. A chapter file has a header, then lessons:

```
chapter: py-03
title: Printing and comments
level: beginner
summary: One-line description.

=== lesson py-03-01
title: Printing several values
type: code            # code | debug | fill | quiz | exam | challenge | boss | project
difficulty: 1         # 1–5
minutes: 5
skills: print, strings
--- objective
--- explain            (Markdown)
--- example
--- task
--- expected
--- starter            (one per file: "--- starter: helpers.py")
--- solution
--- tests              (Python: @cf.test functions; C#: [Test] methods using CF.*)
--- hints              ("- " list, three hints)
--- why                (explanation of the solution)
--- mistakes           ("- " list)
```

Quizzes use `--- question` blocks (`[x]` correct option, `[ ]` wrong, `> explanation`) and `--- predict` blocks
(a code block whose real output the learner predicts). Add the chapter file to `course.json` under `chapters`.

Validate locally (optional — CI does this for you): `npm ci && npm run validate` (needs Node 22 and the .NET 10 SDK).
To check lessons in the real browser runtimes, build the site (see the workflow), serve `site/` and run
`node tools/browser-validate.mjs http://127.0.0.1:8766/ csharp` (or `python`; add `--only cs-46` to check one chapter).
Each lesson's IDs, required fields and prerequisites are checked, its reference solution must pass every test and its
starter code must fail at least one.

### Test helpers

**Python (`cf`)**: `cf.run(stdin)`, `cf.call(name, *args)`, `cf.fn(name)`, `cf.cls(name)`, `cf.module()`,
`cf.equal(expected, actual)`, `cf.output(expected, actual)`, `cf.near`, `cf.contains`, `cf.raises`, `cf.true`,
`cf.uses(ast.For)`, `cf.calls("print")`, `cf.source()`, `@cf.test("name", hidden=True, hint="…")`.

**C# (`CF`)**: `CF.Run(input)`, `CF.RunAsync`, `CF.Call<T>(name, args…)`, `CF.New(type, args…)`, `CF.Invoke(obj, method, args…)`,
`CF.Get/Set(obj, member)`, `CF.Type(name)`, `CF.Equal`, `CF.Output`, `CF.Near`, `CF.Sequence`, `CF.Throws<T>`,
`CF.SourceContains/SourceMatches`, `[Test("name", Hidden = true, Hint = "…")]`.

---

## Honest notes and limitations

- **The AI tutor needs WebGPU** (current Chrome/Edge, including most Chromebooks). The first time it's used, the browser
  downloads the model from Hugging Face (about 2 GB for 3B, about 1 GB for 1.5B) and caches it; after that it works
  offline. XP is only taken once the model has loaded: on devices without WebGPU, or where the model can't load, **no
  XP is charged**. Small on-device models are much weaker than large cloud AIs and can be wrong; the app's leak filter stops
  them from handing over solution code or expected outputs, but can't make their explanations perfect.

- **.NET in the browser is single-threaded.** `async`/`await`, `Task.Delay`, `Task.WhenAll` and `Task.Run` work;
  blocking calls such as `Thread.Sleep` with real threads, `new Thread(...)`, `.Wait()` or `.Result` on unfinished tasks
  are not supported. The multithreading lessons explain this and use browser-compatible exercises.
- **Python `asyncio`** runs on the standard library's own event loop. Real sockets/HTTP aren't available in the
  sandbox, so API lessons use mock data, as the curriculum states.
- **Python `hashlib`** in the offline browser build has no OpenSSL, so functions such as `hashlib.pbkdf2_hmac` are
  missing; the password-hashing lesson builds PBKDF2 from `hmac` and checks it against the official test vectors.
- **Databases** use Python's real `sqlite3` (in-memory). C# database lessons use in-memory data structures/LINQ to
  model the same concepts (no database server can run in a browser).
- **Curriculum status** is tracked in [`PROGRESS.md`](PROGRESS.md). All planned chapters of both courses are written;
  the roadmap would show any chapter without a lesson file as **"In development"** rather than advertise it.

## License

Lesson content, code and artwork in this repository are original to CodeForge. Pyodide (MPL-2.0), .NET and Roslyn
(MIT) and CodeMirror (MIT) are used under their respective licences.
