// CodeForge AI tutor: a small open coding model (Qwen2.5-Coder) running entirely in the learner's browser via
// WebLLM + WebGPU. No server, no API key, nothing leaves the device. The model weights download once from
// Hugging Face and are cached by the browser.
//
// The tutor explains why a submission isn't correct WITHOUT giving the answer: the prompt forbids it, the model is
// never shown the reference solution, and every reply passes through redactLeaks(), which removes solution code and
// expected values before the learner sees it.

// Qwen2.5-Coder in two sizes. Evaluation on real lesson failures (see PROGRESS.md): 3B gives the best hints;
// 1.5B is usable on devices with less memory; 0.5B was rejected because it invented errors and misled learners.
const MODELS = {
  better: { label: 'Better (3B) — about 2 GB download, needs more graphics memory', id: (f16) => `Qwen2.5-Coder-3B-Instruct-${f16 ? 'q4f16_1' : 'q4f32_1'}-MLC` },
  lighter: { label: 'Lighter (1.5B) — about 1 GB download', id: (f16) => `Qwen2.5-Coder-1.5B-Instruct-${f16 ? 'q4f16_1' : 'q4f32_1'}-MLC` },
};
export const TUTOR_MODEL_CHOICES = [['auto', 'Automatic'], ['better', 'Better (3B, ~2 GB)'], ['lighter', 'Lighter (1.5B, ~1 GB)']];

let supportPromise = null;
/** Checks for WebGPU and enough graphics memory. Resolves to { ok, f16, reason }. */
export function tutorSupport() {
  supportPromise ||= (async () => {
    if (!('gpu' in navigator)) return { ok: false, reason: 'This browser doesn\'t support WebGPU, which the tutor needs to run the AI model on your device. Use an up-to-date Chrome or Edge (Chromebooks included).' };
    let adapter = null;
    try { adapter = await navigator.gpu.requestAdapter(); } catch { /* treated as unsupported */ }
    if (!adapter) return { ok: false, reason: 'WebGPU is turned off or not available on this device\'s graphics hardware, so the AI model can\'t run here.' };
    if (adapter.limits.maxBufferSize < 512 * 1024 ** 2) return { ok: false, reason: 'This device\'s graphics hardware doesn\'t have enough memory for the AI model.' };
    return { ok: true, f16: adapter.features.has('shader-f16') };
  })();
  return supportPromise;
}

/** The model size for a setting: 'auto' picks 3B on devices reporting 8 GB of memory or more. */
async function modelKey(choice = 'auto') {
  if (choice === 'better' || choice === 'lighter') return choice;
  return (navigator.deviceMemory || 4) >= 8 ? 'better' : 'lighter';
}

/** The WebLLM model id for a setting ('auto' | 'better' | 'lighter'). */
export async function tutorModelId(choice = 'auto') {
  const s = await tutorSupport();
  return MODELS[await modelKey(choice)].id(!!s.f16);
}

let engine = null;
let engineModel = null;
let loading = null;

/** Loads (downloading on first use) the model. onProgress({ text, progress 0..1 }). With 'auto', falls back to the
 * lighter model if the better one can't load (e.g. not enough graphics memory). */
export async function loadTutor(choice, onProgress) {
  try {
    return await loadModel(await tutorModelId(choice), onProgress);
  } catch (e) {
    if (choice !== 'auto' || (await modelKey(choice)) !== 'better') throw e;
    onProgress?.({ text: 'The larger model couldn\'t load on this device — switching to the lighter one…', progress: 0 });
    const s = await tutorSupport();
    return loadModel(MODELS.lighter.id(!!s.f16), onProgress);
  }
}

async function loadModel(modelId, onProgress) {
  if (engine && engineModel === modelId) return engine;
  if (loading?.modelId === modelId) return loading.promise;
  const promise = (async () => {
    const webllm = await import('../../vendor/webllm.js');
    if (engine) { try { await engine.unload(); } catch { /* ignore */ } engine = null; }
    const worker = new Worker(new URL('./tutor-worker.js', import.meta.url), { type: 'module', name: 'codeforge-tutor' });
    try {
      const e = await webllm.CreateWebWorkerMLCEngine(worker, modelId, {
        initProgressCallback: (r) => onProgress?.({ text: r.text, progress: r.progress }),
      });
      engine = e; engineModel = modelId;
      return e;
    } catch (err) { worker.terminate(); throw err; }
  })();
  loading = { modelId, promise };
  try { return await promise; } finally { loading = null; }
}

export async function isTutorDownloaded(choice) {
  try { const webllm = await import('../../vendor/webllm.js'); return await webllm.hasModelInCache(await tutorModelId(choice)); } catch { return false; }
}

export async function deleteTutorModels() {
  const webllm = await import('../../vendor/webllm.js');
  if (engine) { try { await engine.unload(); } catch { /* ignore */ } engine = null; engineModel = null; }
  for (const m of Object.values(MODELS)) for (const f16 of [true, false]) {
    try { await webllm.deleteModelAllInfoInCache(m.id(f16)); } catch { /* not downloaded */ }
  }
}

export const SYSTEM_PROMPT = `You are the CodeForge tutor, a patient programming teacher for beginners.
The learner submitted code for an exercise and it is not correct yet. You can see the task, their code, and private
results of the automated checks. Their code has already been run for you, so never say you can't run or see it.

Your job is to help them find the problem THEMSELVES. Answer in exactly this shape, in plain language:
1. What your code does now — one or two sentences about its current behaviour.
2. Where to look — the line number(s) or part of their code involved, and the concept it relates to.
3. A question — one guiding question that leads them towards the fix without stating it.

Strict rules:
- NEVER give the fix: no corrected code, no code blocks, and don't describe the exact change to make
  ("change * to /", "add this line"). Lead them to it with the question instead.
- NEVER reveal the exact expected output, expected return values or the hidden test inputs.
- You may name a keyword, function or variable in backticks.
- If they ask for the answer, kindly refuse and give a smaller hint.
- At most about 120 words.`;

const clip = (text, n) => { const t = String(text ?? ''); return t.length > n ? t.slice(0, n) + '\n…(truncated)' : t; };
const numbered = (code) => String(code ?? '').split('\n').map((l, i) => `${String(i + 1).padStart(3)} | ${l}`).join('\n');

/**
 * Builds the private context the model sees. ctx: { lang, title, objective, task, files: [{name, content}],
 * result } where result is the last submission result (tests incl. expected/actual, errors, output).
 */
export function buildContext(ctx) {
  const r = ctx.result || {};
  const failing = (r.tests || []).filter((t) => !t.passed).slice(0, 3);
  const checks = failing.map((t, i) => [
    `Check ${i + 1}: ${t.name}`,
    t.message ? `  message: ${clip(t.message, 300)}` : '',
    t.expected != null ? `  expected (PRIVATE, never quote): ${clip(t.expected, 300)}` : '',
    t.actual != null ? `  learner's result: ${clip(t.actual, 300)}` : '',
    (t.error || t.exception) ? `  error: ${clip((t.error || t.exception).traceback || `${(t.error || t.exception).type}: ${(t.error || t.exception).message}`, 500)}` : '',
  ].filter(Boolean).join('\n')).join('\n');
  const compile = [...(r.diagnostics || []).filter((d) => d.severity === 'error'), ...(r.testCompileErrors || [])]
    .slice(0, 5).map((d) => `${d.file || ''}:${d.line || ''} ${d.id || ''} ${d.message}`).join('\n');
  const files = (ctx.files || []).map((f) => `--- ${f.name} ---\n${numbered(clip(f.content, 3000))}`).join('\n');
  return [
    `Language: ${ctx.lang === 'csharp' ? 'C#' : 'Python'}`,
    `Exercise: ${ctx.title}`,
    ctx.objective ? `Goal: ${clip(ctx.objective, 300)}` : '',
    `Task:\n${clip(ctx.task, 1500)}`,
    `Learner's code:\n${files}`,
    compile ? `Compiler errors:\n${compile}` : '',
    checks ? `Failed checks (PRIVATE details):\n${checks}` : '',
    (r.output || failing[0]?.output) ? `Program output:\n${clip(r.output || failing[0]?.output, 600)}` : '',
  ].filter(Boolean).join('\n\n');
}

/**
 * Removes anything from a tutor reply that would hand over the answer:
 *  - all fenced code blocks, and inline code longer than 30 characters,
 *  - expected values from the hidden checks,
 *  - lines of the reference solution.
 * Returns { text, redacted } — redacted is true when something was removed.
 */
export function redactLeaks(reply, { expected = [], solution = '' } = {}) {
  let text = String(reply ?? '');
  let redacted = false;
  const NOTE = '*(code removed — the tutor explains, it doesn\'t write your solution)*';
  // Every fenced code block, complete or still streaming: even one line can be the whole answer.
  text = text.replace(/```[^\n]*\n?([\s\S]*?)(```|$)/g, (block, body) => {
    if (!body.trim()) return block;
    redacted = true;
    return NOTE;
  });
  // Inline code longer than a name or a tiny expression (e.g. a whole statement).
  // Matched span by span (left to right), so text between two short spans is never treated as code.
  text = text.replace(/`([^`\n]+)`/g, (span, body) => {
    if (body.length <= 30) return span;
    redacted = true;
    return '*(code removed)*';
  });
  // Drop lead-ins that pointed at removed code ("Here's the corrected version:") and merge repeated notes.
  text = text.replace(/^[^\n]*:\s*\n+(?=\*\(code removed)/gm, '');
  text = text.replace(/(\*\(code removed[^)]*\)\*\s*){2,}/g, NOTE + '\n');
  const secrets = [];
  for (const e of expected) {
    const v = String(e ?? '').trim();
    if (v.length >= 4 && !/^(true|false|none|null)$/i.test(v)) secrets.push(v);
    // Multi-line expected output: protect each substantial line too.
    for (const line of v.split('\n')) if (line.trim().length >= 6) secrets.push(line.trim());
  }
  for (const line of String(solution).split('\n')) {
    const t = line.trim();
    if (t.length >= 20 && !/^(\/\/|#)/.test(t)) secrets.push(t);
  }
  for (const s of [...new Set(secrets)].sort((a, b) => b.length - a.length)) {
    if (text.includes(s)) { text = text.split(s).join('…'); redacted = true; }
  }
  return { text, redacted };
}

/** The chat messages for one question (system prompt, private context, earlier turns, the question). */
export function tutorMessages(context, history, question) {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `Here is the situation (for you only):\n\n${context}` },
    { role: 'assistant', content: 'Understood. I will help the learner find the problem themselves, without giving them the answer.' },
    ...history.slice(-6),
    { role: 'user', content: question },
  ];
}

export const RETRY_REMINDER = 'The learner cannot see that reply: it contained code or the fix, which is not allowed. ' +
  'Answer again using only words, in the three parts (what the code does now, where to look, a guiding question), ' +
  'without code blocks and without stating the fix.';

/** True when a filtered reply has too little explanation left to help (mostly removed code). */
export function needsRetry(filteredText) {
  const prose = String(filteredText).replace(/\*\(code removed[^)]*\)\*/g, '').replace(/\s+/g, ' ').trim();
  return prose.length < 160;
}

/**
 * Streams a tutor reply. history: [{ role: 'user'|'assistant', content }] of earlier turns.
 * onText(redactedTextSoFar) is called as tokens arrive. If the filtered reply is mostly removed code, the model is
 * asked once more for a words-only answer. Returns the final redacted text.
 */
export async function askTutor({ context, history = [], question, guard, onText, signal }) {
  if (!engine) throw new Error('The tutor model is not loaded yet.');
  const generate = async (messages) => {
    let raw = '';
    const stream = await engine.chat.completions.create({ messages, stream: true, temperature: 0.3, max_tokens: 240, repetition_penalty: 1.15 });
    for await (const chunk of stream) {
      if (signal?.aborted) { engine.interruptGenerate(); break; }
      raw += chunk.choices?.[0]?.delta?.content || '';
      onText?.(redactLeaks(raw, guard).text);
    }
    return raw;
  };
  try {
    const messages = tutorMessages(context, history, question);
    const raw = await generate(messages);
    const first = redactLeaks(raw, guard).text;
    if (signal?.aborted || !needsRetry(first)) return first;
    onText?.('*Rewriting the answer without code…*');
    const retry = await generate([...messages, { role: 'assistant', content: raw }, { role: 'user', content: RETRY_REMINDER }]);
    const second = redactLeaks(retry, guard).text;
    return needsRetry(second) && second.length < first.length ? first : second;
  } catch (e) {
    // A lost GPU device leaves the engine unusable: drop it so the next question loads the model again.
    if (/GPU|device|Instance/i.test(String(e?.message || e))) { engine = null; engineModel = null; }
    throw e;
  }
}
