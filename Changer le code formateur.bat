@echo off
chcp 65001 >nul
title BaseGOS71 WEB - code formateur
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0outils\changer_code_formateur.ps1" %*
echo.
echo   Appuyez sur une touche pour fermer cette fenetre.
pause >nul
