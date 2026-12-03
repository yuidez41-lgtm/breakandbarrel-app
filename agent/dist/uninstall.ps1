# Removes Barrel Agent and its auto-start entry. Settings in %LOCALAPPDATA%\BarrelAgent\agent.json are kept unless you delete the folder.
Get-Process barrel-agent -ErrorAction SilentlyContinue | Stop-Process -Force
Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "BarrelAgent" -ErrorAction SilentlyContinue
Remove-Item (Join-Path $env:LOCALAPPDATA "BarrelAgent\barrel-agent.exe") -Force -ErrorAction SilentlyContinue
Write-Host "Barrel Agent removed."
