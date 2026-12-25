@echo off
rem Alkkagi dev: site server + PC window + Quest window (ASCII only, CRLF)
rem Close the black windows to stop.
cd /d "%~dp0"
if not exist node_modules (
  echo First run: installing packages...
  call npm.cmd install
)
rem Playing with a friend needs the site server (port 3000)
if not exist ..\node_modules (pushd .. & call npm.cmd ci & popd)
start "Nolgether server (close to stop)" /D .. cmd /k npm.cmd start
start "Alkkagi PC (close to stop)" cmd /k npm.cmd run dev
start "Alkkagi QUEST (close to stop)" cmd /k npm.cmd run quest
timeout /t 4 /nobreak >nul
start "" "http://localhost:5210/alkkagi/"
