// Curriculum validator. For every lesson:
//   • structural lint (all required parts present, unique ids, valid prerequisites)
//   • code lessons: the reference solution must PASS every test, and the starter code must NOT pass
//   • predict-the-output questions: the snippet must run
// Python runs in Pyodide (same harness as the browser); C# runs through the same Roslyn engine natively.
// Usage: node tools/validate.mjs [python|csharp] [--only <id-prefix>]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { loadCourse, listCourses, buildIndex } from './build-index.mjs';
import { lintLesson, isCodeLesson } from '../site/js/content/parser.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;
const courses = args.filter((a, i) => !a.startsWith('--') && !(onlyIdx >= 0 && i === onlyIdx + 1));
const selected = courses.length ? courses : listCourses();

let failures = 0;
const fail = (id, msg) => { failures++; console.log(`  ✗ ${id}: ${msg}`); };

function summarizeResult(r) {
  if (!r) return 'no result';
  if (r.timeout) return 'TIMEOUT';
  const res = r.result || r;
  if (res.phase === 'compile') return 'compile error: ' + JSON.stringify(res.diagnostics?.filter((d) => d.severity === 'error').slice(0, 3) || res.error);
  if (res.phase === 'test-compile') return 'tests do not compile against code: ' + JSON.stringify(res.testCompileErrors?.slice(0, 3));
  if (res.phase === 'test-setup') return 'broken test file: ' + (res.error?.traceback || res.error?.message);
  const failed = (res.tests || []).filter((t) => !t.passed).map((t) => `[${t.name}] ${t.message || ''} ${t.expected != null ? `expected=${JSON.stringify(t.expected)} actual=${JSON.stringify(t.actual)}` : ''}`);
  return failed.join(' | ') || JSON.stringify(res).slice(0, 300);
}

function runPython(jobs) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./validate-python-worker.mjs', import.meta.url), { workerData: { jobs } });
    const results = {};
    let current = null;
    let watchdog = null;
    const arm = () => { clearTimeout(watchdog); watchdog = setTimeout(() => { results[current] = { timeout: true }; worker.terminate(); }, 20000); };
    worker.on('message', (m) => {
      if (m.type === 'start') { current = m.id; arm(); }
      else if (m.type === 'result') results[m.id] = m.result;
      else if (m.type === 'done') { clearTimeout(watchdog); worker.terminate(); }
    });
    worker.on('error', reject);
    worker.on('exit', () => {
      clearTimeout(watchdog);
      const remaining = jobs.filter((j) => !(j.id in results));
      if (remaining.length && results[current]?.timeout) runPython(remaining).then((r) => resolve({ ...results, ...r }), reject);
      else resolve(results);
    });
    arm();
  });
}

function runCsharp(jobs) {
  const proj = path.join(root, 'tools', 'csharp-validator');
  const dll = path.join(proj, 'bin', 'Release', 'net10.0', 'CsharpValidator.dll');
  // Always build (incremental, fast when nothing changed) so edits to the shared Engine.cs are never stale.
  const b = spawnSync('dotnet', ['build', proj, '-c', 'Release', '-nologo', '-v', 'q'], { stdio: 'inherit' });
  if (b.status !== 0 || !fs.existsSync(dll)) throw new Error('C# validator build failed');
  const results = {};
  const BATCH = 40;
  for (let i = 0; i < jobs.length; i += BATCH) {
    const batch = jobs.slice(i, i + BATCH);
    // Cap the managed heap so a runaway lesson (e.g. a starter that materialises an endless sequence) fails with
    // OutOfMemoryException inside its own job instead of exhausting the CI runner's memory.
    const env = { ...process.env, DOTNET_GCHeapHardLimit: process.env.DOTNET_GCHeapHardLimit || '0xC0000000' };
    const r = spawnSync('dotnet', [dll], { input: JSON.stringify(batch), env, maxBuffer: 256 * 1024 * 1024, timeout: 600000 });
    if (r.status !== 0) {
      console.log(r.stderr.toString().slice(0, 2000));
      for (const j of batch) results[j.id] = { timeout: true };
      continue;
    }
    for (const x of JSON.parse(r.stdout.toString())) results[x.id] = x;
  }
  return results;
}

for (const courseId of selected) {
  const { course, chapters } = loadCourse(courseId);
  console.log(`\n▶ ${course.title} (${courseId})`);
  const ids = new Set();
  const all = chapters.flatMap((c) => c.lessons);
  for (const l of all) {
    if (ids.has(l.id)) fail(l.id, 'duplicate id');
    ids.add(l.id);
  }
  for (const l of all) {
    for (const p of lintLesson(l)) fail(l.id, p);
    for (const r of l.requires || []) if (!ids.has(r)) fail(l.id, `requires unknown lesson ${r}`);
    if (l.continues && !ids.has(l.continues)) fail(l.id, `continues unknown lesson ${l.continues}`);
  }
  const target = all.filter((l) => !only || only.split(',').some((p) => l.id.startsWith(p)));
  const jobs = [];
  const mainName = course.lang === 'csharp' ? 'Program.cs' : 'main.py';
  for (const l of target) {
    if (isCodeLesson(l)) {
      jobs.push({ id: l.id + '#solution', mode: 'test', files: l.solution, tests: l.tests, main: l.main });
      jobs.push({ id: l.id + '#starter', mode: 'test', files: l.starter, tests: l.tests, main: l.main });
    }
    l.questions.forEach((q, n) => {
      if (q.kind === 'predict') {
        if (course.lang === 'csharp') jobs.push({ id: `${l.id}#q${n}`, mode: 'run', files: [{ name: mainName, content: q.code }] });
        else jobs.push({ id: `${l.id}#q${n}`, mode: 'snippet', code: q.code });
      }
    });
  }
  const t0 = Date.now();
  const results = course.lang === 'csharp' ? runCsharp(jobs) : await runPython(jobs);
  let passed = 0;
  for (const j of jobs) {
    const r = results[j.id];
    const res = r?.result || r;
    if (j.id.endsWith('#solution')) {
      if (!res || r.timeout || !res.ok) fail(j.id, 'reference solution fails: ' + summarizeResult(r));
      else passed++;
    } else if (j.id.endsWith('#starter')) {
      if (!res || r.timeout) fail(j.id, 'starter timed out (starters must not loop forever)');
      else if (res.ok) fail(j.id, 'starter code already passes all tests');
      else if (res.phase === 'test-setup') fail(j.id, 'broken test file: ' + summarizeResult(r));
      else passed++;
    } else {
      const ok = course.lang === 'csharp' ? res && (res.phase !== 'compile') : res && res.output !== undefined;
      if (!ok) fail(j.id, 'predict snippet does not run: ' + JSON.stringify(res).slice(0, 400));
      else passed++;
    }
  }
  console.log(`  ${target.length} lessons, ${jobs.length} checks, ${passed} passed (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  const idx = buildIndex(courseId);
  console.log(`  index: ${idx.totals.chapters} chapters, ${idx.totals.lessons} lessons`);
}

console.log(failures ? `\n✗ ${failures} problem(s)` : '\n✓ curriculum valid');
process.exit(failures ? 1 : 0);
