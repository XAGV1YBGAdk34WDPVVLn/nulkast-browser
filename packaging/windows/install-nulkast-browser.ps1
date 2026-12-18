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
$webuiDst = Join-Path $InstallDir "webui"
if ((Test-Path $webuiSrc) -and ($webuiSrc.TrimEnd('\') -ine $webuiDst.TrimEnd('\'))) {
    Copy-Item -Recurse -Force $webuiSrc $webuiDst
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
    if ($asset.digest -and $asset.digest -like "sha256:*") {
        $expectedHash = ($asset.digest -split ":", 2)[1].ToLowerInvariant()
        $actualHash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualHash -ne $expectedHash) {
            Remove-Item -Force $zipPath
            throw "SHA-256 verification failed for $($asset.name)! Expected=$expectedHash Actual=$actualHash"
        }
        Write-Host "      SHA-256 verified: $actualHash" -ForegroundColor Green
    }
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

# Ensure Local State disables Cromite's hardcoded strict DoH (doh.opendns.com) even on existing profiles
$LocalStatePath = Join-Path $ProfileDir "Local State"
if (Test-Path $LocalStatePath) {
    try {
        $ls = Get-Content -Path $LocalStatePath -Raw -Encoding UTF8 | ConvertFrom-Json
        $dohTemplates = if ($ls.dns_over_https) { [string]$ls.dns_over_https.templates } else { "" }
        if (-not $ls.dns_over_https -or $dohTemplates -match "doh\.opendns\.com") {
            $ls | Add-Member -NotePropertyName "dns_over_https" -NotePropertyValue ([PSCustomObject]@{ mode = "off"; templates = "" }) -Force
            ($ls | ConvertTo-Json -Depth 16 -Compress) | Set-Content -Path $LocalStatePath -Encoding UTF8
        }
    } catch {
        '{"dns_over_https":{"mode":"off","templates":""}}' | Set-Content -Path $LocalStatePath -Encoding UTF8
    }
} else {
    '{"dns_over_https":{"mode":"off","templates":""}}' | Set-Content -Path $LocalStatePath -Encoding UTF8
}
$WebUiDir = Join-Path $InstallDir "webui"
$AdBlockerDir = Join-Path $InstallDir "adblocker"
$ExtPaths = if (Test-Path (Join-Path $AdBlockerDir "manifest.json")) { "$WebUiDir,$AdBlockerDir" } else { $WebUiDir }

# Seed native browser preferences (no extension hacks):
# - Disable Cromite's built-in adblocker so NulKast Shield + NulKast-Block own all filtering without badblock_lite conflicts
# - Set history.expire_days_threshold = 65535 ("Keep forever") to short-circuit Cromite v153 Issue #3056 history expirer bug
# - Set session.restore_on_startup = 1 ("Continue where you left off") so open tabs survive restarts
$PrefsPath = Join-Path $ProfileDir "Default\Preferences"
if (Test-Path $PrefsPath) {
    try {
        $prefs = Get-Content -Path $PrefsPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($prefs.filtering -and $prefs.filtering.configurations -and $prefs.filtering.configurations.adblock) {
            $prefs.filtering.configurations.adblock.enabled = $false
        }
        if (-not $prefs.history) {
            $prefs | Add-Member -NotePropertyName "history" -NotePropertyValue ([PSCustomObject]@{}) -Force
        }
        $prefs.history | Add-Member -NotePropertyName "expire_days_threshold" -NotePropertyValue 65535 -Force
        $prefs.history | Add-Member -NotePropertyName "saving_disabled" -NotePropertyValue $false -Force
        if (-not $prefs.session) {
            $prefs | Add-Member -NotePropertyName "session" -NotePropertyValue ([PSCustomObject]@{}) -Force
        }
        $prefs.session | Add-Member -NotePropertyName "restore_on_startup" -NotePropertyValue 1 -Force
        ($prefs | ConvertTo-Json -Depth 32 -Compress) | Set-Content -Path $PrefsPath -Encoding UTF8
    } catch {}
}

$HardenedArgs = @(
    "--user-data-dir=`"$ProfileDir`"",
    "--load-extension=`"$ExtPaths`"",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-features=PrivacySandboxSettings4,InterestFeedContentSuggestions,OptimizationHints,MediaRouter,DocumentIsolationPolicy,StrictOriginIsolation",
    "--enable-features=HighEfficiencyModeAvailable,BatterySaverModeAvailable",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--no-first-run"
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
