# NulKast Browser — Windows 11 Hardened Provisioner & Security Updater
# Zero Docker required on end-user Windows PCs.
# Fetches the latest official signed Cromite Win64 security release, applies NulKast
# zero-bloat/RAM-saver flags, preserves Google Vault web logins (zero Chrome Sync),
# and stages NulKast filter lists + DocumentStart Fake-Ad UserScript.

param(
    [string]$InstallDir = "$env:LOCALAPPDATA\NulKastBrowser",
    [switch]$SkipDownload
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "=== NulKast Browser (Windows 11 Provisioner) ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path "$InstallDir\nulkast-assets" | Out-Null

# 1. Stage NulKast filter list, Fake-Ad UserScript, and default config
foreach ($file in @("nulkast-filters.txt", "nulkast-shield.user.js", "nulkast-default-config.json", "nulkast_managed_policy.json")) {
    $src = Join-Path $ScriptDir $file
    if (Test-Path $src) {
        Copy-Item -Force $src "$InstallDir\nulkast-assets\$file"
    }
}

# 2. Fetch latest signed Cromite Win64 security release from GitHub Releases
if (-not $SkipDownload) {
    Write-Host "[1/3] Checking latest official Cromite Win64 security release..." -ForegroundColor Yellow
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/uazo/cromite/releases/latest" -Headers @{ "User-Agent" = "NulKast-Browser-Updater" }
    $asset = $release.assets | Where-Object { $_.name -match "chrome-win\.zip$" } | Select-Object -First 1
    if (-not $asset) {
        throw "Could not find chrome-win.zip asset in latest Cromite release."
    }
    $zipPath = Join-Path $InstallDir "cromite-win64.zip"
    Write-Host "      Downloading $($asset.name) ($($release.tag_name))..."
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath
    Expand-Archive -Path $zipPath -DestinationPath "$InstallDir\bin" -Force
    Remove-Item -Force $zipPath
}

# 3. Create hardened zero-bloat launcher script (RAM saver, no prefetch, WebRTC safe, zero sync)
$LauncherPath = Join-Path $InstallDir "Launch-NulKastBrowser.cmd"
$LauncherContent = @"
@echo off
setlocal
set "NK_BIN=%~dp0bin\chrome-win\chrome.exe"
set "NK_PROFILE=%~dp0profile"
start "" "%NK_BIN%" ^
  --user-data-dir="%NK_PROFILE%" ^
  --disable-background-networking ^
  --disable-sync ^
  --disable-features=PrivacySandboxSettings4,InterestFeedContentSuggestions,OptimizationHints,MediaRouter ^
  --enable-features=HighEfficiencyModeAvailable,BatterySaverModeAvailable ^
  --force-webrtc-ip-handling-policy=disable_non_proxied_udp ^
  --no-first-run ^
  %*
"@
Set-Content -Path $LauncherPath -Value $LauncherContent -Encoding ASCII

Write-Host "[OK] NulKast Browser staged at: $InstallDir" -ForegroundColor Green
Write-Host "     1. Launch via: $LauncherPath"
Write-Host "     2. In Settings -> Adblock Plus -> Custom Filters, import: $InstallDir\nulkast-assets\nulkast-filters.txt"
Write-Host "     3. In Settings -> User Scripts, enable & load: $InstallDir\nulkast-assets\nulkast-shield.user.js"
