import { h, clear } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as S from '../store/state.js';
import { getIndex, findLesson, LANG_LABEL, TYPE_LABEL } from '../content/course.js';
import { setCrumbs, navigate } from '../app.js';

const CODE_TYPES = ['code', 'debug', 'fill', 'challenge', 'boss', 'project'];

export function render(root) {
  setCrumbs([{ label: 'Practice' }]);
  const course = S.state.activeCourse;
  const idx = getIndex(course);
  if (!idx) return root.append(h('div.page', h('div.empty', 'Course not loaded.')));
  let mode = 'recommended', skill = '', difficulty = 0;
  const pool = () => idx.order.filter((l) => !l.noPractice && (S.isCompleted(l.id) || S.isUnlocked(l)) && (CODE_TYPES.includes(l.type) || l.type === 'quiz'));
  const skills = [...new Set(idx.order.filter((l) => S.isCompleted(l.id) || S.isUnlocked(l)).flatMap((l) => l.skills || []))].sort();

  const list = h('div.col', { style: { gap: '8px' } });
  const modes = [
    ['recommended', 'Recommended', 'compass'], ['review', `Reviews due (${S.dueReviews(course).length})`, 'repeat'], ['weak', 'Weak skills', 'target'],
    ['failed', 'Previously failed', 'bug'], ['random', 'All exercises', 'shuffle'], ['timed', 'Timed challenges', 'clock'],
  ];
  const modeBar = h('div.seg', { role: 'tablist' });
  const skillSel = h('select.input', { 'aria-label': 'Topic', style: { width: 'auto' } }, h('option', { value: '' }, 'All topics'), skills.map((s) => h('option', { value: s }, s)));
  const diffSel = h('select.input', { 'aria-label': 'Difficulty', style: { width: 'auto' } }, h('option', { value: '0' }, 'Any difficulty'), [1, 2, 3, 4, 5].map((d) => h('option', { value: String(d) }, `Difficulty ${d}`)));
  skillSel.onchange = () => { skill = skillSel.value; draw(); };
  diffSel.onchange = () => { difficulty = +diffSel.value; draw(); };

  function items() {
    let ls = pool();
    if (skill) ls = ls.filter((l) => (l.skills || []).includes(skill));
    if (difficulty) ls = ls.filter((l) => l.difficulty === difficulty);
    switch (mode) {
      case 'review': return S.dueReviews(course).map((r) => r.lesson).filter((l) => ls.includes(l));
      case 'weak': {
        const weak = new Set(S.skillList(course).filter((s) => s.value < 0.65).map((s) => s.skill));
        return ls.filter((l) => (l.skills || []).some((s) => weak.has(s)) && CODE_TYPES.includes(l.type));
      }
      case 'failed': return ls.filter((l) => S.state.failedLessons[l.id] || (S.lessonState(l.id)?.attempts > 1));
      case 'timed': return ls.filter((l) => CODE_TYPES.includes(l.type) && S.isCompleted(l.id));
      case 'recommended': {
        const due = S.dueReviews(course).map((r) => r.lesson);
        const weak = new Set(S.skillList(course).filter((s) => s.value < 0.65).map((s) => s.skill));
        const rest = ls.filter((l) => CODE_TYPES.includes(l.type) && S.isCompleted(l.id) && (l.skills || []).some((s) => weak.has(s)));
        return [...new Set([...due.filter((l) => ls.includes(l)), ...rest, ...ls.filter((l) => CODE_TYPES.includes(l.type) && S.isCompleted(l.id)).slice(-6)])].slice(0, 30);
      }
      default: return ls;
    }
  }

  function draw() {
    clear(modeBar);
    for (const [id, label, ic] of modes) modeBar.append(h('button', { type: 'button', class: mode === id ? 'on' : '', onclick: () => { mode = id; draw(); } }, label));
    clear(list);
    const ls = items();
    if (!ls.length) {
      list.append(h('div.empty', mode === 'review' ? 'No reviews due right now. Completed lessons come back for review on a spaced schedule (1 day, 3 days, then longer).'
        : mode === 'failed' ? 'Nothing here — no lessons with failed attempts.'
          : mode === 'weak' ? 'No weak skills detected yet. Keep learning and CodeForge will spot them.'
            : 'Complete some lessons to unlock practice exercises here.'));
      return;
    }
    for (const l of ls.slice(0, 60)) {
      const timedSecs = Math.max(120, l.minutes * 60);
      const st = S.lessonState(l.id);
      list.append(h('div.card.card-tight.row',
        h('span.type-pill', { class: l.type }, TYPE_LABEL[l.type]),
        h('div.grow', h('div', { style: { fontWeight: 560 } }, l.title), h('div.faint', { style: { fontSize: '.8rem' } }, `${l.chapterTitle} · difficulty ${l.difficulty} · ${(l.skills || []).join(', ')}`)),
        st?.srs ? h('span.faint', { style: { fontSize: '.76rem' } }, st.srs.due <= Date.now() ? 'Review due' : `Next review in ${Math.ceil((st.srs.due - Date.now()) / 86400000)} d`) : null,
        mode === 'timed'
          ? h('a.btn.btn-violet.btn-sm', { href: `#/lesson/${l.id}?mode=practice&timed=${timedSecs}` }, icon('clock'), `${Math.round(timedSecs / 60)} min`)
          : h('a.btn.btn-sm', { href: `#/lesson/${l.id}?mode=${mode === 'review' ? 'review' : 'practice'}` }, icon('play'), mode === 'review' ? 'Review' : 'Practice')));
    }
  }

  const masteryList = S.skillList(course);
  const mastery = h('section.card',
    h('div.card-head', h('h2', 'Skill mastery'), h('span.faint', { style: { fontSize: '.8rem' } }, 'Fades slowly without practice')),
    masteryList.length ? masteryList.slice(0, 14).map((m) => h('div', { style: { marginBottom: '10px' } },
      h('div.row.between', { style: { fontSize: '.85rem' } }, h('span', m.skill), h('span.faint', S.masteryLabel(m.value))),
      h('div.progress.thin', h('span', { style: { width: Math.round(m.value * 100) + '%' } }))))
      : h('p.muted', 'Mastery appears as you complete lessons.'));

  draw();
  root.append(h('div.page',
    h('div.page-head',
      h('div', h('span.eyebrow', `${LANG_LABEL[course]} · unlimited practice`), h('h1', 'Practice'), h('p', 'Re-solve exercises from scratch, clear your review queue and target weak spots. Practice never affects your course progress.')),
      h('button.btn.btn-primary', { type: 'button', onclick: () => { const ls = pool().filter((l) => CODE_TYPES.includes(l.type)); if (ls.length) navigate(`/lesson/${ls[Math.floor(Math.random() * ls.length)].id}?mode=practice`); } }, icon('shuffle'), 'Random challenge')),
    h('div.dash-grid',
      h('div', h('div.row-wrap', { style: { marginBottom: '14px' } }, modeBar, skillSel, diffSel), list),
      h('div.col', { style: { gap: '16px' } }, mastery,
        h('section.card', h('h3', 'How practice works'), h('ul.muted', { style: { paddingLeft: '18px', fontSize: '.88rem', margin: 0 } },
          h('li', 'Practice starts from fresh starter code and awards a small amount of XP.'),
          h('li', 'Reviews follow a spaced-repetition schedule: solve it cleanly and the next review moves further out.'),
          h('li', 'Timed challenges add a countdown — beat it for bragging rights.'),
          h('li', 'Your weakest skills are calculated from your submission history.')))))));
}
