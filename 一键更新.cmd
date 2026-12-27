@echo off
setlocal DisableDelayedExpansion
for %%N in (node.exe) do set "NODE=%%~$PATH:N"
if not defined NODE (
  echo Please install Node.js 24 or later and reopen this launcher.
  pause
  exit /b 1
)
"%NODE%" "%~dp0start.cjs" --update %*
if errorlevel 1 (
  pause
  exit /b 1
)
