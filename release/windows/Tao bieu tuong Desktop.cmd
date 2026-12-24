@echo off
rem Copies the program into the folder where Windows keeps the programs of one user, and puts an icon on the Desktop.
title Phone App Checker
rem Inside the zip Windows takes out this one file alone.
if not exist "%~dp0runtime\node.exe" goto not_extracted
if not exist "%~dp0app\release\windows\setup.js" goto not_extracted
call "%~dp0app\release\windows\environment.cmd"
cd /d "%USERPROFILE%"
rem See "Phone App Checker.cmd" for the first part of this line.
goto #_undefined_# 2>nul || title Phone App Checker & "%~dp0runtime\node.exe" "%~dp0app\release\windows\setup.js" install || "%~dp0app\release\windows\stopped.cmd"

:not_extracted
echo.
echo   Hay giai nen file zip truoc, roi mo lai file nay trong thu muc da giai nen.
echo   Cach lam: bam chuot phai vao file zip, chon "Extract All..." (Giai nen tat ca).
echo.
echo   Please extract the zip file first, then open this file in the extracted folder.
echo.
pause
exit /b 1
