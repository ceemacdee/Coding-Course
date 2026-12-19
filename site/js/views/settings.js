import { h, download, pick } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as S from '../store/state.js';
import { storageKind } from '../store/db.js';
import { confirmDialog, modal, toast } from '../ui/overlays.js';
import { setCrumbs } from '../app.js';
import { play } from '../lib/sound.js';
import { TUTOR_MODEL_CHOICES, deleteTutorModels } from '../assistant/tutor.js';

export async function render(root) {
  setCrumbs([{ label: 'Settings' }]);
  const st = S.state.settings;
  const set = (k, v) => S.setSetting(k, v);
  const toggle = (key, label, desc, after) => row(label, desc, h('label.switch', h('input', { type: 'checkbox', checked: st[key] || null, 'aria-label': label, onchange: (e) => { set(key, e.target.checked); after?.(e.target.checked); } }), h('span')));
  const seg = (key, label, desc, options) => {
    const el = h('div.seg', { role: 'group', 'aria-label': label });
    const draw = () => { el.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.v === String(S.state.settings[key])); b.setAttribute('aria-pressed', String(b.dataset.v === String(S.state.settings[key]))); }); };
    for (const [v, t] of options) el.append(h('button', { type: 'button', 'data-v': String(v), onclick: () => { set(key, typeof st[key] === 'number' ? Number(v) : v); draw(); } }, t));
    draw();
    return row(label, desc, el);
  };
  const ownedAccents = ['cyan', ...S.state.cosmetics.owned.filter((i) => i.startsWith('accent-')).map((i) => i.slice(7))];
  const storage = await storageKind();

  root.append(h('div.page.page-narrow',
    h('div.page-head', h('div', h('h1', 'Settings'), h('p', 'Preferences are saved on this device.'))),
    section('Appearance',
      seg('theme', 'Theme', 'Dark High Contrast matches VS Code\'s high-contrast theme. "System" follows your device\'s light/dark preference.', [['hc-dark', 'Dark High Contrast'], ['dark', 'Classic dark'], ['light', 'Light'], ['system', 'System']]),
      seg('accent', 'Accent colour', 'Unlock more accents in the Workshop. (Not used by Dark High Contrast.)', ownedAccents.map((a) => [a, a[0].toUpperCase() + a.slice(1)])),
      seg('uiScale', 'Interface size', 'Scales all text and controls.', [[0.9, 'Small'], [1, 'Default'], [1.1, 'Large'], [1.25, 'Extra large']])),
    section('Editor',
      seg('editorFontSize', 'Editor font size', 'Also adjustable from the editor toolbar.', [[12, '12'], [14, '14'], [16, '16'], [18, '18'], [20, '20']]),
      toggle('consoleInteractive', 'Interactive console input', self.crossOriginIsolated ? 'Type answers to input() / Console.ReadLine() directly in the console while the program runs.' : 'Not available in this session (the page is not cross-origin isolated yet — reload once the app is installed/cached). Pre-filled input is used instead.'),
      row('Keyboard shortcuts', 'Run, submit, hints and more.', h('button.btn.btn-sm', { type: 'button', onclick: () => window.CodeForge.showShortcuts() }, icon('keyboard'), 'Show shortcuts'))),
    section('Learning',
      toggle('allowSkip', 'Unlock all lessons', 'Open any lesson without completing the previous ones. (You can always unlock a single lesson from its page.)'),
      toggle('celebrations', 'Completion celebrations', 'Show the animated summary after passing a lesson.'),
      toggle('autoRunHint', 'Guide suggestions', 'Highlight the Guide tab when a run fails.')),
    section('AI tutor',
      seg('tutorModel', 'Tutor model', 'The tutor runs an AI model (Qwen2.5-Coder) on this device with WebGPU; it downloads once and then works offline. "Automatic" uses the better 3B model on devices with plenty of memory and falls back to 1.5B if it can\'t load.', TUTOR_MODEL_CHOICES),
      row('Downloaded model', 'Free the space used by the tutor\'s AI model. It downloads again the next time you use the tutor.', h('button.btn.btn-sm', { type: 'button', onclick: async () => {
        if (!(await confirmDialog('Delete the tutor model?', 'The AI model files will be removed from this browser. Your progress is not affected.', 'Delete model', 'danger'))) return;
        try { await deleteTutorModels(); toast('Tutor model deleted.', { iconName: 'trash' }); } catch (e) { toast('Could not delete the model: ' + e.message, { iconName: 'alert' }); }
      } }, icon('trash'), 'Delete model'))),
    section('Sound & motion',
      toggle('sound', 'Sound effects', 'Short synthesised tones for success, failure and level-ups.', (v) => v && play('success')),
      seg('motion', 'Animations', '"Auto" follows your system\'s reduced-motion preference.', [['auto', 'Auto'], ['full', 'Full'], ['reduced', 'Reduced']])),
    section('Accessibility',
      seg('contrast', 'Contrast', 'High contrast strengthens borders and secondary text.', [['normal', 'Normal'], ['high', 'High']]),
      seg('spacing', 'Text spacing', 'Wider letter, word and line spacing can make reading easier.', [['normal', 'Normal'], ['wide', 'Wide']])),
    section('Your data',
      row('Storage', `Progress and code are stored locally using ${storage}. Nothing is sent to a server.`, h('span.badge.badge-success', icon('check'), 'Local only')),
      row('Export progress', 'Download a backup file of your progress, code and settings.', h('button.btn.btn-sm', { type: 'button', onclick: async () => {
        const data = await S.exportAll();
        download(`codeforge-progress-${S.dayKey()}.json`, JSON.stringify(data), 'application/json');
        toast('Progress exported.', { iconName: 'download' });
      } }, icon('download'), 'Export')),
      row('Import progress', 'Restore from a backup file. This replaces your current progress.', h('button.btn.btn-sm', { type: 'button', onclick: async () => {
        const f = await pick('.json,application/json');
        if (!f) return;
        try {
          const json = JSON.parse(await f.text());
          if (!(await confirmDialog('Import progress?', 'Your current progress on this device will be replaced by the backup.', 'Import', 'danger'))) return;
          await S.importAll(json);
          toast('Progress imported.', { iconName: 'upload' });
          setTimeout(() => location.reload(), 600);
        } catch (e) { modal({ title: 'Import failed', content: e.message }); }
      } }, icon('upload'), 'Import')),
      row('Reset progress', 'Permanently delete all progress, code, achievements and settings on this device.', h('button.btn.btn-danger.btn-sm', { type: 'button', onclick: async () => {
        if (!(await confirmDialog('Reset all progress?', 'This deletes everything CodeForge has stored in this browser. Consider exporting a backup first. This cannot be undone.', 'Delete everything', 'danger'))) return;
        if (!(await confirmDialog('Are you absolutely sure?', 'Last chance — all XP, lessons, code and achievements will be erased.', 'Yes, reset', 'danger'))) return;
        await S.resetAll();
        location.hash = '#/';
        location.reload();
      } }, icon('trash'), 'Reset'))),
    section('About',
      row('CodeForge', 'An open, free learning platform. Python runs on Pyodide (CPython on WebAssembly); C# is compiled by Roslyn and run on .NET for WebAssembly — no servers involved.', h('span.badge', 'v1.0')),
      row('Download runtimes for offline use', 'Fetch both language runtimes now (about 55 MB) so every lesson works without a connection.', offlineButton()),
      row('Offline use', 'After a lesson and its runtime have loaded once, they are cached for offline learning. Install CodeForge as an app from your browser menu.', h('span.badge', navigator.onLine ? 'Online' : 'Offline')))));
}

function section(title, ...rows) { return h('section.card', { style: { marginBottom: '16px' } }, h('h2', title), rows); }
function row(label, desc, control) { return h('div.settings-row', h('div.sr-text', h('b', label), h('span', desc)), control); }

function offlineButton() {
  const btn = h('button.btn.btn-sm', { type: 'button' }, icon('download'), 'Download');
  btn.onclick = async () => {
    const reg = await navigator.serviceWorker?.ready;
    if (!reg?.active) return toast('Offline caching needs the service worker, which is not active in this session.', { iconName: 'alert' });
    const files = await (await fetch('runtime-files.json')).json();
    btn.disabled = true;
    btn.lastChild.textContent = 'Starting…';
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type !== 'precache-progress') return;
      btn.lastChild.textContent = e.data.done >= e.data.total ? 'Downloaded' : `${e.data.done}/${e.data.total}`;
      if (e.data.done >= e.data.total) toast('Both runtimes are cached. CodeForge now works offline.', { iconName: 'check' });
    });
    reg.active.postMessage({ type: 'precache-runtimes', files });
  };
  return btn;
}
