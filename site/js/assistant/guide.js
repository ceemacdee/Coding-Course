// Forge Guide: an offline, rule-based learning assistant. It is NOT a generative AI — it matches
// errors and code against a curated knowledge base and the current lesson's context.
import { PY_ERRORS, CS_DIAGNOSTICS, CS_EXCEPTIONS, GLOSSARY } from './knowledge.js';
import { getIndex } from '../content/course.js';
import { isCompleted } from '../store/state.js';

function lev(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = tmp;
    }
  }
  return prev[b.length];
}

const PY_BUILTINS = 'print input len range int float str bool list dict set tuple sorted sum min max abs round open type isinstance enumerate zip map filter any all True False None'.split(' ');
const CS_KNOWN = 'Console WriteLine ReadLine Write Math string int double bool char decimal var List Dictionary Length Count Add Parse ToString true false null'.split(' ');

function identifiers(code) {
  return [...new Set((code.match(/[A-Za-z_][A-Za-z0-9_]*/g) || []))];
}

function closest(name, code, lang) {
  const pool = identifiers(code).concat(lang === 'python' ? PY_BUILTINS : CS_KNOWN).filter((w) => w !== name);
  let best = null, score = 99;
  for (const w of pool) {
    const d = lev(name.toLowerCase(), w.toLowerCase());
    const limit = name.length <= 4 ? 1 : 2;
    if (d <= limit && d < score) { best = w; score = d; }
  }
  return best;
}

/** Lessons in the course that teach a skill, preferring ones the learner has completed. */
export function lessonsForSkill(course, skill, limit = 2) {
  const idx = getIndex(course);
  if (!idx || !skill) return [];
  const all = idx.order.filter((l) => (l.skills || []).includes(skill) && !['exam', 'quiz'].includes(l.type));
  const done = all.filter((l) => isCompleted(l.id));
  return (done.length ? done : all).slice(0, limit).map((l) => ({ id: l.id, title: l.title }));
}

function pyCard(err, code, course) {
  const entries = PY_ERRORS.filter((e) => e.type === err.type);
  const entry = entries.find((e) => e.match && e.match.test(err.message)) || entries.find((e) => !e.match) || entries[0];
  const cards = [];
  if (entry) {
    let body = entry.explain;
    const nm = /name '([^']+)' is not defined/.exec(err.message);
    if (nm) {
      const c = closest(nm[1], code, 'python');
      if (c) body += `\n\n**Did you mean \`${c}\`?** Your code uses \`${nm[1]}\`, which is very close.`;
      else if (/^[a-z]+$/i.test(nm[1]) && !/\d/.test(nm[1])) body += `\n\nIf \`${nm[1]}\` was meant to be text, it needs quotes: \`"${nm[1]}"\`.`;
    }
    const attr = /'(\w+)' object has no attribute '(\w+)'/.exec(err.message);
    if (attr && attr[1] === 'str' && /^(append|push|add)$/.test(attr[2])) body += '\n\nStrings are immutable and have no `append`. Build a new string with `+`, or collect pieces in a list and `"".join(...)` them.';
    if (attr && attr[1] === 'list' && /^(push|add|length|size)$/.test(attr[2])) body += `\n\nPython lists use \`append\` to add items and \`len(items)\` for the length.`;
    cards.push({ kind: 'err', title: `${err.type}: ${entry.title}`, body: body + (err.line ? `\n\nLook at **line ${err.line}**${err.file ? ` of \`${err.file}\`` : ''}.` : ''), lessons: lessonsForSkill(course, entry.skill) });
  } else {
    cards.push({ kind: 'err', title: err.type, body: `${err.message}\n\nRead the traceback from the bottom up: the last line says what went wrong, the lines above show where.` });
  }
  return cards;
}

function csDiagCards(diags, code, course) {
  const cards = [];
  const seen = new Set();
  for (const d of diags.filter((x) => x.severity === 'error').slice(0, 3)) {
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    let entry = CS_DIAGNOSTICS[d.id];
    if (d.id === 'CS0029' && /string' to 'int'|string' to 'double'/.test(d.message)) entry = CS_DIAGNOSTICS.CS0029_PARSE;
    let body = entry ? entry.explain : 'Read the message carefully and look at the underlined code.';
    const nm = /The name '([^']+)' does not exist/.exec(d.message);
    if (nm) {
      const c = closest(nm[1], code, 'csharp');
      if (c) body += `\n\n**Did you mean \`${c}\`?**`;
    }
    const mem = /does not contain a definition for '([^']+)'/.exec(d.message);
    if (mem) {
      if (/^[a-z]/.test(mem[1])) body += `\n\nC# members are usually **PascalCase** — try \`${mem[1][0].toUpperCase() + mem[1].slice(1)}\`.`;
      if (mem[1] === 'length' || mem[1] === 'size') body += '\n\nArrays and strings use `.Length`; lists use `.Count`.';
    }
    cards.push({ kind: 'err', title: `${d.id}: ${entry ? entry.title : d.message}`, body: `> ${d.message}\n\n${body}\n\nLine **${d.line}**, column ${d.column}.`, lessons: entry ? lessonsForSkill(course, entry.skill) : [] });
  }
  return cards;
}

function csExceptionCard(ex, course) {
  const entries = CS_EXCEPTIONS.filter((e) => e.type === ex.type);
  const entry = entries.find((e) => e.match && e.match.test(ex.message)) || entries.find((e) => !e.match) || entries[0];
  const short = ex.type.split('.').pop();
  return [{
    kind: 'err',
    title: `${short}: ${entry ? entry.title : 'runtime error'}`,
    body: `> ${ex.message}\n\n${entry ? entry.explain : 'The program compiled, but threw an exception while running.'}${ex.line ? `\n\nIt happened on **line ${ex.line}**.` : ''}`,
    lessons: entry ? lessonsForSkill(course, entry.skill) : [],
  }];
}

/** Explains why a single test failed by comparing expected and actual output. */
export function explainTestFailure(t) {
  const notes = [];
  const e = t.expected, a = t.actual;
  if (e != null && a != null) {
    const norm = (s) => String(s).replace(/\r\n/g, '\n');
    const E = norm(e), A = norm(a);
    if (E.toLowerCase() === A.toLowerCase() && E !== A) notes.push('The text matches except for **upper/lower case**. Computers compare letters exactly.');
    else if (E.replace(/\s+/g, '') === A.replace(/\s+/g, '') && E !== A) notes.push('The characters match, but the **spaces or line breaks** are different. Check for missing/extra spaces, especially around punctuation.');
    else if (A.includes(E) && A !== E) notes.push('Your output **contains** the expected output plus something extra. Remove additional `print`/`WriteLine` calls or debug output.');
    else if (E.includes(A) && A.length) notes.push('Your output is **missing part** of what was expected.');
    else if (!A.trim()) notes.push('Your code produced **no output** here. Did you forget to print the result, or to call your function?');
    if (/^"\d+(\.\d+)?"$|^'\d+(\.\d+)?'$/.test(A) && /^\d+(\.\d+)?$/.test(E)) notes.push('You returned the number **as a string** (in quotes). Return the number itself.');
    if (/^\d+(\.\d+)?$/.test(A) && /^["']\d+/.test(E)) notes.push('The test expects **text** (a string), but you returned a number.');
    if (/^-?\d+\.0$/.test(A) && /^-?\d+$/.test(E)) notes.push('You produced a **float** (`.0`) where a whole number was expected. Use integer division `//` (Python) or an `int` (C#).');
    if (/^-?\d+$/.test(A) && /^-?\d+\.\d+$/.test(E)) notes.push('A **decimal** result was expected but you produced a whole number. Make sure you are not using integer division.');
    if (A === 'None' || A === 'null') notes.push('Your function returned **nothing** (`None`/`null`). Make sure it uses `return` rather than only printing.');
  }
  if (/couldn't find|could not find|I couldn't find/i.test(t.message || '')) notes.push('Check the **exact name** in the task, including capitalisation.');
  if (/more input than/i.test(t.message || '')) notes.push('Your program called `input()`/`ReadLine()` more times than the task describes.');
  return notes;
}

/**
 * Turns an execution result into guide cards.
 * result: runtime result, files: [{name, content}], lang, course
 */
export function analyzeResult(result, { files = [], lang, course }) {
  if (!result) return [];
  const code = files.map((f) => f.content).join('\n');
  const cards = [];
  if (result.stopped) {
    cards.push({ kind: 'err', title: result.stopReason === 'output-limit' ? 'Too much output' : 'The program was stopped',
      body: result.stopReason === 'timeout'
        ? 'Your program ran longer than the time limit. The most common cause is an **infinite loop**: a `while` loop whose condition never becomes false, or a counter that is never updated. Check that something inside the loop moves it towards finishing.'
        : result.stopReason === 'output-limit'
          ? 'Your program printed a huge amount of output — usually a loop that never ends. Check the loop condition and the variable that should change each time round.'
          : 'You stopped the program.',
      lessons: lessonsForSkill(course, 'loops') });
    return cards;
  }
  if (result.fatal && result.error) {
    cards.push({ kind: 'err', title: 'The runtime crashed', body: `${result.error.message}\n\nThis usually means unbounded recursion. The runtime has been restarted automatically — check your base case.`, lessons: lessonsForSkill(course, 'recursion') });
    return cards;
  }
  if (lang === 'python' && result.error) cards.push(...pyCard(result.error, code, course));
  if (lang === 'csharp') {
    if (result.diagnostics?.some((d) => d.severity === 'error')) cards.push(...csDiagCards(result.diagnostics, code, course));
    if (result.testCompileErrors?.length) {
      cards.push({ kind: 'err', title: 'Your code compiles, but the tests can\'t use it',
        body: 'The tests expect certain names (classes, methods, properties) that your code doesn\'t provide in the expected form. Compare the names, parameter types and `public` modifiers with the task description.\n\n' +
          result.testCompileErrors.slice(0, 3).map((d) => `- \`${d.message}\``).join('\n') });
    }
    if (result.exception) cards.push(...csExceptionCard(result.exception, course));
  }
  for (const t of result.tests || []) {
    if (t.passed) continue;
    if (t.error && lang === 'python' && !cards.length) cards.push(...pyCard(t.error, code, course));
    if (t.exception && lang === 'csharp' && !cards.some((c) => c.title.includes(t.exception.type.split('.').pop()))) cards.push(...csExceptionCard(t.exception, course));
    const notes = explainTestFailure(t);
    if (notes.length) cards.push({ kind: 'tip', title: `Why "${t.hidden ? 'a hidden test' : t.name}" failed`, body: notes.map((n) => '- ' + n).join('\n') });
    if (cards.length >= 4) break;
  }
  return cards;
}

/** Static checks for frequent beginner mistakes (run on demand, before or after running). */
export function lintCode(files, lang) {
  const cards = [];
  for (const f of files) {
    const lines = (f.content || '').split('\n');
    lines.forEach((raw, i) => {
      const line = raw.replace(/#.*$/, '').replace(/\/\/.*$/, '');
      const n = i + 1;
      const where = files.length > 1 ? `${f.name}, line ${n}` : `Line ${n}`;
      if (lang === 'python') {
        if (/^\s*(if|elif|while)\s[^=!<>]*[^=!<>]=[^=]/.test(line) && !/:=/.test(line)) cards.push({ kind: 'tip', title: `${where}: = inside a condition`, body: 'Conditions compare with `==`. A single `=` assigns a value.' });
        if (/^\s*(if|elif|else|for|while|def|class|try|except|finally|with)\b[^#]*[^:\s]\s*$/.test(line) && !/\\$/.test(line) && !/[([{,]\s*$/.test(line)) cards.push({ kind: 'tip', title: `${where}: missing colon?`, body: 'Lines that start a block must end with `:`.' });
        if (/^\s*print\s+["'\w]/.test(line)) cards.push({ kind: 'tip', title: `${where}: print needs brackets`, body: 'Write `print("text")`, not `print "text"`.' });
        if (/\bint\s*\(\s*input/.test(line) === false && /=\s*input\(.*\)\s*$/.test(line)) {
          const name = (/^\s*(\w+)\s*=/.exec(line) || [])[1];
          const later = name && lines.slice(i + 1).some((l) => new RegExp(`\\b${name}\\b\\s*[-*/+]\\s*\\d|\\d\\s*[-*/+]\\s*\\b${name}\\b|\\b${name}\\b\\s*[<>]=?\\s*\\d`).test(l));
          if (later) cards.push({ kind: 'tip', title: `${where}: input() returns text`, body: `\`${name}\` holds a **string**. Convert it with \`int(...)\` or \`float(...)\` before doing maths or comparing it with numbers.` });
        }
        if (/\bTrue\b|\bFalse\b/.test(line) === false && /\b(true|false|null)\b/.test(line) && !/["']/.test(line)) cards.push({ kind: 'tip', title: `${where}: Python capitalises True/False/None`, body: 'Python uses `True`, `False` and `None` with capital letters.' });
        if (/\.length\b|\.size\(\)/.test(line)) cards.push({ kind: 'tip', title: `${where}: length in Python`, body: 'Use `len(x)` to get the length of a string, list or other collection.' });
        if (/\b(\w+)\.sort\(\)/.test(line) && /=\s*\w+\.sort\(\)/.test(line)) cards.push({ kind: 'tip', title: `${where}: sort() returns None`, body: '`list.sort()` sorts in place and returns `None`. Use `sorted(items)` to get a new sorted list.' });
      } else {
        if (/\bif\s*\([^)]*[^=!<>]=[^=>][^)]*\)/.test(line)) cards.push({ kind: 'tip', title: `${where}: = inside a condition`, body: 'Comparisons use `==`. A single `=` assigns.' });
        if (/console\.(writeline|readline|write)\b/.test(line) || /Console\.(Writeline|Readline|writeLine|readLine)/.test(line)) cards.push({ kind: 'tip', title: `${where}: capitalisation`, body: 'C# is case-sensitive: it\'s `Console.WriteLine` and `Console.ReadLine`.' });
        if (/\b(int|double)\s+\w+\s*=\s*Console\.ReadLine\(\)/.test(line)) cards.push({ kind: 'tip', title: `${where}: ReadLine returns a string`, body: 'Convert the text: `int.Parse(Console.ReadLine())` or use `int.TryParse`.' });
        if (/\bString\.length\b|\.length\b/.test(line)) cards.push({ kind: 'tip', title: `${where}: Length is PascalCase`, body: 'Use `.Length` for strings/arrays and `.Count` for lists.' });
        if (/for\s*\(.*<=\s*\w+\.(Length|Count)/.test(line)) cards.push({ kind: 'tip', title: `${where}: off-by-one?`, body: 'Indexes go up to `Length - 1`, so the loop condition is usually `i < items.Length`.' });
        const t = line.trim();
        if (t && !/[;{}]$/.test(t) && !/^(if|else|for|foreach|while|do|switch|case|default|try|catch|finally|using|namespace|class|record|struct|interface|enum|public|private|protected|internal|static|\[|\/\/|\/\*|\*|#)/.test(t) && !/^[)\],.&|+\-*/?:=]/.test(t) && /\)$/.test(t) && i + 1 < lines.length && !/^\s*[{.]/.test(lines[i + 1] || '')) {
          cards.push({ kind: 'tip', title: `${where}: missing semicolon?`, body: 'Statements in C# end with `;`.' });
        }
      }
    });
  }
  return cards.slice(0, 6);
}

/** Free-text search over the glossary and the error knowledge base. */
export function search(query, lang) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\W+/).filter((w) => w.length > 1);
  const results = [];
  for (const [term, def] of GLOSSARY) {
    let score = 0;
    if (term === q) score += 10;
    if (q.includes(term)) score += 5;
    for (const w of words) { if (term.includes(w)) score += 3; if (def.toLowerCase().includes(w)) score += 1; }
    if (score >= 3) results.push({ score, title: term[0].toUpperCase() + term.slice(1), body: def, kind: 'info' });
  }
  const errs = lang === 'csharp'
    ? [...Object.entries(CS_DIAGNOSTICS).map(([code, e]) => ({ ...e, key: code })), ...CS_EXCEPTIONS.map((e) => ({ ...e, key: e.type }))]
    : PY_ERRORS.map((e) => ({ ...e, key: e.type }));
  for (const e of errs) {
    let score = 0;
    const key = e.key.toLowerCase();
    if (q.includes(key.toLowerCase()) || key.endsWith(q)) score += 8;
    for (const w of words) { if (e.title.toLowerCase().includes(w)) score += 2; if (e.explain.toLowerCase().includes(w)) score += 0.5; if (key.includes(w)) score += 3; }
    if (score >= 2.5) results.push({ score, title: `${e.key.replace('System.', '').replace('_PARSE', '')}: ${e.title}`, body: e.explain, kind: 'err' });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, 6);
}
