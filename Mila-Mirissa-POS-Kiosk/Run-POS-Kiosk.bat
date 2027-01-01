@echo off
setlocal

rem Change this URL if your POS is hosted somewhere other than this computer.
set "POS_URL=http://192.168.8.100:3000/pos"
set "KIOSK_PROFILE=%LOCALAPPDATA%\MilaMirissaPOS\KioskProfile"
set "BROWSER_EXE="

if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER_EXE if exist "%LocalAppData%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%LocalAppData%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if not defined BROWSER_EXE (
  echo Microsoft Edge or Google Chrome was not found.
  echo Install Edge or Chrome, then run this file again.
  pause
  exit /b 1
)

if not exist "%KIOSK_PROFILE%" mkdir "%KIOSK_PROFILE%"
start "Mila Mirissa POS Kiosk" "%BROWSER_EXE%" --kiosk --kiosk-printing --no-first-run --user-data-dir="%KIOSK_PROFILE%" "%POS_URL%"
endlocal
