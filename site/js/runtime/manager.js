// Main-thread controller for the language runtimes.
// Each language runs in its own Web Worker, started lazily the first time it is needed.
// Infinite loops are handled with a soft interrupt (Python, when cross-origin isolated)
// and, failing that, by terminating the worker and transparently starting a fresh one.

const BASES = {
  python: { worker: new URL('./python-worker.js', import.meta.url), base: new URL('../../runtime/pyodide/', import.meta.url).href },
  csharp: { worker: new URL('./csharp-worker.js', import.meta.url), base: new URL('../../runtime/dotnet/', import.meta.url).href },
};

export const OUTPUT_LIMIT = 200_000;
const RECYCLE_AFTER = 60; // fresh worker after this many executions (keeps memory low on Chromebooks)

class LanguageRuntime {
  constructor(lang) {
    this.lang = lang;
    this.worker = null;
    this.readyPromise = null;
    this.state = 'idle'; // idle | loading | ready | running | error
    this.statusText = '';
    this.listeners = new Set();
    this.pending = null;
    this.execCount = 0;
    this.nextId = 1;
    this.isolated = !!self.crossOriginIsolated;
  }

  onStatus(fn) { this.listeners.add(fn); fn(this.state, this.statusText); return () => this.listeners.delete(fn); }
  setState(state, text = '') {
    this.state = state; this.statusText = text;
    for (const fn of this.listeners) fn(state, text);
  }

  ensure() {
    if (this.readyPromise) return this.readyPromise;
    this.setState('loading', this.lang === 'python' ? 'Starting Python…' : 'Starting .NET…');
    const cfg = BASES[this.lang];
    this.inputBuffer = this.isolated ? new SharedArrayBuffer(8 + 65536) : null;
    this.interruptBuffer = this.isolated && this.lang === 'python' ? new SharedArrayBuffer(4) : null;
    const worker = new Worker(cfg.worker, { type: 'module', name: `codeforge-${this.lang}` });
    this.worker = worker;
    this.readyPromise = new Promise((resolve, reject) => {
      const loadTimer = setTimeout(() => fail(new Error('The runtime took too long to load. Check your connection and try again.')), 180_000);
      const fail = (err) => {
        clearTimeout(loadTimer);
        this.setState('error', err.message);
        this.teardown();
        reject(err);
      };
      worker.onerror = (e) => {
        e.preventDefault?.();
        if (this.state === 'loading') fail(new Error(e.message || 'The runtime failed to start.'));
        else this.crash(e.message || 'The runtime crashed.');
      };
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'status') this.setState('loading', m.text);
        else if (m.type === 'ready') { clearTimeout(loadTimer); this.setState('ready', ''); resolve(); }
        else if (m.type === 'fatal' && this.state === 'loading') fail(new Error(m.message));
        else this.handle(m);
      };
      worker.postMessage({ type: 'init', baseUrl: cfg.base, inputBuffer: this.inputBuffer, interruptBuffer: this.interruptBuffer });
    });
    return this.readyPromise;
  }

  handle(m) {
    const p = this.pending;
    if (!p) return;
    switch (m.type) {
      case 'stdout':
      case 'stderr':
        p.outputChars += m.text.length;
        if (p.outputChars > OUTPUT_LIMIT) {
          if (!p.limitHit) {
            p.limitHit = true;
            p.handlers.onOutput?.(`\n[Output limit of ${OUTPUT_LIMIT.toLocaleString()} characters reached — program stopped.]\n`, 'system');
            this.stop('output-limit');
          }
          return;
        }
        p.handlers.onOutput?.(m.text, m.type);
        break;
      case 'echo-input':
        p.handlers.onOutput?.(m.text + '\n', 'input');
        break;
      case 'input-request':
        p.waitingForInput = true;
        p.pauseTimer();
        p.handlers.onInputRequest?.();
        break;
      case 'crashed':
        this.crash(m.message);
        break;
      case 'result':
      case 'fatal':
        if (m.id !== p.id) return;
        this.finish(m.type === 'result' ? m.result : { ok: false, fatal: true, error: { type: 'InternalError', message: m.message } });
        break;
    }
  }

  async exec(request, handlers = {}, timeoutMs = 15_000) {
    if (this.pending) throw new Error('A program is already running.');
    await this.ensure();
    if (this.execCount >= RECYCLE_AFTER) { this.restart(); await this.ensure(); }
    this.execCount++;
    this.setState('running');
    const id = this.nextId++;
    return new Promise((resolve) => {
      const p = {
        id, handlers, resolve, outputChars: 0, limitHit: false, waitingForInput: false,
        remaining: timeoutMs, startedAt: performance.now(), timer: null,
        pauseTimer: () => { if (p.timer) { clearTimeout(p.timer); p.timer = null; p.remaining -= performance.now() - p.startedAt; } },
        resumeTimer: () => { p.startedAt = performance.now(); p.timer = setTimeout(() => this.stop('timeout'), Math.max(p.remaining, 250)); },
      };
      this.pending = p;
      p.resumeTimer();
      this.worker.postMessage({ type: 'exec', id, request });
    });
  }

  /** Sends one line typed by the learner to the waiting program (null = end of input). */
  provideInput(line) {
    const p = this.pending;
    if (!p || !p.waitingForInput || !this.inputBuffer) return;
    const ctrl = new Int32Array(this.inputBuffer, 0, 2);
    if (line == null) {
      Atomics.store(ctrl, 1, -1);
    } else {
      const bytes = new TextEncoder().encode(line).slice(0, 65536);
      new Uint8Array(this.inputBuffer, 8).set(bytes);
      Atomics.store(ctrl, 1, bytes.length);
    }
    p.waitingForInput = false;
    p.resumeTimer();
    Atomics.store(ctrl, 0, 1);
    Atomics.notify(ctrl, 0);
  }

  finish(result) {
    const p = this.pending;
    if (!p) return;
    if (p.timer) clearTimeout(p.timer);
    clearTimeout(p.killTimer);
    this.pending = null;
    if (this.state === 'running') this.setState('ready');
    if (p.stopReason) result = { ...result, stopped: true, stopReason: p.stopReason, ok: false };
    p.resolve(result);
  }

  /** Stops the running program: soft interrupt first (Python), then a hard restart. */
  stop(reason = 'user') {
    const p = this.pending;
    if (!p) return;
    p.stopReason = p.stopReason || reason;
    if (p.timer) { clearTimeout(p.timer); p.timer = null; }
    if (p.waitingForInput && this.inputBuffer) {
      // Unblock input with end-of-input, then interrupt.
      const ctrl = new Int32Array(this.inputBuffer, 0, 2);
      Atomics.store(ctrl, 1, -1); Atomics.store(ctrl, 0, 1); Atomics.notify(ctrl, 0);
    }
    if (this.interruptBuffer) {
      new Uint8Array(this.interruptBuffer)[0] = 2; // SIGINT -> KeyboardInterrupt
      p.killTimer = setTimeout(() => this.hardStop(), 1200);
    } else {
      this.hardStop();
    }
  }

  hardStop() {
    const p = this.pending;
    if (!p) return;
    this.restart();
    this.finish({ ok: false, killed: true });
  }

  crash(message) {
    const p = this.pending;
    this.restart();
    if (p) this.finish({ ok: false, fatal: true, error: { type: 'RuntimeCrash', message: message || 'The runtime crashed (this can happen with very deep recursion). It has been restarted.' } });
  }

  restart() {
    this.teardown();
    this.setState('idle', '');
  }

  teardown() {
    if (this.worker) this.worker.terminate();
    this.worker = null;
    this.readyPromise = null;
    this.execCount = 0;
  }
}

const runtimes = {};
export function getRuntime(lang) {
  if (!runtimes[lang]) runtimes[lang] = new LanguageRuntime(lang);
  return runtimes[lang];
}

export function languageName(lang) { return lang === 'python' ? 'Python' : 'C#'; }
