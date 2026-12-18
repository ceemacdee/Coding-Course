// Validates lessons in the REAL browser runtimes (Pyodide / .NET WebAssembly in a Web Worker),
// exactly as a learner's SUBMIT does: every reference solution must pass all tests and every
// starter must fail. Complements tools/validate.mjs, which uses Node/native .NET for speed.
//
// Usage: serve ./site (e.g. python3 -m http.server 8766 -d site), then
//   node tools/browser-validate.mjs http://127.0.0.1:8766/ csharp [--only cs-46] [--no-starters]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(execSync('npm root -g').toString().trim() + '/playwright'); }

const args = process.argv.slice(2);
const BASE = args[0] || 'http://127.0.0.1:8766/';
const LANG = args[1] || 'python';
const onlyIdx = args.indexOf('--only');
const ONLY = onlyIdx >= 0 ? args[onlyIdx + 1] : '';
const CHECK_STARTERS = !args.includes('--no-starters');

// Waits for the service worker's one-time reload to make the page cross-origin isolated (up to 60 s).
async function waitForIsolation(page) {
  for (let i = 0; i < 120; i++) {
    try { if (await page.evaluate(() => self.crossOriginIsolated)) return true; } catch { /* page is reloading */ }
    await page.waitForTimeout(500);
  }
  return false;
}

const browser = await playwright.chromium.launch();
const page = await (await browser.newContext()).newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(BASE);
await page.waitForSelector('.hero', { timeout: 60000 });
await waitForIsolation(page);                  // service worker install + one-time isolation reload
await page.waitForSelector('.hero', { timeout: 60000 });

const ids = await page.evaluate(async ({ lang, only }) => {
  const course = await import('./js/content/course.js');
  const idx = await course.loadIndex(lang);
  const codeTypes = new Set(['code', 'debug', 'fill', 'challenge', 'boss', 'project']);
  return idx.chapters.flatMap((c) => c.lessons).filter((l) => codeTypes.has(l.type) && l.id.startsWith(only)).map((l) => l.id);
}, { lang: LANG, only: ONLY });

console.log(`▶ ${LANG}: ${ids.length} code lessons in the browser runtime${ONLY ? ` (only ${ONLY})` : ''}`);
const failures = [];
const started = Date.now();
for (const id of ids) {
  const r = await page.evaluate(async ({ id, checkStarter }) => {
    const course = await import('./js/content/course.js');
    const { getRuntime } = await import('./js/runtime/manager.js');
    const lesson = await course.loadLesson(id);
    const rt = getRuntime(lesson.lang);
    const run = async (files) => {
      try {
        const res = await rt.exec({ mode: 'test', files, tests: lesson.tests, main: files[0].name }, {}, 60_000);
        const failed = (res.tests || []).filter((t) => !t.passed).map((t) => `[${t.name}] ${t.message || ''}`.slice(0, 300));
        return { ok: !!res.ok, detail: failed.join(' | ') || res.error?.message || (res.testCompileErrors || res.diagnostics || []).map((d) => d.message).join('; ').slice(0, 300) || res.phase || '' };
      } catch (e) { return { ok: false, detail: 'exception: ' + e.message }; }
    };
    const sol = await run(lesson.solution);
    const st = checkStarter ? await run(lesson.starter) : { ok: false };
    return { sol, st };
  }, { id, checkStarter: CHECK_STARTERS });
  const problems = [];
  if (!r.sol.ok) problems.push(`solution fails: ${r.sol.detail}`);
  if (CHECK_STARTERS && r.st.ok) problems.push('starter passes');
  if (problems.length) { failures.push(id); console.log(`  ✗ ${id}: ${problems.join(' ; ')}`); }
  else process.stdout.write('.');
}
console.log(`\n  ${ids.length - failures.length}/${ids.length} lessons OK in ${Math.round((Date.now() - started) / 1000)}s`);
if (failures.length) console.log('  failing: ' + failures.join(', '));
await browser.close();
process.exit(failures.length ? 1 : 0);
