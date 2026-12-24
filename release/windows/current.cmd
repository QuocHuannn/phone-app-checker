@echo off
rem phone-app-checker: written by the installation, removed with it.
rem Every version has a folder of its own, because a running program cannot be replaced; current.txt names the one in use.
title Phone App Checker
rem See "Phone App Checker.cmd" in that folder for why the folder is asked for like this.
call :here
set "PAC_VERSION="
set /p PAC_VERSION=<"%PAC_HERE%current.txt"
if not defined PAC_VERSION goto missing
if not exist "%PAC_HERE%%PAC_VERSION%\%PAC_NAME%" goto missing
"%PAC_HERE%%PAC_VERSION%\%PAC_NAME%" %*

:here
set "PAC_HERE=%~dp0"
set "PAC_NAME=%~nx0"
exit /b 0

:missing
echo.
echo   Khong tim thay Phone App Checker. Hay cai dat lai tu file zip da tai ve.
echo   Phone App Checker was not found. Please install it again from the zip file.
echo.
pause
exit /b 1
