const path = require('path');
const fs = require('fs');
const os = require('os');

// This runs before Electron is required. It is intentionally independent of
// the renderer, WebGL, Three.js, and app.getPath(), so failures during the
// earliest Electron/bootstrap phase still leave evidence under %TEMP%.
const bootstrapStarted = new Date().toISOString();
const bootstrapLines = [
  'Plastic Bottle Simulator bootstrap log',
  `Started: ${bootstrapStarted}`,
  `Node: ${process.version}`,
  `Platform: ${process.platform} ${process.arch}`,
  `Arguments: ${process.argv.join(' ')}`
];
function writeBootstrapLog(line) {
  bootstrapLines.push(`${new Date().toISOString()} ${line}`);
  try {
    fs.writeFileSync(path.join(os.tmpdir(), 'PlasticBottleSimulator_bootstrap.log'), `${bootstrapLines.join('\n')}\n`, 'utf8');
  } catch (_) { /* The app must continue if the diagnostic path is unavailable. */ }
}
writeBootstrapLog('main.js entered before Electron initialization');

const { app, BrowserWindow, clipboard, globalShortcut, ipcMain, screen, shell } = require('electron');
writeBootstrapLog('Electron module loaded');

const softwareMode = process.argv.includes('--pbs-software');
if (softwareMode) {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-accelerated-2d-canvas');
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.disableHardwareAcceleration();
}
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow = null;
let errorWindow = null;
let isShowingError = false;
let lastReport = '';
let startupWatchdog = null;
const diagnostic = {
  startedAt: new Date().toISOString(),
  stages: [],
  events: [],
  browserConsole: [],
  gpuProcessCrashed: false,
  rendererExit: null,
  gpuFeatureStatus: null,
  gpuInfo: null,
  webglContextCreated: null,
  lastSuccessfulStage: 'Application startup'
};

function now() { return new Date().toISOString(); }
function text(value) {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}
function record(type, details) {
  diagnostic.events.push({ timestamp: now(), type, details: text(details) });
  if (diagnostic.events.length > 200) diagnostic.events.shift();
}
function markStage(stage) {
  diagnostic.stages.push({ timestamp: now(), stage });
  diagnostic.lastSuccessfulStage = stage;
  if (diagnostic.stages.length > 100) diagnostic.stages.shift();
  record('stage', stage);
  if (stage === 'First successful rendered frame' && startupWatchdog) {
    clearTimeout(startupWatchdog);
    startupWatchdog = null;
  }
}

async function refreshGpuInfo() {
  try { diagnostic.gpuFeatureStatus = app.getGPUFeatureStatus(); } catch (error) { record('gpu-feature-status-error', error); }
  try { diagnostic.gpuInfo = await app.getGPUInfo('basic'); } catch (error) { record('gpu-info-error', error); }
}

function buildReport(failure) {
  const lines = [
    'Plastic Bottle Simulator diagnostic report',
    '==========================================',
    `Application version: ${app.getVersion()}`,
    `Electron: ${process.versions.electron || 'unknown'}`,
    `Chromium: ${process.versions.chrome || 'unknown'}`,
    `Node: ${process.versions.node || 'unknown'}`,
    `Platform: ${process.platform} ${process.arch}`,
    `OS: ${os.type()} ${os.release()} ${os.arch()}`,
    `Timestamp: ${failure.timestamp || now()}`,
    `Failure stage: ${failure.stage || 'Unknown'}`,
    `Error type: ${failure.errorType || 'Unknown'}`,
    `Error message: ${failure.message || 'Unknown error'}`,
    `Stack trace: ${failure.stack || 'Unavailable'}`,
    `Cause: ${failure.cause || 'Cause unknown'}`,
    `Recovery attempted: ${failure.recoveryAttempted ? 'yes' : 'no'}`,
    `Recovery result: ${failure.recoveryResult || 'Not attempted'}`,
    `Simulator can continue: ${failure.canContinue ? 'yes' : 'no'}`,
    `Software mode: ${softwareMode ? 'yes' : 'no'}`,
    `GPU process crashed: ${diagnostic.gpuProcessCrashed ? 'yes' : 'no'}`,
    `WebGL context created: ${diagnostic.webglContextCreated === null ? 'unknown' : diagnostic.webglContextCreated ? 'yes' : 'no'}`,
    `Last successful stage: ${diagnostic.lastSuccessfulStage}`,
    '',
    'GPU feature status:',
    text(diagnostic.gpuFeatureStatus) || 'Unavailable',
    '',
    'GPU information:',
    text(diagnostic.gpuInfo) || 'Unavailable',
    '',
    'Renderer exit/crash details:',
    text(diagnostic.rendererExit) || 'None recorded',
    '',
    'Browser console messages:',
    diagnostic.browserConsole.map(item => `[${item.level}] ${item.message} (${item.sourceId}:${item.line})`).join('\n') || 'None recorded',
    '',
    'Initialization stages:',
    diagnostic.stages.map(item => `${item.timestamp} - ${item.stage}`).join('\n') || 'None recorded',
    '',
    'Diagnostic events:',
    diagnostic.events.map(item => `${item.timestamp} - ${item.type}: ${item.details}`).join('\n') || 'None recorded'
  ];
  return lines.join('\n');
}

function saveReport(report, timestamp) {
  try {
    const downloads = app.getPath('downloads');
    fs.mkdirSync(downloads, { recursive: true });
    const stamp = (timestamp || now()).replace(/[:.]/g, '-').replace('T', '_').replace('Z', '');
    const filePath = path.join(downloads, `PlasticBottleSimulator_Error_${stamp}.txt`);
    fs.writeFileSync(filePath, report, 'utf8');
    return filePath;
  } catch (error) {
    record('diagnostic-save-failed', error);
    return '';
  }
}

function errorPage(report, savedPath) {
  const safeReport = JSON.stringify(report).replace(/</g, '\\u003c');
  const safePath = JSON.stringify(savedPath || 'Report could not be saved; copy it from this screen.');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Plastic Bottle Simulator Error</title><style>
*{box-sizing:border-box}body{margin:0;background:#101217;color:#f4f6fb;font:15px system-ui,sans-serif;padding:24px}main{max-width:1000px;margin:auto}h1{color:#ff7676;font-size:24px}p{color:#c6ccda}pre{white-space:pre-wrap;overflow:auto;background:#080a0e;border:1px solid #323846;border-radius:8px;padding:14px;max-height:58vh;font:13px ui-monospace,monospace}.buttons{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0}button{padding:11px 16px;border:0;border-radius:6px;background:#3b82f6;color:white;font-weight:600;cursor:pointer}button.secondary{background:#374151}#status{color:#9fe3b1;min-height:1.4em}</style></head><body><main><h1>SIMULATOR ENCOUNTERED AN ERROR</h1><p>The simulator was stopped instead of leaving a black screen. The exact diagnostic report is below.</p><p><strong>Saved report:</strong> <span id="path"></span></p><div class="buttons"><button id="copy">Copy Error Report</button><button id="open" class="secondary">Open Downloads Folder</button><button id="retry">Try Again</button><button id="close" class="secondary">Close Simulator</button></div><div id="status"></div><pre id="report"></pre></main><script>const report=${safeReport},savedPath=${safePath};document.getElementById('report').textContent=report;document.getElementById('path').textContent=savedPath;const status=t=>document.getElementById('status').textContent=t;document.getElementById('copy').onclick=async()=>{try{await window.pbsDiagnostics.copyReport(report);status('Error report copied.')}catch(e){status('Copy failed: '+e.message)}};document.getElementById('open').onclick=async()=>{try{await window.pbsDiagnostics.openDownloads();status('Downloads folder opened.')}catch(e){status('Could not open Downloads: '+e.message)}};document.getElementById('retry').onclick=()=>window.pbsDiagnostics.retry();document.getElementById('close').onclick=()=>window.pbsDiagnostics.close();</script></body></html>`;
}

function showError(failure) {
  if (isShowingError && errorWindow && !errorWindow.isDestroyed()) return;
  isShowingError = true;
  const normalized = {
    timestamp: failure.timestamp || now(),
    stage: failure.stage || diagnostic.lastSuccessfulStage || 'Unknown',
    errorType: failure.errorType || 'Unknown',
    message: failure.message || 'Unknown error',
    stack: failure.stack || '',
    cause: failure.cause || 'Cause unknown',
    recoveryAttempted: Boolean(failure.recoveryAttempted),
    recoveryResult: failure.recoveryResult || 'Not attempted',
    canContinue: Boolean(failure.canContinue)
  };
  lastReport = buildReport(normalized);
  const savedPath = saveReport(lastReport, normalized.timestamp);
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send('pbs-main-diagnostic', normalized); } catch (error) { record('main-to-renderer-diagnostic-error', error); }
    try { mainWindow.destroy(); } catch (error) { record('main-window-destroy-error', error); }
    mainWindow = null;
  }
  errorWindow = new BrowserWindow({
    width: 1050, height: 760, minWidth: 640, minHeight: 480,
    title: 'Plastic Bottle Simulator Error', backgroundColor: '#101217',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  errorWindow.on('closed', () => { errorWindow = null; });
  errorWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorPage(lastReport, savedPath))}`);
}

function gamePath() {
  const p = path.join(__dirname, 'assets', 'Plastic_Bottle_Simulator_PC.html');
  return fs.existsSync(p) ? p : path.join(process.resourcesPath, 'assets', 'Plastic_Bottle_Simulator_PC.html');
}

function createWindow() {
  markStage('Application startup');
  let size = { width: 1280, height: 720 };
  try { size = screen.getPrimaryDisplay().workAreaSize; } catch (error) { record('screen-info-error', error); }
  mainWindow = new BrowserWindow({
    width: size.width, height: size.height, fullscreen: true, autoHideMenuBar: true, frame: false,
    backgroundColor: '#000000', show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, webgl: true }
  });
  const wc = mainWindow.webContents;
  wc.on('did-start-loading', () => markStage('HTML loading'));
  wc.on('dom-ready', () => markStage('JavaScript initialization'));
  wc.on('did-finish-load', () => markStage('HTML loading complete'));
  wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame) showError({ stage: 'HTML loading', errorType: 'LoadFailure', message: `${errorDescription} (${errorCode}) ${validatedURL}`, cause: 'Cause unknown' });
  });
  wc.on('console-message', (_event, level, message, line, sourceId) => {
    diagnostic.browserConsole.push({ level, message, line, sourceId });
    if (diagnostic.browserConsole.length > 200) diagnostic.browserConsole.shift();
  });
  wc.on('render-process-gone', (_event, details) => {
    diagnostic.rendererExit = details;
    showError({ stage: 'Renderer process', errorType: 'RendererProcessGone', message: text(details), cause: 'Cause unknown' });
  });
  wc.on('crashed', () => {
    diagnostic.rendererExit = { reason: 'crashed' };
    showError({ stage: 'Renderer process', errorType: 'RendererCrashed', message: 'Electron renderer process crashed.', cause: 'Cause unknown' });
  });
  wc.on('unresponsive', () => {
    record('renderer-unresponsive', 'Renderer became unresponsive');
    showError({ stage: 'Renderer responsiveness', errorType: 'RendererUnresponsive', message: 'Electron renderer became unresponsive.', cause: 'Cause unknown' });
  });
  mainWindow.on('unresponsive', () => {
    record('window-unresponsive', 'BrowserWindow became unresponsive');
    showError({ stage: 'Renderer responsiveness', errorType: 'WindowUnresponsive', message: 'Electron window became unresponsive.', cause: 'Cause unknown' });
  });
  mainWindow.once('ready-to-show', () => { markStage('Window ready to show'); mainWindow.setFullScreen(true); mainWindow.show(); mainWindow.focus(); });
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') { if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false); else app.quit(); }
    if (input.type === 'keyDown' && input.key === 'Enter' && input.alt) mainWindow.setFullScreen(!mainWindow.isFullScreen());
    if (input.type === 'keyDown' && input.key === 'F11') mainWindow.setFullScreen(!mainWindow.isFullScreen());
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  try {
    mainWindow.loadFile(gamePath());
    startupWatchdog = setTimeout(() => {
      if (!isShowingError && diagnostic.lastSuccessfulStage !== 'First successful rendered frame') {
        showError({ stage: diagnostic.lastSuccessfulStage || 'JavaScript initialization', errorType: 'StartupTimeout', message: 'The simulator did not reach its first successful rendered frame within 15 seconds.', cause: 'Cause unknown', recoveryAttempted: false, recoveryResult: 'Not attempted', canContinue: false });
      }
    }, 15000);
  } catch (error) { showError({ stage: 'HTML loading', errorType: error.name, message: error.message, stack: error.stack }); }
}

ipcMain.handle('pbs-stage', (_event, stage) => { markStage(stage); return true; });
ipcMain.handle('pbs-renderer-failure', (_event, failure) => { showError(failure || {}); return true; });
ipcMain.handle('pbs-copy-report', (_event, report) => { clipboard.writeText(report || lastReport); return true; });
ipcMain.handle('pbs-open-downloads', () => shell.openPath(app.getPath('downloads')));
ipcMain.handle('pbs-close', () => { app.quit(); return true; });
ipcMain.handle('pbs-retry', () => { isShowingError = false; if (errorWindow && !errorWindow.isDestroyed()) errorWindow.close(); errorWindow = null; createWindow(); return true; });
ipcMain.handle('pbs-gpu-snapshot', async () => { await refreshGpuInfo(); return { featureStatus: diagnostic.gpuFeatureStatus, info: diagnostic.gpuInfo }; });

app.on('gpu-info-update', async () => { record('gpu-info-update', 'GPU information became available'); await refreshGpuInfo(); });
app.on('gpu-process-crashed', (_event, killed) => { diagnostic.gpuProcessCrashed = true; record('gpu-process-crashed', { killed }); showError({ stage: 'GPU process initialization', errorType: 'GPUProcessCrashed', message: `Electron GPU process crashed (killed=${killed}).`, cause: 'Cause unknown' }); });
process.on('uncaughtException', (error) => { record('main-uncaught-exception', error); showError({ stage: 'Electron main process', errorType: error.name, message: error.message, stack: error.stack }); });
process.on('unhandledRejection', (reason) => { record('main-unhandled-rejection', reason); showError({ stage: 'Electron main process', errorType: 'UnhandledRejection', message: text(reason), cause: 'Cause unknown' }); });

app.whenReady().then(() => { markStage('Electron application ready'); refreshGpuInfo(); createWindow(); app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); }); }).catch(error => showError({ stage: 'Application startup', errorType: error.name, message: error.message, stack: error.stack }));
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
