# NulKast Browser — Windows 11 Hardened Installer, Shortcut Creator & Security Updater
# Zero Docker required on end-user Windows PCs.
# Fetches the latest official signed Cromite Win64 security release, applies NulKast
# zero-bloat/RAM-saver flags, preserves Google Vault web logins (zero Chrome Sync),
# bundles the local NulKast Hub UI, and creates Desktop + Start Menu / Windows Search shortcuts.

param(
    [string]$InstallDir = "$env:LOCALAPPDATA\NulKastBrowser",
    [switch]$SkipDownload,
    [switch]$NoShortcuts
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "=== NulKast Browser (Windows 11 Installer & Updater) ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path "$InstallDir\nulkast-assets" | Out-Null

# 1. Stage NulKast filter list, Fake-Ad UserScript, default config & bundled Hub WebUI
foreach ($file in @("nulkast-filters.txt", "nulkast-shield.user.js", "nulkast-default-config.json", "nulkast_managed_policy.json")) {
    $src = Join-Path $ScriptDir $file
    if (Test-Path $src) {
        Copy-Item -Force $src "$InstallDir\nulkast-assets\$file"
    }
}
$webuiSrc = Join-Path $ScriptDir "webui"
if (Test-Path $webuiSrc) {
    Copy-Item -Recurse -Force $webuiSrc "$InstallDir\webui"
}

# 2. Fetch latest signed Cromite Win64 security release from GitHub Releases
if (-not $SkipDownload) {
    Write-Host "[1/4] Checking latest official Cromite Win64 security release..." -ForegroundColor Yellow
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/uazo/cromite/releases/latest" -Headers @{ "User-Agent" = "NulKast-Browser-Updater" }
    $asset = $release.assets | Where-Object { $_.name -match "chrome-win\.zip$" } | Select-Object -First 1
    if (-not $asset) {
        throw "Could not find chrome-win.zip asset in latest Cromite release."
    }
    $zipPath = Join-Path $InstallDir "cromite-win64.zip"
    Write-Host "      Downloading $($asset.name) ($($release.tag_name))..."
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath
    Write-Host "[2/4] Extracting signed browser binaries..." -ForegroundColor Yellow
    Expand-Archive -Path $zipPath -DestinationPath "$InstallDir\bin" -Force
    Remove-Item -Force $zipPath
}

# Locate chrome.exe (handles either bin\chrome-win\chrome.exe or bin\chrome.exe)
$ChromeExe = Get-ChildItem -Path "$InstallDir\bin" -Filter "chrome.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $ChromeExe) {
    throw "chrome.exe not found under $InstallDir\bin"
}
# Ensure Windows AppContainer / LPAC Network Service Sandbox has Read+Execute ACLs
# (Prevents network_service_failed_launch -> ERR_NAME_NOT_RESOLVED on portable ZIP installs)
& icacls.exe "$InstallDir" /grant "*S-1-15-2-1:(OI)(CI)RX" /T /Q | Out-Null
$ChromePath = $ChromeExe.FullName
$ProfileDir = Join-Path $InstallDir "profile"
New-Item -ItemType Directory -Force -Path $ProfileDir | Out-Null

# Pre-seed Local State so Cromite uses system/LAN DNS instead of failing on blocked hardcoded DoH (doh.opendns.com)
$LocalStatePath = Join-Path $ProfileDir "Local State"
if (-not (Test-Path $LocalStatePath)) {
    '{"dns_over_https":{"mode":"off","templates":""}}' | Set-Content -Path $LocalStatePath -Encoding UTF8
}
$HubUrl = "file:///" + ((Join-Path $InstallDir "webui\nulkast-hub.html") -replace "\\", "/")

$HardenedArgs = @(
    "--user-data-dir=`"$ProfileDir`"",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-features=PrivacySandboxSettings4,InterestFeedContentSuggestions,OptimizationHints,MediaRouter",
    "--enable-features=HighEfficiencyModeAvailable,BatterySaverModeAvailable",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--no-first-run",
    "`"$HubUrl`""
) -join " "

# 3. Create hardened zero-bloat launcher script
Write-Host "[3/4] Creating hardened launcher..." -ForegroundColor Yellow
$LauncherPath = Join-Path $InstallDir "Launch-NulKastBrowser.cmd"
$LauncherContent = @"
@echo off
setlocal
start "" "$ChromePath" $HardenedArgs %*
"@
Set-Content -Path $LauncherPath -Value $LauncherContent -Encoding ASCII

# 4. Create Windows Desktop & Start Menu (Windows Search) Shortcuts
if (-not $NoShortcuts) {
    Write-Host "[4/4] Creating Desktop & Start Menu (Windows Search) shortcuts..." -ForegroundColor Yellow
    $WshShell = New-Object -ComObject WScript.Shell
    $ShortcutTargets = @(
        (Join-Path ([Environment]::GetFolderPath("Desktop")) "NulKast Browser.lnk"),
        (Join-Path ([Environment]::GetFolderPath("Programs")) "NulKast Browser.lnk")
    )
    foreach ($lnkPath in $ShortcutTargets) {
        $sc = $WshShell.CreateShortcut($lnkPath)
        $sc.TargetPath = $ChromePath
        $sc.Arguments = $HardenedArgs
        $sc.WorkingDirectory = $InstallDir
        $sc.IconLocation = "$ChromePath,0"
        $sc.Description = "NulKast Browser — Modular Privacy, Fake-Ad & Zero-Bloat Chromium"
        $sc.Save()
    }
}

Write-Host "[OK] NulKast Browser installed at: $InstallDir" -ForegroundColor Green
Write-Host "     Desktop & Start Menu (Windows Search) shortcut: NulKast Browser"
Write-Host "     Filter list: $InstallDir\nulkast-assets\nulkast-filters.txt"
Write-Host "     UserScript:  $InstallDir\nulkast-assets\nulkast-shield.user.js"
