@echo off
chcp 65001 >nul
title Publier sur GitHub
echo.
echo   Publication du site BaseGOS71 WEB sur GitHub
echo   (codes d'acces copies depuis l'espace formateur + modifications du site)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0outils\publier.ps1" %*
echo.
echo   Appuyez sur une touche pour fermer cette fenetre.
pause >nul
