// Parser for CodeForge lesson files (*.cfl). Shared by the app and the Node build/validation tools.
//
// A chapter file looks like:
//
//   chapter: py-03
//   title: Printing and comments
//   level: beginner
//   summary: One-line description.
//
//   === lesson py-03-01
//   title: Your first print
//   type: code               (code | debug | fill | quiz | exam | challenge | boss | project)
//   difficulty: 1            (1–5)
//   minutes: 5
//   skills: print, strings
//   --- objective
//   …markdown…
//   --- explain / example / task / expected / why     (markdown)
//   --- starter [: file.py]  / solution [: file.py]   (code, one section per file)
//   --- tests                                          (test code)
//   --- hints / mistakes                               ("- " bullet list)
//   --- question                                       (multiple choice: "[x] right", "[ ] wrong", "> explanation")
//   --- predict                                        (predict-the-output: prompt + one code block, "> explanation")

const CODE_TYPES = new Set(['code', 'debug', 'fill', 'challenge', 'boss', 'project']);
export const QUIZ_TYPES = new Set(['quiz', 'exam']);
export const isCodeLesson = (l) => CODE_TYPES.has(l.type);

const XP_BY_DIFFICULTY = [10, 15, 20, 30, 40];
export function defaultXp(lesson) {
  switch (lesson.type) {
    case 'quiz': return 10 + 2 * (lesson.questions?.length || 0);
    case 'exam': return 50;
    case 'challenge': return 40 + 10 * Math.max(0, lesson.difficulty - 3);
    case 'boss': return 120;
    case 'project': return 100 + 20 * Math.max(0, lesson.difficulty - 3);
    default: return XP_BY_DIFFICULTY[Math.min(Math.max(lesson.difficulty, 1), 5) - 1];
  }
}

const LESSON_RX = /^=== lesson\s+\S+\s*$/;
const SECTION_RX = /^--- ([a-z]+)\s*(?::\s*(.+))?$/;
const isLessonLine = (l) => LESSON_RX.test(l);
const isSectionLine = (l) => SECTION_RX.test(l);

function trimBlock(lines) {
  let a = 0, b = lines.length;
  while (a < b && lines[a].trim() === '') a++;
  while (b > a && lines[b - 1].trim() === '') b--;
  return lines.slice(a, b).join('\n');
}

function parseHeader(lines, into) {
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    into[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
}

function parseList(text) {
  const items = [];
  for (const line of text.split('\n')) {
    if (/^\s*[-*]\s+/.test(line) && !/^\s{2,}/.test(line)) items.push(line.replace(/^\s*[-*]\s+/, ''));
    else if (/^\s*\d+[.)]\s+/.test(line) && !/^\s{2,}/.test(line)) items.push(line.replace(/^\s*\d+[.)]\s+/, ''));
    else if (items.length && line.trim()) items[items.length - 1] += '\n' + line.replace(/^\s{2}/, '');
  }
  return items;
}

function parseQuestion(kind, text, lang) {
  const lines = text.split('\n');
  const prompt = [];
  const options = [];
  const explanation = [];
  for (const line of lines) {
    const opt = /^\[( |x|X)\]\s?(.*)$/.exec(line);
    if (opt) options.push({ text: opt[2], correct: opt[1] !== ' ' });
    else if (/^>\s?/.test(line) && (options.length || kind === 'predict')) explanation.push(line.replace(/^>\s?/, ''));
    else if (options.length && line.trim() && !explanation.length) options[options.length - 1].text += '\n' + line;
    else prompt.push(line);
  }
  const q = { kind, prompt: trimBlock(prompt), explanation: trimBlock(explanation) };
  if (kind === 'predict') {
    const m = /```[a-z#]*\n([\s\S]*?)```/.exec(text);
    q.code = m ? m[1].replace(/\n$/, '') : '';
    q.lang = lang;
  } else {
    q.options = options;
  }
  return q;
}

/**
 * Parses one chapter file.
 * @param {string} text
 * @param {{course:string, lang:string, file?:string}} ctx
 */
export function parseChapter(text, ctx) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const chapter = { file: ctx.file, lessons: [] };
  let i = 0;
  const header = [];
  while (i < lines.length && !isLessonLine(lines[i])) header.push(lines[i++]);
  parseHeader(header, chapter);
  chapter.id = chapter.chapter;
  delete chapter.chapter;

  while (i < lines.length) {
    const m = /^=== lesson\s+(\S+)/.exec(lines[i]);
    if (!m) throw new Error(`${ctx.file}:${i + 1}: expected "=== lesson <id>"`);
    const lesson = { id: m[1], chapter: chapter.id, course: ctx.course, lang: ctx.lang, line: i + 1 };
    i++;
    const head = [];
    while (i < lines.length && !isSectionLine(lines[i]) && !isLessonLine(lines[i])) head.push(lines[i++]);
    parseHeader(head, lesson);
    lesson.type = lesson.type || 'code';
    lesson.difficulty = Number(lesson.difficulty || 1);
    lesson.minutes = Number(lesson.minutes || (QUIZ_TYPES.has(lesson.type) ? 4 : 6));
    lesson.skills = lesson.skills ? lesson.skills.split(',').map((s) => s.trim()).filter(Boolean) : [];
    if (lesson.requires) lesson.requires = lesson.requires.split(',').map((s) => s.trim()).filter(Boolean);
    lesson.starter = [];
    lesson.solution = [];
    lesson.questions = [];
    while (i < lines.length && !isLessonLine(lines[i])) {
      const sm = SECTION_RX.exec(lines[i]);
      if (!sm) throw new Error(`${ctx.file}:${i + 1}: expected a "--- section" line, got: ${lines[i]}`);
      i++;
      const body = [];
      while (i < lines.length && !isSectionLine(lines[i]) && !isLessonLine(lines[i])) body.push(lines[i++]);
      const name = sm[1];
      const arg = sm[2];
      const content = trimBlock(body);
      switch (name) {
        case 'starter':
        case 'solution':
          lesson[name].push({ name: arg || (ctx.lang === 'csharp' ? 'Program.cs' : 'main.py'), content: content + '\n' });
          break;
        case 'hints':
        case 'mistakes':
          lesson[name] = parseList(content);
          break;
        case 'question':
        case 'predict':
          lesson.questions.push(parseQuestion(name, content, ctx.lang));
          break;
        default:
          lesson[name] = content;
      }
    }
    if (lesson.xp) lesson.xp = Number(lesson.xp);
    else lesson.xp = defaultXp(lesson);
    if (lesson.pass) lesson.pass = Number(lesson.pass);
    chapter.lessons.push(lesson);
  }
  return chapter;
}

/** Metadata kept in the course index (no lesson bodies). */
export function lessonMeta(l) {
  const meta = { id: l.id, title: l.title, type: l.type, difficulty: l.difficulty, minutes: l.minutes, xp: l.xp, skills: l.skills };
  if (l.requires) meta.requires = l.requires;
  if (l.project) meta.project = l.project;
  if (l.continues) meta.continues = l.continues;
  if (l.practice === 'no') meta.noPractice = true;
  return meta;
}

/** Checks a parsed lesson for missing required parts. Returns a list of problems. */
export function lintLesson(l) {
  const problems = [];
  const need = (k) => { if (!l[k] || (Array.isArray(l[k]) && !l[k].length)) problems.push(`missing "${k}"`); };
  need('title');
  if (isCodeLesson(l)) {
    ['objective', 'explain', 'task', 'starter', 'solution', 'tests', 'hints', 'why', 'mistakes'].forEach(need);
    if (l.hints && l.hints.length < 3) problems.push('needs 3 hints');
  } else if (QUIZ_TYPES.has(l.type)) {
    if (!l.questions.length) problems.push('quiz has no questions');
    l.questions.forEach((q, n) => {
      if (q.kind === 'question' && !q.options.some((o) => o.correct)) problems.push(`question ${n + 1} has no correct option`);
      if (q.kind === 'question' && q.options.length < 2) problems.push(`question ${n + 1} needs at least 2 options`);
      if (q.kind === 'predict' && !q.code) problems.push(`predict ${n + 1} has no code block`);
      if (!q.explanation) problems.push(`question ${n + 1} has no explanation`);
    });
  } else {
    problems.push(`unknown type "${l.type}"`);
  }
  if (![1, 2, 3, 4, 5].includes(l.difficulty)) problems.push('difficulty must be 1-5');
  return problems;
}
