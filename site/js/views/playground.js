import { h, clear, debounce } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as S from '../store/state.js';
import { CodeWorkspace } from '../ui/workspace.js';
import { getRuntime } from '../runtime/manager.js';
import { promptDialog, confirmDialog, toast } from '../ui/overlays.js';
import { setCrumbs } from '../app.js';
import { analyzeResult } from '../assistant/guide.js';
import { md } from '../lib/markdown.js';

const TEMPLATES = {
  python: [{ name: 'main.py', content: '# CodeForge Playground — write any Python you like.\n# Press Run (Ctrl+Enter). input() works in the console.\n\nname = input("What is your name? ")\nprint(f"Hello, {name}! Welcome to the playground.")\n\nsquares = [n * n for n in range(1, 6)]\nprint("Squares:", squares)\n' }],
  csharp: [{ name: 'Program.cs', content: '// CodeForge Playground — write any C# you like.\n// Press Run (Ctrl+Enter). Console.ReadLine works in the console.\n\nConsole.Write("What is your name? ");\nstring? name = Console.ReadLine();\nConsole.WriteLine($"Hello, {name}! Welcome to the playground.");\n\nvar squares = Enumerable.Range(1, 5).Select(n => n * n);\nConsole.WriteLine("Squares: " + string.Join(", ", squares));\n' }],
};

export async function render(root) {
  setCrumbs([{ label: 'Playground' }]);
  let lang = S.state.activeCourse;
  let projects = (await S.getCode('playground:projects'))?.files || null;
  // projects: [{ id, name, lang, files }]
  if (!projects || !Array.isArray(projects) || !projects.length) {
    projects = [{ id: 'p1', name: 'Python scratchpad', lang: 'python', files: TEMPLATES.python }, { id: 'p2', name: 'C# scratchpad', lang: 'csharp', files: TEMPLATES.csharp }];
  }
  let current = projects.find((p) => p.lang === lang) || projects[0];
  let ws = null;
  const saveAll = () => S.saveCode('playground:projects', projects);
  const persist = debounce(saveAll, 500);

  const listEl = h('div', { style: { flex: 1, overflowY: 'auto' } });
  const guideEl = h('div', { style: { padding: '10px 12px', borderTop: '1px solid var(--line)', maxHeight: '40%', overflowY: 'auto' } });
  const side = h('div.pg-files',
    h('div', { style: { padding: '12px', borderBottom: '1px solid var(--line)' } },
      h('div', { style: { fontWeight: 650, fontSize: '.9rem', marginBottom: '8px' } }, 'My programs'),
      h('div.row', { style: { gap: '6px' } },
        h('button.btn.btn-sm.grow', { type: 'button', onclick: () => newProject('python') }, icon('plus'), 'Python'),
        h('button.btn.btn-sm.grow', { type: 'button', onclick: () => newProject('csharp') }, icon('plus'), 'C#'))),
    listEl, guideEl);
  const host = h('div', { style: { flex: 1, display: 'flex', minWidth: 0 } });
  root.append(h('div.workspace', side, host));

  function drawList() {
    clear(listEl);
    for (const p of projects) {
      listEl.append(h('div.row', { style: { gap: 0 } },
        h('button.pf.grow', { type: 'button', class: p === current ? 'on' : '', onclick: () => open(p) }, h('span.badge', p.lang === 'python' ? 'Py' : 'C#'), p.name),
        h('button.btn.btn-ghost.btn-sm.btn-icon', { type: 'button', title: 'Rename', 'aria-label': `Rename ${p.name}`, onclick: async () => { const n = await promptDialog('Rename program', 'Name', p.name); if (n) { p.name = n; saveAll(); drawList(); } } }, icon('edit')),
        h('button.btn.btn-ghost.btn-sm.btn-icon', { type: 'button', title: 'Delete', 'aria-label': `Delete ${p.name}`, onclick: () => remove(p) }, icon('trash'))));
    }
  }

  async function newProject(l) {
    const name = await promptDialog('New program', 'Name', l === 'python' ? 'My Python program' : 'My C# program');
    if (!name) return;
    const p = { id: 'p' + Date.now(), name, lang: l, files: TEMPLATES[l].map((f) => ({ ...f })) };
    projects.push(p);
    saveAll();
    open(p);
  }

  async function remove(p) {
    if (!(await confirmDialog('Delete program?', `Delete "${p.name}" and all its files?`, 'Delete', 'danger'))) return;
    projects = projects.filter((x) => x !== p);
    if (!projects.length) projects.push({ id: 'p' + Date.now(), name: 'Python scratchpad', lang: 'python', files: TEMPLATES.python });
    saveAll();
    open(projects[0]);
  }

  function open(p) {
    ws?.destroy();
    current = p;
    clear(host);
    clear(guideEl);
    ws = new CodeWorkspace({
      lang: p.lang, files: p.files, allowFiles: true, downloadName: p.name.replace(/\W+/g, '-').toLowerCase(),
      onChange: (fs) => { p.files = fs; persist(); }, onRun: () => run(),
    });
    const runBtn = h('button.btn.btn-primary', { type: 'button', onclick: () => run() }, icon('play'), 'Run', h('span.kbd', 'Ctrl+↵'));
    const stopBtn = h('button.btn.btn-danger', { type: 'button', onclick: () => ws.stop() }, icon('stop'), 'Stop');
    ws.el.append(h('div.action-bar', h('span.faint', { style: { fontSize: '.82rem' } }, p.lang === 'python' ? 'Python 3.14 (Pyodide) · standard library available' : 'C# 14 · .NET 10 · full base class library'), h('span.spacer'), stopBtn, runBtn));
    host.append(ws.el);
    drawList();
    // Start this project's runtime in the background so the first Run doesn't wait for it.
    setTimeout(() => getRuntime(p.lang).ensure().catch(() => {}), 400);
    async function run() {
      const r = await ws.run();
      if (!r) return;
      S.recordRun(true);
      clear(guideEl);
      const cards = analyzeResult(r, { files: ws.getFiles(), lang: p.lang, course: p.lang });
      if (cards.length) guideEl.append(h('div.faint', { style: { fontSize: '.72rem', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: '6px' } }, 'Forge Guide (rule-based)'), cards.slice(0, 2).map((c) => h('div.guide-card', { class: c.kind }, h('h4', c.title), md(c.body))));
    }
  }

  open(current);
  return () => { saveAll(); ws?.destroy(); };
}
