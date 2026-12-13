@echo off
rem Re-pull all planner data from the OSRS Wiki (quests, guides, gear, GE prices, icons).
rem Add --prices to refresh only GE prices, or --fresh to ignore the local cache.
cd /d "%~dp0"
set PYTHONIOENCODING=utf-8
set PY=python
where py >nul 2>nul && set PY=py -3
%PY% --version >nul 2>nul || (echo Python 3 is not installed. Get it from https://www.python.org/downloads/ and tick "Add to PATH". & pause & exit /b 1)
%PY% build_data.py %*
pause
