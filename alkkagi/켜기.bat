@echo off
rem Alkkagi dev: PC window + Quest window (ASCII only, CRLF)
rem Close the black windows to stop.
cd /d "%~dp0"
if not exist node_modules (
  echo First run: installing packages...
  call npm.cmd install
)
start "Alkkagi PC (close to stop)" cmd /k npm.cmd run dev
start "Alkkagi QUEST (close to stop)" cmd /k npm.cmd run quest
timeout /t 4 /nobreak >nul
start "" "http://localhost:5210/alkkagi/"
