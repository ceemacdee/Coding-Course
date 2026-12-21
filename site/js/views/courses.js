import { h, fmtDuration } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as S from '../store/state.js';
import { getIndex, LANG_LABEL } from '../content/course.js';
import { setCrumbs } from '../app.js';

export function render(root) {
  setCrumbs([{ label: 'Courses' }]);
  const cards = ['csharp', 'python'].map((c) => {
    const idx = getIndex(c);
    if (!idx) return h('div.card', `The ${LANG_LABEL[c]} course could not be loaded.`);
    const p = S.courseProgress(idx);
    const next = S.currentLesson(idx);
    const written = idx.chapters.length, planned = idx.plan.length;
    return h('article.card.course-card',
      h('div.lang-glyph', { class: c === 'csharp' ? 'cs' : '' }, c === 'csharp' ? 'C#' : 'Py'),
      h('div',
        h('div.row-wrap', h('h2', { style: { margin: 0 } }, LANG_LABEL[c]), h('span.badge', idx.difficulty), S.state.activeCourse === c ? h('span.badge.badge-accent', 'Active') : null),
        h('p.muted', { style: { margin: '6px 0 0' } }, idx.description),
        h('div.course-meta',
          stat(`${p.pct}%`, 'Complete'),
          stat(`${p.done}/${p.total}`, 'Lessons'),
          stat(`${p.chaptersDone}/${written}`, 'Chapters done'),
          stat(fmtDuration(idx.totals.minutes * 60000), 'Est. time'),
          stat(String(idx.totals.projects), 'Project steps')),
        h('div.progress', h('span', { style: { width: p.pct + '%' } })),
        h('p.faint', { style: { fontSize: '.8rem', margin: '10px 0 14px' } },
          `Runtime: ${idx.runtime}. ${written} of ${planned} planned chapters are available now` + (written < planned ? ' — the rest are marked "In development" on the roadmap.' : '.')),
        h('div.row-wrap',
          next ? h('a.btn.btn-primary', { href: `#/lesson/${next.id}`, onclick: () => S.setActiveCourse(c) }, icon('play'), p.done ? 'Continue' : 'Start course') : null,
          h('a.btn', { href: `#/course/${c}`, onclick: () => S.setActiveCourse(c) }, icon('roadmap'), 'Roadmap'))));
  });
  root.append(h('div.page',
    h('div.page-head', h('div', h('span.eyebrow', 'Choose your path'), h('h1', 'Courses'), h('p', 'Learn to make games and mods. C# is the main track: simple 2D games in Godot first, then bigger 3D games in Unity (and most PC game mods are C# too). Python is a second, independent track that makes 2D games with pygame. Switch any time — progress in each is kept separately.'))),
    h('div.col', { style: { gap: '16px' } }, cards),
    h('div.notice', { style: { marginTop: '18px' } }, icon('info'),
      h('div', 'Each course assumes no prior programming experience and does not require the other. Code runs on real language runtimes inside your browser: CPython via Pyodide, and .NET with the Roslyn C# compiler, both compiled to WebAssembly.'))));
}

function stat(value, label) { return h('div.stat', h('span.value', value), h('span.label', label)); }
