@echo off
rem Runs when the program ended with an error: the window would close before anybody has read why.
set "PAC_CODE=%errorlevel%"
echo.
echo   Phone App Checker da dung vi co loi (ma %PAC_CODE%). Hay doc thong bao o tren.
echo   Phone App Checker stopped because of an error. Please read the message above.
echo.
pause
exit /b %PAC_CODE%
