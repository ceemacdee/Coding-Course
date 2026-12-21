// CodeForge progression engine: XP, levels, Flux, streaks, quests, achievements, mastery and
// spaced repetition. Everything is stored locally in IndexedDB (see db.js); nothing leaves the device.
import * as db from './db.js';
import { levelInfo, ACHIEVEMENTS, QUEST_POOL, SHOP, MILESTONES } from './catalog.js';
import { loadedIndexes, findLesson } from '../content/course.js';

const STATE_KEY = 'state';
const SCHEMA = 3;
// Bumped when the courses are rebuilt so much that old progress no longer matches the lessons.
// Edition 2 = the games rebuild (December 2026): progress from edition 1 is cleared once, settings are kept.
const CURRICULUM_EDITION = 2;

export const DEFAULT_SETTINGS = {
  theme: 'hc-dark', themeVersion: 2, accent: 'cyan', contrast: 'normal', motion: 'auto', spacing: 'normal', uiScale: 1,
  editorFontSize: 14, sound: true, volume: 0.5, celebrations: true, allowSkip: false, autoRunHint: true,
  consoleInteractive: true, wsLeft: 430, wsConsole: 230, tutorModel: 'auto',
};

function freshState() {
  return {
    schema: SCHEMA,
    curriculumEdition: CURRICULUM_EDITION,
    createdAt: Date.now(),
    name: '',
    activeCourse: 'csharp',
    xp: 0,
    flux: 0,
    lessons: {},            // lessonId -> { status, completedAt, attempts, firstTry, xp, bestScore, usedSolution, usedTutor, hintsUsed, srs }
    attempts: {},           // lessonId -> failed submissions before completing
    skills: {},             // "course:skill" -> { score, n, last }
    streak: { current: 0, best: 0, lastDay: null, shields: 0, saved: 0 },
    perfect: { current: 0, best: 0 },
    days: {},               // 'YYYY-MM-DD' -> { xp, lessons, ms }
    stats: {
      runs: 0, submits: 0, passes: 0, fails: 0, timeMs: 0, quizFirstTry: 0, quizAnswers: 0, perfectExams: 0,
      practiceDone: 0, reviews: 0, dailyChallenges: 0, questsDone: 0, playgroundRuns: 0, comebacks: 0,
      nightLessons: 0, earlyLessons: 0, challengesDone: 0,
    },
    quests: { day: null, list: [] },
    daily: {},              // day -> { course: lessonId, done: bool }
    achievements: {},       // id -> timestamp
    milestones: {},         // id -> timestamp
    cosmetics: { owned: [], equipped: { accent: 'cyan', frame: null, title: null } },
    certificates: {},       // "course:tier" -> { issuedAt, name, code }
    activity: [],           // recent events
    failedLessons: {},      // lessonId -> last failure time (cleared on later pass)
    settings: { ...DEFAULT_SETTINGS },
  };
}

export let state = freshState();
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(kind, detail) { for (const fn of listeners) { try { fn(kind, detail); } catch (e) { console.error(e); } } }

// ───────────────────────── persistence ─────────────────────────

let saveTimer = null;
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}
export async function flush() {
  clearTimeout(saveTimer);
  try { await db.set(STATE_KEY, state); } catch (e) { console.error('Saving progress failed', e); }
}

export async function load() {
  let stored = await db.get(STATE_KEY);
  if (stored && typeof stored === 'object' && (stored.curriculumEdition || 1) < CURRICULUM_EDITION) {
    stored = await restartForNewEdition(stored);
  }
  state = migrate(stored);
  checkStreak();
  ensureQuests();
  db.persist();
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  return state;
}

/** Clears progress made on an older edition of the courses, keeping the learner's settings and name. */
async function restartForNewEdition(stored) {
  await db.clearAll();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('cf:pending:')) localStorage.removeItem(k);
  } catch { /* storage unavailable */ }
  const fresh = freshState();
  fresh.name = stored.name || '';
  fresh.settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
  await db.set(STATE_KEY, fresh);
  return fresh;
}

function migrate(stored) {
  const base = freshState();
  if (!stored || typeof stored !== 'object') return base;
  const merged = { ...base, ...stored };
  merged.stats = { ...base.stats, ...(stored.stats || {}) };
  merged.streak = { ...base.streak, ...(stored.streak || {}) };
  merged.perfect = { ...base.perfect, ...(stored.perfect || {}) };
  merged.settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
  // v2 made VS Code's Dark High Contrast the default look: move existing learners onto it once (they can switch back).
  if ((merged.settings.themeVersion || 1) < 2) { if (merged.settings.theme === 'dark') merged.settings.theme = 'hc-dark'; merged.settings.themeVersion = 2; }
  merged.cosmetics = { ...base.cosmetics, ...(stored.cosmetics || {}), equipped: { ...base.cosmetics.equipped, ...(stored.cosmetics?.equipped || {}) } };
  merged.schema = SCHEMA;
  return merged;
}

// ───────────────────────── dates ─────────────────────────

export function dayKey(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
function dayDiff(a, b) { // whole days from a to b
  const [ya, ma, da] = a.split('-').map(Number), [yb, mb, db_] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db_) - Date.UTC(ya, ma - 1, da)) / 86400000);
}
function seededRandom(seed) {
  let h = 2166136261;
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
}

// ───────────────────────── derived info ─────────────────────────

export const level = () => levelInfo(state.xp);
export const lessonState = (id) => state.lessons[id];
export const isCompleted = (id) => state.lessons[id]?.status === 'completed';
export const completedCount = () => Object.values(state.lessons).filter((l) => l.status === 'completed').length;
export const completedIn = (course) => Object.entries(state.lessons).filter(([id, l]) => l.status === 'completed' && (course === 'csharp' ? id.startsWith('cs-') : id.startsWith('py-'))).length;

export function isUnlocked(lesson) {
  if (state.settings.allowSkip) return true;
  if (isCompleted(lesson.id) || state.lessons[lesson.id]?.unlocked) return true;
  return (lesson.requires || []).every(isCompleted);
}

export function unlockManually(id) {
  state.lessons[id] = { ...(state.lessons[id] || {}), unlocked: true };
  save();
}

export function chapterProgress(ch) {
  const done = ch.lessons.filter((l) => isCompleted(l.id)).length;
  return { done, total: ch.lessons.length, pct: ch.lessons.length ? Math.round((done / ch.lessons.length) * 100) : 0 };
}

export function courseProgress(idx) {
  const done = idx.order.filter((l) => isCompleted(l.id)).length;
  const chaptersDone = idx.chapters.filter((c) => c.lessons.length && c.lessons.every((l) => isCompleted(l.id))).length;
  const remainingMin = idx.order.filter((l) => !isCompleted(l.id)).reduce((s, l) => s + l.minutes, 0);
  return { done, total: idx.order.length, pct: idx.order.length ? Math.round((done / idx.order.length) * 100) : 0, chaptersDone, remainingMin };
}

/** The lesson a learner should do next in a course: first incomplete unlocked lesson. */
export function currentLesson(idx) {
  for (const l of idx.order) if (!isCompleted(l.id)) return l;
  return null;
}

function achievementCtx() {
  return {
    completedCount, completedIn,
    level: () => levelInfo(state.xp).level,
    completedOfType: (type) => Object.values(state.lessons).filter((l) => l.status === 'completed' && l.type === type).length,
    completedChapters: () => loadedIndexes().reduce((n, idx) => n + idx.chapters.filter((c) => c.lessons.length && c.lessons.every((l) => isCompleted(l.id))).length, 0),
  };
}

// ───────────────────────── streaks ─────────────────────────

/** Applies missed days: shields protect the streak, otherwise it resets. */
export function checkStreak() {
  const s = state.streak;
  if (!s.lastDay) return;
  const gap = dayDiff(s.lastDay, dayKey());
  if (gap <= 1) return;
  const missed = gap - 1;
  if (s.shields >= missed) {
    s.shields -= missed;
    s.saved += missed;
    s.lastDay = dayKey(new Date(Date.now() - 86400000)); // treat yesterday as covered
    emit('shield-used', { missed });
  } else {
    s.current = 0;
  }
  save();
}

function touchDay(xp, lessons = 0) {
  const today = dayKey();
  const d = (state.days[today] ||= { xp: 0, lessons: 0, ms: 0 });
  d.xp += xp;
  d.lessons += lessons;
  const s = state.streak;
  if (lessons > 0 && s.lastDay !== today) {
    checkStreak();
    s.current = s.lastDay && dayDiff(s.lastDay, today) === 1 ? s.current + 1 : 1;
    s.lastDay = today;
    s.best = Math.max(s.best, s.current);
    emit('streak', s.current);
  }
}

export function addTime(ms) {
  state.stats.timeMs += ms;
  const d = (state.days[dayKey()] ||= { xp: 0, lessons: 0, ms: 0 });
  d.ms += ms;
  save();
}

// ───────────────────────── quests & daily challenge ─────────────────────────

export function ensureQuests() {
  const today = dayKey();
  if (state.quests.day === today) return;
  const rnd = seededRandom('quests-' + today);
  const pool = [...QUEST_POOL];
  const list = [];
  while (list.length < 3 && pool.length) {
    const q = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    if (list.some((x) => x.type === q.type)) continue;
    list.push({ id: q.id, progress: 0, done: false });
  }
  state.quests = { day: today, list };
  save();
}

export function questDefs() {
  ensureQuests();
  return state.quests.list.map((q) => ({ ...QUEST_POOL.find((p) => p.id === q.id), ...q }));
}

function progressQuests(type, amount = 1, out) {
  ensureQuests();
  for (const q of state.quests.list) {
    const def = QUEST_POOL.find((p) => p.id === q.id);
    if (!def || def.type !== type || q.done) continue;
    q.progress = Math.min(def.target, q.progress + amount);
    if (q.progress >= def.target) {
      q.done = true;
      state.flux += def.flux;
      state.xp += def.xp;
      state.stats.questsDone++;
      touchDay(def.xp);
      out?.quests.push(def);
      emit('quest', def);
    }
  }
}

/** Today's daily challenge for a course: a code lesson chosen from what the learner has unlocked. */
export function dailyChallenge(idx) {
  const today = dayKey();
  const key = idx.id;
  const rec = (state.daily[today] ||= {});
  if (rec[key] && idx.lessonMap.has(rec[key].id)) return { lesson: idx.lessonMap.get(rec[key].id), done: rec[key].done };
  const pool = idx.order.filter((l) => ['code', 'debug', 'fill', 'challenge'].includes(l.type) && isCompleted(l.id) && !l.noPractice);
  const fallback = idx.order.filter((l) => ['code', 'debug', 'fill', 'challenge'].includes(l.type) && isUnlocked(l));
  const list = pool.length >= 3 ? pool : fallback;
  if (!list.length) return null;
  const rnd = seededRandom('daily-' + key + '-' + today);
  const lesson = list[Math.floor(rnd() * list.length)];
  rec[key] = { id: lesson.id, done: false };
  save();
  return { lesson, done: false };
}

// ───────────────────────── mastery & spaced repetition ─────────────────────────

/** outcome: 1 = solved first try, 0.6 = solved after mistakes, 0 = failed attempt */
export function updateMastery(lesson, outcome) {
  for (const sk of lesson.skills || []) {
    const key = lesson.course + ':' + sk;
    const m = (state.skills[key] ||= { score: 0, n: 0, last: 0 });
    m.score = m.n === 0 ? outcome * 0.7 : m.score * 0.7 + outcome * 0.3;
    m.n++;
    m.last = Date.now();
  }
}

/** Mastery with gentle decay since last practice (so revisiting matters). */
export function masteryOf(course, skill) {
  const m = state.skills[course + ':' + skill];
  if (!m) return null;
  const days = (Date.now() - m.last) / 86400000;
  return Math.max(0, Math.min(1, m.score * Math.pow(0.985, Math.max(0, days - 3))));
}

export function masteryLabel(v) {
  if (v == null) return 'Not started';
  if (v >= 0.85) return 'Mastered';
  if (v >= 0.65) return 'Proficient';
  if (v >= 0.4) return 'Familiar';
  return 'Needs practice';
}

export function skillList(course) {
  return Object.entries(state.skills)
    .filter(([k]) => k.startsWith(course + ':'))
    .map(([k]) => ({ skill: k.split(':')[1], value: masteryOf(course, k.split(':')[1]), n: state.skills[k].n }))
    .sort((a, b) => a.value - b.value);
}

function schedule(rec, quality) {
  const srs = rec.srs || { reps: 0, interval: 0, ease: 2.5, due: 0 };
  if (quality >= 0.6) {
    srs.reps++;
    srs.interval = srs.reps === 1 ? 1 : srs.reps === 2 ? 3 : Math.round(srs.interval * srs.ease);
    srs.ease = Math.max(1.3, srs.ease + (quality >= 1 ? 0.1 : -0.05));
  } else {
    srs.reps = 0;
    srs.interval = 1;
    srs.ease = Math.max(1.3, srs.ease - 0.2);
  }
  srs.due = Date.now() + srs.interval * 86400000;
  rec.srs = srs;
}

export function dueReviews(course) {
  const now = Date.now();
  return Object.entries(state.lessons)
    .filter(([id, l]) => l.status === 'completed' && l.srs && l.srs.due <= now && (!course || id.startsWith(course === 'csharp' ? 'cs-' : 'py-')))
    .map(([id, l]) => ({ id, due: l.srs.due, lesson: findLesson(id) }))
    .filter((x) => x.lesson)
    .sort((a, b) => a.due - b.due);
}

// ───────────────────────── events ─────────────────────────

function log(type, data) {
  state.activity.unshift({ t: Date.now(), type, ...data });
  if (state.activity.length > 60) state.activity.length = 60;
}

export function recordRun(playground = false) {
  state.stats.runs++;
  if (playground) state.stats.playgroundRuns++;
  progressQuests('run', 1);
  const unlocked = checkAchievements();
  save();
  emit('stats');
  return unlocked;
}

export function recordFailedSubmit(lesson) {
  state.stats.submits++;
  state.stats.fails++;
  state.attempts[lesson.id] = (state.attempts[lesson.id] || 0) + 1;
  state.failedLessons[lesson.id] = Date.now();
  if (!isCompleted(lesson.id)) state.perfect.current = 0;
  updateMastery(lesson, 0);
  save();
  emit('stats');
}

export function recordHint(lessonId) {
  const rec = (state.lessons[lessonId] ||= {});
  rec.hintsUsed = (rec.hintsUsed || 0) + 1;
  save();
}

export function recordSolutionViewed(lessonId) {
  const rec = (state.lessons[lessonId] ||= {});
  if (rec.status !== 'completed') rec.usedSolution = true;
  save();
}

/** The learner unlocked the AI tutor for a lesson they haven't completed: that lesson then awards half XP. */
export function recordTutorUsed(lessonId) {
  const rec = (state.lessons[lessonId] ||= {});
  if (rec.status !== 'completed') rec.usedTutor = true;
  save();
}

export const tutorUnlocked = (lessonId) => !!state.lessons[lessonId]?.usedTutor;

export function recordQuizAnswer(firstTryCorrect) {
  state.stats.quizAnswers++;
  if (firstTryCorrect) state.stats.quizFirstTry++;
  save();
}

/**
 * Records a successful completion and returns the reward summary.
 * opts: { mode: 'lesson'|'practice'|'review'|'daily', firstTry, score (0..1 for quizzes), perfectQuiz }
 */
export function completeLesson(lesson, opts = {}) {
  const mode = opts.mode || 'lesson';
  const rec = (state.lessons[lesson.id] ||= {});
  const already = rec.status === 'completed';
  const failed = state.attempts[lesson.id] || 0;
  const firstTry = opts.firstTry ?? failed === 0;
  const before = levelInfo(state.xp).level;
  const out = { xp: 0, flux: 0, bonuses: [], quests: [], achievements: [], levelUp: null, milestone: null, first: !already };
  const isCode = !['quiz', 'exam'].includes(lesson.type);

  state.stats.submits += isCode ? 1 : 0;
  state.stats.passes++;
  delete state.failedLessons[lesson.id];

  let xp = 0;
  if (!already && mode === 'lesson') {
    xp = lesson.xp;
    if (rec.usedSolution || rec.usedTutor) { xp = Math.ceil(xp / 2); out.bonuses.push(rec.usedSolution ? 'Solution viewed: half XP' : 'AI tutor used: half XP'); }
    else if (firstTry) { const b = Math.max(2, Math.round(lesson.xp * 0.25)); xp += b; out.bonuses.push(`First-try bonus +${b} XP`); }
    if (state.streak.current >= 3) { const b = Math.max(1, Math.round(xp * 0.1)); xp += b; out.bonuses.push(`Streak bonus +${b} XP`); }
    rec.status = 'completed';
    rec.completedAt = Date.now();
    rec.type = lesson.type;
    rec.firstTry = firstTry && !rec.usedSolution && !rec.usedTutor;
    rec.attempts = failed + 1;
    if (failed >= 5) state.stats.comebacks++;
    const hour = new Date().getHours();
    if (hour >= 22) state.stats.nightLessons++;
    if (hour < 7) state.stats.earlyLessons++;
    if (lesson.type === 'challenge') state.stats.challengesDone++;
    schedule(rec, firstTry ? 1 : 0.6);
  } else {
    // Practice, review or repeat: reduced XP, but still trains mastery and the review schedule.
    xp = Math.max(2, Math.round(lesson.xp * 0.25));
    if (firstTry) xp += 2;
    if (mode === 'practice' || mode === 'daily') state.stats.practiceDone++;
    if (mode === 'review' || (already && rec.srs && rec.srs.due <= Date.now())) { state.stats.reviews++; progressQuests('review', 1, out); out.bonuses.push('Review complete — next review scheduled'); }
    if (rec.status === 'completed') schedule(rec, firstTry ? 1 : 0.6);
    if (mode === 'practice') progressQuests('practice', 1, out);
  }
  if (mode === 'daily') {
    const day = state.daily[dayKey()]?.[lesson.course];
    if (day && day.id === lesson.id && !day.done) {
      day.done = true;
      const b = 30;
      xp += b;
      state.flux += 20;
      state.stats.dailyChallenges++;
      out.bonuses.push(`Daily challenge bonus +${b} XP, +20 Flux`);
      progressQuests('daily', 1, out);
    }
  }
  if (lesson.type === 'exam' && opts.score === 1) state.stats.perfectExams++;
  if (isCode) {
    if (firstTry) { state.perfect.current++; state.perfect.best = Math.max(state.perfect.best, state.perfect.current); }
    else state.perfect.current = 0;
  }
  delete state.attempts[lesson.id];
  updateMastery(lesson, firstTry ? 1 : 0.6);

  const flux = Math.round(xp / 4);
  state.xp += xp;
  state.flux += flux;
  out.xp = xp;
  out.flux = flux;
  touchDay(xp, 1);
  progressQuests('lesson', 1, out);
  progressQuests('xp', xp, out);
  if (isCode && firstTry) progressQuests('firsttry', 1, out);
  if (opts.perfectQuiz) progressQuests('quizperfect', 1, out);
  if (lesson.type === 'debug') progressQuests('debug', 1, out);

  const total = completedCount();
  for (const m of MILESTONES) {
    if (total >= m.lessons && !state.milestones[m.id]) {
      state.milestones[m.id] = Date.now();
      state.flux += m.flux;
      out.milestone = m;
      out.bonuses.push(`Milestone: ${m.lessons} lessons! +${m.flux} Flux`);
    }
  }
  const after = levelInfo(state.xp).level;
  if (after > before) {
    out.levelUp = after;
    state.flux += 25 * (after - before);
    emit('levelup', after);
  }
  log(mode === 'lesson' && !already ? 'complete' : mode, { lessonId: lesson.id, title: lesson.title, xp });
  out.achievements = checkAchievements();
  save();
  emit('progress', out);
  return out;
}

export function checkAchievements() {
  const ctx = achievementCtx();
  const unlocked = [];
  for (const a of ACHIEVEMENTS) {
    if (state.achievements[a.id]) continue;
    try {
      if (a.check(state, ctx)) {
        state.achievements[a.id] = Date.now();
        state.flux += a.tier * 15;
        unlocked.push(a);
        emit('achievement', a);
      }
    } catch { /* content not loaded yet */ }
  }
  if (unlocked.length) save();
  return unlocked;
}

// ───────────────────────── shop & cosmetics ─────────────────────────

export function buy(itemId) {
  const item = SHOP.find((i) => i.id === itemId);
  if (!item) return { ok: false, reason: 'Unknown item' };
  if (item.minLevel && level().level < item.minLevel) return { ok: false, reason: `Reach level ${item.minLevel} first.` };
  if (state.flux < item.price) return { ok: false, reason: `You need ${item.price - state.flux} more Flux.` };
  if (item.kind === 'consumable') {
    if (state.streak.shields >= 3) return { ok: false, reason: 'You already hold the maximum of 3 shields.' };
    state.streak.shields++;
  } else {
    if (state.cosmetics.owned.includes(itemId)) return { ok: false, reason: 'Already unlocked.' };
    state.cosmetics.owned.push(itemId);
  }
  state.flux -= item.price;
  log('purchase', { title: item.name });
  checkAchievements();
  save();
  emit('cosmetics');
  return { ok: true };
}

export function equip(kind, value) {
  state.cosmetics.equipped[kind] = value;
  if (kind === 'accent') state.settings.accent = value;
  save();
  emit('cosmetics');
}

// ───────────────────────── settings ─────────────────────────

export function setSetting(key, value) {
  state.settings[key] = value;
  save();
  emit('settings', { key, value });
}

export function setName(name) { state.name = name.slice(0, 60); save(); emit('profile'); }
export function setActiveCourse(id) { state.activeCourse = id; save(); emit('course', id); }

export function issueCertificate(key, name) {
  if (!state.certificates[key]) {
    const raw = key + '|' + name + '|' + Date.now();
    let h = 0;
    for (const c of raw) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0;
    state.certificates[key] = { issuedAt: Date.now(), name, code: 'CF-' + (h >>> 0).toString(36).toUpperCase().padStart(7, '0') };
    checkAchievements();
    save();
  }
  return state.certificates[key];
}

// ───────────────────────── code storage ─────────────────────────

export const getCode = (key) => db.get('code:' + key);
export const saveCode = (key, files) => db.set('code:' + key, { files, updatedAt: Date.now() });
export const deleteCode = (key) => db.del('code:' + key);

// ───────────────────────── export / import / reset ─────────────────────────

export async function exportAll() {
  await flush();
  const data = await db.all();
  return { app: 'CodeForge', version: 1, exportedAt: new Date().toISOString(), data };
}

export async function importAll(json) {
  if (!json || json.app !== 'CodeForge' || typeof json.data !== 'object' || !json.data.state) {
    throw new Error('This file is not a CodeForge progress export.');
  }
  await db.clearAll();
  for (const [k, v] of Object.entries(json.data)) await db.set(k, v);
  state = migrate(json.data.state);
  emit('reset');
}

export async function resetAll() {
  await db.clearAll();
  state = freshState();
  await flush();
  emit('reset');
}
