// End-to-end smoke test of the built site in headless Chromium.
// Usage: serve ./site on a port (e.g. python3 -m http.server 8766 -d site), then
//   node tools/e2e.mjs http://127.0.0.1:8766/
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(execSync('npm root -g').toString().trim() + '/playwright'); }

const BASE = process.argv[2] || 'http://127.0.0.1:8766/';
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };

async function setEditor(page, text) {
  await page.click('.cm-content');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  // Insert as a paste so auto-closing brackets don't interfere.
  await page.evaluate((t) => {
    const dt = new DataTransfer(); dt.setData('text/plain', t);
    document.querySelector('.cm-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

// Waits for the service worker's one-time reload to make the page cross-origin isolated (up to 60 s).
async function waitForIsolation(page) {
  for (let i = 0; i < 120; i++) {
    try { if (await page.evaluate(() => self.crossOriginIsolated)) return true; } catch { /* page is reloading */ }
    await page.waitForTimeout(500);
  }
  return false;
}

const browser = await playwright.chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(BASE);
await page.waitForSelector('.hero', { timeout: 30000 });
check('dashboard renders', true);
await waitForIsolation(page);                  // service worker install + one-time isolation reload
await page.waitForSelector('.hero', { timeout: 30000 });
const iso = await page.evaluate(() => self.crossOriginIsolated);
check('cross-origin isolated via service worker', iso);

// ── Python lesson: run, failing submit, passing submit ──
await page.goto(BASE + '#/lesson/py-01-01');
await page.waitForSelector('.cm-content', { timeout: 30000 });
await page.click('button:has-text("Run")');
await page.waitForFunction(() => document.querySelector('.console-out').textContent.includes('Hello, World!'), null, { timeout: 90000 });
check('Python RUN shows real output', true);
await page.click('.action-bar button:has-text("Submit")');
await page.waitForSelector('.test-summary', { timeout: 60000 });
const failText = await page.textContent('.test-summary');
check('wrong answer is marked "Not correct yet"', /Not correct yet/.test(failText), failText.trim().slice(0, 60));
const leaked = await page.evaluate(() => {
  const pane = document.querySelector('.ws-left').innerText;
  return !!document.querySelector('.diff') || /Expected|tests? passed|Hello, CodeForge/.test(pane);
});
check('failure reveals no test details or expected output', !leaked);
const consoleText = await page.textContent('.console-out');
check('console shows only the verdict, not the expected output', /Not correct yet/.test(consoleText) && !/Hello, CodeForge/.test(consoleText), JSON.stringify(consoleText.slice(-120)));
await page.click('button:has-text("Ask the AI tutor")');
await page.waitForSelector('.ws-pane:not(.hidden) .notice, .ws-pane:not(.hidden) .guide-card', { timeout: 15000 });
const tutorText = await page.evaluate(() => document.querySelector('.ws-pane:not(.hidden)').innerText);
const charged = await page.evaluate(() => window.CodeForge.state().lessons['py-01-01']?.usedTutor === true);
check('AI tutor without WebGPU explains it can\'t run and charges nothing', /can't run on this device/.test(tutorText) && /Nothing has been charged/.test(tutorText) && !charged);
await setEditor(page, 'print("Hello, CodeForge!")\n');
await page.click('.action-bar button:has-text("Submit")');
await page.waitForSelector('.celebrate', { timeout: 60000 });
let xp = '', prevXp = null;
for (let i = 0; i < 30 && xp !== prevXp; i++) { prevXp = xp; await page.waitForTimeout(200); xp = await page.textContent('.celebrate .xp-gain'); }  // wait for the count-up animation to settle
check('passing submission celebrates and awards XP', /\+[1-9]\d* XP/.test(xp), xp);
await page.click('.celebrate button:has-text("Stay here")');

// ── Syntax error + infinite loop handling ──
await page.goto(BASE + '#/lesson/py-01-02');
await page.waitForSelector('.cm-content');
await setEditor(page, 'print("3"\n');
await page.click('button:has-text("Run")');
await page.waitForFunction(() => document.querySelector('.console-out .err-block')?.textContent.includes('SyntaxError'), null, { timeout: 30000 });
check('syntax error reported with traceback', true);
await setEditor(page, 'while True:\n    pass\n');
await page.click('button:has-text("Run")');
await page.waitForTimeout(1500);
await page.click('.action-bar button:has-text("Stop")');
await page.waitForFunction(() => document.querySelector('.console-out').textContent.includes('stopped'), null, { timeout: 15000 });
check('infinite loop can be stopped', true);
await setEditor(page, 'print("3")\nprint("2")\nprint("1")\nprint("Liftoff!")\n');
await page.click('button:has-text("Run")');
await page.waitForFunction(() => document.querySelector('.console-out').textContent.includes('Liftoff!'), null, { timeout: 30000 });
check('runtime usable again after stop', true);

// ── Persistence across reload ──
await page.reload();
await page.waitForSelector('.cm-content');
const saved = await page.textContent('.cm-content');
check('code autosaved across reload', saved.includes('Liftoff!'), saved.slice(0, 80));
await page.goto(BASE + '#/course/python');
await page.waitForSelector('.lesson-row');
const done = await page.$$eval('.lesson-row.done', (els) => els.length);
check('progress persisted (completed lesson on roadmap)', done >= 1, `${done} done`);

// ── Quiz with predict-the-output (runs real code) ──
await page.goto(BASE + '#/lesson/py-01-05');
await page.waitForSelector('.question, .locked-panel');
if (await page.$('.locked-panel')) { check('locked lesson shows unlock panel', true); await page.click('button:has-text("Open anyway")'); }
await page.waitForSelector('.question');
const qs = await page.$$('.question');
await qs[0].$('button.option:nth-child(2)').then((b) => b.click());
await qs[1].$('textarea').then((t) => t.fill('A\nC'));
await qs[1].$('button:has-text("Check")').then((b) => b.click());
await page.waitForFunction(() => document.querySelectorAll('.question')[1].textContent.includes('Correct'), null, { timeout: 30000 });
check('predict-the-output graded by running code', true);
await qs[2].$('button.option:nth-child(2)').then((b) => b.click());
await qs[3].$('textarea').then((t) => t.fill('Hello\nhello\nHello'));
await qs[3].$('button:has-text("Check")').then((b) => b.click());
await page.waitForSelector('.celebrate', { timeout: 30000 });
check('quiz completes', true);
await page.click('.celebrate button:has-text("Stay here")');

// ── C# lesson ──
await page.goto(BASE + '#/lesson/cs-01-01');
await page.waitForSelector('.cm-content, .locked-panel');
if (await page.$('.locked-panel')) await page.click('button:has-text("Open anyway")');
await page.waitForSelector('.cm-content');
await page.click('button:has-text("Run")');
await page.waitForFunction(() => document.querySelector('.console-out').textContent.includes('Hello, World!'), null, { timeout: 120000 });
check('C# RUN compiles and runs with Roslyn', true);
await setEditor(page, 'Console.WriteLine("Hello, CodeForge!")\n');
await page.click('.action-bar button:has-text("Submit")');
await page.waitForSelector('.test-summary.fail', { timeout: 60000 });
const ce = await page.textContent('.console-out');
check('C# compiler error shown', /CS1002/.test(ce));
await setEditor(page, 'Console.WriteLine("Hello, CodeForge!");\n');
await page.click('.action-bar button:has-text("Submit")');
await page.waitForSelector('.celebrate', { timeout: 60000 });
check('C# passing submission', true);
await page.click('.celebrate button:has-text("Stay here")');

// ── Other pages render ──
for (const route of ['#/', '#/courses', '#/practice', '#/projects', '#/playground', '#/profile', '#/shop', '#/settings']) {
  await page.goto(BASE + route);
  await page.waitForTimeout(600);
  const empty = await page.$('.empty h2');
  const t = empty ? await empty.textContent() : '';
  check(`page ${route} renders`, !/went wrong|not found/i.test(t), t);
}
await page.screenshot({ path: process.env.SHOT || '/tmp/cf-dashboard.png' });
check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} check(s) failed` : '\nAll E2E checks passed');
process.exit(failed ? 1 : 0);
