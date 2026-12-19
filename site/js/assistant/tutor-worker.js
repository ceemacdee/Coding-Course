// Runs the in-browser AI tutor model (WebLLM on WebGPU) off the main thread, so the page stays responsive
// while the model downloads and generates.
import { WebWorkerMLCEngineHandler } from '../../vendor/webllm.js';

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg) => handler.onmessage(msg);
