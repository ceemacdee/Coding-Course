import { workerData, parentPort } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const require = createRequire(import.meta.url);
const { loadPyodide } = await import(require.resolve('pyodide/pyodide.mjs'));
const py = await loadPyodide();
py.FS.mkdirTree('/codeforge');
for (const f of ['cf_runtime.py', 'cf.py', 'pygame.py']) {
  py.FS.writeFile('/codeforge/' + f, fs.readFileSync(path.join(root, 'site/js/runtime/python', f), 'utf8'));
}
let out = '';
py.registerJsModule('cf_host', { write: (t) => { out += t; }, read_line: () => null });
py.runPython("import sys; sys.path.insert(0,'/codeforge'); import cf_runtime, cf_host; cf_runtime.set_host(cf_host)");
const rt = py.pyimport('cf_runtime');
for (const job of workerData.jobs) {
  parentPort.postMessage({ type: 'start', id: job.id });
  out = '';
  let json;
  if (job.mode === 'snippet') json = rt.run_snippet(job.code);
  else json = rt.run_tests(JSON.stringify(job));
  parentPort.postMessage({ type: 'result', id: job.id, result: JSON.parse(json) });
}
parentPort.postMessage({ type: 'done' });
