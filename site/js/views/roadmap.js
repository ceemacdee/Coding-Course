import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as S from '../store/state.js';
import { getIndex, LANG_LABEL, TYPE_LABEL } from '../content/course.js';
import { setCrumbs } from '../app.js';

export function render(root, { params }) {
  const courseId = params[0];
  if (S.state.activeCourse !== courseId) S.setActiveCourse(courseId);
  const idx = getIndex(courseId);
  setCrumbs([{ label: 'Courses', href: '#/courses' }, { label: `${LANG_LABEL[courseId]} roadmap` }]);
  if (!idx) { root.append(h('div.page', h('div.empty', 'Course not available.'))); return; }
  const p = S.courseProgress(idx);
  const current = S.currentLesson(idx);
  const byN = new Map(idx.chapters.map((c) => [c.n, c]));
  // Chapters are shown numbered by their position in the course, not by their file number
  // (game chapters were added later and sit between the original ones).
  const pos = new Map(idx.plan.map((pl, i) => [pl.n, i + 1]));

  const tiers = idx.tiers.map((tier) => {
    const plan = idx.plan.filter((pl) => pl.level === tier.id);
    const tierChapters = plan.map((pl) => byN.get(pl.n)).filter(Boolean);
    const tierLessons = tierChapters.flatMap((c) => c.lessons);
    const tierDone = tierLessons.filter((l) => S.isCompleted(l.id)).length;
    const tierComplete = plan.length === tierChapters.length && tierLessons.length && tierDone === tierLessons.length;
    return h('section.tier',
      h('div.tier-head',
        h('h2', tier.title),
        h('span.badge', `${tierDone}/${tierLessons.length} lessons`),
        tierComplete ? h('a.badge.badge-violet', { href: `#/certificate/${courseId}/${tier.id}` }, icon('award'), 'Certificate') : null),
      plan.map((pl) => {
        const ch = byN.get(pl.n);
        if (!ch) {
          return h('div.chapter.planned', h('summary', { style: { display: 'grid' } },
            h('div.chapter-num', String(pos.get(pl.n)).padStart(2, '0')),
            h('div', h('div.chapter-title', pl.title), h('div.chapter-sub', 'In development — this chapter has not been written yet.')),
            h('div.chapter-right', h('span.badge', icon('clock'), 'Coming later'))));
        }
        return chapterEl(ch, current, courseId, pos.get(pl.n));
      }));
  });

  root.append(h('div.page.roadmap',
    h('div.page-head',
      h('div', h('span.eyebrow', `${LANG_LABEL[courseId]} course`), h('h1', 'Roadmap'), h('p', idx.tagline)),
      h('div.row', h('div.ring', { style: { '--p': p.pct } }, h('span', `${p.pct}%`)),
        h('div', h('div', { style: { fontWeight: 600 } }, `${p.done} of ${p.total} lessons`), h('div.faint', { style: { fontSize: '.82rem' } }, `${p.chaptersDone} chapters complete · ~${Math.round(p.remainingMin / 60)} h remaining`),
          current ? h('a.btn.btn-primary.btn-sm', { href: `#/lesson/${current.id}`, style: { marginTop: '6px' } }, icon('play'), 'Continue') : null))),
    tiers));
  root.querySelector('.chapter.current')?.scrollIntoView({ block: 'center' });
}

function masteryDots(ch, courseId) {
  const skills = [...new Set(ch.lessons.flatMap((l) => l.skills || []))];
  const vals = skills.map((s) => S.masteryOf(courseId, s)).filter((v) => v != null);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const on = Math.round(avg * 4);
  return h('span.mastery-dots', { title: `Skill mastery: ${vals.length ? S.masteryLabel(avg) : 'not started'}` }, [0, 1, 2, 3].map((i) => h('i', { class: i < on ? 'on' : '' })));
}

function chapterEl(ch, current, courseId, number) {
  const prog = S.chapterProgress(ch);
  const isCurrent = current && current.chapterId === ch.id;
  const complete = prog.done === prog.total;
  const details = h('details.chapter', { class: complete ? 'complete' : isCurrent ? 'current' : '', open: isCurrent || null },
    h('summary',
      h('div.chapter-num', complete ? icon('check') : String(number).padStart(2, '0')),
      h('div', h('div.chapter-title', ch.title), h('div.chapter-sub', ch.summary || '')),
      h('div.chapter-right', masteryDots(ch, courseId), h('span.faint', { style: { fontSize: '.8rem' } }, `${prog.done}/${prog.total}`), h('div.progress.thin', h('span', { style: { width: prog.pct + '%' } })))),
    h('div.lesson-list', ch.lessons.map((l) => {
      const done = S.isCompleted(l.id);
      const unlocked = S.isUnlocked(l);
      const cur = current && current.id === l.id;
      const cls = done ? 'done' : cur ? 'current' : unlocked ? '' : 'locked';
      return h('a.lesson-row', { class: cls, href: `#/lesson/${l.id}` },
        h('span.st', done ? icon('check') : unlocked ? (cur ? icon('play') : null) : icon('lock')),
        h('span.lt', h('span.t', l.title), l.type !== 'code' ? h('span.type-pill', { class: l.type }, TYPE_LABEL[l.type]) : null),
        h('span.lm', h('span', `${l.minutes} min`), h('span', `${l.xp} XP`), S.lessonState(l.id)?.firstTry ? h('span', { title: 'Passed on the first try' }, icon('star')) : null));
    })));
  return details;
}
