// CodeForge application entry: boot, routing, shell (sidebar + top bar), themes and global shortcuts.
import { h, clear, html } from './lib/dom.js';
import { icon, LOGO_SVG } from './lib/icons.js';
import { configureSound, play } from './lib/sound.js';
import * as S from './store/state.js';
import { levelInfo } from './store/catalog.js';
import { loadAllIndexes, getIndex, findLesson, LANG_LABEL } from './content/course.js';
import { toast, modal } from './ui/overlays.js';

const routes = [
  [/^\/?$/, () => import('./views/dashboard.js'), 'dashboard'],
  [/^\/courses$/, () => import('./views/courses.js'), 'courses'],
  [/^\/course\/(python|csharp)$/, () => import('./views/roadmap.js'), 'roadmap'],
  [/^\/lesson\/([\w-]+)$/, () => import('./views/lesson.js'), 'roadmap'],
  [/^\/practice$/, () => import('./views/practice.js'), 'practice'],
  [/^\/projects$/, () => import('./views/projects.js'), 'projects'],
  [/^\/playground$/, () => import('./views/playground.js'), 'playground'],
  [/^\/profile$/, () => import('./views/profile.js'), 'profile'],
  [/^\/shop$/, () => import('./views/shop.js'), 'shop'],
  [/^\/settings$/, () => import('./views/settings.js'), 'settings'],
  [/^\/certificate\/(python|csharp)\/([\w-]+)$/, () => import('./views/certificate.js'), 'profile'],
];

let current = null; // { view, cleanup }
const main = () => document.getElementById('main');

export function navigate(path) {
  if (location.hash.slice(1) !== path) location.hash = path;
  else route();
}

export function setCrumbs(parts) {
  const el = document.querySelector('.topbar .crumbs');
  if (!el) return;
  clear(el);
  parts.forEach((p, i) => {
    if (i) el.appendChild(h('span.sep', '/'));
    el.appendChild(p.href ? h('a', { href: p.href }, p.label) : h('span.cur', p.label));
  });
}

async function route() {
  const raw = location.hash.slice(1) || '/';
  const [path, query] = raw.split('?');
  const params = new URLSearchParams(query || '');
  if (current?.cleanup) { try { await current.cleanup(); } catch (e) { console.error(e); } }
  current = null;
  document.getElementById('app').classList.remove('ws-fullscreen');
  for (const [rx, loader, nav] of routes) {
    const m = rx.exec(path);
    if (!m) continue;
    renderSidebar(nav);
    const root = main();
    clear(root);
    try {
      const mod = await loader();
      const cleanup = await mod.render(root, { params: m.slice(1), query: params, navigate });
      current = { cleanup };
    } catch (e) {
      console.error(e);
      clear(root).appendChild(h('div.page', h('div.empty', h('h2', 'Something went wrong'), h('p', String(e.message || e)), h('a.btn', { href: '#/' }, 'Back to dashboard'))));
    }
    root.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return;
  }
  renderSidebar('');
  clear(main()).appendChild(h('div.page', h('div.empty', h('h2', 'Page not found'), h('a.btn', { href: '#/' }, 'Go to dashboard'))));
}

// ───────────────────────── shell ─────────────────────────

function renderSidebar(active) {
  const sb = document.getElementById('sidebar');
  const course = S.state.activeCourse;
  const item = (id, href, label, ic) => h('a', { href, class: active === id ? 'active' : '', 'aria-current': active === id ? 'page' : null, title: label }, icon(ic), h('span', label));
  clear(sb).append(
    h('a.brand', { href: '#/', html: `${LOGO_SVG}<span>CodeForge<small>Games · C# · Python</small></span>` }),
    h('nav.nav', { 'aria-label': 'Primary' },
      item('dashboard', '#/', 'Dashboard', 'dashboard'),
      item('courses', '#/courses', 'Courses', 'courses'),
      item('roadmap', `#/course/${course}`, 'Roadmap', 'roadmap'),
      item('practice', '#/practice', 'Practice', 'practice'),
      item('projects', '#/projects', 'Projects', 'projects'),
      item('playground', '#/playground', 'Playground', 'playground'),
      h('div.nav-label', 'You'),
      item('profile', '#/profile', 'Profile', 'profile'),
      item('shop', '#/shop', 'Workshop', 'shop'),
      item('settings', '#/settings', 'Settings', 'settings')),
    h('div.sidebar-foot',
      h('div.sidebar-stat', { title: 'Streak shields' }, icon('shield'), h('span', 'Shields '), h('strong', String(S.state.streak.shields))),
      h('div.sidebar-stat', { title: 'Works offline once loaded' }, icon(navigator.onLine ? 'check' : 'wifiOff'), h('span', navigator.onLine ? 'Saved locally' : 'Offline mode'))));
}

export function renderTopbar() {
  const tb = document.getElementById('topbar');
  const lv = levelInfo(S.state.xp);
  const sw = h('div.course-switch', { role: 'group', 'aria-label': 'Active course' },
    ['csharp', 'python'].map((c) => h('button', {
      type: 'button', class: S.state.activeCourse === c ? 'on' : '', 'aria-pressed': String(S.state.activeCourse === c),
      onclick: () => {
        S.setActiveCourse(c);
        renderTopbar();
        if (/^#\/course\//.test(location.hash)) navigate('/course/' + c);
        else if (!/^#\/lesson\//.test(location.hash)) route();
        else renderSidebar('roadmap');
      },
    }, LANG_LABEL[c])));
  let crumbs = tb.querySelector('.crumbs');
  if (!crumbs) { crumbs = h('nav.crumbs', { 'aria-label': 'Breadcrumb' }); tb.append(crumbs); }
  tb.querySelector('.top-stats')?.remove();
  tb.append(
    h('div.top-stats',
      sw,
      h('span.chip.streak', { title: `Daily streak: ${S.state.streak.current} day(s). Best: ${S.state.streak.best}` }, icon('flame'), String(S.state.streak.current)),
      h('span.chip.flux', { title: 'Flux — earned by learning, spent in the Workshop' }, icon('flux'), S.state.flux.toLocaleString()),
      h('a.chip.level', { href: '#/profile', title: `Level ${lv.level} ${lv.title} — ${lv.into}/${lv.need} XP to next level` },
        `Lv ${lv.level}`, h('span.xp-mini', h('span', { style: { width: lv.pct + '%' } })))));
}

export function applySettings() {
  const st = S.state.settings;
  const root = document.documentElement;
  root.dataset.theme = st.theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'hc-dark') : st.theme;
  root.dataset.accent = st.accent || 'cyan';
  root.dataset.contrast = st.contrast;
  root.dataset.motion = st.motion;
  root.dataset.spacing = st.spacing;
  root.style.setProperty('--ui-scale', st.uiScale);
  document.querySelector('meta[name="theme-color"]').content = { light: '#f3f5f8', dark: '#0b0d11' }[root.dataset.theme] || '#000000';
  configureSound(st.sound, st.volume);
}

export const reducedMotion = () => S.state.settings.motion === 'reduced' || (S.state.settings.motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);

function showShortcuts() {
  const rows = [
    ['Ctrl/⌘ + Enter', 'Run code'], ['Ctrl/⌘ + Shift + Enter', 'Submit (run tests)'], ['Ctrl/⌘ + S', 'Save now (code also saves automatically)'],
    ['Ctrl/⌘ + /', 'Toggle comment'], ['Ctrl/⌘ + Z / Shift + Z', 'Undo / redo'], ['Ctrl/⌘ + F', 'Find in editor'], ['Ctrl/⌘ + Space', 'Autocomplete'],
    ['Alt + H', 'Reveal next hint'], ['Alt + N / Alt + P', 'Next / previous lesson'], ['Escape', 'Stop a running program / close dialogs'], ['?', 'Show this list'],
  ];
  modal({ title: 'Keyboard shortcuts', content: h('table.table', rows.map(([k, d]) => h('tr', h('td', h('kbd', k)), h('td', d)))) });
}

// ───────────────────────── boot ─────────────────────────

async function boot() {
  // Register first: the one-time cross-origin-isolation reload on a first visit then happens as early as possible.
  registerServiceWorker();
  await S.load();
  applySettings();
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (S.state.settings.theme === 'system') applySettings(); });
  renderTopbar();
  try {
    await loadAllIndexes();
  } catch (e) {
    console.error(e);
    toast('Course content could not be loaded. Check your connection, then reload.', { iconName: 'alert', timeout: 8000 });
  }
  S.checkAchievements();

  S.onChange((kind, detail) => {
    if (['progress', 'stats', 'cosmetics', 'profile', 'reset', 'quest', 'streak', 'settings'].includes(kind)) renderTopbar();
    if (kind === 'settings' || kind === 'cosmetics' || kind === 'reset') applySettings();
    if (kind === 'achievement') { play('achievement'); toast(h('span', h('b', 'Achievement unlocked: '), detail.name, ` (+${detail.tier * 15} Flux)`), { type: 'achievement', iconName: 'award', timeout: 5000 }); }
    if (kind === 'quest') toast(h('span', h('b', 'Quest complete: '), detail.title, ` (+${detail.flux} Flux, +${detail.xp} XP)`), { iconName: 'star', timeout: 4500 });
    if (kind === 'shield-used') toast(`A streak shield protected your streak (${detail.missed} missed day${detail.missed > 1 ? 's' : ''}).`, { iconName: 'shield', timeout: 6000 });
    if (kind === 'levelup') play('levelup');
  });

  window.addEventListener('hashchange', route);
  window.addEventListener('online', () => renderSidebar(document.querySelector('.nav a.active')?.dataset.id || ''));
  window.addEventListener('offline', () => toast('You are offline. Lessons you have opened before and both runtimes (once downloaded) keep working.', { iconName: 'wifiOff' }));
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.closest?.('.cm-editor');
    if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); showShortcuts(); }
  });
  window.CodeForge = { showShortcuts, navigate, state: () => S.state };
  await route();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast(h('span', 'A new version of CodeForge is available. ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); location.reload(); } }, 'Reload')), { iconName: 'sparkle', timeout: 12000 });
        }
      });
    });
  }).catch((e) => console.warn('Service worker registration failed', e));
  // The service worker adds the headers that enable cross-origin isolation (needed for typing input
  // into running programs). The first visit is not isolated yet, so reload once it takes control.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!self.crossOriginIsolated && !sessionStorage.getItem('cf-coi-reloaded')) {
      sessionStorage.setItem('cf-coi-reloaded', '1');
      location.reload();
    }
  });
  if (navigator.serviceWorker.controller && !self.crossOriginIsolated && !sessionStorage.getItem('cf-coi-reloaded')) {
    sessionStorage.setItem('cf-coi-reloaded', '1');
    location.reload();
  }
}

boot();
