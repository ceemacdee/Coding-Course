"""CodeForge lesson-test helpers (Python).

Lesson tests look like:

    @cf.test("greets the user")
    def _():
        out = cf.run(stdin="Ada\n")
        cf.output("Hello, Ada!", out)

Every helper produces a clear, beginner-friendly failure message.
"""
import ast
import builtins
import io
import io as _io
import math
import os
import sys
import tokenize

_tests = []
_project = "/home/pyodide/project"
_main = "main.py"
_files = []
_module_cache = None


class TestFailure(Exception):
    def __init__(self, message, expected=None, actual=None, error=None):
        super().__init__(message)
        self.message = message
        self.expected = expected
        self.actual = actual
        self.error = error


def _configure(project, main, files):
    global _project, _main, _files, _module_cache
    _tests.clear()
    _project, _main, _files = project, main, files
    _module_cache = None


def _begin_test():
    global _module_cache
    _module_cache = None


def test(name, hidden=False, hint=None):
    """Registers a test. Hidden tests are not described until they fail."""
    def register(fn):
        _tests.append({"name": name, "hidden": hidden, "hint": hint, "fn": fn})
        return fn
    return register


# ───────────────────────── running learner code ─────────────────────────

def _purge():
    for n, m in list(sys.modules.items()):
        if (getattr(m, "__file__", None) or "").startswith(_project):
            del sys.modules[n]


def run(stdin="", main=None):
    """Runs the learner's whole program with the given input; returns everything it printed."""
    import cf_runtime
    _purge()
    out = io.StringIO()
    old = sys.stdout, sys.stderr, sys.stdin
    sys.stdout = sys.stderr = out
    sys.stdin = io.StringIO(stdin)
    try:
        cf_runtime._exec_main(main or _main)
    except SystemExit:
        pass
    except EOFError as e:
        raise TestFailure(
            "Your program asked for more input than this test provides (input() reached the end of the input).",
            actual=out.getvalue(), error=cf_runtime.describe_error(e))
    except Exception as e:
        err = cf_runtime.describe_error(e)
        where = f" on line {err['line']}" if err.get("line") else ""
        raise TestFailure(f"Your program crashed with {err['type']}{where}: {err['message']}",
                          actual=out.getvalue(), error=err)
    finally:
        sys.stdout, sys.stderr, sys.stdin = old
    return out.getvalue()


def run_with(stdin="", **values):
    """Runs the program with top-level assignments such as `temperature = 21` replaced by new values.
    Lets tests try several inputs before functions and input() have been taught."""
    import cf_runtime
    path = os.path.join(_project, _main)
    tree_ = ast.parse(source())
    missing = set(values)
    for node in tree_.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            name = node.targets[0].id
            if name in values and name in missing:
                node.value = ast.Constant(values[name])
                missing.discard(name)
    if missing:
        raise TestFailure(f"Your program should start by setting {', '.join(sorted(missing))} (for example `{sorted(missing)[0]} = ...`) so the tests can try different values.")
    ast.fix_missing_locations(tree_)
    out = io.StringIO()
    old = sys.stdout, sys.stderr, sys.stdin
    sys.stdout = sys.stderr = out
    sys.stdin = io.StringIO(stdin)
    try:
        exec(compile(tree_, path, "exec"), {"__name__": "__main__", "__file__": path, "__builtins__": builtins})
    except SystemExit:
        pass
    except Exception as e:
        err = cf_runtime.describe_error(e)
        where = f" on line {err['line']}" if err.get("line") else ""
        shown = ", ".join(f"{k} = {v!r}" for k, v in values.items())
        raise TestFailure(f"With {shown}, your program crashed with {err['type']}{where}: {err['message']}", actual=out.getvalue(), error=err)
    finally:
        sys.stdout, sys.stderr, sys.stdin = old
    return out.getvalue()


def module(stdin="", fresh=False):
    """Imports the learner's main file as a module (code under `if __name__ == "__main__":` is skipped)."""
    global _module_cache
    if _module_cache is not None and not fresh:
        return _module_cache
    import cf_runtime
    _purge()
    out = io.StringIO()
    old = sys.stdout, sys.stdin
    sys.stdout = out
    sys.stdin = io.StringIO(stdin)
    try:
        ns = cf_runtime._exec_main(_main, name="main")
    except SystemExit:
        raise TestFailure("Your program called exit() while being loaded, so its functions couldn't be tested.")
    except EOFError:
        raise TestFailure("Your code calls input() at the top level. Put the program's input/output code under "
                          "`if __name__ == \"__main__\":` or inside a function so the tests can import it.")
    except Exception as e:
        err = cf_runtime.describe_error(e)
        where = f" on line {err['line']}" if err.get("line") else ""
        raise TestFailure(f"Your code crashed while loading with {err['type']}{where}: {err['message']}", error=err)
    finally:
        sys.stdout, sys.stdin = old
    mod = type(sys)("main")
    mod.__dict__.update(ns)
    mod._cf_output = out.getvalue()
    _module_cache = mod
    return mod


def imp(module_name):
    """Imports one of the learner's own modules (e.g. "geometry" for geometry.py) with friendly errors."""
    import importlib
    import cf_runtime
    _purge()
    if not os.path.exists(os.path.join(_project, module_name.replace(".", "/") + ".py")):
        raise TestFailure(f"I couldn't find the file {module_name}.py. Create it with the + button above the editor.")
    out = io.StringIO()
    old = sys.stdout
    sys.stdout = out
    try:
        return importlib.import_module(module_name)
    except Exception as e:
        err = cf_runtime.describe_error(e)
        where = f" on line {err['line']} of {err.get('file', module_name + '.py')}" if err.get("line") else ""
        raise TestFailure(f"Importing {module_name} failed with {err['type']}{where}: {err['message']}", error=err)
    finally:
        sys.stdout = old


def attr(mod, name, kind="function"):
    """Gets a function/class from an imported module with a friendly failure."""
    if not hasattr(mod, name):
        raise TestFailure(f"{mod.__name__}.py should define a {kind} named '{name}'.")
    return getattr(mod, name)


def loaded_output():
    """What the program printed while being loaded by module()."""
    return module()._cf_output


def fn(name, kind="function"):
    """Returns a function defined by the learner, with a friendly failure if it is missing."""
    m = module()
    if not hasattr(m, name):
        close = _closest(name, [k for k in vars(m) if not k.startswith("_")])
        extra = f" Did you mean '{name}' instead of '{close}'?" if close else ""
        raise TestFailure(f"I couldn't find a {kind} named '{name}'. Check the spelling and that it is defined at the top level.{extra}")
    obj = getattr(m, name)
    if not callable(obj):
        raise TestFailure(f"'{name}' exists but it is a {type(obj).__name__}, not a {kind}.")
    return obj


def cls(name):
    obj = fn(name, kind="class")
    if not isinstance(obj, type):
        raise TestFailure(f"'{name}' should be a class (defined with `class {name}:`).")
    return obj


def var(name):
    m = module()
    if not hasattr(m, name):
        raise TestFailure(f"I couldn't find a variable named '{name}'. Check the spelling.")
    return getattr(m, name)


def call(name, *args, **kwargs):
    """Calls a learner function and wraps any crash in a clear message."""
    f = fn(name)
    return guard(f, *args, what=lambda: f"{name}({_args(args, kwargs)})", **kwargs)


def guard(func, *args, what=None, **kwargs):
    import cf_runtime
    try:
        return func(*args, **kwargs)
    except TestFailure:
        raise
    except Exception as e:
        err = cf_runtime.describe_error(e)
        where = f" (line {err['line']})" if err.get("line") else ""
        if callable(what):
            what = what()
        label = what or f"{getattr(func, '__name__', 'your code')}({_args(args, kwargs)})"
        raise TestFailure(f"Calling {label} raised {err['type']}{where}: {err['message']}", error=err)


# ───────────────────────── assertions ─────────────────────────

def show(v):
    return repr(v)


def _same(expected, actual):
    if isinstance(expected, bool) or isinstance(actual, bool):
        return type(expected) is type(actual) and expected == actual
    if isinstance(expected, float) or isinstance(actual, float):
        if isinstance(expected, (int, float)) and isinstance(actual, (int, float)):
            return math.isclose(expected, actual, rel_tol=1e-9, abs_tol=1e-9)
        return False
    if isinstance(expected, (list, tuple)) and isinstance(actual, (list, tuple)):
        return type(expected) is type(actual) and len(expected) == len(actual) and all(_same(a, b) for a, b in zip(expected, actual))
    if isinstance(expected, dict) and isinstance(actual, dict):
        return expected.keys() == actual.keys() and all(_same(expected[k], actual[k]) for k in expected)
    return type(expected) == type(actual) and expected == actual or (expected == actual and _numeric(expected, actual))


def _numeric(a, b):
    return isinstance(a, (int, float)) and isinstance(b, (int, float))


def equal(expected, actual, what="The result"):
    if not _same(expected, actual):
        note = ""
        if type(expected) is not type(actual) and not _numeric(expected, actual):
            note = f" (expected a {type(expected).__name__} but got a {type(actual).__name__})"
        raise TestFailure(f"{what} is not what was expected{note}.", show(expected), show(actual))


def near(expected, actual, tol=1e-6, what="The result"):
    if not isinstance(actual, (int, float)) or isinstance(actual, bool):
        raise TestFailure(f"{what} should be a number.", show(expected), show(actual))
    if abs(expected - actual) > tol:
        raise TestFailure(f"{what} is not close enough to the expected value.", show(expected), show(actual))


def true(condition, message):
    if not condition:
        raise TestFailure(message)


def false(condition, message):
    true(not condition, message)


def normalize(text):
    lines = [l.rstrip() for l in str(text).replace("\r\n", "\n").split("\n")]
    return "\n".join(lines).rstrip("\n")


def output(expected, actual, what="Your program's output"):
    e, a = normalize(expected), normalize(actual)
    if e == a:
        return
    el, al = e.split("\n"), a.split("\n")
    detail = ""
    for i in range(max(len(el), len(al))):
        x = el[i] if i < len(el) else None
        y = al[i] if i < len(al) else None
        if x == y:
            continue
        if x is None:
            detail = f' Line {i + 1} is extra: "{y}".'
        elif y is None:
            detail = f' Line {i + 1} is missing: expected "{x}".'
        else:
            detail = f' Line {i + 1} differs: expected "{x}" but got "{y}".'
            if x.lower() == y.lower():
                detail += " (Check upper/lower case.)"
            elif x.replace(" ", "") == y.replace(" ", ""):
                detail += " (Check the spaces.)"
        break
    raise TestFailure(f"{what} doesn't match.{detail}", e, a)


def contains(needle, actual, what="Your program's output"):
    if normalize(needle) not in normalize(actual):
        raise TestFailure(f'{what} should contain "{needle}".', needle, normalize(actual))


def raises(exc_type, func, *args, what=None, **kwargs):
    label = what or f"{getattr(func, '__name__', 'the call')}({_args(args, kwargs)})"
    try:
        func(*args, **kwargs)
    except exc_type:
        return
    except Exception as e:
        raise TestFailure(f"{label} should raise {exc_type.__name__}, but it raised {type(e).__name__}: {e}",
                          exc_type.__name__, type(e).__name__)
    raise TestFailure(f"{label} should raise {exc_type.__name__}, but nothing was raised.", exc_type.__name__, "no exception")


# ───────────────────────── looking at the source ─────────────────────────

def source(name=None):
    name = name or _main
    for f in _files:
        if f["name"] == name:
            return f.get("content") or ""
    return ""


def tree(name=None):
    return ast.parse(source(name))


def code(name=None):
    """Source with comments and string literals removed (for structural checks)."""
    src = source(name)
    out = []
    try:
        for tok in tokenize.generate_tokens(_io.StringIO(src).readline):
            if tok.type in (tokenize.COMMENT, tokenize.STRING):
                continue
            if hasattr(tokenize, "FSTRING_MIDDLE") and tok.type == tokenize.FSTRING_MIDDLE:
                continue
            out.append(tok.string)
    except (tokenize.TokenError, IndentationError, SyntaxError):
        return src
    return " ".join(out)


def uses(*node_types, name=None):
    """True if the code contains any of the given ast node types, e.g. cf.uses(ast.For, ast.While)."""
    return any(isinstance(n, node_types) for n in ast.walk(tree(name)))


def calls(func_name, name=None):
    """True if the code calls a function/method with this name anywhere."""
    for n in ast.walk(tree(name)):
        if isinstance(n, ast.Call):
            f = n.func
            if (isinstance(f, ast.Name) and f.id == func_name) or (isinstance(f, ast.Attribute) and f.attr == func_name):
                return True
    return False


def defines(func_name, name=None):
    return any(isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n.name == func_name
               for n in ast.walk(tree(name)))


def require(condition, message):
    """Structural requirement (e.g. 'use a for loop')."""
    true(condition, message)


def _short(v):
    r = repr(v)
    return r if len(r) <= 80 else r[:77] + "..."


def _args(args, kwargs):
    parts = [_short(a) for a in args] + [f"{k}={_short(v)}" for k, v in kwargs.items()]
    return ", ".join(parts)


def _closest(word, options):
    best, score = None, 99
    for o in options:
        d = _lev(word.lower(), o.lower())
        if d < score:
            best, score = o, d
    return best if best and score <= 2 and best != word else None


def _lev(a, b):
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]
