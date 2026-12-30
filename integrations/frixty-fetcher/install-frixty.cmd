@echo off
setlocal
set "PS_SCRIPT=%TEMP%\avantgarde-frixty-setup.ps1"
echo Preparation du partage video Avant-gardE...
echo Le moteur Frixty sera telecharge depuis le depot officiel GitHub.
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { Invoke-WebRequest -UseBasicParsing -Uri 'https://avantgarde-france.github.io/integrations/frixty-fetcher/install-frixty.ps1' -OutFile '%PS_SCRIPT%'; & '%PS_SCRIPT%' } catch { Write-Host $_ -ForegroundColor Red; Read-Host 'Appuie sur Entree pour fermer'; exit 1 }"
endlocal
