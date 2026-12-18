import { h, timeAgo, fmtDuration } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as S from '../store/state.js';
import { levelInfo } from '../store/catalog.js';
import { getIndex, findLesson, LANG_LABEL, TYPE_LABEL } from '../content/course.js';
import { columnChart } from '../ui/charts.js';
import { setCrumbs } from '../app.js';
import { lessonsForSkill } from '../assistant/guide.js';

export function render(root) {
  setCrumbs([{ label: 'Dashboard' }]);
  const st = S.state;
  const lv = levelInfo(st.xp);
  const courseId = st.activeCourse;
  const idx = getIndex(courseId);
  const next = idx ? S.currentLesson(idx) : null;
  const name = st.name || 'engineer';
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const hero = h('section.hero',
    h('div',
      h('span.eyebrow', `${LANG_LABEL[courseId]} track`),
      h('h1', `${greet}, ${name}.`),
      h('p.muted', next
        ? (S.completedIn(courseId) ? 'Pick up exactly where you left off.' : 'Your first lesson takes about five minutes. No installation, no account — just code.')
        : 'You have completed every available lesson in this course. Practice keeps your skills sharp.'),
      next ? h('div.next-lesson',
        h('span.type-pill', { class: next.type }, TYPE_LABEL[next.type]),
        h('div.grow', h('div', { style: { fontWeight: 600 } }, next.title), h('div.faint', { style: { fontSize: '.8rem' } }, `Chapter ${next.chapterIndex + 1} · ${next.chapterTitle} · ~${next.minutes} min · ${next.xp} XP`))) : null,
      h('div.row-wrap',
        next ? h('a.btn.btn-primary.btn-lg', { href: `#/lesson/${next.id}` }, icon('play'), S.completedIn(courseId) ? 'Continue learning' : 'Start learning') : h('a.btn.btn-primary.btn-lg', { href: '#/practice' }, icon('practice'), 'Practice'),
        h('a.btn.btn-lg', { href: `#/course/${courseId}` }, icon('roadmap'), 'View roadmap'))),
    h('div.level-badge',
      h('div.ring', { style: { '--p': lv.pct, '--size': '108px' } }, h('div', h('div', { style: { fontSize: '1.7rem', lineHeight: 1 } }, String(lv.level)), h('div.faint', { style: { fontSize: '.7rem', fontWeight: 600 } }, 'LEVEL'))),
      h('div', { style: { marginTop: '8px', fontWeight: 600, fontSize: '.88rem' } }, lv.title),
      h('div.faint', { style: { fontSize: '.78rem' } }, `${lv.into} / ${lv.need} XP`)));

  const statCard = (label, value, sub, ic) => h('div.card.card-tight', h('div.row', h('div.grow.stat', h('span.label', label), h('span.value', value), sub ? h('span.faint', { style: { fontSize: '.78rem' } }, sub) : null), icon(ic, 'faint')));
  const stats = h('div.grid.grid-4', { style: { marginTop: '16px' } },
    statCard('Daily streak', `${st.streak.current} day${st.streak.current === 1 ? '' : 's'}`, `Best ${st.streak.best} · ${st.streak.shields} shield${st.streak.shields === 1 ? '' : 's'}`, 'flame'),
    statCard('Lessons completed', S.completedCount().toLocaleString(), `Perfect run: ${st.perfect.current}`, 'check'),
    statCard('Total XP', st.xp.toLocaleString(), `${st.flux.toLocaleString()} Flux to spend`, 'bolt'),
    statCard('Time coding', fmtDuration(st.stats.timeMs), `${st.stats.runs.toLocaleString()} runs · ${st.stats.passes} passes`, 'clock'));

  // Weekly activity (XP per day, last 7 days)
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const k = S.dayKey(d);
    days.push({ label: d.toLocaleDateString(undefined, { weekday: 'short' }), title: d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }), value: st.days[k]?.xp || 0, highlight: i === 0 });
  }
  const weekXp = days.reduce((s, d) => s + d.value, 0);
  const activity = h('section.card',
    h('div.card-head', h('h2', 'Weekly activity'), h('span.muted', { style: { fontSize: '.85rem' } }, `${weekXp.toLocaleString()} XP this week`)),
    columnChart(days, { caption: 'XP earned per day over the last seven days', unit: 'XP' }));

  // Course progress
  const courseCards = ['python', 'csharp'].map((c) => {
    const ix = getIndex(c);
    if (!ix) return null;
    const p = S.courseProgress(ix);
    return h('a.card.card-link.card-tight', { href: `#/course/${c}` },
      h('div.row', h('div.lang-glyph', { class: c === 'csharp' ? 'cs' : '', style: { width: '40px', height: '40px', fontSize: '.9rem', borderRadius: '10px' } }, c === 'csharp' ? 'C#' : 'Py'),
        h('div.grow', h('div', { style: { fontWeight: 600 } }, LANG_LABEL[c]), h('div.faint', { style: { fontSize: '.8rem' } }, `${p.done} / ${p.total} lessons · ${p.chaptersDone} chapters complete`)),
        h('strong', `${p.pct}%`)),
      h('div.progress', { style: { marginTop: '10px' } }, h('span', { style: { width: p.pct + '%' } })));
  });

  // Recommendations: reviews due, weakest skills, previously failed lessons
  const recs = [];
  const due = S.dueReviews(courseId).slice(0, 2);
  for (const r of due) recs.push({ ic: 'repeat', title: r.lesson.title, sub: 'Spaced-repetition review due', href: `#/lesson/${r.id}?mode=review` });
  const weak = S.skillList(courseId).filter((s) => s.value < 0.65).slice(0, 2);
  for (const w of weak) {
    const l = lessonsForSkill(courseId, w.skill, 1)[0];
    if (l) recs.push({ ic: 'target', title: l.title, sub: `Strengthen "${w.skill}" (${S.masteryLabel(w.value).toLowerCase()})`, href: `#/lesson/${l.id}?mode=practice` });
  }
  for (const id of Object.keys(st.failedLessons).slice(0, 2)) {
    const l = findLesson(id);
    if (l && !S.isCompleted(id)) recs.push({ ic: 'bug', title: l.title, sub: 'You were working on this — try again', href: `#/lesson/${id}` });
  }
  if (next && recs.length < 4) recs.push({ ic: 'play', title: next.title, sub: 'Next lesson in your path', href: `#/lesson/${next.id}` });
  const recommended = h('section.card',
    h('div.card-head', h('h2', 'Recommended for you')),
    recs.length ? recs.slice(0, 5).map((r) => h('a.activity-item', { href: r.href, style: { color: 'inherit' } }, icon(r.ic, 'faint'), h('div.grow', h('div', r.title), h('div.faint', { style: { fontSize: '.78rem' } }, r.sub)), icon('chevronRight', 'faint')))
      : h('p.muted', 'Complete a few lessons and CodeForge will suggest reviews and weak spots here.'));

  // Daily quests
  const quests = h('section.card',
    h('div.card-head', h('h2', 'Daily quests'), h('span.faint', { style: { fontSize: '.8rem' } }, 'Reset at midnight')),
    S.questDefs().map((q) => h('div.quest', { class: q.done ? 'done' : '' },
      h('div.q-icon', icon(q.done ? 'check' : q.icon)),
      h('div.q-body', h('div.q-title', q.title), h('div.progress.thin', { style: { marginTop: '6px' } }, h('span', { style: { width: Math.round((q.progress / q.target) * 100) + '%' } }))),
      h('div.q-reward', q.done ? 'Done' : `${q.progress}/${q.target} · +${q.flux}`, q.done ? null : icon('flux')))));

  // Daily challenge
  const dc = idx ? S.dailyChallenge(idx) : null;
  const daily = h('section.card',
    h('div.card-head', h('h2', 'Daily challenge'), dc?.done ? h('span.badge.badge-success', icon('check'), 'Done') : h('span.badge.badge-violet', '+30 XP · +20 Flux')),
    dc ? [h('p', { style: { fontWeight: 600, margin: '0 0 2px' } }, dc.lesson.title), h('p.faint', { style: { fontSize: '.82rem' } }, `${LANG_LABEL[courseId]} · ${dc.lesson.chapterTitle} · difficulty ${dc.lesson.difficulty}/5`),
      h('a.btn.btn-violet', { href: `#/lesson/${dc.lesson.id}?mode=daily` }, icon('calendar'), dc.done ? 'Solve again' : 'Take the challenge')]
      : h('p.muted', 'Unlock a coding exercise to receive daily challenges.'));

  // Recent activity
  const recent = h('section.card',
    h('div.card-head', h('h2', 'Recent activity')),
    st.activity.length ? st.activity.slice(0, 6).map((a) => h('div.activity-item',
      icon(a.type === 'purchase' ? 'shop' : a.type === 'complete' ? 'check' : 'practice', 'faint'),
      h('span', a.type === 'purchase' ? `Unlocked ${a.title}` : `${a.type === 'complete' ? 'Completed' : a.type === 'review' ? 'Reviewed' : 'Practised'} ${a.title || a.lessonId}`),
      a.xp ? h('span.badge.badge-accent', `+${a.xp} XP`) : null,
      h('span.when', timeAgo(a.t))))
      : h('p.muted', 'Nothing yet — your completed lessons will show up here.'));

  root.append(h('div.page',
    hero, stats,
    h('div.dash-grid', { style: { marginTop: '16px' } },
      h('div.col', { style: { gap: '16px' } }, activity, h('div.grid.grid-2', courseCards), recommended),
      h('div.col', { style: { gap: '16px' } }, quests, daily, recent))));
}
