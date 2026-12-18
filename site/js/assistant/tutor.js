// CodeForge AI tutor: a small open coding model (Qwen2.5-Coder) running entirely in the learner's browser via
// WebLLM + WebGPU. No server, no API key, nothing leaves the device. The model weights download once from
// Hugging Face and are cached by the browser.
//
// The tutor explains why a submission isn't correct WITHOUT giving the answer: the prompt forbids it, the model is
// never shown the reference solution, and every reply passes through redactLeaks(), which removes solution code and
// expected values before the learner sees it.

const MODELS = {
  small: { label: 'Small (0.5B) — faster, about 0.4 GB download', id: (f16) => `Qwen2.5-Coder-0.5B-Instruct-${f16 ? 'q4f16_1' : 'q4f32_1'}-MLC` },
  standard: { label: 'Standard (1.5B) — better answers, about 1 GB download', id: (f16) => `Qwen2.5-Coder-1.5B-Instruct-${f16 ? 'q4f16_1' : 'q4f32_1'}-MLC` },
};
export const TUTOR_MODEL_CHOICES = [['auto', 'Automatic (based on this device)'], ['small', MODELS.small.label], ['standard', MODELS.standard.label]];

let supportPromise = null;
/** Checks for WebGPU. Resolves to { ok, f16, reason, recommended }. */
export function tutorSupport() {
  supportPromise ||= (async () => {
    if (!('gpu' in navigator)) return { ok: false, reason: 'This browser doesn\'t support WebGPU, which the tutor needs to run the AI model on your device. Use an up-to-date Chrome or Edge (Chromebooks included).' };
    let adapter = null;
    try { adapter = await navigator.gpu.requestAdapter(); } catch { /* treated as unsupported */ }
    if (!adapter) return { ok: false, reason: 'WebGPU is turned off or not available on this device\'s graphics hardware, so the AI model can\'t run here.' };
    const f16 = adapter.features.has('shader-f16');
    const big = (navigator.deviceMemory || 4) >= 8 && adapter.limits.maxBufferSize >= 1024 ** 3;
    return { ok: true, f16, recommended: big ? 'standard' : 'small' };
  })();
  return supportPromise;
}

/** The WebLLM model id for a setting ('auto' | 'small' | 'standard'). */
export async function tutorModelId(choice = 'auto') {
  const s = await tutorSupport();
  const key = choice === 'auto' ? (s.recommended || 'small') : choice;
  return (MODELS[key] || MODELS.small).id(!!s.f16);
}

let engine = null;
let engineModel = null;
let loading = null;

/** Loads (downloading on first use) the model. onProgress({ text, progress 0..1 }). */
export async function loadTutor(choice, onProgress) {
  const modelId = await tutorModelId(choice);
  if (engine && engineModel === modelId) return engine;
  if (loading?.modelId === modelId) return loading.promise;
  const promise = (async () => {
    const webllm = await import('../../vendor/webllm.js');
    if (engine) { try { await engine.unload(); } catch { /* ignore */ } engine = null; }
    const worker = new Worker(new URL('./tutor-worker.js', import.meta.url), { type: 'module', name: 'codeforge-tutor' });
    const e = await webllm.CreateWebWorkerMLCEngine(worker, modelId, {
      initProgressCallback: (r) => onProgress?.({ text: r.text, progress: r.progress }),
    });
    engine = e; engineModel = modelId;
    return e;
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
  const s = await tutorSupport();
  for (const m of Object.values(MODELS)) for (const f16 of [true, false]) {
    try { await webllm.deleteModelAllInfoInCache(m.id(f16)); } catch { /* not downloaded */ }
  }
  return s;
}

export const SYSTEM_PROMPT = `You are the CodeForge tutor, a patient programming teacher for beginners.
The learner submitted code for an exercise and it is not correct yet. You can see the task, their code, and private
details of the automated checks. Help them understand WHY their code isn't correct and how to think about fixing it.

Strict rules:
- NEVER write the corrected code, a full solution, or code that completes the task. Do not rewrite their lines.
- NEVER reveal the exact expected output, expected return values or the hidden test inputs. Describe the difference
  in general terms instead ("the spacing differs", "the result is too large by one").
- You MAY explain the concept involved, point to the line or part of their code that needs attention, describe what
  their code currently does, ask a guiding question, or show a tiny example of a language feature that is unrelated
  to the task (at most 2 lines).
- If they ask you for the answer, kindly refuse and give a hint instead.
- Be encouraging and brief: at most about 150 words. Use simple language.`;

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
 *  - code blocks longer than two lines (the tutor may show tiny examples, not solutions),
 *  - expected values from the hidden checks,
 *  - lines of the reference solution.
 * Returns { text, redacted } — redacted is true when something was removed.
 */
export function redactLeaks(reply, { expected = [], solution = '' } = {}) {
  let text = String(reply ?? '');
  let redacted = false;
  const NOTE = '*(code removed — the tutor explains, it doesn\'t write your solution)*';
  // Complete and still-open (streaming) fenced code blocks.
  text = text.replace(/```[^\n]*\n([\s\S]*?)(```|$)/g, (block, body) => {
    if (body.split('\n').filter((l) => l.trim()).length <= 2) return block;
    redacted = true;
    return NOTE;
  });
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

/**
 * Streams a tutor reply. history: [{ role: 'user'|'assistant', content }] of earlier turns.
 * onText(redactedTextSoFar) is called as tokens arrive. Returns the final redacted text.
 */
export async function askTutor({ context, history = [], question, guard, onText, signal }) {
  if (!engine) throw new Error('The tutor model is not loaded yet.');
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `Here is the situation (for you only):\n\n${context}` },
    { role: 'assistant', content: 'Understood. I will help the learner understand the problem without giving them the answer.' },
    ...history.slice(-6),
    { role: 'user', content: question },
  ];
  let raw = '';
  try {
    const stream = await engine.chat.completions.create({ messages, stream: true, temperature: 0.3, max_tokens: 320 });
    for await (const chunk of stream) {
      if (signal?.aborted) { engine.interruptGenerate(); break; }
      raw += chunk.choices?.[0]?.delta?.content || '';
      onText?.(redactLeaks(raw, guard).text);
    }
  } catch (e) {
    // A lost GPU device leaves the engine unusable: drop it so the next question loads the model again.
    if (/GPU|device|Instance/i.test(String(e?.message || e))) { engine = null; engineModel = null; }
    throw e;
  }
  return redactLeaks(raw, guard).text;
}
