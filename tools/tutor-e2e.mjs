// End-to-end test of the real AI tutor in Chromium: wrong submission → unlock (half XP) → model download →
// streamed answer without the solution → pass → half XP awarded.
// Needs network access to huggingface.co (model weights) and a real GPU with WebGPU. Chrome's software WebGPU
// (SwiftShader) loads the model but loses the device during generation, so run this on a machine with a GPU.
// Usage: serve ./site, then  node tools/tutor-e2e.mjs http://127.0.0.1:8766/
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(execSync('npm root -g').toString().trim() + '/playwright'); }

const BASE = process.argv[2] || 'http://127.0.0.1:8766/';
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };

const browser = await playwright.chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--disable-vulkan-surface', '--disable-gpu-watchdog'],
});
const page = await (await browser.newContext()).newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(BASE);
for (let i = 0; i < 120; i++) { try { if (await page.evaluate(() => self.crossOriginIsolated)) break; } catch { /* reloading */ } await page.waitForTimeout(500); }
await page.waitForSelector('.hero', { timeout: 60000 });

// Use the lighter model (the most likely to fit on the test machine).
await page.goto(BASE + '#/settings');
await page.click('button:has-text("Lighter (1.5B")');

async function setEditor(text) {
  await page.click('.cm-content');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.evaluate((t) => {
    const dt = new DataTransfer(); dt.setData('text/plain', t);
    document.querySelector('.cm-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

await page.goto(BASE + '#/lesson/py-01-01');
await page.waitForSelector('.cm-content', { timeout: 30000 });
await page.click('.action-bar button:has-text("Submit")');
await page.waitForSelector('.test-summary', { timeout: 90000 });
check('wrong submission shows "Not correct yet"', /Not correct yet/.test(await page.textContent('.test-summary')));

await page.click('button:has-text("Ask the AI tutor (costs 5 XP)")');
await page.click('button:has-text("Unlock for 5 XP")');
await page.click('.modal button:has-text("Unlock (")');

const t0 = Date.now();
await page.waitForFunction(() => !document.querySelector('.ws-pane:not(.hidden) .tutor-progress')?.textContent.trim() && document.querySelector('.ws-pane:not(.hidden) textarea') && !document.querySelector('.ws-pane:not(.hidden) textarea').disabled, null, { timeout: 30 * 60_000, polling: 2000 });
check('model downloads and loads', true, `${Math.round((Date.now() - t0) / 1000)} s`);
check('the half-XP cost is recorded once the model has loaded', await page.evaluate(() => window.CodeForge.state().lessons['py-01-01']?.usedTutor === true));

const t1 = Date.now();
await page.click('button.chip:has-text("Why isn\'t my code correct?")');
await page.waitForFunction(() => {
  const msgs = document.querySelectorAll('.ws-pane:not(.hidden) .tutor-msg.assistant .md');
  const ta = document.querySelector('.ws-pane:not(.hidden) textarea');
  return msgs.length && ta && !ta.disabled && msgs[msgs.length - 1].innerText.trim().length > 20;
}, null, { timeout: 30 * 60_000, polling: 2000 });
const answer = await page.evaluate(() => [...document.querySelectorAll('.ws-pane:not(.hidden) .tutor-msg.assistant .md')].pop().innerText);
console.log('\n--- tutor answer ---\n' + answer.trim() + '\n--------------------\n');
check('tutor gives a real answer (not an error)', answer.trim().length > 20 && !/The tutor stopped/.test(answer), `${Math.round((Date.now() - t1) / 1000)} s`);
check('answer does not reveal the expected output', !answer.includes('Hello, CodeForge!'));

await setEditor('print("Hello, CodeForge!")\n');
await page.click('.action-bar button:has-text("Submit")');
await page.waitForSelector('.celebrate', { timeout: 90000 });
const lessonXp = await page.evaluate(() => window.CodeForge.state().xp);
const bonus = await page.textContent('.celebrate');
check('passing after using the tutor awards half XP', /AI tutor used: half XP/.test(bonus), `total XP ${lessonXp}`);

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(failed ? `\n${failed} check(s) failed` : '\nAll tutor checks passed');
process.exit(failed ? 1 : 0);
