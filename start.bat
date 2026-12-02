@echo off
chcp 65001 >nul
cd /d "%~dp0"

rem 如果 7331 端口没有服务，就先起一个
netstat -ano | findstr ":7331" | findstr "LISTENING" >nul
if errorlevel 1 (
  start "" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File "%~dp0serve.ps1"
  timeout /t 2 >nul
)

rem 找一个可用的 Chromium 内核浏览器（Chrome / Edge）
set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" set "BROWSER="

if not defined BROWSER goto nobrowser

rem 自动授予摄像头权限（不弹授权框）+ 允许无手势自动播放琴声
rem 使用独立用户目录，避免影响日常浏览器的设置
start "" "%BROWSER%" --use-fake-ui-for-media-stream --autoplay-policy=no-user-gesture-required --user-data-dir="%LocalAppData%\qiusheng-profile" "http://127.0.0.1:7331/autumn-voice/index.html"
goto end

:nobrowser
start "" "http://127.0.0.1:7331/autumn-voice/index.html"

:end
exit
