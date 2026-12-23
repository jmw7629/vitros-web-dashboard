Unregister-ScheduledTask -TaskName 'VITROS Dashboard' -Confirm:$false -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*Serve-Vitros.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Remove-Item -Recurse -Force (Join-Path $env:LOCALAPPDATA 'VITROS') -ErrorAction SilentlyContinue
Remove-Item -Force (Join-Path ([Environment]::GetFolderPath('Desktop')) 'VITROS Dashboard.lnk') -ErrorAction SilentlyContinue
Write-Host 'VITROS Dashboard removed.'
