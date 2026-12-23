# VITROS REM Dashboard — local static server (no Node, no IIS; built-in .NET HttpListener)
param([int]$Port = 4173, [string]$Root = (Join-Path $PSScriptRoot 'site'))
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path $Root).Path
$mime = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'
  '.json'='application/json'; '.webmanifest'='application/manifest+json'; '.png'='image/png'; '.jpg'='image/jpeg'
  '.svg'='image/svg+xml'; '.ico'='image/x-icon'; '.woff'='font/woff'; '.woff2'='font/woff2'; '.wasm'='application/wasm'; '.map'='application/json' }
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$Port/")
$l.Start()
Write-Host "VITROS Dashboard → http://localhost:$Port   (root: $Root)  Ctrl+C to stop" -ForegroundColor Green
try {
  while ($l.IsListening) {
    $ctx = $l.GetContext(); $req = $ctx.Request; $res = $ctx.Response
    try {
      $rel = [Uri]::UnescapeDataString($req.Url.AbsolutePath).TrimStart('/')
      $path = [IO.Path]::GetFullPath((Join-Path $Root $rel))
      if (-not $path.StartsWith($Root) -or -not (Test-Path $path -PathType Leaf)) {
        if ([IO.Path]::GetExtension($rel)) { $res.StatusCode = 404; $path = Join-Path $Root '404.html' }
        else { $path = Join-Path $Root 'index.html' }   # SPA deep links
      }
      $ext = [IO.Path]::GetExtension($path).ToLower()
      $res.ContentType = if ($mime[$ext]) { $mime[$ext] } else { 'application/octet-stream' }
      $res.Headers['Cache-Control'] = if ($rel -like 'assets/*') { 'public, max-age=31536000, immutable' } else { 'no-cache' }
      $res.Headers['X-Content-Type-Options'] = 'nosniff'
      $res.Headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
      $bytes = [IO.File]::ReadAllBytes($path)
      $res.ContentLength64 = $bytes.Length; $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } catch { $res.StatusCode = 500 } finally { $res.OutputStream.Close() }
  }
} finally { $l.Stop() }
