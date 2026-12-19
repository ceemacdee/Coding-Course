// Lesson workspace: explanation + task on the left, editor + console on the right (code lessons),
// or a question flow (quizzes/exams). Handles RUN, SUBMIT, HINT, SOLUTION, RESET and STOP.
import { h, clear, debounce } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { md, mdInto } from '../lib/markdown.js';
import { play } from '../lib/sound.js';
import { makeSplitter } from '../lib/splitter.js';
import * as S from '../store/state.js';
import { loadLesson, findLesson, nextLesson, prevLesson, getIndex, LANG_LABEL, TYPE_LABEL } from '../content/course.js';
import { isCodeLesson } from '../content/parser.js';
import { CodeWorkspace } from '../ui/workspace.js';
import { celebrate, confirmDialog, toast } from '../ui/overlays.js';
import { analyzeResult, lintCode, search, lessonsForSkill } from '../assistant/guide.js';
import { tutorSupport, loadTutor, askTutor, buildContext } from '../assistant/tutor.js';
import { getRuntime } from '../runtime/manager.js';
import { setCrumbs, navigate, reducedMotion } from '../app.js';

const MODE_LABEL = { practice: 'Practice', review: 'Review', daily: 'Daily challenge', lesson: null };

export async function render(root, { params, query }) {
  const id = params[0];
  const mode = query.get('mode') || 'lesson';
  const timed = Number(query.get('timed') || 0);
  root.append(h('div.page', h('div.boot', h('div.boot-mark'), h('p', 'Loading lesson…'))));
  const lesson = await loadLesson(id);
  clear(root);
  if (!lesson) { root.append(h('div.page', h('div.empty', h('h2', 'Lesson not found'), h('a.btn', { href: '#/courses' }, 'Browse courses')))); return; }
  if (S.state.activeCourse !== lesson.course) S.setActiveCourse(lesson.course);
  setCrumbs([
    { label: LANG_LABEL[lesson.course], href: `#/course/${lesson.course}` },
    { label: `Ch ${lesson.chapterIndex + 1} · ${lesson.chapterTitle}`, href: `#/course/${lesson.course}` },
    { label: lesson.title },
  ]);

  if (mode === 'lesson' && !S.isUnlocked(lesson)) return renderLocked(root, lesson);

  // Active-time tracking for statistics.
  let lastInteraction = Date.now();
  const bump = () => { lastInteraction = Date.now(); };
  document.addEventListener('keydown', bump, true);
  document.addEventListener('pointerdown', bump, true);
  const timer = setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - lastInteraction < 60000) S.addTime(15000); }, 15000);
  const baseCleanup = () => { clearInterval(timer); document.removeEventListener('keydown', bump, true); document.removeEventListener('pointerdown', bump, true); };

  const view = isCodeLesson(lesson) ? await codeLesson(root, lesson, mode, timed) : quizLesson(root, lesson, mode);
  return async () => { baseCleanup(); await view?.cleanup?.(); };
}

function renderLocked(root, lesson) {
  const req = (lesson.requires || []).map(findLesson).filter(Boolean).find((l) => !S.isCompleted(l.id));
  root.append(h('div.page', h('div.locked-panel.card',
    h('div.lock-ico', icon('lock')),
    h('h2', lesson.title),
    h('p.muted', req ? `This lesson builds on "${req.title}". Complete that first to unlock it — or open it anyway if you already know the material.` : 'Complete the previous lessons to unlock this one.'),
    h('div.row', { style: { justifyContent: 'center' } },
      req ? h('a.btn.btn-primary', { href: `#/lesson/${req.id}` }, icon('arrowLeft'), 'Go to previous lesson') : null,
      h('button.btn', { type: 'button', onclick: () => { S.unlockManually(lesson.id); navigate('/lesson/' + lesson.id); } }, icon('unlock'), 'Open anyway')),
    h('p.faint', { style: { fontSize: '.8rem', marginTop: '14px' } }, 'Every lesson is free with unlimited attempts. You can also turn off locking in Settings → Learning.'))));
}

function lessonHeader(lesson, mode) {
  const idx = getIndex(lesson.course);
  const ch = idx.chapters[lesson.chapterIndex];
  const pos = `${lesson.indexInChapter + 1} / ${ch.lessons.length}`;
  const done = S.isCompleted(lesson.id);
  return h('div.lesson-head',
    h('div.lesson-meta',
      h('span.type-pill', { class: lesson.type }, TYPE_LABEL[lesson.type]),
      MODE_LABEL[mode] ? h('span.badge.badge-violet', MODE_LABEL[mode]) : null,
      h('span', `Lesson ${pos}`),
      h('span', `·  ${'●'.repeat(lesson.difficulty)}${'○'.repeat(5 - lesson.difficulty)}`),
      h('span', `· ~${lesson.minutes} min`),
      h('span', `· ${lesson.xp} XP`),
      done ? h('span.badge.badge-success', icon('check'), 'Completed') : null),
    h('h1', lesson.title),
    h('div.progress.thin', { title: `Chapter progress: ${S.chapterProgress(ch).pct}%` }, h('span', { style: { width: S.chapterProgress(ch).pct + '%' } })));
}

function testNames(tests, lang) {
  const out = [];
  const rx = lang === 'csharp' ? /\[Test\("([^"]+)"([^\]]*)\)\]/g : /@cf\.test\(\s*"([^"]+)"([^)]*)\)/g;
  for (const m of tests.matchAll(rx)) out.push({ name: m[1], hidden: /hidden\s*=\s*True|Hidden\s*=\s*true/.test(m[2]) });
  return out;
}

// ═════════════════════════ code lessons ═════════════════════════

async function codeLesson(root, lesson, mode, timedSeconds) {
  const lang = lesson.lang;
  const codeKey = mode === 'lesson' ? lesson.id : `${mode}:${lesson.id}`;
  let files = lesson.starter.map((f) => ({ ...f }));
  if (mode === 'lesson') {
    let saved = await S.getCode(codeKey);
    // A synchronous backup written on page unload wins if it is newer (IndexedDB writes can be cut off).
    try {
      const backup = JSON.parse(localStorage.getItem('cf:pending:' + codeKey) || 'null');
      if (backup?.files?.length && (!saved || backup.updatedAt > saved.updatedAt)) { saved = backup; S.saveCode(codeKey, backup.files); }
      localStorage.removeItem('cf:pending:' + codeKey);
    } catch { /* storage unavailable */ }
    if (saved?.files?.length) files = saved.files;
    else if (lesson.continues) {
      const prevSaved = await S.getCode(lesson.continues);
      if (prevSaved?.files?.length && S.isCompleted(lesson.continues)) files = prevSaved.files;
    }
  }
  let failedThisSession = 0;
  let revealed = S.lessonState(lesson.id)?.hintsRevealed || 0;
  let lastResult = null;
  let passed = false;
  let timeLeft = timedSeconds;

  const persist = debounce((fs) => S.saveCode(codeKey, fs), 300);
  const saveNow = () => {
    const fs = ws.getFiles();
    try { localStorage.setItem('cf:pending:' + codeKey, JSON.stringify({ files: fs, updatedAt: Date.now() })); } catch { /* ignore */ }
    S.saveCode(codeKey, fs);
  };
  window.addEventListener('pagehide', saveNow);
  const ws = new CodeWorkspace({
    lang, files, allowFiles: true, downloadName: lesson.id,
    onChange: (fs, now) => (now ? S.saveCode(codeKey, fs) : persist(fs)),
    onRun: () => doRun(), onSubmit: () => doSubmit(),
  });

  // ── left pane ──
  const tabs = ['lesson', 'tests', 'hints', 'guide', 'tutor'];
  const tabBtns = {};
  const panes = {};
  const tabBar = h('div.ws-tabs', { role: 'tablist' });
  const labels = { lesson: ['book', 'Lesson'], tests: ['check', 'Tests'], hints: ['bulb', 'Hints'], guide: ['guide', 'Guide'], tutor: ['sparkle', 'Tutor'] };
  for (const t of tabs) {
    tabBtns[t] = h('button', { type: 'button', role: 'tab', onclick: () => show(t) }, icon(labels[t][0]), labels[t][1]);
    tabBar.append(tabBtns[t]);
    panes[t] = h('div.ws-pane', { role: 'tabpanel' });
  }
  const testCount = h('span.count');
  tabBtns.tests.append(testCount);
  const leftBody = h('div', { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } }, ...Object.values(panes));
  function show(t) {
    for (const k of tabs) { panes[k].classList.toggle('hidden', k !== t); tabBtns[k].classList.toggle('on', k === t); tabBtns[k].setAttribute('aria-selected', String(k === t)); }
  }

  // Lesson tab
  const L = panes.lesson;
  L.append(lessonHeader(lesson, mode));
  if (lesson.objective) L.append(h('div.objective', h('b', 'Objective'), md(lesson.objective, { lang })));
  if (lesson.explain) L.append(md(lesson.explain, { lang }));
  if (lesson.example) L.append(h('div.section-title', 'Example'), md(lesson.example, { lang }));
  const task = h('div.task-box', h('div.section-title', 'Assignment'), md(lesson.task || '', { lang }));
  if (lesson.expected) task.append(h('div.section-title', 'Expected behaviour'), md(lesson.expected, { lang }));
  L.append(task);
  const names = testNames(lesson.tests || '', lang);
  L.append(h('div.section-title', 'How this is checked'),
    h('p.muted', { style: { fontSize: '.88rem' } }, `Submit runs ${names.length} automated test${names.length === 1 ? '' : 's'} against your code` +
      (names.some((n) => n.hidden) ? ` (${names.filter((n) => n.hidden).length} of them hidden, to make sure the solution is general).` : '.') + ' Any correct solution passes — there is no single "right" text.'));

  // Tests tab
  const renderTestPlaceholder = () => {
    clear(panes.tests).append(
      h('p.muted', 'Press Submit to run the automated tests.'),
      names.map((n) => h('div.test-item', h('div.th', icon('target', 'faint'), h('span', n.hidden ? 'Hidden test' : n.name)))));
  };
  renderTestPlaceholder();

  // Hints tab
  const renderHints = () => {
    const H = clear(panes.hints);
    H.append(h('p.muted', { style: { fontSize: '.88rem' } }, 'Hints get progressively more specific. Using them never costs XP.'));
    (lesson.hints || []).forEach((hint, i) => {
      H.append(i < revealed
        ? h('div.hint-card', h('div.hn', `Hint ${i + 1}`), md(hint, { lang }))
        : h('div.hint-card', h('div.hn', `Hint ${i + 1}`), h('div.hint-locked', i === revealed ? 'Not revealed yet.' : 'Reveal the earlier hints first.')));
    });
    if (revealed < (lesson.hints || []).length) H.append(h('button.btn', { type: 'button', onclick: revealHint }, icon('bulb'), `Reveal hint ${revealed + 1}`));
    H.append(h('div.section-title', 'Solution'));
    if (solutionShown || S.isCompleted(lesson.id) || passed) H.append(solutionBlock());
    else H.append(h('p.muted', { style: { fontSize: '.88rem' } }, 'Stuck after trying the hints? You can reveal a complete working solution. If you reveal it before passing, the lesson still counts but awards half XP.'),
      h('button.btn.btn-danger', { type: 'button', onclick: revealSolution }, icon('eye'), 'Reveal solution'));
  };
  let solutionShown = false;
  const solutionBlock = () => h('div',
    lesson.solution.map((f) => h('div', lesson.solution.length > 1 ? h('div.faint.mono', { style: { fontSize: '.78rem', margin: '6px 0 4px' } }, f.name) : null, md('```' + (lang === 'csharp' ? 'csharp' : 'python') + '\n' + f.content.replace(/\n$/, '') + '\n```'))),
    h('button.btn.btn-sm', { type: 'button', onclick: async () => { if (await confirmDialog('Replace your code?', 'Load the reference solution into the editor? Your current code will be replaced.', 'Load solution')) { ws.setFiles(lesson.solution); S.saveCode(codeKey, ws.getFiles()); } } }, icon('copy'), 'Load into editor'),
    lesson.why ? [h('div.section-title', 'Why it works'), md(lesson.why, { lang })] : null,
    lesson.mistakes?.length ? [h('div.section-title', 'Common mistakes'), md(lesson.mistakes.map((m) => '- ' + m).join('\n'), { lang })] : null);
  function revealHint() {
    if (revealed >= (lesson.hints || []).length) return;
    revealed++;
    (S.state.lessons[lesson.id] ||= {}).hintsRevealed = revealed;
    S.recordHint(lesson.id);
    renderHints();
    show('hints');
  }
  async function revealSolution() {
    const ok = await confirmDialog('Reveal the solution?', 'Seeing the answer is fine when you are truly stuck — but you learn the most by trying the hints first. Revealing it now means this lesson awards half XP.', 'Reveal solution', 'danger');
    if (!ok) return;
    solutionShown = true;
    S.recordSolutionViewed(lesson.id);
    renderHints();
  }
  renderHints();

  // Guide tab
  const guideCards = h('div');
  const guideResults = h('div');
  const searchInput = h('input.input', { type: 'search', placeholder: 'Ask about an error or a term, e.g. "KeyError" or "what is a loop"', 'aria-label': 'Search the guide' });
  searchInput.addEventListener('input', debounce(() => {
    clear(guideResults);
    for (const r of search(searchInput.value, lang)) guideResults.append(card(r, lesson.course));
  }, 200));
  const renderGuide = () => {
    clear(guideCards);
    const cards = lastResult ? analyzeResult(lastResult, { files: ws.getFiles(), lang, course: lesson.course }) : [];
    if (!cards.length) guideCards.append(h('div.guide-card.tip', h('h4', icon('guide'), lastResult?.ok ? 'Everything passed' : 'Run or submit your code'), md(lastResult?.ok ? 'Nice work. Read **Why it works** in the Hints tab to compare approaches.' : 'When something goes wrong, the guide explains the error in plain language and points you to lessons that cover it.')));
    for (const c of cards) guideCards.append(card(c, lesson.course));
  };
  panes.guide.append(
    h('div.guide-note', icon('info'), 'Forge Guide is a rule-based helper: it matches errors and code against a curated knowledge base. It is not a generative AI.'),
    guideCards,
    h('div.row-wrap', { style: { margin: '6px 0 16px' } }, h('button.btn.btn-sm', { type: 'button', onclick: () => {
      const found = lintCode(ws.getFiles(), lang);
      clear(guideResults);
      guideResults.append(found.length ? found.map((c) => card(c, lesson.course)) : h('div.guide-card.tip', h('h4', icon('check'), 'No common mistakes spotted'), md('That does not guarantee correctness — run it and read the output.')));
    } }, icon('bug'), 'Check my code for common mistakes')),
    searchInput, h('div', { style: { height: '10px' } }), guideResults,
    relatedLessons(lesson));
  renderGuide();

  // ── AI tutor tab ──
  // A small AI model running on this device explains why a submission isn't correct, without giving the answer.
  // Unlocking it on a lesson that isn't completed yet halves that lesson's XP (like revealing the solution).
  const tutorHistory = [];
  let tutorBusy = null;
  let tutorPending = false;   // unlock confirmed; the XP cost is recorded once the model has actually loaded
  const tutorBody = h('div');
  panes.tutor.append(
    h('div.guide-note', icon('sparkle'), 'The AI tutor runs a small AI model on your own device. It explains what isn\'t right and how to think about it, but it won\'t give you the answer — and like any AI, it can be wrong.'),
    tutorBody);
  const halfXp = () => Math.ceil(lesson.xp / 2);
  const tutorFree = () => S.isCompleted(lesson.id) || passed || S.tutorUnlocked(lesson.id) || S.state.lessons[lesson.id]?.usedSolution || tutorPending;

  function tutorOffer() {
    return h('div.row-wrap', { style: { marginTop: '10px' } },
      h('button.btn.btn-sm.tutor-offer', { type: 'button', onclick: () => { show('tutor'); renderTutor(); } }, icon('sparkle'),
        tutorFree() ? 'Ask the AI tutor' : `Ask the AI tutor (costs ${halfXp()} XP)`));
  }

  async function renderTutor() {
    clear(tutorBody);
    const failedSubmission = lastResult && !lastResult.ok && (lastResult.tests || lastResult.testCompileErrors || lastResult.phase === 'compile');
    if (!failedSubmission) {
      tutorBody.append(h('div.guide-card.tip', h('h4', icon('send'), 'Submit first'), md('The tutor helps after you **Submit** code that isn\'t correct yet. Try it yourself first — then, if you\'re stuck, ask here.')));
      return;
    }
    const support = await tutorSupport();
    if (!support.ok) {
      tutorBody.append(h('div.notice.warn', icon('alert'), h('div', h('b', 'The AI tutor can\'t run on this device. '), support.reason, ' Nothing has been charged.')));
      return;
    }
    if (!tutorFree()) {
      tutorBody.append(h('div.guide-card.tip', h('h4', icon('sparkle'), 'Unlock the tutor for this lesson'),
        md(`The tutor can explain why your code isn't correct yet, without giving you the answer. Using it on this lesson **halves its XP**: you'll earn **${halfXp()} XP** instead of ${lesson.xp} when you complete it.\n\nThe first time, your browser downloads the AI model (1–2 GB, depending on your device); after that it works offline. The XP is only taken once the model has loaded on your device.`),
        h('button.btn.btn-primary', { type: 'button', onclick: async () => {
          if (!(await confirmDialog('Use the AI tutor?', `This lesson will award ${halfXp()} XP instead of ${lesson.xp} when you complete it. You can ask the tutor as many questions as you like on this lesson.`, `Unlock (−${lesson.xp - halfXp()} XP)`))) return;
          tutorPending = true;
          renderTutor();
        } }, icon('sparkle'), `Unlock for ${lesson.xp - halfXp()} XP`)));
      return;
    }
    const log = h('div.tutor-log', { 'aria-live': 'polite' });
    const progress = h('div.tutor-progress');
    const input = h('textarea.input', { rows: 2, placeholder: 'Ask about your code, e.g. "Why isn\'t my output right?"', 'aria-label': 'Ask the tutor' });
    const sendBtn = h('button.btn.btn-primary.btn-sm', { type: 'button', onclick: () => send(input.value) }, icon('send'), 'Ask');
    const stopBtn = h('button.btn.btn-danger.btn-sm.hidden', { type: 'button', onclick: () => tutorBusy?.abort() }, icon('stop'), 'Stop');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); } });
    const chips = h('div.row-wrap', { style: { gap: '6px', margin: '8px 0' } },
      ['Why isn\'t my code correct?', 'What should I look at first?', 'Explain the error in plain words'].map((q) =>
        h('button.chip', { type: 'button', onclick: () => send(q) }, q)));
    const bubble = (role, text) => h('div.tutor-msg', { class: role }, h('div.who', role === 'user' ? 'You' : 'Tutor'), h('div.md', md(text || '…', { lang })));
    for (const m of tutorHistory) log.append(bubble(m.role, m.content));
    tutorBody.append(progress, log, chips, input, h('div.row-wrap', { style: { justifyContent: 'flex-end', gap: '6px', marginTop: '6px' } }, stopBtn, sendBtn));

    const setBusy = (busy) => { sendBtn.disabled = busy; input.disabled = busy; stopBtn.classList.toggle('hidden', !busy); };
    async function ensureModel() {
      setBusy(true);
      clear(progress).append(h('div.muted', 'Loading the AI model…'), h('div.bar', h('span', { style: { width: '0%' } })));
      try {
        await loadTutor(S.state.settings.tutorModel || 'auto', ({ text, progress: p }) => {
          progress.querySelector('.muted').textContent = text;
          progress.querySelector('.bar span').style.width = Math.round((p || 0) * 100) + '%';
        });
        clear(progress);
        if (tutorPending && !S.isCompleted(lesson.id) && !passed && !S.tutorUnlocked(lesson.id)) {
          S.recordTutorUsed(lesson.id);
          toast(`AI tutor unlocked for this lesson (it now awards ${halfXp()} XP).`, { iconName: 'sparkle' });
          for (const b of panes.tests.querySelectorAll('.tutor-offer')) b.lastChild.textContent = 'Ask the AI tutor';
        }
        return true;
      } catch (e) {
        clear(progress).append(h('div.notice.warn', icon('alert'), h('div', h('b', 'The AI model couldn\'t load. '), String(e.message || e), ' Check your connection and that there is enough free space, then try again.')));
        return false;
      } finally { setBusy(false); }
    }
    async function send(text) {
      const question = String(text || '').trim();
      if (!question || tutorBusy) return;
      if (!(await ensureModel())) return;
      input.value = '';
      tutorHistory.push({ role: 'user', content: question });
      log.append(bubble('user', question));
      const answerEl = bubble('assistant', '');
      log.append(answerEl);
      const body = answerEl.querySelector('.md');
      tutorBusy = new AbortController();
      setBusy(true);
      try {
        const context = buildContext({ lang, title: lesson.title, objective: lesson.objective, task: lesson.task, files: ws.getFiles(), result: lastResult });
        const guard = { expected: (lastResult.tests || []).filter((t) => !t.passed).map((t) => t.expected), solution: (lesson.solution || []).map((f) => f.content).join('\n') };
        const answer = await askTutor({ context, history: tutorHistory.slice(0, -1), question, guard, signal: tutorBusy.signal,
          onText: (t) => { clear(body).append(md(t || '…', { lang })); log.scrollTop = log.scrollHeight; } });
        tutorHistory.push({ role: 'assistant', content: answer });
        clear(body).append(md(answer || '(no answer)', { lang }));
      } catch (e) {
        clear(body).append(h('span.muted', 'The tutor stopped: ' + String(e.message || e)));
        tutorHistory.pop();
      } finally { tutorBusy = null; setBusy(false); }
    }
    if (!tutorHistory.length) ensureModel();
  }
  tabBtns.tutor.addEventListener('click', () => renderTutor());

  // ── action bar ──
  const runBtn = h('button.btn', { type: 'button', onclick: () => doRun(), title: 'Run (Ctrl+Enter)' }, icon('play'), 'Run');
  const submitBtn = h('button.btn.btn-primary', { type: 'button', onclick: () => doSubmit(), title: 'Submit (Ctrl+Shift+Enter)' }, icon('send'), 'Submit');
  const stopBtn = h('button.btn.btn-danger.hidden', { type: 'button', onclick: () => ws.stop(), title: 'Stop (Esc)' }, icon('stop'), 'Stop');
  const next = nextLesson(lesson.id);
  const prev = prevLesson(lesson.id);
  const nextBtn = h('a.btn', { href: next ? `#/lesson/${next.id}` : `#/course/${lesson.course}`, class: S.isCompleted(lesson.id) ? 'btn-success' : '', title: 'Next lesson (Alt+N)' }, next ? 'Next' : 'Roadmap', icon('arrowRight'));
  const timerEl = timedSeconds ? h('span.timer', fmtClock(timeLeft)) : null;
  const actionBar = h('div.action-bar',
    prev ? h('a.btn.btn-ghost.btn-icon', { href: `#/lesson/${prev.id}`, title: 'Previous lesson (Alt+P)', 'aria-label': 'Previous lesson' }, icon('arrowLeft')) : null,
    h('button.btn.btn-ghost', { type: 'button', onclick: doReset, title: 'Restore the starter code' }, icon('reset'), 'Reset'),
    h('button.btn.btn-ghost', { type: 'button', onclick: revealHint, title: 'Reveal the next hint (Alt+H)' }, icon('bulb'), 'Hint'),
    h('button.btn.btn-ghost', { type: 'button', onclick: () => { show('hints'); if (!solutionShown && !S.isCompleted(lesson.id) && !passed) revealSolution(); } }, icon('eye'), 'Solution'),
    h('span.spacer'), timerEl, stopBtn, runBtn, submitBtn, nextBtn);

  const left = h('div.ws-left', { style: { width: S.state.settings.wsLeft + 'px' } }, tabBar, leftBody);
  const split = h('div');
  ws.el.append(actionBar);
  const workspace = h('div.workspace', left, split, ws.el);
  root.append(workspace);
  makeSplitter(split, left, { axis: 'x', min: 280, max: () => window.innerWidth - 420, onResize: (v) => S.setSetting('wsLeft', Math.round(v)) });
  show('lesson');

  const setBusy = (busy) => {
    runBtn.disabled = busy; submitBtn.disabled = busy;
    stopBtn.classList.toggle('hidden', !busy);
  };

  async function doRun() {
    if (ws.running) return;
    S.saveCode(codeKey, ws.getFiles());
    setBusy(true);
    const r = await ws.run();
    setBusy(false);
    if (!r) return;
    S.recordRun(false);
    lastResult = r;
    renderGuide();
    if (!r.ok && !r.stopped && S.state.settings.autoRunHint) tabBtns.guide.classList.add('pulse');
  }

  async function doSubmit() {
    if (ws.running) return;
    S.saveCode(codeKey, ws.getFiles());
    setBusy(true);
    show('tests');
    clear(panes.tests).append(h('p.muted', 'Running tests…'));
    ws.clearConsole();
    ws.write('Running the automated tests…\n', 'system');
    const r = await ws.test(lesson.tests);
    setBusy(false);
    if (!r) return;
    lastResult = r;
    renderResults(r);
    renderGuide();
    if (r.ok) onPass(r);
    else onFail(r);
  }

  function renderResults(r) {
    const P = clear(panes.tests);
    if (r.loadError) { P.append(h('div.notice.warn', icon('alert'), h('div', h('b', 'The runtime could not start. '), r.error.message))); ws.block(r.error.message); return; }
    if (r.stopped || r.killed || r.fatal) {
      ws.printResult(r);
      P.append(summary(false, r.fatal ? 'The runtime crashed' : 'Your code ran too long', r.fatal ? 'This usually means runaway recursion. The runtime restarted.' : 'The tests were stopped after the time limit. Look for an infinite loop.'));
      testCount.textContent = '!'; testCount.className = 'count fail';
      return;
    }
    if (r.phase === 'compile' || (r.diagnostics || []).some((d) => d.severity === 'error')) {
      ws.printResult(r, { showOk: false });
      P.append(summary(false, lang === 'csharp' ? 'Your code does not compile' : 'Your code has a syntax error', 'Fix the error shown in the console and underlined in the editor, then submit again.'));
      testCount.textContent = '!'; testCount.className = 'count fail';
      return;
    }
    if (r.phase === 'test-compile') {
      // The compiler's own messages are output the learner can read; they go to the console like any compile error.
      ws.write(r.testCompileErrors.map((d) => `error ${d.id}: ${d.message}`).join('\n') + '\n', 'stderr');
      ws.write('✗ Not correct yet.\n', 'stderr');
      P.append(notCorrectYet('Your code compiles, but it doesn\'t match what the task describes yet. Read the compiler messages in the console and compare your code with the task.'));
      testCount.textContent = '✗'; testCount.className = 'count fail';
      return;
    }
    if (r.phase === 'test-setup') {
      P.append(summary(false, 'Internal test error', 'The lesson\'s test file failed to load. This is a CodeForge bug, not your fault — please report it.'));
      return;
    }
    const tests = r.tests || [];
    if (!r.ok) {
      // A wrong answer tells the learner nothing about the tests: no names, messages or expected values. They see
      // only what their own code produced — its output and any error it raised — and can ask the AI tutor for help.
      const failing = tests.find((t) => !t.passed);
      if (failing?.output?.trim()) ws.write(failing.output.replace(/\n?$/, '\n'), 'stdout');
      const err = failing?.error || failing?.exception;
      if (err) ws.write(formatLearnerError(err), 'stderr');
      ws.write('✗ Not correct yet.\n', 'stderr');
      testCount.textContent = '✗'; testCount.className = 'count fail';
      P.append(notCorrectYet('Your code doesn\'t do what the task asks yet. Press Run to see what your program does, read any error in the console, compare it with the task, and try again.'));
      return;
    }
    testCount.textContent = `${tests.length}/${tests.length}`;
    testCount.className = 'count pass';
    P.append(summary(true, `All ${tests.length} tests passed`, 'Great work — your solution meets every requirement.'));
    for (const t of tests) {
      P.append(h('div.test-item.pass', h('div.th', icon('check'), h('span.grow', t.hidden ? 'Hidden test' : t.name), t.ms > 50 ? h('span.faint', { style: { fontSize: '.75rem' } }, `${t.ms} ms`) : null)));
    }
    ws.write(`✓ All ${tests.length} tests passed.\n`, 'ok');
  }

  /** The failure panel: a short verdict plus the paid AI tutor offer. */
  function notCorrectYet(text) {
    return h('div', summary(false, 'Not correct yet', text), tutorOffer());
  }

  /** Formats an error raised by the learner's own code, the way the console shows a crash. */
  function formatLearnerError(err) {
    if (err.traceback) return err.traceback.replace(/\n?$/, '\n');
    const where = err.line ? ` (line ${err.line})` : '';
    return `${err.type}: ${err.message}${where}\n`;
  }

  function onPass() {
    play('success');
    passed = true;
    const firstTry = failedThisSession === 0 && !(S.state.attempts[lesson.id] > 0);
    const reward = S.completeLesson(lesson, { mode, firstTry });
    nextBtn.classList.add('btn-success');
    renderHints();
    if (timedSeconds && timeLeft > 0) reward.bonuses.push(`Beat the clock with ${fmtClock(timeLeft)} to spare`);
    clearInterval(countdown);
    const go = next ? () => navigate(mode === 'lesson' ? '/lesson/' + next.id : '/practice') : () => navigate('/course/' + lesson.course);
    if (S.state.settings.celebrations) {
      celebrate({ ...reward, title: mode === 'lesson' ? (lesson.type === 'boss' ? 'Boss defeated!' : lesson.type === 'project' ? 'Project step shipped!' : 'Lesson complete') : `${MODE_LABEL[mode]} complete`, subtitle: firstTry ? 'All tests passed on your first submission.' : 'All tests passed.' },
        { reducedMotion: reducedMotion(), nextLabel: mode === 'lesson' ? (next ? 'Next lesson' : 'Back to roadmap') : 'Back to practice', onNext: go });
    } else {
      toast(`Lesson complete: +${reward.xp} XP`, { iconName: 'check' });
    }
  }

  function onFail() {
    play('fail');
    failedThisSession++;
    S.recordFailedSubmit(lesson);
    if (failedThisSession === 2 && revealed === 0 && (lesson.hints || []).length) toast('Stuck? The Hints tab has three progressively helpful hints.', { iconName: 'bulb' });
  }

  async function doReset() {
    if (!(await confirmDialog('Reset code?', 'Restore the original starter code? Your current code in this lesson will be lost.', 'Reset', 'danger'))) return;
    ws.setFiles(lesson.starter);
    S.saveCode(codeKey, ws.getFiles());
    ws.clearConsole();
  }

  // Practice/daily modes start from fresh starter code each time.
  if (mode !== 'lesson') { ws.setFiles(lesson.starter); S.deleteCode(codeKey); }

  // Timed challenge countdown.
  let countdown = null;
  if (timedSeconds) {
    countdown = setInterval(() => {
      timeLeft--;
      timerEl.textContent = fmtClock(Math.max(0, timeLeft));
      timerEl.classList.toggle('low', timeLeft <= 30);
      if (timeLeft <= 0) { clearInterval(countdown); toast('Time is up! You can still finish the challenge, but without the time bonus.', { iconName: 'clock' }); }
    }, 1000);
  }

  const keys = (e) => {
    if (e.key === 'Escape' && ws.running) { ws.stop(); e.preventDefault(); }
    if (e.altKey && e.key.toLowerCase() === 'h') { revealHint(); e.preventDefault(); }
    if (e.altKey && e.key.toLowerCase() === 'n' && next) { navigate('/lesson/' + next.id); e.preventDefault(); }
    if (e.altKey && e.key.toLowerCase() === 'p' && prev) { navigate('/lesson/' + prev.id); e.preventDefault(); }
  };
  document.addEventListener('keydown', keys);
  // Warm the runtime in the background so the first Run is quick.
  setTimeout(() => getRuntime(lang).ensure().catch(() => {}), 400);

  return { cleanup: () => { window.removeEventListener('pagehide', saveNow); document.removeEventListener('keydown', keys); clearInterval(countdown); S.saveCode(codeKey, ws.getFiles()); ws.destroy(); } };
}

function fmtClock(s) { return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

function summary(ok, title, text) {
  return h('div.test-summary', { class: ok ? 'pass' : 'fail' }, icon(ok ? 'check' : 'x'), h('div', h('div', { style: { fontWeight: 650 } }, title), h('div.muted', { style: { fontSize: '.86rem' } }, text)));
}


function card(c, course) {
  return h('div.guide-card', { class: c.kind },
    h('h4', icon(c.kind === 'err' ? 'alert' : c.kind === 'tip' ? 'bulb' : 'book'), c.title),
    md(c.body),
    c.lessons?.length ? h('div.row-wrap', { style: { marginTop: '6px', fontSize: '.84rem' } }, h('span.faint', 'Review:'), c.lessons.map((l) => h('a', { href: `#/lesson/${l.id}?mode=practice` }, l.title))) : null);
}

function relatedLessons(lesson) {
  const skills = lesson.skills || [];
  const links = [];
  for (const s of skills) for (const l of lessonsForSkill(lesson.course, s, 2)) if (l.id !== lesson.id && !links.some((x) => x.id === l.id)) links.push(l);
  if (!links.length) return null;
  return h('div', h('div.section-title', 'Related lessons'), h('div.col', { style: { gap: '4px' } }, links.slice(0, 5).map((l) => h('a', { href: `#/lesson/${l.id}?mode=practice` }, l.title))));
}

// ═════════════════════════ quizzes & exams ═════════════════════════

function quizLesson(root, lesson, mode) {
  const lang = lesson.lang;
  const isExam = lesson.type === 'exam';
  const passMark = lesson.pass || 0.8;
  const qs = lesson.questions;
  const states = qs.map(() => ({ answered: false, correct: false, firstTry: null, attempts: 0 }));
  const wrap = h('div.quiz-wrap');
  const next = nextLesson(lesson.id);
  const prev = prevLesson(lesson.id);
  const footer = h('div.row', { style: { justifyContent: 'space-between', marginTop: '20px' } });
  let finished = false;

  const build = () => {
    clear(wrap);
    states.forEach((s) => Object.assign(s, { answered: false, correct: false, firstTry: null, attempts: 0 }));
    finished = false;
    wrap.append(lessonHeader(lesson, mode));
    if (lesson.explain) wrap.append(md(lesson.explain, { lang }), h('div.divider'));
    wrap.append(h('p.muted', isExam
      ? `Chapter exam: ${qs.length} questions, one attempt each. Score at least ${Math.round(passMark * 100)}% to pass — you can retake it as often as you like.`
      : `${qs.length} question${qs.length > 1 ? 's' : ''}. Answer each one correctly to complete the quiz. Wrong answers can be retried.`));
    qs.forEach((q, i) => wrap.append(questionEl(q, i)));
    wrap.append(footer);
    renderFooter();
  };

  const renderFooter = () => {
    clear(footer).append(
      prev ? h('a.btn.btn-ghost', { href: `#/lesson/${prev.id}` }, icon('arrowLeft'), 'Previous') : h('span'),
      h('a.btn', { href: next ? `#/lesson/${next.id}` : `#/course/${lesson.course}`, class: S.isCompleted(lesson.id) ? 'btn-success' : '' }, next ? 'Next lesson' : 'Roadmap', icon('arrowRight')));
  };

  function questionEl(q, i) {
    const box = h('div.question');
    const st = states[i];
    box.append(h('div.qn', `Question ${i + 1} of ${qs.length} · ${q.kind === 'predict' ? 'Predict the output' : 'Multiple choice'}`), md(q.prompt, { lang }));
    const feedback = h('div');
    const explain = () => q.explanation ? h('div.explanation', md(q.explanation, { lang })) : null;
    if (q.kind === 'question') {
      const opts = h('div', { role: 'group' });
      q.options.forEach((o, oi) => {
        const btn = h('button.option', { type: 'button' }, h('span.key', String.fromCharCode(65 + oi)), h('div.grow', md(o.text, { lang })));
        btn.addEventListener('click', () => {
          if (st.correct || (isExam && st.answered)) return;
          st.attempts++;
          if (st.firstTry === null) st.firstTry = o.correct;
          st.answered = true;
          if (o.correct) {
            st.correct = true;
            btn.classList.add('correct');
            play('correct');
            opts.querySelectorAll('.option').forEach((b) => (b.disabled = true));
          } else {
            btn.classList.add('wrong');
            btn.disabled = true;
            play('wrong');
            if (isExam) {
              opts.querySelectorAll('.option').forEach((b, bi) => { b.disabled = true; if (q.options[bi].correct) b.classList.add('correct'); });
            }
          }
          if (st.correct || isExam) { clear(feedback).append(explain()); S.recordQuizAnswer(st.firstTry); }
          else clear(feedback).append(h('p.faint', { style: { fontSize: '.85rem', marginTop: '6px' } }, 'Not quite — think it through and try another option.'));
          checkDone();
        });
        opts.append(btn);
      });
      box.append(opts, feedback);
    } else {
      const area = h('textarea.input', { rows: String(Math.min(8, Math.max(2, (q.code.match(/\n/g) || []).length))), placeholder: 'Type exactly what the program prints…', 'aria-label': 'Your predicted output', spellcheck: 'false' });
      const checkBtn = h('button.btn.btn-primary.btn-sm', { type: 'button' }, icon('play'), 'Check by running the code');
      const reveal = h('button.btn.btn-ghost.btn-sm.hidden', { type: 'button' }, 'Show the actual output');
      const actualOut = (out) => h('div', { style: { marginTop: '8px' } }, h('div.faint', { style: { fontSize: '.75rem', textTransform: 'uppercase', letterSpacing: '.1em' } }, 'Actual output'), h('pre.mono', { style: { background: 'var(--console-bg)', border: '1px solid var(--line)', borderRadius: '8px', padding: '8px 10px', margin: '4px 0', whiteSpace: 'pre-wrap' } }, out || '(no output)'), lastCrash ? h('p.faint', { style: { fontSize: '.84rem' } }, `…and then the program stopped with ${lastCrash}`) : null);
      let lastCrash = null;
      const run = async () => {
        checkBtn.disabled = true;
        checkBtn.lastChild.textContent = 'Running…';
        const out = await runSnippet(lang, q.code);
        lastCrash = out.crash || null;
        checkBtn.disabled = false;
        checkBtn.lastChild.textContent = 'Check by running the code';
        return out;
      };
      checkBtn.addEventListener('click', async () => {
        if (st.correct || (isExam && st.answered)) return;
        const res = await run();
        if (res.error && res.output == null) { clear(feedback).append(h('div.notice.warn', icon('alert'), `Could not run the code: ${res.error}`)); return; }
        const norm = (s) => String(s).replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').trim();
        const ok = norm(area.value) === norm(res.output);
        st.attempts++;
        if (st.firstTry === null) st.firstTry = ok;
        st.answered = true;
        if (ok) { st.correct = true; play('correct'); area.disabled = true; checkBtn.disabled = true; clear(feedback).append(h('div.test-summary.pass', icon('check'), h('div', h('b', 'Correct!'), ' Your prediction matches the real output.')), explain()); S.recordQuizAnswer(st.firstTry); }
        else {
          play('wrong');
          if (isExam) { area.disabled = true; checkBtn.disabled = true; clear(feedback).append(h('div.test-summary.fail', icon('x'), h('div', h('b', 'Not quite.'))), actualOut(res.output), explain()); S.recordQuizAnswer(false); }
          else { clear(feedback).append(h('div.test-summary.fail', icon('x'), h('div', h('b', 'Not quite. '), 'Compare line by line — spacing and capitalisation count. Try again, or reveal the actual output.'))); reveal.classList.remove('hidden'); }
        }
        checkDone();
      });
      reveal.addEventListener('click', async () => {
        const res = await run();
        area.value = res.output.replace(/\n$/, '');
        st.correct = true; st.answered = true; st.firstTry = false;
        area.disabled = true; checkBtn.disabled = true; reveal.classList.add('hidden');
        clear(feedback).append(actualOut(res.output), explain());
        S.recordQuizAnswer(false);
        checkDone();
      });
      box.append(md('```' + (lang === 'csharp' ? 'csharp' : 'python') + '\n' + q.code + '\n```'), area, h('div.row', { style: { marginTop: '8px' } }, checkBtn, reveal), feedback);
    }
    return box;
  }

  function checkDone() {
    if (finished) return;
    const all = isExam ? states.every((s) => s.answered) : states.every((s) => s.correct);
    if (!all) return;
    finished = true;
    const score = states.filter((s) => s.firstTry).length / states.length;
    if (isExam && score < passMark) {
      play('fail');
      S.recordFailedSubmit(lesson);
      footer.before(h('div.test-summary.fail', icon('x'), h('div.grow', h('div', { style: { fontWeight: 650 } }, `Score: ${Math.round(score * 100)}% — you need ${Math.round(passMark * 100)}% to pass`), h('div.muted', 'Review the explanations above, revisit the chapter, then retake the exam.')),
        h('button.btn.btn-primary', { type: 'button', onclick: build }, icon('repeat'), 'Retake exam')));
      return;
    }
    play('success');
    const perfect = states.every((s) => s.firstTry);
    const reward = S.completeLesson(lesson, { mode, firstTry: perfect, score, perfectQuiz: perfect });
    renderFooter();
    const go = next ? () => navigate(mode === 'lesson' ? '/lesson/' + next.id : '/practice') : () => navigate('/course/' + lesson.course);
    if (S.state.settings.celebrations) celebrate({ ...reward, title: isExam ? `Exam passed — ${Math.round(score * 100)}%` : 'Quiz complete', subtitle: perfect ? 'Every answer right on the first try.' : 'All questions answered.' },
      { reducedMotion: reducedMotion(), nextLabel: next ? 'Next lesson' : 'Back to roadmap', onNext: go });
    else toast(`Complete: +${reward.xp} XP`, { iconName: 'check' });
  }

  build();
  root.append(wrap);
  setTimeout(() => { if (qs.some((q) => q.kind === 'predict')) getRuntime(lang).ensure().catch(() => {}); }, 400);
  return { cleanup: () => {} };
}

/** Executes a predict-the-output snippet on the real runtime and returns its output. */
async function runSnippet(lang, code) {
  const rt = getRuntime(lang);
  try {
    if (lang === 'python') {
      const r = await rt.exec({ mode: 'snippet', code }, {}, 10000);
      if (r.stopped || r.fatal) return { output: null, error: 'The snippet did not finish.' };
      return { output: r.output, crash: r.error };
    }
    let out = '';
    const r = await rt.exec({ mode: 'run', files: [{ name: 'Program.cs', content: code }], stdin: '' }, { onOutput: (t) => { out += t; } }, 10000);
    if (r.phase === 'compile' && !r.ok) return { output: null, error: 'The snippet failed to compile.' };
    return { output: out, crash: r.exception ? `${r.exception.type}: ${r.exception.message}` : null };
  } catch (e) {
    return { output: null, error: e.message };
  }
}
