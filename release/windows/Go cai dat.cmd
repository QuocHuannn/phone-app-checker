@echo off
rem Removes the installed program and its icon. Asks before it deletes any data.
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
rem Windows deletes neither a program that is running nor the folder a window is in: a copy of node.exe does the work.
set "PAC_WORK=%TEMP%\phone-app-checker-%RANDOM%%RANDOM%"
mkdir "%PAC_WORK%" || goto no_copy
cd /d "%TEMP%"
copy /b "%PAC_HERE%runtime\node.exe" "%PAC_WORK%\node.exe" >nul || goto no_room
rem See "Phone App Checker.cmd" for the first part of this line. It is read as a whole before this file is deleted.
rem Windows or a virus scanner may hold node.exe for a moment after it has ended, so the copy is deleted in up to ten tries.
rem "ping" is the pause of a second between them: "timeout" refuses to run when nobody is at the keyboard. The loop has
rem parentheses of its own, or all that follows on the line would be a part of it.
goto #_undefined_# 2>nul || title Phone App Checker & "%PAC_WORK%\node.exe" "%PAC_HERE%app\release\windows\setup.js" uninstall && ((for /l %%N in (1,1,10) do @(if exist "%PAC_WORK%" (rmdir /s /q "%PAC_WORK%" 2>nul & if exist "%PAC_WORK%" "%SystemRoot%\System32\ping.exe" -n 2 127.0.0.1 >nul))) & "%SystemRoot%\System32\cmd.exe" /d /c exit 0) || ((for /l %%N in (1,1,10) do @(if exist "%PAC_WORK%" (rmdir /s /q "%PAC_WORK%" 2>nul & if exist "%PAC_WORK%" "%SystemRoot%\System32\ping.exe" -n 2 127.0.0.1 >nul))) & pause & "%SystemRoot%\System32\cmd.exe" /d /c exit 1)
:no_room
rmdir /s /q "%PAC_WORK%"
:no_copy
echo.
echo   Khong ghi duoc vao thu muc tam cua Windows. O dia co the da day.
echo   Cannot write to the temporary folder of Windows. The disk may be full.
echo.
pause
exit /b 1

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
