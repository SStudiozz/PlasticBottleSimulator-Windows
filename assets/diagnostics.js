(() => {
  'use strict';
  const state = { stage: 'Application startup', entries: [], failed: false, started: Date.now() };
  const api = () => window.pbsDiagnostics;
  const stringify = (value) => {
    if (value instanceof Error) return value.stack || `${value.name}: ${value.message}`;
    if (typeof value === 'string') return value;
    try { return JSON.stringify(value, null, 2); } catch (_) { return String(value); }
  };
  const errorData = (error) => ({
    errorType: error && error.name ? error.name : 'Error',
    message: error && error.message ? error.message : stringify(error),
    stack: error && error.stack ? error.stack : '',
    timestamp: new Date().toISOString(),
    stage: state.stage,
    cause: 'Cause unknown',
    recoveryAttempted: false,
    recoveryResult: 'Not attempted',
    canContinue: false,
    browser: { userAgent: navigator.userAgent, url: location.href },
    webgl: getWebGLInfo()
  });
  function getWebGLInfo() {
    const canvas = document.getElementById('c') || document.createElement('canvas');
    const result = { contextCreated: false };
    for (const name of ['webgl2', 'webgl', 'experimental-webgl']) {
      try {
        const gl = canvas.getContext(name);
        if (gl) {
          result.contextCreated = true;
          result.context = name;
          result.vendor = gl.getParameter(gl.VENDOR);
          result.renderer = gl.getParameter(gl.RENDERER);
          result.version = gl.getParameter(gl.VERSION);
          result.shadingLanguageVersion = gl.getParameter(gl.SHADING_LANGUAGE_VERSION);
          break;
        }
      } catch (error) { result.lastError = stringify(error); }
    }
    return result;
  }
  function stage(name) {
    state.stage = String(name);
    state.entries.push({ timestamp: new Date().toISOString(), stage: state.stage });
    if (state.entries.length > 100) state.entries.shift();
    if (api()) api().markStage(state.stage).catch(() => {});
  }
  function report(failure) {
    const payload = { ...failure, lastSuccessfulStage: state.stage, stages: state.entries, browserConsole: state.console || [] };
    if (payload.webgl && typeof payload.webgl.contextCreated === 'boolean' && api()) {
      api().markStage('WebGL context creation').catch(() => {});
    }
    if (api()) api().reportFailure(payload).catch(() => showOverlay(payload));
    showOverlay(payload);
  }
  function fatal(stageName, error) {
    if (state.failed) return;
    state.failed = true;
    stage(stageName);
    const payload = errorData(error);
    payload.stage = stageName;
    report(payload);
  }
  function showOverlay(payload) {
    let overlay = document.getElementById('pbs-diagnostic-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'pbs-diagnostic-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;overflow:auto;background:#101217;color:#f4f6fb;font:15px system-ui,sans-serif;padding:24px;';
      document.documentElement.appendChild(overlay);
    }
    const reportText = JSON.stringify(payload, null, 2);
    overlay.innerHTML = '<div style="max-width:1000px;margin:auto"><h1 style="color:#ff7676;font-size:24px">SIMULATOR FAILED TO START</h1><p>The simulator was stopped instead of leaving a black screen.</p><p><strong>Failure stage:</strong> <span id="pbs-stage"></span></p><div style="display:flex;gap:10px;flex-wrap:wrap;margin:18px 0"><button id="pbs-copy">Copy Error Report</button><button id="pbs-open">Open Downloads Folder</button><button id="pbs-retry">Try Again</button><button id="pbs-close">Close Simulator</button></div><p id="pbs-status"></p><pre id="pbs-report" style="white-space:pre-wrap;overflow:auto;background:#080a0e;border:1px solid #323846;border-radius:8px;padding:14px;max-height:60vh"></pre></div>';
    overlay.querySelector('#pbs-stage').textContent = payload.stage || 'Unknown';
    overlay.querySelector('#pbs-report').textContent = reportText;
    const status = (value) => { overlay.querySelector('#pbs-status').textContent = value; };
    overlay.querySelector('#pbs-copy').onclick = () => api() && api().copyReport(reportText).then(() => status('Error report copied.')).catch((e) => status(`Copy failed: ${e.message}`));
    overlay.querySelector('#pbs-open').onclick = () => api() && api().openDownloads().then(() => status('Downloads folder opened.')).catch((e) => status(`Open failed: ${e.message}`));
    overlay.querySelector('#pbs-retry').onclick = () => api() && api().retry();
    overlay.querySelector('#pbs-close').onclick = () => api() && api().close();
  }
  function captureConsole() {
    state.console = [];
    for (const method of ['error', 'warn']) {
      const original = console[method];
      console[method] = (...args) => {
        state.console.push({ level: method, message: args.map(stringify).join(' ') });
        if (state.console.length > 100) state.console.shift();
        if (method === 'error' && /shader|webgl|context|renderer|texture|framebuffer/i.test(state.console[state.console.length - 1].message)) {
          state.lastGraphicsMessage = state.console[state.console.length - 1].message;
        }
        if (method === 'error' && /shader.*(compile|link)|program.*(failed|not valid)|GLSL/i.test(state.console[state.console.length - 1].message)) {
          fatal('Shader compilation', new Error(state.console[state.console.length - 1].message));
        }
        original.apply(console, args);
      };
    }
  }
  captureConsole();
  window.pbsDiagnosticsRuntime = { stage, fatal, webglInfo: getWebGLInfo };
  window.addEventListener('error', (event) => {
    if (event.target && event.target !== window) fatal('Asset/resource loading', event.error || new Error(`Failed resource: ${event.target.src || event.target.href || 'unknown'}`));
    else fatal(state.stage, event.error || new Error(event.message));
  }, true);
  window.addEventListener('unhandledrejection', (event) => fatal('JavaScript initialization/runtime', event.reason instanceof Error ? event.reason : new Error(stringify(event.reason))));
  function watchCanvas() {
    const canvas = document.getElementById('c');
    if (!canvas) { setTimeout(watchCanvas, 50); return; }
    canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); fatal('WebGL context loss', new Error('WebGL context was lost.')); });
    canvas.addEventListener('webglcontextrestored', () => { stage('WebGL context restored'); });
  }
  if (api()) api().onMainDiagnostic((message) => fatal(message.stage || 'Electron main process', new Error(message.message || 'Main-process diagnostic failure')));
  window.addEventListener('DOMContentLoaded', watchCanvas);
  stage('HTML loading');
})();
