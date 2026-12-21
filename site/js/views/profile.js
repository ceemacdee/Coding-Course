import { h, fmtDuration } from '../lib/dom.js';
import { icon, iconPaths } from '../lib/icons.js';
import * as S from '../store/state.js';
import { levelInfo, ACHIEVEMENTS, badgeSvg } from '../store/catalog.js';
import { getIndex, LANG_LABEL } from '../content/course.js';
import { heatmap } from '../ui/charts.js';
import { promptDialog } from '../ui/overlays.js';
import { setCrumbs } from '../app.js';

export function render(root) {
  setCrumbs([{ label: 'Profile' }]);
  const st = S.state;
  const lv = levelInfo(st.xp);
  const initials = (st.name || 'CF').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const title = st.cosmetics.equipped.title;

  const header = h('section.card.row', { style: { gap: '18px', flexWrap: 'wrap' } },
    h('div.avatar', { 'data-frame': st.cosmetics.equipped.frame || '' }, initials),
    h('div.grow',
      h('div.row-wrap', h('h1', { style: { margin: 0 } }, st.name || 'Anonymous game dev'),
        h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => { const n = await promptDialog('Your name', 'Shown on your profile and certificates (stored only on this device)', st.name); if (n !== null) { S.setName(n); location.reload(); } } }, icon('edit'), 'Edit')),
      h('div.muted', `Level ${lv.level} · ${lv.title}${title ? ' · ' + title : ''}`),
      h('div.row', { style: { marginTop: '10px', maxWidth: '420px' } }, h('div.progress.grow', h('span', { style: { width: lv.pct + '%' } })), h('span.faint', { style: { fontSize: '.8rem' } }, `${lv.into}/${lv.need} XP`))),
    h('div.row-wrap', { style: { gap: '22px' } },
      stat(st.xp.toLocaleString(), 'Total XP'), stat(st.flux.toLocaleString(), 'Flux'), stat(String(st.streak.best), 'Best streak')));

  const s = st.stats;
  const accuracy = s.submits ? Math.round((s.passes / Math.max(1, s.passes + s.fails)) * 100) : 0;
  const statsGrid = h('section.card', h('h2', 'Learning statistics'),
    h('div.grid.grid-4',
      stat(S.completedCount().toLocaleString(), 'Lessons completed'), stat(fmtDuration(s.timeMs), 'Total coding time'),
      stat(s.runs.toLocaleString(), 'Programs run'), stat(s.passes.toLocaleString(), 'Successful submissions'),
      stat(`${accuracy}%`, 'Submission success rate'), stat(s.quizAnswers ? `${Math.round((s.quizFirstTry / s.quizAnswers) * 100)}%` : '—', 'Quiz first-try accuracy'),
      stat(String(s.challengesDone + s.dailyChallenges), 'Challenges completed'), stat(String(s.practiceDone), 'Practice sessions'),
      stat(String(st.perfect.best), 'Longest first-try run'), stat(String(s.reviews), 'Reviews completed'),
      stat(String(st.streak.saved), 'Days saved by shields'), stat(String(Object.keys(st.achievements).length), 'Achievements')));

  // 26-week activity heatmap (streak history)
  const days = [];
  const start = new Date(Date.now() - 181 * 86400000);
  start.setDate(start.getDate() - start.getDay());
  for (let d = new Date(start); d <= new Date(); d.setDate(d.getDate() + 1)) { const k = S.dayKey(d); days.push({ date: k, value: st.days[k]?.xp || 0 }); }
  const active = Object.values(st.days).filter((d) => d.lessons > 0).length;
  const hm = h('section.card',
    h('div.card-head', h('h2', 'Streak history'), h('span.faint', { style: { fontSize: '.82rem' } }, `${active} active day${active === 1 ? '' : 's'} · current streak ${st.streak.current}`)),
    h('div', { style: { overflowX: 'auto' } }, heatmap(days)),
    h('div.legend-scale', { style: { marginTop: '8px' } }, 'Less', [0, 1, 2, 3, 4].map((l) => h('span', { class: 'hm', style: { background: l ? `color-mix(in srgb, var(--accent) ${[0, 30, 55, 78, 100][l]}%, var(--surface-3))` : 'var(--surface-3)' } })), 'More XP'));

  const mastery = h('section.card', h('h2', 'Language mastery'),
    h('div.grid.grid-2', ['csharp', 'python'].map((c) => {
      const idx = getIndex(c);
      if (!idx) return null;
      const p = S.courseProgress(idx);
      const skills = S.skillList(c);
      const avg = skills.length ? skills.reduce((a, b) => a + b.value, 0) / skills.length : 0;
      return h('div', h('div.row.between', h('h3', { style: { margin: 0 } }, LANG_LABEL[c]), h('span.badge.badge-accent', `${p.pct}% complete`)),
        h('p.faint', { style: { fontSize: '.82rem' } }, `${p.done} lessons · ${skills.length} skills practised · average mastery ${S.masteryLabel(skills.length ? avg : null).toLowerCase()}`),
        skills.slice().sort((a, b) => b.value - a.value).slice(0, 6).map((m) => h('div', { style: { marginBottom: '8px' } },
          h('div.row.between', { style: { fontSize: '.82rem' } }, h('span', m.skill), h('span.faint', S.masteryLabel(m.value))),
          h('div.progress.thin', h('span', { style: { width: Math.round(m.value * 100) + '%' } })))));
    })));

  const certs = h('section.card', h('h2', 'Certificates'),
    Object.keys(st.certificates).length
      ? h('div.col', Object.entries(st.certificates).map(([k, c]) => { const [course, tier] = k.split(':'); const tierTitle = getIndex(course)?.tiers?.find((t) => t.id === tier)?.title; return h('a.row', { href: `#/certificate/${course}/${tier}` }, icon('award'), `${LANG_LABEL[course]} — ${tier === 'course' ? 'Complete course' : tierTitle || tier[0].toUpperCase() + tier.slice(1)}`, h('span.faint', new Date(c.issuedAt).toLocaleDateString())); }))
      : h('p.muted', 'Certificates are awarded when you complete every lesson in a tier (Foundations, Intermediate, Advanced) or a whole course. Find them on the roadmap and in the Workshop.'));

  const achGrid = h('div.ach-grid', ACHIEVEMENTS.map((a) => {
    const got = st.achievements[a.id];
    return h('div.ach', { class: got ? '' : 'locked', title: got ? `Unlocked ${new Date(got).toLocaleDateString()}` : 'Locked' },
      h('div', { html: badgeSvg(a, iconPaths(a.icon)) }), h('div.an', a.name), h('div.ad', a.desc));
  }));
  const ach = h('section.card', h('div.card-head', h('h2', 'Achievements'), h('span.faint', `${Object.keys(st.achievements).length} / ${ACHIEVEMENTS.length}`)), achGrid);

  root.append(h('div.page', h('div.col', { style: { gap: '16px' } }, header, statsGrid, hm, mastery, certs, ach)));
}

function stat(value, label) { return h('div.stat', h('span.value', { style: { fontSize: '1.25rem' } }, value), h('span.label', label)); }
