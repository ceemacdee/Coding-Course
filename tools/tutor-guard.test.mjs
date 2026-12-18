// Unit tests for the AI tutor's answer-leak guard and prompt context (pure functions, no model needed).
// Run: node tools/tutor-guard.test.mjs
import assert from 'node:assert/strict';
import { redactLeaks, buildContext, SYSTEM_PROMPT } from '../site/js/assistant/tutor.js';

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };

test('removes multi-line code blocks (solutions)', () => {
  const r = redactLeaks('Try this:\n```python\ndef add(a, b):\n    total = a + b\n    return total\n```\nGood luck!');
  assert.equal(r.redacted, true);
  assert.ok(!r.text.includes('return total'));
  assert.ok(r.text.includes("doesn't write your solution"));
  assert.ok(r.text.includes('Good luck!'));
});

test('keeps tiny examples of up to two lines', () => {
  const r = redactLeaks('For example:\n```python\nprint(len("hi"))\n```');
  assert.equal(r.redacted, false);
  assert.ok(r.text.includes('print(len("hi"))'));
});

test('removes an unfinished code block while streaming', () => {
  const r = redactLeaks('Here:\n```csharp\nstatic int Add(int a, int b)\n{\n    return a +');
  assert.equal(r.redacted, true);
  assert.ok(!r.text.includes('return a'));
});

test('hides expected values from hidden checks', () => {
  const r = redactLeaks('Your output should be "Hello, CodeForge!" exactly.', { expected: ['Hello, CodeForge!'] });
  assert.equal(r.redacted, true);
  assert.ok(!r.text.includes('Hello, CodeForge!'));
});

test('hides each line of multi-line expected output', () => {
  const r = redactLeaks('The second line must be "lathe: 37.5%".', { expected: ['press: 62.5%\nlathe: 37.5%'] });
  assert.ok(!r.text.includes('lathe: 37.5%'));
});

test('ignores trivial expected values like true or 3', () => {
  const r = redactLeaks('A boolean like true is returned; 3 items.', { expected: ['true', '3'] });
  assert.equal(r.redacted, false);
});

test('hides lines of the reference solution', () => {
  const solution = 'def area(width, height):\n    return width * height * 0.5\n';
  const r = redactLeaks('You could write `return width * height * 0.5` here.', { solution });
  assert.equal(r.redacted, true);
  assert.ok(!r.text.includes('width * height * 0.5'));
});

test('context includes the private check details and numbered code, but never the solution', () => {
  const ctx = buildContext({
    lang: 'python', title: 'Greeting', objective: 'Print a greeting', task: 'Print Hello, CodeForge!',
    files: [{ name: 'main.py', content: 'print("Hello")' }],
    result: { ok: false, tests: [{ name: 'prints greeting', passed: false, expected: 'Hello, CodeForge!', actual: 'Hello', output: 'Hello\n' }] },
  });
  assert.ok(ctx.includes('  1 | print("Hello")'));
  assert.ok(ctx.includes('expected (PRIVATE, never quote): Hello, CodeForge!'));
  assert.ok(ctx.includes('Program output:'));
  assert.ok(!/solution/i.test(ctx));
});

test('system prompt forbids giving the answer', () => {
  assert.match(SYSTEM_PROMPT, /NEVER write the corrected code/);
  assert.match(SYSTEM_PROMPT, /NEVER reveal the exact expected output/);
});

console.log(`\n${n} tutor tests passed`);
