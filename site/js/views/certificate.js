import { h, download } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as S from '../store/state.js';
import { getIndex, LANG_LABEL } from '../content/course.js';
import { promptDialog } from '../ui/overlays.js';
import { setCrumbs } from '../app.js';

// Tier names come from each course's own tier list (course.json), so C# can say "Godot" and "Unity" and Python "Pygame".
const titleCase = (s) => s.replace(/(^|[\s—-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
function tierName(idx, tier) {
  if (tier === 'course') return 'Complete Course';
  const t = idx?.tiers?.find((x) => x.id === tier);
  return t ? titleCase(t.title) : null;
}

export async function render(root, { params }) {
  const [course, tier] = params;
  const idx = getIndex(course);
  setCrumbs([{ label: 'Profile', href: '#/profile' }, { label: 'Certificate' }]);
  const TIER = tierName(idx, tier);
  if (!idx || !TIER) return root.append(h('div.page', h('div.empty', 'Unknown certificate.')));
  const planIds = idx.plan.filter((p) => tier === 'course' || p.level === tier);
  const chapters = planIds.map((p) => idx.chapters.find((c) => c.n === p.n)).filter(Boolean);
  const lessons = chapters.flatMap((c) => c.lessons);
  const allWritten = chapters.length === planIds.length;
  const done = lessons.filter((l) => S.isCompleted(l.id)).length;
  const key = `${course}:${tier}`;
  if (!allWritten || done < lessons.length || !lessons.length) {
    return root.append(h('div.page.page-narrow', h('div.card.locked-panel',
      h('div.lock-ico', icon('award')), h('h2', `${LANG_LABEL[course]} — ${TIER} certificate`),
      h('p.muted', allWritten ? `Complete every lesson in this tier to earn it. Progress: ${done} / ${lessons.length}.` : `This tier is still being written (${chapters.length} of ${planIds.length} chapters available), so its certificate can't be issued yet. Your progress is kept.`),
      h('a.btn.btn-primary', { href: `#/course/${course}` }, 'Go to roadmap'))));
  }
  let cert = S.state.certificates[key];
  if (!cert) {
    const name = (await promptDialog('Name on certificate', 'Your name as it should appear', S.state.name)) || S.state.name || 'CodeForge Learner';
    if (!S.state.name) S.setName(name);
    cert = S.issueCertificate(key, name);
  }
  const hours = Math.max(1, Math.round(lessons.reduce((s, l) => s + l.minutes, 0) / 60));
  const date = new Date(cert.issuedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const seal = `<svg class="seal" viewBox="0 0 120 120"><defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#a78bfa"/></linearGradient></defs>
    <path d="M60 6l46.8 27v54L60 114 13.2 87V33z" fill="none" stroke="url(#sg)" stroke-width="3"/><path d="M60 18l36.4 21v42L60 102 23.6 81V39z" fill="rgba(34,211,238,.06)" stroke="rgba(167,139,250,.5)"/>
    <path d="M48 48l-10 12 10 12M72 48l10 12-10 12" stroke="#22d3ee" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M63 44l-6 32" stroke="#a78bfa" stroke-width="3.5" stroke-linecap="round"/></svg>`;
  const certEl = h('div.cert',
    h('div.c-top', h('span', 'CodeForge'), h('span', `Certificate ${cert.code}`)),
    h('div.c-title', 'Certificate of Completion'),
    h('div.c-name', cert.name),
    h('div.c-body', 'has completed the ', h('span.c-course', `${LANG_LABEL[course]} — ${TIER}`), ` track on CodeForge: ${lessons.length} interactive lessons across ${chapters.length} chapters (approximately ${hours} hours), with every coding exercise verified by automated tests running on a real ${course === 'python' ? 'Python interpreter' : 'C# compiler and .NET runtime'}.`),
    h('div.c-foot', h('div', h('b', date), 'Date of completion'), h('div', { html: seal }), h('div', { style: { textAlign: 'right' } }, h('b', cert.code), 'Verification code (local)')));
  root.append(h('div.page',
    h('div.row-wrap.no-print', { style: { marginBottom: '14px' } },
      h('button.btn.btn-primary', { type: 'button', onclick: () => window.print() }, icon('download'), 'Print / save as PDF'),
      h('button.btn', { type: 'button', onclick: () => download(`codeforge-${course}-${tier}-certificate.html`, `<!doctype html><meta charset="utf-8"><title>CodeForge certificate</title><style>${[...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => r.cssText); } catch { return []; } }).join('\n')}</style><body data-theme="dark">${certEl.outerHTML}</body>`, 'text/html') }, icon('file'), 'Download HTML'),
      h('span.faint', { style: { fontSize: '.82rem' } }, 'CodeForge has no servers, so certificates are generated and kept on your device.')),
    certEl));
}
