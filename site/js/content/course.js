// Loads course indexes (small, eager) and chapter files (lazy, cached).
import { parseChapter } from './parser.js';

const indexes = {};
const chapterCache = new Map();
export const COURSE_IDS = ['python', 'csharp'];

export async function loadIndex(courseId) {
  if (indexes[courseId]) return indexes[courseId];
  const res = await fetch(new URL(`../../content/${courseId}/index.json`, import.meta.url));
  if (!res.ok) throw new Error(`Could not load the ${courseId} course (${res.status}).`);
  const idx = await res.json();
  decorate(idx);
  indexes[courseId] = idx;
  return idx;
}

export async function loadAllIndexes() {
  await Promise.all(COURSE_IDS.map(loadIndex));
  return indexes;
}

export const getIndex = (courseId) => indexes[courseId];
export const loadedIndexes = () => Object.values(indexes);

/** Adds order, chapter links, default prerequisites and lookup maps to an index. */
function decorate(idx) {
  idx.lessonMap = new Map();
  idx.order = [];
  let prev = null;
  idx.chapters.forEach((ch, ci) => {
    ch.n = idx.chapters[ci].n ?? ci + 1;
    ch.lessons.forEach((l, li) => {
      l.course = idx.id;
      l.lang = idx.lang;
      l.chapterId = ch.id;
      l.chapterTitle = ch.title;
      l.chapterIndex = ci;
      l.indexInChapter = li;
      l.level = ch.level;
      l.order = idx.order.length;
      if (!l.requires) l.requires = prev ? [prev.id] : [];
      idx.lessonMap.set(l.id, l);
      idx.order.push(l);
      prev = l;
    });
  });
}

export function findLesson(lessonId) {
  for (const idx of Object.values(indexes)) {
    const l = idx.lessonMap.get(lessonId);
    if (l) return l;
  }
  return null;
}

export function courseOfLesson(lessonId) {
  const prefix = lessonId.split('-')[0];
  return prefix === 'cs' ? 'csharp' : 'python';
}

export async function loadLesson(lessonId) {
  const courseId = courseOfLesson(lessonId);
  const idx = await loadIndex(courseId);
  const meta = idx.lessonMap.get(lessonId);
  if (!meta) return null;
  const ch = idx.chapters[meta.chapterIndex];
  const chapter = await loadChapter(idx, ch);
  const full = chapter.lessons.find((l) => l.id === lessonId);
  return full ? { ...full, ...meta, full: true } : null;
}

export async function loadChapter(idx, ch) {
  const key = idx.id + '/' + ch.file;
  if (!chapterCache.has(key)) {
    chapterCache.set(key, fetch(new URL(`../../content/${idx.id}/${ch.file}`, import.meta.url))
      .then((r) => { if (!r.ok) throw new Error('Could not load chapter ' + ch.title); return r.text(); })
      .then((text) => parseChapter(text, { course: idx.id, lang: idx.lang, file: ch.file }))
      .catch((e) => { chapterCache.delete(key); throw e; }));
  }
  return chapterCache.get(key);
}

export function nextLesson(lessonId) {
  const l = findLesson(lessonId);
  if (!l) return null;
  return indexes[l.course].order[l.order + 1] || null;
}

export function prevLesson(lessonId) {
  const l = findLesson(lessonId);
  if (!l || l.order === 0) return null;
  return indexes[l.course].order[l.order - 1];
}

export const TYPE_LABEL = {
  code: 'Exercise', debug: 'Debug', fill: 'Fill in', quiz: 'Quiz', exam: 'Exam', challenge: 'Challenge', boss: 'Boss', project: 'Project',
};
export const LANG_LABEL = { python: 'Python', csharp: 'C#' };
