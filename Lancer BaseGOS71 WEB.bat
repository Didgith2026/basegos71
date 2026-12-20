@echo off
chcp 65001 >nul
title BaseGOS71 WEB - serveur local
cd /d "%~dp0"
echo.
echo   BaseGOS71 WEB : formation Implantation et trace (S.7.1)
echo   Adresse sur ce PC :  http://localhost:8790
echo   (fermez cette fenetre pour arreter le serveur)
echo.
start "" http://localhost:8790
where python >nul 2>&1 && (python -m http.server 8790) || (py -m http.server 8790)
pause
