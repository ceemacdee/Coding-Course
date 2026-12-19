// Bundled by esbuild into site/vendor/webllm.js (see package.json "build:webllm"). Loaded only when a learner
// opens the AI tutor, so it never slows down normal page loads.
export { CreateWebWorkerMLCEngine, WebWorkerMLCEngineHandler, prebuiltAppConfig, deleteModelAllInfoInCache, hasModelInCache } from '@mlc-ai/web-llm';
