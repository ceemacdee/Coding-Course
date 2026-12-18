// Shared console-input bridge for runtime workers.
// When the page is cross-origin isolated we can block the worker with Atomics.wait until the learner
// types a line. Otherwise input comes from the pre-filled "Program input" box.
export function createStdin(inputBuffer, post) {
  const interactive = !!inputBuffer;
  const ctrl = interactive ? new Int32Array(inputBuffer, 0, 2) : null; // [state, length]
  const data = interactive ? new Uint8Array(inputBuffer, 8) : null;
  const decoder = new TextDecoder();
  let queue = [];
  let usedQueue = false;
  return {
    interactive,
    reset(prefilled) {
      queue = prefilled != null && prefilled !== '' ? String(prefilled).replace(/\r\n/g, '\n').split('\n') : [];
      if (queue.length && queue[queue.length - 1] === '') queue.pop();
      usedQueue = queue.length > 0;
    },
    readLine() {
      if (queue.length) {
        const line = queue.shift();
        post({ type: 'echo-input', text: line });
        return line;
      }
      if (!interactive) {
        if (!usedQueue) post({ type: 'stderr', text: '\n[CodeForge] The program asked for input but none was provided. Type lines into the "Program input" box before running.\n' });
        usedQueue = true;
        return null;
      }
      Atomics.store(ctrl, 0, 0);
      post({ type: 'input-request' });
      Atomics.wait(ctrl, 0, 0);
      const len = Atomics.load(ctrl, 1);
      Atomics.store(ctrl, 0, 0);
      if (len < 0) return null; // end of input (Ctrl+D or Stop)
      return decoder.decode(data.slice(0, len));
    },
  };
}
