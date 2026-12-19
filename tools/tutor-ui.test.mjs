// UI test of the AI tutor flow without a GPU: a fake WebGPU adapter and a fake WebLLM engine with scripted replies.
// Checks unlock + cost, charging only after the model loads, streaming, the leak filter, the words-only retry,
// and that passing afterwards awards half XP.
// Usage: serve ./site, then  node tools/tutor-ui.test.mjs http://127.0.0.1:8766/
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(execSync('npm root -g').toString().trim() + '/playwright'); }

const BASE = process.argv[2] || 'http://127.0.0.1:8766/';
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };

// Fake WebLLM: the first reply is only code + the expected output (must be filtered and retried),
// the retry is a proper hint. Loading takes a moment and reports progress.
const FAKE_WEBLLM = `
export const prebuiltAppConfig = { model_list: [] };
export async function hasModelInCache() { return false; }
export async function deleteModelAllInfoInCache() {}
export class WebWorkerMLCEngineHandler { onmessage() {} }
let calls = 0;
const replies = [
  "Here's the fix:\\n\\n\`\`\`python\\nprint(\\"Hello, CodeForge!\\")\\n\`\`\`\\nIt prints Hello, CodeForge! now.",
  "1. What your code does now: it prints a greeting, but not the one the task asks for.\\n2. Where to look: line 1, the text inside print().\\n3. A question: read the task again — which words should appear, exactly as written?",
];
export async function CreateWebWorkerMLCEngine(worker, modelId, { initProgressCallback } = {}) {
  worker.terminate();
  self.__tutorModel = modelId;
  for (const p of [0.25, 0.6, 1]) { initProgressCallback?.({ text: 'Fetching model ' + Math.round(p * 100) + '%', progress: p }); await new Promise((r) => setTimeout(r, 150)); }
  return {
    async unload() {},
    interruptGenerate() {},
    chat: { completions: { async create() {
      const text = replies[Math.min(calls++, replies.length - 1)];
      self.__tutorCalls = calls;
      return (async function* () { for (const piece of text.match(/[\\s\\S]{1,12}/g)) { await new Promise((r) => setTimeout(r, 15)); yield { choices: [{ delta: { content: piece } }] }; } })();
    } } },
  };
}`;

const browser = await playwright.chromium.launch();
const ctx = await browser.newContext();
await ctx.addInitScript(() => {
  const adapter = { features: new Set(['shader-f16']), limits: { maxBufferSize: 2 * 1024 ** 3 } };
  Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter }, configurable: true });
});
await ctx.route('**/vendor/webllm.js', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_WEBLLM }));
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(BASE);
for (let i = 0; i < 120; i++) { try { if (await page.evaluate(() => self.crossOriginIsolated)) break; } catch { /* reloading */ } await page.waitForTimeout(250); }
await page.waitForSelector('.hero', { timeout: 60000 });

async function setEditor(text) {
  await page.click('.cm-content');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.evaluate((t) => {
    const dt = new DataTransfer(); dt.setData('text/plain', t);
    document.querySelector('.cm-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}
const usedTutor = () => page.evaluate(() => window.CodeForge.state().lessons['py-01-01']?.usedTutor === true);

await page.goto(BASE + '#/lesson/py-01-01');
await page.waitForSelector('.cm-content', { timeout: 30000 });
await page.click('button:has-text("Tutor")');
check('before any submission the tutor asks you to submit first', /Submit first/.test(await page.textContent('.ws-pane:not(.hidden)')));

await page.click('.action-bar button:has-text("Submit")');
await page.waitForSelector('.test-summary', { timeout: 90000 });
await page.click('button:has-text("Ask the AI tutor (costs 5 XP)")');
await page.waitForSelector('button:has-text("Unlock for 5 XP")');
check('unlock card states the half-XP cost', /halves its XP/.test(await page.textContent('.ws-pane:not(.hidden)')));
await page.click('button:has-text("Unlock for 5 XP")');
await page.click('.modal button:has-text("Unlock (")');
await page.waitForSelector('.ws-pane:not(.hidden) textarea');
await page.waitForFunction(() => !document.querySelector('.ws-pane:not(.hidden) textarea').disabled, null, { timeout: 15000 });
check('XP is charged once the model has loaded', await usedTutor());
check('the automatic choice picks a model for this device', /Qwen2\.5-Coder-(3|1\.5)B-Instruct-q4f16_1-MLC/.test(await page.evaluate(() => self.__tutorModel)), await page.evaluate(() => self.__tutorModel));

await page.click('button.chip:has-text("Why isn\'t my code correct?")');
await page.waitForFunction(() => self.__tutorCalls >= 2 && !document.querySelector('.ws-pane:not(.hidden) textarea').disabled, null, { timeout: 20000 });
const answer = await page.evaluate(() => [...document.querySelectorAll('.ws-pane:not(.hidden) .tutor-msg.assistant .md')].pop().innerText);
check('a code-only reply is retried and replaced by a hint', /A question/.test(answer) && /Where to look/.test(answer), answer.split('\n')[0]);
check('the expected output never reaches the learner', !/Hello, CodeForge!/.test(await page.textContent('.ws-pane:not(.hidden)')));

await setEditor('print("Hello, CodeForge!")\n');
await page.click('.action-bar button:has-text("Submit")');
await page.waitForSelector('.celebrate', { timeout: 90000 });
check('passing after using the tutor awards half XP', /AI tutor used: half XP/.test(await page.textContent('.celebrate')));

// A device where the model can't load is never charged.
const ctx2 = await browser.newContext();
await ctx2.addInitScript(() => {
  const adapter = { features: new Set(), limits: { maxBufferSize: 2 * 1024 ** 3 } };
  Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter }, configurable: true });
});
await ctx2.route('**/vendor/webllm.js', (route) => route.fulfill({ contentType: 'text/javascript', body:
  'export async function CreateWebWorkerMLCEngine(w) { w.terminate(); throw new Error("Out of memory"); } export class WebWorkerMLCEngineHandler {}' }));
const p2 = await ctx2.newPage();
await p2.goto(BASE);
for (let i = 0; i < 120; i++) { try { if (await p2.evaluate(() => self.crossOriginIsolated)) break; } catch { /* reloading */ } await p2.waitForTimeout(250); }
await p2.goto(BASE + '#/lesson/py-01-01');
await p2.waitForSelector('.cm-content', { timeout: 30000 });
await p2.click('.action-bar button:has-text("Submit")');
await p2.waitForSelector('.test-summary', { timeout: 90000 });
await p2.click('button:has-text("Ask the AI tutor")');
await p2.click('button:has-text("Unlock for 5 XP")');
await p2.click('.modal button:has-text("Unlock (")');
await p2.waitForSelector('.ws-pane:not(.hidden) .notice.warn', { timeout: 15000 });
const charged2 = await p2.evaluate(() => window.CodeForge.state().lessons['py-01-01']?.usedTutor === true);
check('if the model can\'t load, the learner sees why and is not charged', /couldn't load/.test(await p2.textContent('.ws-pane:not(.hidden)')) && !charged2);

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(failed ? `\n${failed} check(s) failed` : '\nAll tutor UI checks passed');
process.exit(failed ? 1 : 0);
