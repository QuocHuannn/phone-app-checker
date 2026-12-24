@echo off
rem Opens Phone App Checker with a double-click. Commands work too: "Phone App Checker.cmd" doctor
title Phone App Checker
rem Inside the zip Windows takes out this one file alone.
if not exist "%~dp0runtime\node.exe" goto not_extracted
if not exist "%~dp0app\release\windows\start.js" goto not_extracted
call "%~dp0app\release\windows\environment.cmd"
if "%~1"=="" cd /d "%USERPROFILE%"
rem Going to a label that does not exist ends this script, but cmd still runs the rest of the line. So no script is
rem running when Ctrl+C is pressed, and cmd does not ask "Terminate batch job (Y/N)?". npm starts its programs like this.
goto #_undefined_# 2>nul || title Phone App Checker & "%~dp0runtime\node.exe" "%~dp0app\release\windows\start.js" %* || "%~dp0app\release\windows\stopped.cmd"

:not_extracted
echo.
echo   Hay giai nen file zip truoc, roi mo lai file nay trong thu muc da giai nen.
echo   Cach lam: bam chuot phai vao file zip, chon "Extract All..." (Giai nen tat ca).
echo.
echo   Please extract the zip file first, then open this file in the extracted folder.
echo.
pause
exit /b 1
