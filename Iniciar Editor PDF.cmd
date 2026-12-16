@echo off
title Editor PDF
cd /d "%~dp0"
if not exist "node_modules" (
  echo Instalando dependencias por primera vez...
  call npm install
)
call npm run dev
pause
