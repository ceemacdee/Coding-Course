// CodeForge Python worker: hosts Pyodide (CPython compiled to WebAssembly).
import { createStdin } from './stdin.js';

let py = null;
let runtime = null; // the cf_runtime Python module
let stdin = null;
let interruptView = null;

function post(msg) { self.postMessage(msg); }

async function boot(baseUrl, interruptBuffer) {
  post({ type: 'status', text: 'Downloading the Python runtime…' });
  const { loadPyodide } = await import(baseUrl + 'pyodide.mjs');
  py = await loadPyodide({ indexURL: baseUrl, stdout: (s) => post({ type: 'stdout', text: s + '\n' }), stderr: (s) => post({ type: 'stderr', text: s + '\n' }) });
  if (interruptBuffer) { interruptView = new Uint8Array(interruptBuffer); py.setInterruptBuffer(interruptView); }
  post({ type: 'status', text: 'Preparing the CodeForge test harness…' });
  const here = new URL('./python/', import.meta.url);
  const [rt, cf, pg] = await Promise.all([
    fetch(new URL('cf_runtime.py', here)).then((r) => r.text()),
    fetch(new URL('cf.py', here)).then((r) => r.text()),
    fetch(new URL('pygame.py', here)).then((r) => r.text()),   // the simulated pygame used by the Pygame chapters
  ]);
  py.FS.mkdirTree('/codeforge');
  py.FS.writeFile('/codeforge/cf_runtime.py', rt);
  py.FS.writeFile('/codeforge/cf.py', cf);
  py.FS.writeFile('/codeforge/pygame.py', pg);
  py.registerJsModule('cf_host', {
    write: (text, isErr) => post({ type: isErr ? 'stderr' : 'stdout', text }),
    read_line: () => stdin.readLine(),
  });
  py.runPython(`
import sys
sys.path.insert(0, '/codeforge')
import cf_runtime, cf_host
cf_runtime.set_host(cf_host)
`);
  runtime = py.pyimport('cf_runtime');
  post({ type: 'ready' });
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') {
      stdin = createStdin(msg.inputBuffer, post);
      await boot(msg.baseUrl, msg.interruptBuffer);
    } else if (msg.type === 'exec') {
      const req = msg.request;
      stdin.reset(req.stdin);
      if (interruptView) interruptView[0] = 0;
      let json;
      if (req.mode === 'test') json = runtime.run_tests(JSON.stringify(req));
      else if (req.mode === 'snippet') json = runtime.run_snippet(req.code);
      else json = runtime.run_program(JSON.stringify(req));
      post({ type: 'result', id: msg.id, result: JSON.parse(json) });
    }
  } catch (err) {
    post({ type: 'fatal', id: msg.id, message: String(err && err.message || err), stack: err && err.stack });
  }
};
