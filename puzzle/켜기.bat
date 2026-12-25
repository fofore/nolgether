@echo off
rem Animal puzzle dev (ASCII only, CRLF). Close the black window to stop.
cd /d "%~dp0"
if not exist node_modules (
  echo First run: installing packages...
  call npm.cmd install
)
start "Puzzle (close to stop)" cmd /k npm.cmd run dev
timeout /t 4 /nobreak >nul
start "" "http://localhost:5220/puzzle/"
