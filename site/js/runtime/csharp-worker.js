// CodeForge C# worker: hosts the .NET WebAssembly runtime + Roslyn compiler.
// Runs in a dedicated Web Worker so learner programs can never freeze the page.
import { createStdin } from './stdin.js';

let exportsApi = null;
let stdin = null;

function post(msg) { self.postMessage(msg); }

async function boot(baseUrl) {
  post({ type: 'status', text: 'Downloading the .NET runtime…' });
  // dotnet.js treats a worker that already has onmessage as a pthread worker; mark this one as a
  // standalone ("sidecar") runtime host instead.
  globalThis.dotnetSidecar = true;
  const { dotnet } = await import(baseUrl + '_framework/dotnet.js');
  let crashed = false;
  const crash = (why) => {
    if (crashed) return;
    crashed = true;
    post({ type: 'crashed', message: why });
  };
  const runtime = await dotnet
    .withModuleConfig({
      // Mono reports fatal errors (e.g. stack overflow from runaway recursion) through printErr and then aborts.
      printErr: (text) => {
        if (/StackOverflow/.test(text)) crash('Stack overflow: a method kept calling itself (infinite recursion?) until it ran out of stack space.');
        else if (/FATAL|Unhandled Exception/.test(text) && !/StackOverflow/.test(text)) { /* followed by details */ }
      },
      print: () => {},
      onAbort: (what) => crash('The .NET runtime stopped unexpectedly: ' + String(what || 'abort')),
      onExit: (code) => crash(code === 0 ? 'Your program called Environment.Exit(0).' : `The program exited with code ${code}.`),
    })
    .create();
  runtime.setModuleImports('cf-host', {
    write: (text, isError) => post({ type: isError ? 'stderr' : 'stdout', text }),
    readLine: () => stdin.readLine(),
  });
  const config = runtime.getConfig();
  exportsApi = (await runtime.getAssemblyExports(config.mainAssemblyName)).CodeForge.Runner.Exports;
  post({ type: 'status', text: 'Warming up the C# compiler…' });
  const warm = JSON.parse(await exportsApi.Warmup());
  post({ type: 'ready', warmupMs: warm.ms });
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') {
      stdin = createStdin(msg.inputBuffer, post);
      await boot(msg.baseUrl);
    } else if (msg.type === 'exec') {
      stdin.reset(msg.request.stdin);
      const json = await exportsApi.Execute(JSON.stringify({ ...msg.request, stdin: msg.request.mode === 'run' && stdin.interactive ? null : (msg.request.stdin ?? '') }));
      post({ type: 'result', id: msg.id, result: JSON.parse(json) });
    }
  } catch (err) {
    post({ type: 'fatal', id: msg.id, message: String(err && err.message || err), stack: err && err.stack });
  }
};
