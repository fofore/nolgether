@echo off
rem Balloon volley dev window (ASCII only, CRLF). Close the black window to stop.
cd /d "%~dp0"
if not exist node_modules (
  echo First run: installing packages...
  call npm.cmd install
)
start "Balloon volley (close to stop)" cmd /k npm.cmd run dev
start "Balloon volley QUEST (close to stop)" cmd /k npm.cmd run quest
timeout /t 4 /nobreak >nul
start "" "http://localhost:5250/balloon/"
