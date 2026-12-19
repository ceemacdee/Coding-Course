// Generates site/precache-manifest.json and site/runtime-files.json, and stamps the service worker
// with a build id so returning visitors receive updates.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const site = path.join(root, 'site');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(path.relative(site, p).split(path.sep).join('/'));
  }
  return out;
}
const all = walk(site);
// The AI tutor library (vendor/webllm.js, ~6 MB) is cached on first use instead of being precached for everyone.
const shell = all.filter((f) => !f.startsWith('runtime/') && f !== 'vendor/webllm.js' && !/(^|\/)(sw\.js|precache-manifest\.json|runtime-files\.json)$/.test(f) && !f.endsWith('.map'));
shell.unshift('./');
fs.writeFileSync(path.join(site, 'precache-manifest.json'), JSON.stringify(shell));
const runtime = all.filter((f) => f.startsWith('runtime/') && !f.endsWith('.map') && !f.endsWith('.br') && !f.endsWith('.gz'));
fs.writeFileSync(path.join(site, 'runtime-files.json'), JSON.stringify(runtime));
// CI passes BUILD_ID (the commit SHA); local builds leave the placeholder untouched.
const id = process.env.BUILD_ID;
if (id) {
  const swPath = path.join(site, 'sw.js');
  fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace(/const VERSION = '[^']*';/, `const VERSION = '${id}';`));
}
console.log(`precache: ${shell.length} files, runtime: ${runtime.length} files, build ${id || '(local)'}`);
