@echo off
rem Removes the installed program and its icon. Asks before it deletes any data.
title Phone App Checker
rem Inside the zip Windows takes out this one file alone.
if not exist "%~dp0runtime\node.exe" goto not_extracted
if not exist "%~dp0app\release\windows\setup.js" goto not_extracted
call "%~dp0app\release\windows\environment.cmd"
rem Windows deletes neither a program that is running nor the folder a window is in: a copy of node.exe does the work.
set "PAC_WORK=%TEMP%\phone-app-checker-%RANDOM%%RANDOM%"
mkdir "%PAC_WORK%" || goto no_copy
cd /d "%TEMP%"
copy /b "%~dp0runtime\node.exe" "%PAC_WORK%\node.exe" >nul || goto no_copy
rem See "Phone App Checker.cmd" for the first part of this line. It is read as a whole before this file is deleted.
goto #_undefined_# 2>nul || title Phone App Checker & "%PAC_WORK%\node.exe" "%~dp0app\release\windows\setup.js" uninstall && (rmdir /s /q "%PAC_WORK%" & "%SystemRoot%\System32\cmd.exe" /d /c exit 0) || (rmdir /s /q "%PAC_WORK%" & pause & "%SystemRoot%\System32\cmd.exe" /d /c exit 1)
:no_copy
echo.
echo   Khong ghi duoc vao thu muc tam cua Windows. O dia co the da day.
echo   Cannot write to the temporary folder of Windows. The disk may be full.
echo.
pause
exit /b 1

:not_extracted
echo.
echo   Hay giai nen file zip truoc, roi mo lai file nay trong thu muc da giai nen.
echo   Cach lam: bam chuot phai vao file zip, chon "Extract All..." (Giai nen tat ca).
echo.
echo   Please extract the zip file first, then open this file in the extracted folder.
echo.
pause
exit /b 1
