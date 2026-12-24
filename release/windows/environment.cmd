@echo off
rem What the launchers have in common.
rem These switches of Node change which files it loads, whether it checks who it talks to, or what it writes.
rem NODE_EXTRA_CA_CERTS stays: companies need it for their proxy.
for %%V in (NODE_OPTIONS NODE_PATH NODE_TLS_REJECT_UNAUTHORIZED NODE_PRESERVE_SYMLINKS NODE_PRESERVE_SYMLINKS_MAIN NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS NODE_REPL_EXTERNAL_MODULE NODE_V8_COVERAGE) do set "%%V="
if not defined PHONE_APP_CHECKER_HOME set "PHONE_APP_CHECKER_HOME=%LOCALAPPDATA%\phone-app-checker"
rem The language until the user has chosen one.
if not defined PHONE_APP_CHECKER_DEFAULT_LANG set "PHONE_APP_CHECKER_DEFAULT_LANG=vi"
exit /b 0
