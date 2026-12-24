@echo off
rem phone-app-checker desktop icon: created by the installation, removed with it
title Phone App Checker
if not exist "%LOCALAPPDATA%\Programs\phone-app-checker\Phone App Checker.cmd" goto missing
"%LOCALAPPDATA%\Programs\phone-app-checker\Phone App Checker.cmd" %*
:missing
echo.
echo   Khong tim thay Phone App Checker. Hay cai dat lai tu file zip da tai ve.
echo   Phone App Checker was not found. Please install it again from the zip file.
echo.
pause
exit /b 1
