// Reusable coding workspace: multi-file CodeMirror editor + integrated console wired to a real runtime.
import { h, clear, download } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { loadVendor } from '../lib/markdown.js';
import { makeSplitter } from '../lib/splitter.js';
import { makeZip } from '../lib/zip.js';
import { getRuntime } from '../runtime/manager.js';
import { promptDialog, confirmDialog, toast } from './overlays.js';
import * as S from '../store/state.js';

const EXT = { python: '.py', csharp: '.cs' };

export class CodeWorkspace {
  /**
   * @param {{lang:string, files:{name,content}[], onChange?:Function, allowFiles?:boolean, title?:string,
   *          downloadName?:string, onRun?:Function, onSubmit?:Function, consoleHeight?:number}} opts
   */
  constructor(opts) {
    this.opts = opts;
    this.lang = opts.lang;
    this.files = opts.files.map((f) => ({ ...f }));
    this.active = 0;
    this.runtime = getRuntime(this.lang);
    this.running = false;
    this.editor = null;
    this.el = this.build();
  }

  build() {
    this.tabsEl = h('div.file-tabs', { role: 'tablist', 'aria-label': 'Files' });
    this.editorHost = h('div.editor-host');
    this.statusEl = h('span.rt-status', { 'data-s': 'idle' }, h('span.dot'), h('span.txt', 'Runtime idle — loads on first run'));
    this.out = h('div.console-out', { role: 'log', 'aria-live': 'polite', 'aria-label': 'Console output', tabindex: '0' });
    this.placeholder();
    this.inputField = h('input', { type: 'text', 'aria-label': 'Program input', placeholder: 'Type input and press Enter (Ctrl+D to end input)', autocomplete: 'off', spellcheck: 'false' });
    this.inputRow = h('div.console-input.hidden', h('span.prompt', '›'), this.inputField);
    this.inputField.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const v = this.inputField.value;
        this.inputField.value = '';
        this.write(v + '\n', 'input');
        this.inputRow.classList.add('hidden');
        this.runtime.provideInput(v);
      } else if (e.key === 'd' && e.ctrlKey) {
        e.preventDefault();
        this.inputRow.classList.add('hidden');
        this.runtime.provideInput(null);
      }
    });
    this.stdinArea = h('textarea.input', { rows: '3', placeholder: 'Optional: lines of input to feed the program, one per line.', 'aria-label': 'Program input (pre-filled)' });
    this.stdinBox = h('div.stdin-box.hidden', h('div.faint', { style: { fontSize: '.75rem', marginBottom: '4px' } },
      self.crossOriginIsolated ? 'Pre-filled input is used first; after that the program asks you in the console.' : 'Interactive input is unavailable in this browser session, so input comes from this box.'), this.stdinArea);
    if (!self.crossOriginIsolated) this.stdinBox.classList.remove('hidden');
    const consoleHead = h('div.console-head',
      icon('terminal'), h('span.title', 'Console'), this.statusEl, h('span.grow'),
      h('button.btn.btn-ghost.btn-sm', { type: 'button', title: 'Show/hide pre-filled program input', onclick: () => this.stdinBox.classList.toggle('hidden') }, 'Input'),
      h('button.btn.btn-ghost.btn-sm', { type: 'button', title: 'Clear console', onclick: () => this.clearConsole() }, 'Clear'));
    this.consoleEl = h('div.ws-console', { style: { height: (this.opts.consoleHeight || S.state.settings.wsConsole) + 'px' } }, consoleHead, this.out, this.inputRow, this.stdinBox);
    const tools = h('div.editor-tools',
      this.toolBtn('undo', 'Undo (Ctrl+Z)', () => this.editor?.undo()),
      this.toolBtn('redo', 'Redo (Ctrl+Shift+Z)', () => this.editor?.redo()),
      this.toolBtn('minimize', 'Smaller font', () => this.fontStep(-1), 'A−'),
      this.toolBtn('maximize', 'Larger font', () => this.fontStep(1), 'A+'),
      this.toolBtn('copy', 'Copy file contents', () => navigator.clipboard?.writeText(this.editor.getValue()).then(() => toast('Copied to clipboard', { iconName: 'copy', timeout: 1500 }))),
      this.toolBtn('download', 'Download source', () => this.downloadFiles()),
      this.toolBtn('maximize', 'Fullscreen editor', () => this.toggleFullscreen()));
    this.tabsWrap = h('div.file-tabs', this.tabsEl, tools);
    this.tabsEl.className = 'row';
    this.tabsEl.style.gap = '2px';
    const editorWrap = h('div.ws-editor-wrap', this.tabsWrap, this.editorHost);
    const split = h('div');
    const el = h('div.ws-right', editorWrap, split, this.consoleEl);
    makeSplitter(split, this.consoleEl, { axis: 'y', min: 70, max: () => el.getBoundingClientRect().height - 140, invert: true, onResize: (v) => S.setSetting('wsConsole', Math.round(v)) });
    this.unsub = this.runtime.onStatus((s, text) => this.setStatus(s, text));
    this.renderTabs();
    loadVendor().then(({ createEditor }) => {
      this.editor = createEditor(this.editorHost, {
        lang: this.lang, doc: this.files[this.active]?.content || '', fontSize: S.state.settings.editorFontSize,
        onChange: (doc) => { this.files[this.active].content = doc; this.opts.onChange?.(this.files); },
        onRun: () => this.opts.onRun?.(), onSubmit: () => this.opts.onSubmit?.(), onSave: () => { this.opts.onChange?.(this.files, true); toast('Saved', { iconName: 'check', timeout: 1200 }); },
      });
    }).catch((e) => { this.editorHost.append(h('div.notice.warn', icon('alert'), `The editor failed to load: ${e.message}`)); });
    return el;
  }

  toolBtn(ic, title, fn, text) {
    return h('button.btn.btn-ghost.btn-sm', { type: 'button', title, 'aria-label': title, class: text ? '' : 'btn-icon', onclick: fn }, text ? h('span', { style: { fontSize: '.78rem', fontWeight: 700 } }, text) : icon(ic));
  }

  setStatus(s, text) {
    this.statusEl.dataset.s = s;
    const name = this.lang === 'python' ? 'Python' : '.NET';
    const labels = { idle: `${name} idle — loads on first run`, loading: text || `Starting ${name}…`, ready: `${name} ready`, running: 'Running…', error: `${name} failed to load` };
    this.statusEl.querySelector('.txt').textContent = labels[s] || s;
  }

  renderTabs() {
    clear(this.tabsEl);
    this.files.forEach((f, i) => {
      const tab = h('button.file-tab', { type: 'button', role: 'tab', 'aria-selected': String(i === this.active), class: i === this.active ? 'on' : '', onclick: () => this.switchTo(i), ondblclick: () => this.opts.allowFiles && i > 0 && this.renameFile(i) }, icon('file'), f.name);
      if (this.opts.allowFiles && i > 0) tab.append(h('span.x', { title: 'Delete file', role: 'button', onclick: (e) => { e.stopPropagation(); this.deleteFile(i); } }, '×'));
      this.tabsEl.append(tab);
    });
    if (this.opts.allowFiles) this.tabsEl.append(h('button.btn.btn-ghost.btn-sm.btn-icon', { type: 'button', title: 'New file', 'aria-label': 'New file', onclick: () => this.addFile() }, icon('plus')));
  }

  switchTo(i) {
    if (i === this.active) return;
    this.active = i;
    this.editor?.setValue(this.files[i].content);
    this.editor?.setDiagnostics(this.diagsFor(this.files[i].name));
    this.renderTabs();
    this.editor?.focus();
  }

  async addFile() {
    const ext = EXT[this.lang];
    let name = await promptDialog('New file', `File name (ending in ${ext})`, this.lang === 'python' ? 'helpers.py' : 'Helpers.cs');
    if (!name) return;
    if (!name.endsWith(ext) && !name.includes('.')) name += ext;
    if (!/^[\w.-]+$/.test(name)) return toast('Use letters, numbers, dots, dashes and underscores only.', { iconName: 'alert' });
    if (this.files.some((f) => f.name === name)) return toast('A file with that name already exists.', { iconName: 'alert' });
    this.files.push({ name, content: this.lang === 'python' ? '' : `// ${name}\n` });
    this.opts.onChange?.(this.files);
    this.switchTo(this.files.length - 1);
  }

  async renameFile(i) {
    const name = await promptDialog('Rename file', 'New name', this.files[i].name);
    if (!name || this.files.some((f) => f.name === name)) return;
    this.files[i].name = name;
    this.opts.onChange?.(this.files);
    this.renderTabs();
  }

  async deleteFile(i) {
    if (!(await confirmDialog('Delete file?', `Delete ${this.files[i].name}? This cannot be undone.`, 'Delete', 'danger'))) return;
    this.files.splice(i, 1);
    if (this.active >= this.files.length) this.active = this.files.length - 1;
    this.editor?.setValue(this.files[this.active].content);
    this.opts.onChange?.(this.files);
    this.renderTabs();
  }

  setFiles(files) {
    this.files = files.map((f) => ({ ...f }));
    this.active = Math.min(this.active, this.files.length - 1);
    this.editor?.setValue(this.files[this.active].content);
    this.editor?.setDiagnostics([]);
    this.renderTabs();
  }

  getFiles() { return this.files.map((f) => ({ name: f.name, content: f.content })); }

  fontStep(d) {
    const v = Math.max(10, Math.min(24, S.state.settings.editorFontSize + d));
    S.setSetting('editorFontSize', v);
    this.editor?.setFontSize(v);
  }

  downloadFiles() {
    if (this.files.length === 1) download(this.files[0].name, this.files[0].content);
    else download((this.opts.downloadName || 'codeforge-project') + '.zip', makeZip(this.files));
  }

  toggleFullscreen() {
    const app = document.getElementById('app');
    app.classList.toggle('ws-fullscreen');
    const ws = this.el.closest('.workspace');
    ws?.classList.toggle('fullscreen', app.classList.contains('ws-fullscreen'));
    if (app.classList.contains('ws-fullscreen')) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen?.();
  }

  // ───────── console ─────────
  placeholder() {
    clear(this.out).append(h('span.placeholder', 'Press Run (Ctrl+Enter) to execute your program. Output appears here.'));
    this.hasOutput = false;
  }
  clearConsole() { this.placeholder(); }
  write(text, kind = 'stdout') {
    if (!this.hasOutput) { clear(this.out); this.hasOutput = true; }
    const cls = { stderr: 'stderr', system: 'system', input: 'input-echo', ok: 'ok', warn: 'warn-line' }[kind];
    const last = this.out.lastChild;
    if (!cls && last && last.nodeType === 3) last.appendData(text);
    else this.out.append(cls ? h('span', { class: cls }, text) : document.createTextNode(text));
    if (this.out.childNodes.length > 4000) this.out.removeChild(this.out.firstChild);
    this.out.scrollTop = this.out.scrollHeight;
  }
  block(text, cls = 'err-block') {
    if (!this.hasOutput) { clear(this.out); this.hasOutput = true; }
    this.out.append(h('span', { class: cls }, text));
    this.out.scrollTop = this.out.scrollHeight;
  }

  // ───────── diagnostics ─────────
  setResultDiagnostics(result) {
    const diags = [];
    if (result?.diagnostics) diags.push(...result.diagnostics);
    const err = result?.error || result?.exception;
    if (err?.line) diags.push({ file: err.file || this.files[0].name, line: err.line, column: err.column || 1, severity: 'error', message: `${err.type}: ${err.message}` });
    this.diagnostics = diags;
    this.editor?.setDiagnostics(this.diagsFor(this.files[this.active].name));
    const firstErr = diags.find((d) => d.severity === 'error');
    if (firstErr && firstErr.file && firstErr.file !== this.files[this.active].name) {
      const i = this.files.findIndex((f) => f.name === firstErr.file);
      if (i >= 0) this.switchTo(i);
    }
  }
  diagsFor(name) {
    return (this.diagnostics || []).filter((d) => !d.file || d.file === name || (d.file === 'main.py' && name === this.files[0].name));
  }

  /** Prints a structured result (compile errors, exceptions…) after a run or test. */
  printResult(result, { showOk = true } = {}) {
    if (!result) return;
    if (result.stopped || result.killed) {
      const why = result.stopReason === 'timeout' ? 'Time limit reached — the program was stopped. (Infinite loop?)'
        : result.stopReason === 'output-limit' ? 'Stopped: too much output.' : 'Program stopped.';
      this.write(`\n■ ${why}${result.killed ? ' The runtime was restarted.' : ''}\n`, 'system');
      return;
    }
    if (result.fatal) { this.block(`Runtime error: ${result.error?.message || 'the runtime crashed'}\nThe runtime has been restarted.`); return; }
    if (this.lang === 'csharp') {
      const errs = (result.diagnostics || []).filter((d) => d.severity === 'error');
      const warns = (result.diagnostics || []).filter((d) => d.severity === 'warning');
      if (errs.length) this.block(`Build failed with ${errs.length} error${errs.length > 1 ? 's' : ''}:\n` + errs.map((d) => `${d.file}(${d.line},${d.column}): error ${d.id}: ${d.message}`).join('\n'));
      if (warns.length && result.phase === 'run') this.write(warns.map((d) => `${d.file}(${d.line},${d.column}): warning ${d.id}: ${d.message}`).join('\n') + '\n', 'warn');
      if (result.exception) {
        const ex = result.exception;
        this.block(`Unhandled exception. ${ex.type}: ${ex.message}\n${ex.stack || ''}`.trimEnd());
      }
      if (showOk && result.ok && result.phase === 'run') this.write(`\n✓ Program finished (compiled in ${result.compileMs} ms, ran in ${result.runMs} ms)\n`, 'system');
    } else {
      if (result.error) this.block(result.error.traceback || `${result.error.type}: ${result.error.message}`);
      if (result.exitCode) this.write(`\nProcess exited with code ${result.exitCode}\n`, 'system');
      if (showOk && result.ok && result.phase === 'run') this.write(`\n✓ Program finished (${result.runMs} ms)\n`, 'system');
    }
  }

  /** Runs the program (RUN button). Returns the result. */
  async run(extra = {}) {
    if (this.running) return null;
    this.running = true;
    this.clearConsole();
    this.editor?.setDiagnostics([]);
    const stdinText = this.stdinArea.value;
    const interactive = self.crossOriginIsolated && S.state.settings.consoleInteractive;
    const request = { mode: 'run', files: this.getFiles(), main: this.files[0].name, stdin: interactive ? (stdinText || null) : stdinText, ...extra };
    if (this.runtime.state !== 'ready') this.write(`Starting the ${this.lang === 'python' ? 'Python' : '.NET'} runtime (first run downloads it, then it is cached for offline use)…\n`, 'system');
    let firstOutput = true;
    try {
      const result = await this.runtime.exec(request, {
        onOutput: (text, kind) => {
          if (firstOutput && this.runtime.state === 'running') { firstOutput = false; }
          this.write(text, kind === 'stdout' ? 'stdout' : kind);
        },
        onInputRequest: () => { this.inputRow.classList.remove('hidden'); this.inputField.focus(); },
      }, 30_000);
      this.inputRow.classList.add('hidden');
      if (!this.hasOutput || (this.out.textContent.startsWith('Starting the') && !result.error)) { /* keep */ }
      this.printResult(result);
      this.setResultDiagnostics(result);
      return result;
    } catch (e) {
      this.block(`Could not run the program: ${e.message}`);
      return { ok: false, loadError: true, error: { type: 'LoadError', message: e.message } };
    } finally {
      this.running = false;
      this.inputRow.classList.add('hidden');
    }
  }

  /** Runs lesson tests (SUBMIT). */
  async test(tests) {
    if (this.running) return null;
    this.running = true;
    this.editor?.setDiagnostics([]);
    try {
      if (this.runtime.state !== 'ready') this.write(`Starting the ${this.lang === 'python' ? 'Python' : '.NET'} runtime…\n`, 'system');
      const result = await this.runtime.exec({ mode: 'test', files: this.getFiles(), tests, main: this.files[0].name }, {}, 20_000);
      this.setResultDiagnostics(result.tests?.length ? null : result);
      return result;
    } catch (e) {
      return { ok: false, loadError: true, error: { type: 'LoadError', message: e.message } };
    } finally {
      this.running = false;
    }
  }

  stop() { this.runtime.stop('user'); }

  destroy() {
    this.unsub?.();
    if (this.running) this.runtime.stop('user');
    this.editor?.destroy();
    document.getElementById('app').classList.remove('ws-fullscreen');
  }
}
