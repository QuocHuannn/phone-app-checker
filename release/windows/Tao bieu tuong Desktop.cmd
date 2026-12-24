@echo off
rem Copies the program into the folder where Windows keeps the programs of one user, and puts an icon on the Desktop.
title Phone App Checker
rem A script knows its own folder for certain only in a subroutine: elsewhere the answer follows the current folder. The
rem folder is never handed to "call", which reads percent signs and carets in it a second time and then finds nothing.
call :here
rem Inside the zip Windows takes out this one file alone.
if not exist "%PAC_HERE%runtime\node.exe" goto not_extracted
if not exist "%PAC_HERE%app\release\windows\setup.js" goto not_extracted
rem These switches of Node change which files it loads, whether it checks who it talks to, or what it writes.
rem NODE_EXTRA_CA_CERTS stays: companies need it for their proxy.
for %%V in (NODE_OPTIONS NODE_PATH NODE_TLS_REJECT_UNAUTHORIZED NODE_PRESERVE_SYMLINKS NODE_PRESERVE_SYMLINKS_MAIN NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS NODE_REPL_EXTERNAL_MODULE NODE_V8_COVERAGE) do set "%%V="
if not defined PHONE_APP_CHECKER_HOME if not defined LOCALAPPDATA goto no_home
if not defined PHONE_APP_CHECKER_HOME set "PHONE_APP_CHECKER_HOME=%LOCALAPPDATA%\phone-app-checker"
cd /d "%USERPROFILE%"
rem See "Phone App Checker.cmd" for how this line works.
goto #_undefined_# 2>nul || title Phone App Checker & "%PAC_HERE%runtime\node.exe" "%PAC_HERE%app\release\windows\setup.js" install || if errorlevel 130 (if errorlevel 131 ("%PAC_HERE%app\release\windows\stopped.cmd") else "%SystemRoot%\System32\cmd.exe" /d /c exit 130) else if errorlevel -1073741510 (if errorlevel -1073741509 ("%PAC_HERE%app\release\windows\stopped.cmd") else "%SystemRoot%\System32\cmd.exe" /d /c exit 130) else ("%PAC_HERE%app\release\windows\stopped.cmd")

:here
set "PAC_HERE=%~dp0"
exit /b 0

:not_extracted
echo.
echo   Hay giai nen file zip truoc, roi mo lai file nay trong thu muc da giai nen.
echo   Cach lam: bam chuot phai vao file zip, chon "Extract All..." (Giai nen tat ca).
echo.
echo   Please extract the zip file first, then open this file in the extracted folder.
echo.
pause
exit /b 1

:no_home
echo.
echo   Windows khong cho biet thu muc du lieu cua ban (LOCALAPPDATA), nen chuong trinh khong mo.
echo   Windows does not say where your data folder is (LOCALAPPDATA), so the program was not opened.
echo.
pause
exit /b 1
