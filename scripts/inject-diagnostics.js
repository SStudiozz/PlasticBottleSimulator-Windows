#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const file = process.argv[2];
if (!file) throw new Error('Usage: node scripts/inject-diagnostics.js <html-file>');
let html = fs.readFileSync(file, 'utf8');
const diagnosticsPath = path.join(__dirname, '..', 'assets', 'diagnostics.js');
const diagnosticsSource = fs.readFileSync(diagnosticsPath, 'utf8').replace(/<\/script/gi, '<\\/script');
if (!html.includes('id="c"')) throw new Error('Simulator canvas marker was not found');
if (!html.includes('function init()')) throw new Error('Simulator init marker was not found');
if (!html.includes('renderer = new THREE.WebGLRenderer({ canvas, ...contextAttributes });')) throw new Error('WebGL renderer marker was not found');
if (!html.includes('renderer.render(scene, camera);')) throw new Error('Render-loop marker was not found');

if (!html.includes('pbsDiagnosticsRuntime')) {
  if (!html.includes('<head>')) throw new Error('HTML head marker was not found');
  html = html.replace('<head>', `<head><script>${diagnosticsSource}</script>`, 1);
}
html = html.replace(
  'function init() {',
  "function init() {\n  if (window.pbsDiagnosticsRuntime) window.pbsDiagnosticsRuntime.stage('Three.js initialization');",
  1
);
html = html.replace(
  'renderer = new THREE.WebGLRenderer({ canvas, ...contextAttributes });',
  "try {\n    if (window.pbsDiagnosticsRuntime) window.pbsDiagnosticsRuntime.stage('WebGL context creation');\n    renderer = new THREE.WebGLRenderer({ canvas, ...contextAttributes });\n    if (!renderer || !renderer.getContext()) throw new Error('Three.js did not create a WebGL context');\n    if (window.pbsDiagnosticsRuntime) window.pbsDiagnosticsRuntime.stage('Shader compilation and renderer setup');\n  } catch (error) {\n    if (window.pbsDiagnosticsRuntime) window.pbsDiagnosticsRuntime.fatal('WebGL initialization', error);\n    throw error;\n  }",
  1
);
html = html.replace(
  'renderer.render(scene, camera);',
  "try {\n    renderer.render(scene, camera);\n    if (!window.__pbsFirstFrame) {\n      window.__pbsFirstFrame = true;\n      if (window.pbsDiagnosticsRuntime) window.pbsDiagnosticsRuntime.stage('First successful rendered frame');\n    }\n  } catch (error) {\n    if (window.pbsDiagnosticsRuntime) window.pbsDiagnosticsRuntime.fatal('Runtime rendering', error);\n    throw error;\n  }",
  1
);
fs.writeFileSync(file, html, 'utf8');
console.log(`Injected diagnostics into ${path.basename(file)}`);
