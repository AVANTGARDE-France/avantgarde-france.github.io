# Installation Frixty Fetcher pour le partage vidéo Avant-gardE
$ErrorActionPreference = "Stop"
$release = "v1.0.0"
$base = "https://github.com/ilobaak/frixty-fetcher"
$installerUrl = "$base/releases/download/$release/installer-windows.exe"
$sourceUrl = "$base/archive/refs/tags/$release.zip"
$expectedHash = "9d88f2bba4755bcfc58d03aba3a4a6a3dfa2cb1477ded19dbc89ed96ab4dc103"
$extensionKey = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA3c8ywKpJxnYwraCPSUPrEmxt5QavTZJixpY8sT33HlviSKrUc5BzQ6F4gYQ7r0LUjVt1UWIOvHZO4kyhBg1n3dBtJL5dCEwUBkfYIAUuQsaVeEtioVBNYRfHpV2s9aztzzLoRwlHpj4mkjAa8xFX/QKDDtNPBP79FtX+dpRyKJHrkWafPxsVLhtddrNvhpWTWmMhygnSlU+XZ4jRl5faYfPR6OoT0mXK8RPZaNYiI6c1FQyH6lViOn4oKkgYsrUi/RkZpX8VVDOmTWzvLq3WxB/+tkoiegsGH4aZefRqH8fpq1X2v0X0cVIMG1V71SZGHnejQ1OMcooPUg4B8o8dtwIDAQAB"

if ($env:OS -ne "Windows_NT") { throw "Cet installateur est réservé à Windows." }
if (-not [Environment]::Is64BitOperatingSystem) { throw "Frixty Fetcher nécessite Windows 64 bits." }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$root = Join-Path $env:LOCALAPPDATA "Avantgarde\FrixtyFetcher"
$work = Join-Path $env:TEMP ("Avantgarde-Frixty-" + [guid]::NewGuid().ToString("N"))
$installer = Join-Path $work "installer-windows.exe"
$archive = Join-Path $work "frixty-fetcher.zip"
$extract = Join-Path $work "source"
$extensionTarget = Join-Path $root "extension"
New-Item -ItemType Directory -Force -Path $work,$root | Out-Null

try {
    Write-Host "1/4 - Téléchargement du moteur officiel Frixty (environ 232 Mo)..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $installerUrl -OutFile $installer
    $actualHash = (Get-FileHash -Path $installer -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) { throw "La vérification SHA-256 du programme Frixty a échoué. Aucun programme n'a été lancé." }

    Write-Host "2/4 - Récupération de l'extension officielle..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $sourceUrl -OutFile $archive
    Expand-Archive -LiteralPath $archive -DestinationPath $extract -Force
    $extensionSource = Join-Path $extract "frixty-fetcher-$release\extension"
    $manifestPath = Join-Path $extensionSource "manifest.json"
    if (-not (Test-Path $manifestPath)) { throw "Le dossier de l'extension officielle est introuvable." }

    $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    if ($manifest.key -ne $extensionKey) { throw "La clé de l'extension Frixty ne correspond pas à celle attendue. Arrêt par sécurité." }

    $manifest.host_permissions = @($manifest.host_permissions | Where-Object { $_ -ne "https://avantgarde-france.github.io/*" }) + "https://avantgarde-france.github.io/*"
    $manifest.content_scripts = @($manifest.content_scripts | Where-Object {
        -not (@($_.matches) -contains "https://avantgarde-france.github.io/*")
    })
    $manifest.content_scripts += [pscustomobject]@{
        matches = @("https://avantgarde-france.github.io/*")
        js = @("avantgarde-bridge.js")
        run_at = "document_start"
    }

    $bridge = @'
(() => {
  "use strict";
  const SITE_ORIGIN = "https://avantgarde-france.github.io";
  const CHANNEL = "avantgarde-frixty";
  window.addEventListener("message", event => {
    const message = event.data;
    if (event.source !== window || event.origin !== SITE_ORIGIN || !message ||
        message.channel !== CHANNEL || message.type !== "download-youtube") return;
    let parsed;
    try { parsed = new URL(message.url); } catch (_) {
      window.postMessage({channel:CHANNEL,requestId:message.requestId,ok:false,error:"Adresse YouTube invalide."},SITE_ORIGIN); return;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./,"").replace(/^m\./,"");
    if (host !== "youtube.com" && host !== "youtu.be" && host !== "youtube-nocookie.com") {
      window.postMessage({channel:CHANNEL,requestId:message.requestId,ok:false,error:"Adresse YouTube non autorisée."},SITE_ORIGIN); return;
    }
    if (typeof message.requestId !== "string" || !/^ag-[a-f0-9-]{36}$/i.test(message.requestId)) return;
    chrome.runtime.sendMessage({type:"yt:trigger-fetch",url:parsed.href,currentTime:0}, response => {
      const runtimeError = chrome.runtime.lastError;
      const error = runtimeError ? "Frixty ne répond pas : " + runtimeError.message :
        (!response || !response.ok ? (response && response.error ? "Frixty : " + response.error : "Frixty n'a pas répondu à la commande YouTube.") : "");
      window.postMessage({channel:CHANNEL,requestId:message.requestId,ok:!error,error},SITE_ORIGIN);
    });
  });
})();
'@
    Set-Content -LiteralPath (Join-Path $extensionSource "avantgarde-bridge.js") -Value $bridge -Encoding UTF8
    $manifest | ConvertTo-Json -Depth 100 | Set-Content -LiteralPath $manifestPath -Encoding UTF8

    if (Test-Path $extensionTarget) {
        $backup = "$extensionTarget-backup-" + (Get-Date -Format "yyyyMMddHHmmss")
        Move-Item -LiteralPath $extensionTarget -Destination $backup
        Write-Host "Ancienne copie sauvegardée : $backup"
    }
    Copy-Item -LiteralPath $extensionSource -Destination $extensionTarget -Recurse

    Write-Host "3/4 - Installation du moteur local Frixty..." -ForegroundColor Cyan
    Write-Host "Confirme l'installation dans la fenêtre Frixty avec Y puis Entrée."
    $process = Start-Process -FilePath $installer -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "L'installation Frixty s'est terminée avec le code $($process.ExitCode)." }

    Write-Host "4/4 - Ouverture de la page des extensions Edge..." -ForegroundColor Cyan
    Start-Process explorer.exe -ArgumentList ('"' + $extensionTarget + '"')
    $pf86 = [Environment]::GetEnvironmentVariable("ProgramFiles(x86)")
    $edgeCandidates = @(
        (Join-Path $pf86 "Microsoft\Edge\Application\msedge.exe"),
        (Join-Path $env:ProgramFiles "Microsoft\Edge\Application\msedge.exe"),
        (Join-Path $env:LOCALAPPDATA "Microsoft\Edge\Application\msedge.exe")
    )
    $edgeExe = $edgeCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    if ($edgeExe) { Start-Process -FilePath $edgeExe -ArgumentList "edge://extensions" }
    else { Write-Host "Ouvre Edge puis saisis edge://extensions dans la barre d'adresse." }

    Write-Host ""
    Write-Host "Dernière étape dans Edge :" -ForegroundColor Green
    Write-Host "1. Active le Mode développeur."
    Write-Host "2. Clique sur Charger l'extension non empaquetée."
    Write-Host "3. Sélectionne le dossier qui vient de s'ouvrir dans l'Explorateur."
    Write-Host "4. Recharge Avant-gardE."
    Write-Host "Le réglage YouTube de Frixty doit être sur Téléchargement intégré pour éviter le choix manuel des formats."
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Read-Host "Appuie sur Entrée pour fermer"
