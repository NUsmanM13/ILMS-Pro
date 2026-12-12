@echo off
rem ==========================================================================
rem  ILMS Pro - serverni to'xtatish
rem  1) data\server.pid dagi jarayonga yumshoq to'xtatish so'rovi yuboriladi
rem     (server bazani to'g'ri yopib chiqadi), 8 soniyada to'xtamasa - majburan.
rem  2) PID fayl bo'lmasa - portni tinglayotgan node.exe topiladi.
rem  PowerShell kerak emas. Boshqa port:  set PORT=3001  so'ng  toxtatish.bat
rem ==========================================================================
setlocal EnableExtensions
title ILMS - to'xtatish
cd /d "%~dp0"
if "%PORT%"=="" set "PORT=3000"
set "OTHER="
set "STOPPED=0"

echo.
echo  ILMS Pro serveri to'xtatilmoqda...
echo.

rem ---------- 1. PID fayl bo'yicha
set "SPID="
if exist "data\server.pid" set /p SPID=<"data\server.pid"
if not defined SPID goto :by_port
call :is_node %SPID%
if "%IS_NODE%"=="1" goto :stop_pid
echo  data\server.pid eskirgan - port bo'yicha qidirilmoqda...

rem ---------- 2. Port bo'yicha
:by_port
call :find_port_pid
if defined SPID goto :stop_pid
if "%STOPPED%"=="1" goto :done
if defined OTHER goto :port_other
echo  %PORT%-portda ishlayotgan ILMS serveri topilmadi - ehtimol u allaqachon to'xtagan.
goto :finish

rem ---------- To'xtatish
:stop_pid
echo  Server topildi: node.exe, PID %SPID%
if not exist "data" mkdir "data"
echo stop>"data\stop.request"
set /a WAITED=0
:wait_loop
call :is_node %SPID%
if not "%IS_NODE%"=="1" goto :stopped
if %WAITED% GEQ 8 goto :force
set /a WAITED+=1
timeout /t 1 /nobreak >nul
goto :wait_loop

:force
echo  Server javob bermadi - majburan to'xtatilmoqda...
taskkill /PID %SPID% /T /F >nul 2>&1
timeout /t 1 /nobreak >nul
call :is_node %SPID%
if "%IS_NODE%"=="1" goto :kill_failed

:stopped
echo  Server to'xtatildi.
set "STOPPED=1"
if exist "data\server.pid" del /q "data\server.pid" >nul 2>&1
rem Shu portda yana node qolgan bo'lsa (masalan, eski nusxa) - uni ham to'xtatamiz
goto :by_port

:done
echo.
echo  Tayyor. Ma'lumotlar saqlangan.
echo  Qayta ishga tushirish uchun ishga_tushirish.bat ni bosing.
goto :finish

:port_other
echo  [!] %PORT%-portni boshqa dastur band qilgan, PID %OTHER%.
echo      Bu ILMS emas, shuning uchun u to'xtatilmadi.
goto :finish

:kill_failed
echo.
echo  [XATO] Serverni to'xtatib bo'lmadi - ruxsat yetarli emas.
echo         Server administrator sifatida ishga tushirilgan bo'lishi mumkin.
echo         toxtatish.bat ga o'ng tugma - "Administrator sifatida ishga tushirish".
echo.
pause
exit /b 1

:finish
echo.
timeout /t 5
exit /b 0

rem ======================================================== yordamchi bo'limlar

rem PID node.exe jarayonimi?  natija: IS_NODE=1/0
:is_node
set "IS_NODE=0"
if "%~1"=="" exit /b 0
tasklist /FI "PID eq %~1" /NH 2>nul | find /I "node.exe" >nul
if not errorlevel 1 set "IS_NODE=1"
exit /b 0

rem Portni tinglayotgan jarayon (tizim tiliga bog'liq emas)
:find_port_pid
set "SPID="
set "OTHER="
for /f "tokens=1-5" %%a in ('netstat -ano -p tcp 2^>nul') do call :check_line "%%b" "%%c" "%%e"
for /f "tokens=1-5" %%a in ('netstat -ano -p tcpv6 2^>nul') do call :check_line "%%b" "%%c" "%%e"
exit /b 0

:check_line
if defined SPID exit /b 0
if not "%~2"=="0.0.0.0:0" if not "%~2"=="[::]:0" exit /b 0
if "%~1"=="0.0.0.0:%PORT%" goto :cl_match
if "%~1"=="127.0.0.1:%PORT%" goto :cl_match
if "%~1"=="[::]:%PORT%" goto :cl_match
if "%~1"=="[::1]:%PORT%" goto :cl_match
exit /b 0
:cl_match
call :is_node %~3
if "%IS_NODE%"=="1" set "SPID=%~3"
if not "%IS_NODE%"=="1" set "OTHER=%~3"
exit /b 0
