@echo off
rem ==========================================================================
rem  ILMS Pro - Windows uchun ishga tushirish
rem  1) Node.js borligini va versiyasini tekshiradi (kamida 22.13)
rem  2) Yo'q yoki eski bo'lsa - Node.js LTS ni avtomatik o'rnatadi
rem  3) Kerakli paketlarni o'rnatadi (faqat birinchi marta)
rem  4) Serverni ishga tushiradi va brauzerni ochadi
rem ==========================================================================
setlocal EnableExtensions
chcp 65001 >nul
title ILMS-SERVER
cd /d "%~dp0"

echo.
echo  ==================================================
echo      ILMS Pro - universitet elektron ta'lim tizimi
echo  ==================================================
echo.

if not exist "package.json" goto :no_project
if not exist "server.js" goto :no_project

if "%PORT%"=="" set "PORT=3000"
if "%NODE_ENV%"=="" set "NODE_ENV=production"
rem Namoyish (demo) rejimi: bo'sh bazani demo ma'lumotlar bilan to'ldiradi. Haqiqiy universitet serverida .env faylida DEMO_SEED=0 qiling.
if "%DEMO_SEED%"=="" if exist ".env" findstr /r /c:"^DEMO_SEED=0" ".env" >nul && set "DEMO_SEED=0"
if "%DEMO_SEED%"=="" set "DEMO_SEED=1"
if "%ALLOW_DEMO_IN_PROD%"=="" set "ALLOW_DEMO_IN_PROD=%DEMO_SEED%"
set "URL=http://localhost:%PORT%"

rem ---------------------------------------------------------------- 1. Node.js
echo [1/4] Node.js tekshirilmoqda...
call :refresh_path
call :check_node
if "%NODE_OK%"=="1" goto :node_ready

if "%NODE_FOUND%"=="1" goto :node_old
echo       Node.js topilmadi.
goto :node_install
:node_old
echo       Topildi: Node.js %NODE_VER% - bu versiya eski, kamida 22.13 kerak.
:node_install
echo       Node.js LTS avtomatik o'rnatiladi - internet kerak.
echo       Administrator ruxsati so'ralsa, "Ha" ni bosing.
echo.
call :install_node
call :refresh_path
call :check_node
if "%NODE_OK%"=="1" goto :node_ready
echo.
echo  [XATO] Node.js o'rnatilmadi yoki hali ko'rinmayapti.
echo         1. Shu oynani yoping va ishga_tushirish.bat ni qayta ishga tushiring.
echo         2. Yordam bermasa, https://nodejs.org saytidan LTS versiyani qo'lda o'rnating.
goto :fail

:node_ready
echo       Node.js %NODE_VER% - OK

rem ---------------------------------------------------------------- 2. Paketlar
echo [2/4] Kerakli paketlar tekshirilmoqda...
set "NEED_INSTALL=0"
for %%p in (express ejs multer docx compression) do (
  if not exist "node_modules\%%p\package.json" set "NEED_INSTALL=1"
)
if "%NEED_INSTALL%"=="0" goto :deps_ready
echo       Paketlar o'rnatilmoqda, 1-3 daqiqa kuting...
echo       better-sqlite3 o'rnatilmasa ham tizim ishlaydi - ichki node:sqlite ishlatiladi.
echo.
call npm install --omit=dev --no-audit --no-fund
if not exist "node_modules\express\package.json" goto :npm_fail
if not exist "node_modules\ejs\package.json" goto :npm_fail
echo.
:deps_ready
echo       Paketlar - OK

rem ---------------------------------------------------------------- 3. Baza
echo [3/4] Ma'lumotlar bazasi...
if exist "data\ilms.sqlite" goto :db_exists
echo       Birinchi ishga tushirish: baza va demo ma'lumotlar avtomatik yaratiladi.
goto :db_done
:db_exists
echo       Mavjud baza ishlatiladi: data\ilms.sqlite
:db_done

rem ---------------------------------------------------------------- 4. Server
echo [4/4] Server ishga tushirilmoqda...
powershell -NoProfile -Command "try{$c=New-Object Net.Sockets.TcpClient;$c.Connect('127.0.0.1',%PORT%);$c.Close();exit 0}catch{exit 1}" >nul 2>&1
if not errorlevel 1 goto :port_busy

rem Server tayyor bo'lgach brauzerni ochish (fon rejimida)
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 120;$i++){try{Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%URL%/healthz' | Out-Null; Start-Process '%URL%'; break}catch{Start-Sleep -Seconds 1}}"

echo.
echo  --------------------------------------------------
echo   Manzil:   %URL%
echo   Brauzer avtomatik ochiladi.
echo.
echo   Kirish:   admin   / Admin12345!     - administrator
echo             teacher / Teacher12345!   - o'qituvchi
echo             usman   / Usman12345!     - talaba
echo.
echo   Tarmoqdagi boshqa kompyuterlardan kirish uchun shu kompyuter IP manzili:
for /f "tokens=2 delims=:" %%i in ('ipconfig ^| findstr /C:"IPv4"') do for /f "tokens=*" %%j in ("%%i") do echo             http://%%j:%PORT%
echo   Windows Brandmauer ruxsat so'rasa, "Ruxsat berish" ni bosing.
echo.
echo   To'xtatish: shu oynada Ctrl+C bosing, oynani yoping yoki toxtatish.bat ni ishga tushiring.
echo  --------------------------------------------------
echo.

if exist "data\stop.request" del /q "data\stop.request" >nul 2>&1
node server.js
rem toxtatish.bat orqali to'xtatilgan bo'lsa - oyna o'zi yopiladi
if exist "data\stop.request" goto :stopped_by_request
echo.
echo  Server to'xtadi.
pause
exit /b 0

:stopped_by_request
del /q "data\stop.request" >nul 2>&1
exit

rem ======================================================== yordamchi bo'limlar

:check_node
set "NODE_OK=0"
set "NODE_FOUND=0"
set "NODE_VER="
set "NODE_MAJOR="
set "NODE_MINOR="
where node >nul 2>&1
if errorlevel 1 exit /b 0
set "NODE_FOUND=1"
for /f "tokens=*" %%v in ('node -v 2^>nul') do set "NODE_VER=%%v"
for /f "tokens=1,2 delims=v." %%a in ("%NODE_VER%") do (
  set "NODE_MAJOR=%%a"
  set "NODE_MINOR=%%b"
)
if not defined NODE_MAJOR exit /b 0
if %NODE_MAJOR% GTR 22 set "NODE_OK=1"
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% GEQ 13 set "NODE_OK=1"
exit /b 0

:install_node
where winget >nul 2>&1
if errorlevel 1 goto :install_msi
echo       winget orqali o'rnatilmoqda...
winget install -e --id OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements
call :refresh_path
call :check_node
if "%NODE_OK%"=="1" exit /b 0
winget upgrade -e --id OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements >nul 2>&1
call :refresh_path
call :check_node
if "%NODE_OK%"=="1" exit /b 0
:install_msi
echo       nodejs.org saytidan yuklab olinmoqda...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\install-node.ps1"
exit /b 0

:refresh_path
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
exit /b 0

:port_busy
powershell -NoProfile -Command "try{Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 '%URL%/healthz' | Out-Null; exit 0}catch{exit 1}" >nul 2>&1
if errorlevel 1 goto :port_other
echo       ILMS allaqachon ishlamoqda - brauzer ochilmoqda: %URL%
start "" "%URL%"
timeout /t 3 >nul
exit /b 0

:port_other
echo.
echo  [XATO] %PORT%-port boshqa dastur tomonidan band.
echo         Boshqa portda ishga tushirish uchun buyruq satrida:
echo             set PORT=3001
echo             ishga_tushirish.bat
goto :fail

:no_project
echo  [XATO] Loyiha fayllari topilmadi.
echo         ZIP arxivni avval to'liq oching: arxivga o'ng tugma - "Extract All" (Hammasini chiqarish),
echo         so'ng ochilgan ilms-pro papkasidagi ishga_tushirish.bat ni ishga tushiring.
goto :fail

:npm_fail
echo.
echo  [XATO] Paketlarni o'rnatib bo'lmadi.
echo         Internet aloqasini tekshiring va ishga_tushirish.bat ni qayta ishga tushiring.
echo         Korporativ tarmoqda proksi bo'lsa:  npm config set proxy http://PROKSI:PORT
goto :fail

:fail
echo.
pause
exit /b 1
