# Installs Barrel Agent for the current Windows user and starts it at every login.
# Right-click this file and choose "Run with PowerShell" (no admin needed).
$ErrorActionPreference = "Stop"
$dir = Join-Path $env:LOCALAPPDATA "BarrelAgent"
$src = Join-Path $PSScriptRoot "barrel-agent.exe"
if (-not (Test-Path $src)) { throw "barrel-agent.exe must be next to install.ps1" }

Get-Process barrel-agent -ErrorAction SilentlyContinue | Stop-Process -Force
New-Item -ItemType Directory -Force $dir | Out-Null
Copy-Item $src (Join-Path $dir "barrel-agent.exe") -Force

# start automatically when this user signs in
$run = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
Set-ItemProperty -Path $run -Name "BarrelAgent" -Value ('"' + (Join-Path $dir "barrel-agent.exe") + '"')

Start-Process (Join-Path $dir "barrel-agent.exe") -WindowStyle Hidden
Start-Sleep -Seconds 2

$cfg = Join-Path $dir "agent.json"
$token = (Get-Content $cfg -Raw | ConvertFrom-Json).token
Set-Clipboard -Value $token
Write-Host ""
Write-Host "Barrel Agent is installed and running." -ForegroundColor Green
Write-Host "Pairing token (copied to your clipboard):"
Write-Host "  $token" -ForegroundColor Yellow
Write-Host "In the POS app open Settings > Barrel Agent and paste it in."
Write-Host ""
Read-Host "Press Enter to close"
