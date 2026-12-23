<#
  VITROS · The Whiteboard — self-healing server installer
  One line, run as the user who will use the dashboard (no admin needed):
    irm https://raw.githubusercontent.com/jmw7629/vitros-web-dashboard/server-install/server/Install-VitrosDashboard.ps1 | iex
  Re-run the same line any time: it fetches the newest build + fixes and repairs the install in place.
  Ends by opening a pre-filled GitHub issue with a diagnostic report (no secrets, no hostnames) so Claude can fix anything that failed.
#>
param([int]$Port = 4173, [switch]$NoReport)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Owner = 'jmw7629'; $Repo = 'vitros-web-dashboard'; $Branch = 'server-install'
$Raw = "https://raw.githubusercontent.com/$Owner/$Repo/$Branch/server"
$SiteZip = "https://github.com/$Owner/$Repo/archive/refs/heads/gh-pages.zip"
$Dest = Join-Path $env:LOCALAPPDATA 'VITROS'
$Tmp = Join-Path $env:TEMP ('vitros-' + [guid]::NewGuid().ToString('N').Substring(0,8))
$Steps = New-Object System.Collections.Generic.List[object]
$script:Fatal = $null

function Step($name, [scriptblock]$body) {
  $t = [Diagnostics.Stopwatch]::StartNew()
  try { $out = & $body; $Steps.Add([pscustomobject]@{ step=$name; ok=$true; ms=$t.ElapsedMilliseconds; info="$out" }); Write-Host ("  OK   {0}  {1}" -f $name, $out) -ForegroundColor Green; return $true }
  catch { $m = $_.Exception.Message -replace '[\r\n]+',' '; $Steps.Add([pscustomobject]@{ step=$name; ok=$false; ms=$t.ElapsedMilliseconds; info=$m }); Write-Host ("  FAIL {0}  {1}" -f $name, $m) -ForegroundColor Red; return $false }
}
function Fix($name, [scriptblock]$body) { Write-Host "  fix  $name" -ForegroundColor Yellow; try { & $body | Out-Null; $Steps.Add([pscustomobject]@{ step="fix: $name"; ok=$true; ms=0; info='' }) } catch { $Steps.Add([pscustomobject]@{ step="fix: $name"; ok=$false; ms=0; info=$_.Exception.Message }) } }

Write-Host "`nVITROS · The Whiteboard installer`n" -ForegroundColor Cyan

# ---------- 1. preflight + auto-fixes ----------
Step 'PowerShell version' { if ($PSVersionTable.PSVersion.Major -lt 5) { throw "PowerShell 5.1+ required, found $($PSVersionTable.PSVersion)" }; "$($PSVersionTable.PSVersion)" } | Out-Null
Step 'TLS 1.2 + system proxy' {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $p = [Net.WebRequest]::DefaultWebProxy; if ($p) { $p.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials }
  if ($p -and $p.GetProxy('https://github.com').Host -ne 'github.com') { "proxy: $($p.GetProxy('https://github.com').Host)" } else { 'direct' }
} | Out-Null
$net = Step 'Reach github.com' { (Invoke-WebRequest "$Raw/VERSION" -UseBasicParsing -TimeoutSec 20).Content.Trim() }
$convex = Step 'Reach Convex backend' { $r = Invoke-WebRequest 'https://youthful-cat-318.convex.cloud/version' -UseBasicParsing -TimeoutSec 20; "HTTP $($r.StatusCode)" }
if (-not $net) { $script:Fatal = 'github.com unreachable — the installer cannot download the build. Corporate proxy/allowlist needs github.com and raw.githubusercontent.com.' }

# ---------- 2. fetch newest server scripts + site build ----------
if (-not $script:Fatal) {
  New-Item -ItemType Directory -Force $Tmp | Out-Null
  Step 'Download server scripts' { foreach ($f in 'Serve-Vitros.ps1','Uninstall-VitrosDashboard.ps1','VERSION') { Invoke-WebRequest "$Raw/$f" -OutFile (Join-Path $Tmp $f) -UseBasicParsing -TimeoutSec 30 }; 'ok' } | Out-Null
  $dl = Step 'Download production build (gh-pages)' { Invoke-WebRequest $SiteZip -OutFile (Join-Path $Tmp 'site.zip') -UseBasicParsing -TimeoutSec 120; '{0:N1} MB' -f ((Get-Item (Join-Path $Tmp 'site.zip')).Length/1MB) }
  if (-not $dl) { $script:Fatal = 'Could not download the site build from GitHub.' }
}
if (-not $script:Fatal) {
  Step 'Unpack + sanity-check build' {
    Expand-Archive (Join-Path $Tmp 'site.zip') (Join-Path $Tmp 'x') -Force
    $src = Get-ChildItem (Join-Path $Tmp 'x') -Directory | Select-Object -First 1
    if (-not (Test-Path (Join-Path $src.FullName 'index.html'))) { throw 'index.html missing in gh-pages archive' }
    if (-not (Test-Path (Join-Path $src.FullName 'assets'))) { throw 'assets/ missing in gh-pages archive' }
    Remove-Item (Join-Path $src.FullName 'CNAME') -ErrorAction SilentlyContinue
    if (-not (Test-Path (Join-Path $src.FullName '404.html'))) { Copy-Item (Join-Path $src.FullName 'index.html') (Join-Path $src.FullName '404.html') }
    $leak = Get-ChildItem (Join-Path $src.FullName 'assets') -Filter *.js | Select-String -Pattern '(^|[^A-Za-z0-9_])sk-(proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}' -List
    if ($leak) { throw 'Refusing to install: build contains what looks like an API key' }
    $script:SiteSrc = $src.FullName; (Get-ChildItem $src.FullName -Recurse -File).Count.ToString() + ' files'
  } | Out-Null
}

# ---------- 3. install (atomic swap) ----------
if (-not $script:Fatal -and $script:SiteSrc) {
  Step 'Install to %LOCALAPPDATA%\VITROS' {
    New-Item -ItemType Directory -Force $Dest | Out-Null
    $new = Join-Path $Dest 'site.new'; $old = Join-Path $Dest 'site.old'
    Remove-Item $new,$old -Recurse -Force -ErrorAction SilentlyContinue
    Copy-Item $script:SiteSrc $new -Recurse
    if (Test-Path (Join-Path $Dest 'site')) { Rename-Item (Join-Path $Dest 'site') 'site.old' }
    Rename-Item $new 'site'; Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue
    foreach ($f in 'Serve-Vitros.ps1','Uninstall-VitrosDashboard.ps1','VERSION') { Copy-Item (Join-Path $Tmp $f) $Dest -Force }
    $Dest
  } | Out-Null
}

# ---------- 4. port, server, autostart ----------
$serve = Join-Path $Dest 'Serve-Vitros.ps1'
if (-not $script:Fatal) {
  Step 'Pick a free port' {
    $tried = @()
    foreach ($p in @($Port, 4174, 4175, 8081, 8090)) {
      $busy = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
      $ours = $busy -and (Get-CimInstance Win32_Process -Filter "ProcessId=$($busy[0].OwningProcess)" -ErrorAction SilentlyContinue).CommandLine -like '*Serve-Vitros*'
      if (-not $busy -or $ours) { $script:Port = $p; break } else { $tried += $p }
    }
    if ($tried.Count) { "port $script:Port (busy: $($tried -join ','))" } else { "port $script:Port" }
  } | Out-Null
  # stop our own old server(s) so the new build is served
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*Serve-Vitros.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500

  $open = Join-Path $Dest 'Open-VitrosDashboard.ps1'
  @"
if (-not (Test-NetConnection localhost -Port $script:Port -InformationLevel Quiet -WarningAction SilentlyContinue)) {
  Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',"`"$serve`"",'-Port','$script:Port')
  Start-Sleep 2
}
Start-Process "http://localhost:$script:Port/"
"@ | Set-Content -Encoding ascii $open
  $launch = Join-Path $Dest 'Open-VitrosDashboard.cmd'
  "@echo off`r`npowershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"%~dp0Open-VitrosDashboard.ps1`"`r`n" | Set-Content -Encoding ascii $launch

  $task = Step 'Register logon task' {
    $a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$serve`" -Port $script:Port"
    $tr = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $st = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable
    Register-ScheduledTask -TaskName 'VITROS Dashboard' -Action $a -Trigger $tr -Settings $st -Force | Out-Null
    Start-ScheduledTask -TaskName 'VITROS Dashboard'; 'VITROS Dashboard (at logon)'
  }
  if (-not $task) {
    Fix 'Scheduled tasks blocked → Startup-folder shortcut + start now' {
      $ws = New-Object -ComObject WScript.Shell
      $l = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'VITROS Dashboard server.lnk'))
      $l.TargetPath = 'powershell.exe'; $l.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$serve`" -Port $script:Port"; $l.Save()
      Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',"`"$serve`"",'-Port',"$script:Port")
    }
  }
  Step 'Desktop shortcut' {
    $ws = New-Object -ComObject WScript.Shell
    $l = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'VITROS Dashboard.lnk'))
    $l.TargetPath = $launch; $l.WorkingDirectory = $Dest; $l.WindowStyle = 7; $l.IconLocation = "$env:SystemRoot\System32\SHELL32.dll,13"; $l.Save(); 'VITROS Dashboard.lnk'
  } | Out-Null

  # ---------- 5. self-test ----------
  $up = $false
  foreach ($i in 1..10) { try { $r = Invoke-WebRequest "http://localhost:$script:Port/" -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { $up = $true; break } } catch { Start-Sleep 1 } }
  Step 'Self-test: index served' { if (-not $up) { throw "no HTTP 200 from localhost:$script:Port after 10 s" }; 'HTTP 200' } | Out-Null
  Step 'Self-test: SPA deep link + manifest' {
    $a = Invoke-WebRequest "http://localhost:$script:Port/rem/whiteboard" -UseBasicParsing -TimeoutSec 5
    $b = Invoke-WebRequest "http://localhost:$script:Port/manifest.webmanifest" -UseBasicParsing -TimeoutSec 5
    if ($a.StatusCode -ne 200 -or $b.Headers['Content-Type'] -notlike 'application/manifest*') { throw 'deep link or manifest content-type wrong' }; 'ok'
  } | Out-Null
  if ($up) { Start-Process "http://localhost:$script:Port/" }
}

# ---------- 6. report ----------
Remove-Item $Tmp -Recurse -Force -ErrorAction SilentlyContinue
$ok = ($Steps | Where-Object { -not $_.ok }).Count -eq 0 -and -not $script:Fatal
$ver = if (Test-Path (Join-Path $Dest 'VERSION')) { (Get-Content (Join-Path $Dest 'VERSION') -Raw).Trim() } else { '?' }
$report = [ordered]@{
  result = if ($ok) { 'OK' } else { 'NEEDS FIX' }; installer = $ver; when = (Get-Date).ToString('s'); port = $script:Port
  os = (Get-CimInstance Win32_OperatingSystem).Caption; ps = "$($PSVersionTable.PSVersion)"; fatal = $script:Fatal
  steps = @($Steps | ForEach-Object { "$(if($_.ok){'OK'}else{'FAIL'}) | $($_.step) | $($_.info)" })
}
$json = $report | ConvertTo-Json -Depth 4
$json | Set-Content -Encoding utf8 (Join-Path $Dest 'install-report.json')
Write-Host "`n$(if ($ok) {'INSTALLED'} else {'INSTALL NEEDS A FIX'}) · http://localhost:$script:Port · report: $Dest\install-report.json" -ForegroundColor $(if ($ok) {'Green'} else {'Yellow'})

if (-not $NoReport) {
  $title = "[SERVER] install report $(Get-Date -Format 'yyyy-MM-dd HH:mm') · $($report.result)"
  $body = "<!-- vitros-server-install-report -->`n``````json`n$json`n``````"
  $url = "https://github.com/$Owner/$Repo/issues/new?title=$([uri]::EscapeDataString($title))&labels=server-install&body=$([uri]::EscapeDataString($body))"
  if ($url.Length -gt 7500) {
    $short = "<!-- vitros-server-install-report -->`nReport too long for the URL - paste the contents of $Dest\install-report.json below.`n"
    $url = "https://github.com/$Owner/$Repo/issues/new?title=$([uri]::EscapeDataString($title))&labels=server-install&body=$([uri]::EscapeDataString($short))"
  }
  Write-Host 'Opening GitHub to post the report (review it, then click Submit new issue). Claude watches that label.' -ForegroundColor Cyan
  Start-Process $url
}
