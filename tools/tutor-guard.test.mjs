// Unit tests for the AI tutor's answer-leak guard and prompt context (pure functions, no model needed).
// Run: node tools/tutor-guard.test.mjs
import assert from 'node:assert/strict';
import { redactLeaks, buildContext, SYSTEM_PROMPT, needsRetry } from '../site/js/assistant/tutor.js';

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };

test('removes multi-line code blocks (solutions)', () => {
  const r = redactLeaks('Try this:\n```python\ndef add(a, b):\n    total = a + b\n    return total\n```\nGood luck!');
  assert.equal(r.redacted, true);
  assert.ok(!r.text.includes('return total'));
  assert.ok(r.text.includes("doesn't write your solution"));
  assert.ok(r.text.includes('Good luck!'));
});

test('removes even a one-line code block (it can be the whole answer)', () => {
  const r = redactLeaks('Add this line:\n```python\nlines.append(f"{name}: {devices[name]} W")\n```');
  assert.equal(r.redacted, true);
  assert.ok(!r.text.includes('lines.append'));
});

test('removes long inline code but keeps short names', () => {
  const r = redactLeaks('Use `range(5)` with `total = sum(x * x for x in values if x > 0)` here.');
  assert.equal(r.redacted, true);
  assert.ok(r.text.includes('`range(5)`'));
  assert.ok(!r.text.includes('sum(x * x'));
});

test('text between two short inline code spans is left alone', () => {
  const r = redactLeaks('Compare `for` with a loop that never ends, like a `while` loop.');
  assert.equal(r.redacted, false);
  assert.ok(r.text.includes('Compare `for` with a loop that never ends, like a `while` loop.'));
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
  assert.match(SYSTEM_PROMPT, /NEVER give the fix/);
  assert.match(SYSTEM_PROMPT, /NEVER reveal the exact expected output/);
  assert.match(SYSTEM_PROMPT, /no code blocks/);
});

test('lead-ins that pointed at removed code are dropped', () => {
  const r = redactLeaks("Your loop is empty.\n\nHere's the corrected version of your code:\n\n```python\nfor x in xs:\n    print(x)\n```\nThat fixes it.");
  assert.ok(!/corrected version/.test(r.text));
  assert.ok(r.text.includes('Your loop is empty.'));
});

test('a reply that is mostly removed code is retried; a real explanation is not', () => {
  const mostlyCode = redactLeaks('```python\nprint(1)\nprint(2)\n```\nThis code correctly calculates the values.').text;
  assert.equal(needsRetry(mostlyCode), true);
  const explained = 'Your loop on line 3 runs, but nothing inside it prints. Look at the body of the `for` loop: what should happen on each pass? Which value changes each time round, and how could you show it?';
  assert.equal(needsRetry(explained), false);
});

test('repeated removal notes are merged into one', () => {
  const r = redactLeaks('A\n```py\nx = 1\n```\n```py\ny = 2\n```');
  assert.equal((r.text.match(/code removed/g) || []).length, 1);
});

console.log(`\n${n} tutor tests passed`);
