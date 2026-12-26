# Start a lightweight local HTTP server so your phone can open BASS LAB over Wi-Fi.
param(
  [int]$Port = 8080
)

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path

# Find local LAN IPv4 address
$LanIp = (Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
  Select-Object -First 1 -ExpandProperty IPAddress)

Write-Host ""
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  BASS LAB - 贝斯练琴助手 (手机局域网预览服务)" -ForegroundColor Yellow
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  本机预览: http://localhost:$Port" -ForegroundColor Green
if ($LanIp) {
  Write-Host "  手机访问 (同一Wi-Fi): http://${LanIp}:$Port" -ForegroundColor Green
} else {
  Write-Host "  未检测到局域网 IP，请运行 ipconfig 查看本机 IPv4 地址。" -ForegroundColor DarkYellow
}
Write-Host "  提示: 手机浏览器打开后可选择「添加到主屏幕」，即可全屏像原生 App 一样使用！" -ForegroundColor Gray
Write-Host "  按 Ctrl+C 停止服务" -ForegroundColor DarkGray
Write-Host ""

Set-Location $RootDir

if (Get-Command python -ErrorAction SilentlyContinue) {
  python -m http.server $Port --bind 0.0.0.0
} elseif (Get-Command npx -ErrorAction SilentlyContinue) {
  npx --yes http-server . -p $Port -a 0.0.0.0
} else {
  Write-Host "未检测到 python 或 npx，正在使用 PowerShell 内置简易服务器 (仅支持 localhost，如需局域网访问请安装 Python 或 Node.js)..." -ForegroundColor Yellow
  $listener = New-Object System.Net.HttpListener
  $listener.Prefixes.Add("http://localhost:$Port/")
  $listener.Start()
  $mimeTypes = @{
    '.html' = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'application/javascript; charset=utf-8'
    '.json' = 'application/manifest+json; charset=utf-8'
    '.svg'  = 'image/svg+xml'
  }
  try {
    while ($listener.IsListening) {
      $ctx = $listener.GetContext()
      $relPath = $ctx.Request.Url.LocalPath.TrimStart('/')
      if ([string]::IsNullOrWhiteSpace($relPath)) { $relPath = 'index.html' }
      $filePath = Join-Path $RootDir $relPath
      if (Test-Path $filePath -PathType Leaf) {
        $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
        $ctx.Response.ContentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
        $bytes = [System.IO.File]::ReadAllBytes($filePath)
        $ctx.Response.ContentLength64 = $bytes.Length
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $ctx.Response.StatusCode = 404
      }
      $ctx.Response.Close()
    }
  } finally {
    $listener.Stop()
  }
}
