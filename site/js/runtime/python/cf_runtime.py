"""CodeForge Python runtime harness.

Runs learner programs (RUN) and lesson tests (SUBMIT) inside Pyodide. The same file is used by
the in-browser worker and by the curriculum validator (tools/validate.mjs), so lessons are checked
against exactly the code learners run.
"""
import ast
import builtins
import io
import json
import os
import shutil
import sys
import time
import traceback
import types

PROJECT = "/home/pyodide/project"
OUTPUT_LIMIT = 400_000

_host = None  # JS bridge: write(text, is_err), read_line() -> str | None


class OutputLimitExceeded(BaseException):
    pass


class HostWriter(io.TextIOBase):
    """Streams output to the page in small batches."""

    def __init__(self, is_err=False):
        self._buf = []
        self._size = 0
        self._total = 0
        self._last = time.monotonic()
        self.is_err = is_err

    @property
    def encoding(self):
        return "utf-8"

    def writable(self):
        return True

    def isatty(self):
        return False

    def write(self, s):
        if not isinstance(s, str):
            raise TypeError(f"write() argument must be str, not {type(s).__name__}")
        if not s:
            return 0
        self._buf.append(s)
        self._size += len(s)
        self._total += len(s)
        if self._total > OUTPUT_LIMIT:
            self.flush()
            raise OutputLimitExceeded()
        if self._size > 8192 or ("\n" in s and time.monotonic() - self._last > 0.03):
            self.flush()
        return len(s)

    def flush(self):
        if self._buf:
            _host.write("".join(self._buf), self.is_err)
            self._buf = []
            self._size = 0
            self._last = time.monotonic()


class HostReader(io.TextIOBase):
    """Reads lines typed by the learner (or pre-filled input)."""

    def __init__(self):
        self._eof = False

    def readable(self):
        return True

    def isatty(self):
        return False

    def readline(self, size=-1):
        if self._eof:
            return ""
        sys.stdout.flush()
        line = _host.read_line()
        if line is None:
            self._eof = True
            return ""
        return str(line) + "\n"

    def read(self, size=-1):
        parts = []
        while True:
            line = self.readline()
            if not line:
                break
            parts.append(line)
        return "".join(parts)

    def __iter__(self):
        while True:
            line = self.readline()
            if not line:
                return
            yield line


def set_host(host):
    global _host
    _host = host
    _install_asyncio_fallback()


def _install_asyncio_fallback():
    """Pyodide's built-in browser event loop can't block inside asyncio.run() from synchronous code.
    We install the standard library's own BaseEventLoop driven by a sleeping selector, so asyncio.run(),
    tasks, gather, queues, locks and timeouts behave exactly like CPython (there is simply no socket I/O
    in the sandbox, so the loop sleeps until the next timer)."""
    import asyncio
    import selectors

    class _SleepSelector(selectors.BaseSelector):
        def __init__(self):
            self._map = {}

        def register(self, fileobj, events, data=None):
            key = selectors.SelectorKey(fileobj, id(fileobj), events, data)
            self._map[fileobj] = key
            return key

        def unregister(self, fileobj):
            return self._map.pop(fileobj)

        def select(self, timeout=None):
            if timeout:
                time.sleep(min(timeout, 1.0))
            return []

        def close(self):
            self._map.clear()

        def get_map(self):
            return self._map

    class _CodeForgeLoop(asyncio.BaseEventLoop):
        def __init__(self):
            super().__init__()
            self._selector = _SleepSelector()

        def _process_events(self, event_list):
            pass

        def _write_to_self(self):
            pass

    def run(main, *, debug=None, loop_factory=None):
        if not asyncio.iscoroutine(main):
            raise ValueError(f"a coroutine was expected, got {main!r}")
        loop = _CodeForgeLoop()
        outer = asyncio.events._get_running_loop()  # Pyodide's browser loop counts as "running"
        asyncio.events._set_running_loop(None)
        try:
            asyncio.set_event_loop(loop)
            if debug is not None:
                loop.set_debug(debug)
            return loop.run_until_complete(main)
        finally:
            try:
                for task in asyncio.all_tasks(loop):
                    task.cancel()
                loop.run_until_complete(loop.shutdown_asyncgens())
            finally:
                asyncio.set_event_loop(None)
                loop.close()
                asyncio.events._set_running_loop(outer)

    asyncio.run = run


def _reset_project(files):
    os.chdir("/")  # the in-memory filesystem cannot delete the current directory
    if os.path.exists(PROJECT):
        shutil.rmtree(PROJECT)
    os.makedirs(PROJECT, exist_ok=True)
    for f in files:
        name = f["name"]
        path = os.path.join(PROJECT, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(f.get("content") or "")
    os.chdir(PROJECT)
    if PROJECT not in sys.path:
        sys.path.insert(0, PROJECT)
    _purge_user_modules()
    # The simulated pygame keeps its state (keys, frame count, screen) in the module: start every run fresh.
    for name in [n for n in sys.modules if n == "pygame" or n.startswith("pygame.")]:
        del sys.modules[name]


def _purge_user_modules():
    for name, mod in list(sys.modules.items()):
        path = getattr(mod, "__file__", None) or ""
        if path.startswith(PROJECT):
            del sys.modules[name]
    import importlib
    importlib.invalidate_caches()


def describe_error(exc):
    """Turns an exception into a structured, learner-facing description."""
    info = {"type": type(exc).__name__, "message": str(exc)}
    if isinstance(exc, SyntaxError):
        info["message"] = exc.msg
        if exc.filename and str(exc.filename).startswith(PROJECT):
            info["file"] = os.path.relpath(exc.filename, PROJECT)
        elif exc.filename in ("main.py",):
            info["file"] = exc.filename
        info["line"] = exc.lineno
        info["column"] = exc.offset
        text = (exc.text or "").rstrip("\n")
        caret = ""
        if exc.offset:
            caret = "\n    " + " " * (max(exc.offset, 1) - 1 - (len(text) - len(text.lstrip()))) + "^"
        info["traceback"] = (
            f'  File "{info.get("file", "main.py")}", line {exc.lineno}\n    {text.strip()}{caret}\n{type(exc).__name__}: {exc.msg}'
        )
        return info
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename.startswith(PROJECT)]
    lines = ["Traceback (most recent call last):"]
    prev, repeats = None, 0
    for f in frames:
        key = (f.filename, f.lineno, f.name)
        if key == prev:
            repeats += 1
            continue
        if repeats > 2:
            lines.append(f"  [Previous line repeated {repeats - 2} more times]")
        repeats = 0
        prev = key
        rel = os.path.relpath(f.filename, PROJECT)
        lines.append(f'  File "{rel}", line {f.lineno}, in {f.name}')
        if f.line:
            lines.append(f"    {f.line.strip()}")
    if repeats > 2:
        lines.append(f"  [Previous line repeated {repeats - 2} more times]")
    lines.extend(l.rstrip("\n") for l in traceback.format_exception_only(type(exc), exc))
    info["traceback"] = "\n".join(lines)
    if frames:
        info["file"] = os.path.relpath(frames[-1].filename, PROJECT)
        info["line"] = frames[-1].lineno
    return info


def _exec_main(main, name="__main__"):
    path = os.path.join(PROJECT, main)
    with open(path, encoding="utf-8") as fh:
        src = fh.read()
    code = compile(src, path, "exec")
    ns = {"__name__": name, "__file__": path, "__builtins__": builtins}
    exec(code, ns)
    return ns


def run_program(request_json):
    """RUN button: executes the program with live console I/O."""
    req = json.loads(request_json)
    files = req["files"]
    main = req.get("main") or files[0]["name"]
    _reset_project(files)
    out, err = HostWriter(False), HostWriter(True)
    old = sys.stdout, sys.stderr, sys.stdin
    sys.stdout, sys.stderr, sys.stdin = out, err, HostReader()
    result = {"ok": True, "phase": "run"}
    start = time.monotonic()
    try:
        _exec_main(main)
    except SystemExit as e:
        if e.code not in (None, 0):
            result["exitCode"] = e.code if isinstance(e.code, int) else 1
            if not isinstance(e.code, int):
                err.write(str(e.code) + "\n")
    except KeyboardInterrupt:
        result["ok"] = False
        result["stopped"] = True
    except OutputLimitExceeded:
        result["ok"] = False
        result["outputLimit"] = True
    except BaseException as e:  # noqa: BLE001 - we report every learner error
        result["ok"] = False
        result["error"] = describe_error(e)
        if isinstance(e, SyntaxError):
            result["phase"] = "compile"
    finally:
        try:
            out.flush()
            err.flush()
        except OutputLimitExceeded:
            pass
        sys.stdout, sys.stderr, sys.stdin = old
    result["runMs"] = int((time.monotonic() - start) * 1000)
    return json.dumps(result)


def run_tests(request_json):
    """SUBMIT button: runs the lesson's tests against the learner's files."""
    req = json.loads(request_json)
    files = req["files"]
    main = req.get("main") or files[0]["name"]
    _reset_project(files)
    result = {"ok": False, "phase": "test", "tests": []}

    # 1. Syntax check every learner file first so errors point at their code.
    for f in files:
        if f["name"].endswith(".py"):
            try:
                compile(f.get("content") or "", os.path.join(PROJECT, f["name"]), "exec")
            except SyntaxError as e:
                result["phase"] = "compile"
                result["error"] = describe_error(e)
                return json.dumps(result)

    import cf  # the lesson-test helper library

    cf._configure(PROJECT, main, files)
    test_ns = {"__name__": "lesson_tests", "cf": cf, "__builtins__": builtins}
    try:
        exec(compile(req.get("tests") or "", "lesson_tests.py", "exec"), test_ns)
    except BaseException as e:  # a broken test file is a curriculum bug
        result["phase"] = "test-setup"
        result["error"] = {"type": type(e).__name__, "message": str(e), "traceback": traceback.format_exc()}
        return json.dumps(result)

    old = sys.stdout, sys.stderr, sys.stdin
    for t in cf._tests:
        captured = io.StringIO()
        sys.stdout = sys.stderr = captured
        sys.stdin = io.StringIO("")
        entry = {"name": t["name"], "hidden": t["hidden"], "hint": t["hint"], "passed": False}
        start = time.monotonic()
        cf._begin_test()
        try:
            t["fn"]()
            entry["passed"] = True
        except cf.TestFailure as e:
            entry["message"] = e.message
            if e.expected is not None:
                entry["expected"] = e.expected
            if e.actual is not None:
                entry["actual"] = e.actual
            if e.error is not None:
                entry["error"] = e.error
        except KeyboardInterrupt:
            sys.stdout, sys.stderr, sys.stdin = old
            raise
        except BaseException as e:  # noqa: BLE001
            err = describe_error(e)
            entry["error"] = err
            where = f" (line {err['line']} of {err.get('file', 'your code')})" if err.get("line") else ""
            entry["message"] = f"Your code raised {err['type']}: {err['message']}{where}"
        finally:
            sys.stdout, sys.stderr, sys.stdin = old
        entry["ms"] = int((time.monotonic() - start) * 1000)
        out = captured.getvalue()
        entry["output"] = out[:4000] + ("\n… (output truncated)" if len(out) > 4000 else "")
        result["tests"].append(entry)
    result["ok"] = bool(result["tests"]) and all(t["passed"] for t in result["tests"])
    return json.dumps(result)


def run_snippet(code):
    """Runs a small snippet and returns its output (used for predict-the-output questions)."""
    buf = io.StringIO()
    old = sys.stdout, sys.stderr, sys.stdin
    sys.stdout = sys.stderr = buf
    sys.stdin = io.StringIO("")
    error = None
    try:
        exec(compile(code, "snippet.py", "exec"), {"__name__": "__main__", "__builtins__": builtins})
    except BaseException as e:  # noqa: BLE001
        error = f"{type(e).__name__}: {e}"
    finally:
        sys.stdout, sys.stderr, sys.stdin = old
    return json.dumps({"output": buf.getvalue(), "error": error})
