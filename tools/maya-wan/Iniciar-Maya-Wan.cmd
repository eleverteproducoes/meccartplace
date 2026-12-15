@echo off
setlocal
chcp 65001 >nul
set "portable=%~dp0"
if not exist "%portable%python_embeded\python.exe" (
  set "portable="
  set /p "portable=Cole o caminho da pasta do ComfyUI Portable, sem aspas: "
)
if not defined portable goto missing
set "portable=%portable:"=%"
if not exist "%portable%\python_embeded\python.exe" goto missing
if not exist "%portable%\ComfyUI\main.py" goto missing
set "preset=leve"
if /I "%~1"=="seguro" set "preset=seguro"
echo Se faltarem pesos, o primeiro uso baixa cerca de 18,1 GB de modelos oficiais.
echo A IA roda no seu PC; nao usa creditos, API paga ou dados da loja.
choice /C SN /N /M "Verificar os modelos e gerar o fundo do Redmi? [S/N] "
if errorlevel 2 exit /b 0
"%portable%\python_embeded\python.exe" "%~dp0wan_local.py" --comfy "%portable%\." --prepare --preset "%preset%"
set "result=%errorlevel%"
pause
exit /b %result%
:missing
echo Nao encontrei Python e ComfyUI Portable na pasta indicada. Veja LEIA-ME.md.
pause
exit /b 1
