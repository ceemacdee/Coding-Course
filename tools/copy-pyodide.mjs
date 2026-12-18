// Copies the self-hosted Pyodide runtime from node_modules into site/runtime/pyodide.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'node_modules', 'pyodide');
const dst = path.join(root, 'site', 'runtime', 'pyodide');
fs.mkdirSync(dst, { recursive: true });
for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
  fs.copyFileSync(path.join(src, f), path.join(dst, f));
}
console.log('Pyodide copied to', dst);
