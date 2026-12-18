// Builds site/content/<course>/index.json from course.json + chapter files.
// The app loads the small index up front and fetches a chapter file only when a lesson is opened.
import fs from 'node:fs';
import path from 'node:path';
import { parseChapter, lessonMeta } from '../site/js/content/parser.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const contentDir = path.join(root, 'site', 'content');

export function loadCourse(courseId) {
  const dir = path.join(contentDir, courseId);
  const course = JSON.parse(fs.readFileSync(path.join(dir, 'course.json'), 'utf8'));
  const chapters = course.chapters.map((c) => {
    const text = fs.readFileSync(path.join(dir, c.file), 'utf8');
    return { ...parseChapter(text, { course: course.id, lang: course.lang, file: c.file }), ...c };
  });
  return { course, chapters };
}

export function listCourses() {
  return fs.readdirSync(contentDir).filter((d) => fs.existsSync(path.join(contentDir, d, 'course.json')));
}

export function buildIndex(courseId) {
  const { course, chapters } = loadCourse(courseId);
  let lessons = 0, minutes = 0, xp = 0, projects = 0;
  const outChapters = chapters.map((ch) => {
    const ls = ch.lessons.map(lessonMeta);
    lessons += ls.length;
    for (const l of ls) { minutes += l.minutes; xp += l.xp; if (l.type === 'project') projects++; }
    return { id: ch.id, n: ch.n, file: ch.file, title: ch.title, level: ch.level, summary: ch.summary, lessons: ls };
  });
  const index = { ...course, chapters: outChapters, totals: { lessons, minutes, xp, projects, chapters: outChapters.length } };
  fs.writeFileSync(path.join(contentDir, courseId, 'index.json'), JSON.stringify(index));
  return index;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  for (const id of listCourses()) {
    const idx = buildIndex(id);
    console.log(`${id}: ${idx.totals.chapters} chapters, ${idx.totals.lessons} lessons, ~${Math.round(idx.totals.minutes / 60)} h`);
  }
}
