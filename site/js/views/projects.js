import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as S from '../store/state.js';
import { getIndex, LANG_LABEL } from '../content/course.js';
import { setCrumbs } from '../app.js';

export function render(root) {
  setCrumbs([{ label: 'Projects' }]);
  const sections = ['csharp', 'python'].map((course) => {
    const idx = getIndex(course);
    if (!idx) return null;
    const projects = idx.projects || [];
    const cards = projects.map((p) => {
      const steps = p.lessons.map((id) => idx.lessonMap.get(id)).filter(Boolean);
      if (!steps.length) return null;
      const done = steps.filter((l) => S.isCompleted(l.id)).length;
      const next = steps.find((l) => !S.isCompleted(l.id));
      const pct = Math.round((done / steps.length) * 100);
      return h('article.card',
        h('div.row-wrap', { style: { marginBottom: '6px' } },
          h('span.badge', { class: p.kind === 'guided' ? 'badge-accent' : 'badge-violet' }, p.kind === 'guided' ? 'Guided' : 'Independent'),
          (p.tags || []).map((t) => h('span.tag', t)),
          done === steps.length ? h('span.badge.badge-success', icon('check'), 'Complete') : null),
        h('h3', { style: { margin: '4px 0' } }, p.title),
        h('p.muted', { style: { fontSize: '.88rem' } }, p.description),
        h('div.row', { style: { margin: '10px 0' } }, h('div.progress.grow', h('span', { style: { width: pct + '%' } })), h('span.faint', { style: { fontSize: '.8rem' } }, `${done}/${steps.length} steps`)),
        h('details', h('summary.faint', { style: { cursor: 'pointer', fontSize: '.85rem' } }, 'Steps & requirements'),
          h('ol', { style: { paddingLeft: '20px', fontSize: '.86rem' } }, steps.map((l) => h('li', h('a', { href: `#/lesson/${l.id}` }, l.title), S.isCompleted(l.id) ? ' ✓' : '')))),
        h('div.row', { style: { marginTop: '10px' } },
          next ? h('a.btn.btn-primary.btn-sm', { href: `#/lesson/${next.id}` }, icon('play'), done ? 'Continue project' : 'Start project') : h('a.btn.btn-sm', { href: `#/lesson/${steps[steps.length - 1].id}` }, icon('file'), 'Open saved files')));
    }).filter(Boolean);
    const planned = (idx.plannedProjects || []);
    return h('section', { style: { marginBottom: '28px' } },
      h('div.tier-head', h('h2', `${LANG_LABEL[course]} projects`), h('span.badge', `${cards.length} available`)),
      cards.length ? h('div.grid.grid-2', cards) : h('div.empty', 'Projects for this course unlock as their chapters are published.'),
      planned.length ? h('p.faint', { style: { fontSize: '.84rem', marginTop: '10px' } }, 'In development: ' + planned.join(' · ')) : null);
  });
  root.append(h('div.page',
    h('div.page-head', h('div', h('span.eyebrow', 'Build real things'), h('h1', 'Projects'), h('p', 'Builds that combine everything you have learned — playable games, moddable shops and arenas, a mod loader, plus engineering and robotics simulations — all running in the browser. Guided projects give step-by-step support; independent projects give you only the requirements and the tests.'))),
    sections,
    h('div.notice', icon('info'), h('div', 'Your project files are saved automatically in this browser. Use the download button in the editor toolbar to export them as a .zip.'))));
}
