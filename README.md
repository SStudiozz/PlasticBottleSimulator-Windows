# Plastic Bottle Simulator — Windows PC

Standalone Windows build.

## Controls
- **E** — Start
- **Mouse drag** — Orbit camera
- **Scroll** — Zoom
- **Esc** — Exit fullscreen / quit
- **F11 / Alt+Enter** — Toggle fullscreen

## Resolution
Internal render locked to **650p** (scaled to fullscreen).

## Build
GitHub Actions produces `PlasticBottleSimulator.exe` artifact.

## Diagnostics and recovery

Startup, WebGL, shader, asset, renderer, GPU-process, and runtime failures are
shown in a GPU-independent diagnostic screen instead of leaving a black window.
The screen can copy the complete report, open the Windows Downloads folder,
retry initialization, or close the simulator. Fatal reports are automatically
saved as `PlasticBottleSimulator_Error_YYYY-MM-DD_HH-MM-SS.txt` in the user's
Downloads folder.

For compatibility testing in Wine/Winlator, launch the packaged application
with `--pbs-software`. This selects Chromium's SwiftShader software path and
disables hardware acceleration. It is intended as a diagnostic fallback and
may be slower than the normal path.
