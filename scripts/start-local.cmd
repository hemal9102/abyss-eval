@echo off
setlocal
cd /d "%~dp0.."
where node >nul 2>nul
if errorlevel 1 set PATH=C:\Program Files\nodejs;%PATH%
if not exist node_modules (
  echo Устанавливаю зависимости...
  call npm install --no-audit --no-fund || goto :error
)
if not exist .env (
  copy .env.example .env >nul
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))" > .secret.tmp
  node -e "console.log(require('crypto').randomBytes(12).toString('hex'))" > .admin.tmp
  powershell -NoProfile -Command "$p='.env'; $s=(Get-Content .secret.tmp -Raw).Trim(); $a=(Get-Content .admin.tmp -Raw).Trim(); $t=Get-Content $p -Raw; $t=$t -replace 'AUTH_SECRET=replace_me_48_bytes_hex',('AUTH_SECRET='+$s); $t=$t -replace 'ADMIN_PASSWORD=change-this-now',('ADMIN_PASSWORD='+$a); [IO.File]::WriteAllText((Resolve-Path $p),$t,(New-Object Text.UTF8Encoding($false)))"
  del .secret.tmp
  echo.
  echo Создан .env, сгенерирован AUTH_SECRET.
  for /f "usebackq delims=" %%a in (".admin.tmp") do echo Админ: admin@abyss.ai / %%a
  del .admin.tmp
  echo Вставь PROVIDER_API_KEY или поставь DEMO_MODE=1.
  echo.
)
python backend\scripts\ensure.py
if errorlevel 1 call npm run seed || goto :error
where python >nul 2>nul
if errorlevel 1 (
  echo.
  echo Python не найден — API не запустится, чат и вход будут недоступны.
  echo Установи Python 3.12+ и выполни: pip install -r backend\requirements.txt
) else (
  start "ABYSS API" cmd /c "python backend\run.py"
  timeout /t 3 >nul
)
start "" http://localhost:3000
call npm run dev
goto :eof
:error
echo Ошибка запуска.
pause
