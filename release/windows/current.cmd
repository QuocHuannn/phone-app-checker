@echo off
rem phone-app-checker: written by the installation, removed with it.
rem Every version has a folder of its own, because a running program cannot be replaced; current.txt names the one in use.
title Phone App Checker
set "PAC_VERSION="
set /p PAC_VERSION=<"%~dp0current.txt"
if not defined PAC_VERSION goto missing
if not exist "%~dp0%PAC_VERSION%\%~nx0" goto missing
"%~dp0%PAC_VERSION%\%~nx0" %*
:missing
echo.
echo   Khong tim thay Phone App Checker. Hay cai dat lai tu file zip da tai ve.
echo   Phone App Checker was not found. Please install it again from the zip file.
echo.
pause
exit /b 1
