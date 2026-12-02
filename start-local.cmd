@echo off
setlocal
cd /d "%~dp0" || exit /b 1

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 or newer and run this script again.
  pause
  exit /b 1
)

set "HOST=127.0.0.1"
set "PORT=3183"
set "APP_ORIGIN=http://127.0.0.1:3183"
set "AUTH_MODE=test"
set "DATA_DIR=.runtime/v1-preview-3183"
set "GRADER_BACKEND=wasm"
set "GRADER_WASM_PROFILE=python-wasm-candidate-ji2q7v"
if not defined ROS1_GRADER_ENGINE set "ROS1_GRADER_ENGINE=wsl-podman"

node -e "fetch(process.env.APP_ORIGIN + '/api/bootstrap',{signal:AbortSignal.timeout(2000)}).then(r=>r.ok?r.json():null).then(data=>{process.exitCode=data?.access?.mode==='test' && data.catalog?.lessons?.some(x=>x.id==='safety') && data.catalog?.tracks?.some(x=>x.id==='foundations') ? 0 : 1}).catch(()=>{process.exitCode=1})"
if not errorlevel 1 (
  echo Local preview is already running.
  echo %APP_ORIGIN%/
  pause
  exit /b 0
)

if not exist "node_modules\nodemailer\package.json" (
  call npm.cmd ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

if not exist ".runtime\%GRADER_WASM_PROFILE%\manifest.json" (
  echo Python grading runtime is missing. Other features remain available.
)
echo Open %APP_ORIGIN%/ once the server is ready.
echo Press Ctrl+C to stop the server.
node server/index.mjs
set "result=%errorlevel%"
if not "%result%"=="0" pause
exit /b %result%
