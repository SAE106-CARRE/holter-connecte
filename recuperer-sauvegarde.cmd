@echo off
rem Copie sur le PC les sauvegardes chiffrees de la Raspberry Pi (S13).
rem   recuperer-sauvegarde.cmd                      (raspberrypi.local)
rem   recuperer-sauvegarde.cmd pi@192.168.1.41      (autre adresse)
rem Les fichiers restent chiffres : outils\restaurer-sauvegarde.js les ouvre.
setlocal
set "PI=%~1"
if "%PI%"=="" set "PI=pi@raspberrypi.local"
set "DOSSIER=%USERPROFILE%\holter-sauvegardes"
if not exist "%DOSSIER%" mkdir "%DOSSIER%"
scp -p "%PI%:holter-connecte/sauvegardes/holter-*.db.chiffre" "%DOSSIER%"
if errorlevel 1 (
  echo ECHEC : Raspberry Pi injoignable, ou aucune sauvegarde sur la Pi.
  exit /b 1
)
echo OK : sauvegardes copiees dans %DOSSIER%
dir /b /o-n "%DOSSIER%\holter-*.db.chiffre"
