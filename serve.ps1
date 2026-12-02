# 一室清供 · 本地静态服务器  (PowerShell, 无需安装任何依赖)
# 摄像头 API 需要安全上下文：http://127.0.0.1 / http://localhost 均满足

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Split-Path -Parent $MyInvocation.MyCommand.Path)).Path
$port = 7331
$listener = $null

for ($i = 0; $i -lt 20; $i++) {
    try {
        $tryPort = $port + $i
        $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $tryPort)
        $l.Start()
        $listener = $l
        $port = $tryPort
        break
    } catch { }
}

if (-not $listener) {
    Write-Host "Cannot bind any port 7331-7350." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

$mime = @{
    '.html' = 'text/html; charset=utf-8'
    '.htm'  = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'text/javascript; charset=utf-8'
    '.mjs'  = 'text/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.wasm' = 'application/wasm'
    '.data' = 'application/octet-stream'
    '.binarypb' = 'application/octet-stream'
    '.tflite' = 'application/octet-stream'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.svg'  = 'image/svg+xml'
    '.ico'  = 'image/x-icon'
    '.woff2' = 'font/woff2'
}

function Send-Bytes($stream, [string]$head, [byte[]]$body) {
    $h = [System.Text.Encoding]::ASCII.GetBytes($head)
    $stream.Write($h, 0, $h.Length)
    if ($body -and $body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
    $stream.Flush()
}

Write-Host ""
Write-Host "  ============================================" -ForegroundColor DarkYellow
Write-Host "   一室清供 · 梅兰竹菊   local server" -ForegroundColor Yellow
Write-Host "   http://127.0.0.1:$port/" -ForegroundColor Green
Write-Host "   root: $root" -ForegroundColor DarkGray
Write-Host "   Ctrl+C to stop" -ForegroundColor DarkGray
Write-Host "  ============================================" -ForegroundColor DarkYellow
Write-Host ""

try { Start-Process "http://127.0.0.1:$port/" } catch { }   # 没有默认浏览器时不影响服务器

while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
        $client.ReceiveTimeout = 4000
        $client.SendTimeout = 6000
        $client.LingerState.Enabled = $false
        $stream = $client.GetStream()
        $stream.ReadTimeout = 2500
        $stream.WriteTimeout = 6000
        $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 2048, $true)

        $requestLine = $reader.ReadLine()
        if ([string]::IsNullOrWhiteSpace($requestLine)) { $client.Close(); continue }
        while ($true) {
            $line = $reader.ReadLine()
            if ([string]::IsNullOrEmpty($line)) { break }
        }

        $parts = $requestLine.Split(' ')
        $method = $parts[0]
        $url = if ($parts.Length -gt 1) { $parts[1] } else { '/' }
        if ($url.Contains('?')) { $url = $url.Substring(0, $url.IndexOf('?')) }
        if ($url -eq '/') { $url = '/index.html' }

        $rel = [System.Uri]::UnescapeDataString($url).TrimStart('/').Replace('/', '\')
        $full = [System.IO.Path]::GetFullPath((Join-Path $root $rel))

        if (-not $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
            Send-Bytes $stream "HTTP/1.1 403 Forbidden`r`nContent-Length: 0`r`nConnection: close`r`n`r`n" $null
            continue
        }

        if (Test-Path -LiteralPath $full -PathType Leaf) {
            $ext = [System.IO.Path]::GetExtension($full).ToLower()
            $ct = $mime[$ext]
            if (-not $ct) { $ct = 'application/octet-stream' }
            $cache = if ($url.StartsWith('/vendor/')) { 'max-age=604800' } else { 'no-cache' }
            if ($method -eq 'HEAD') {
                $len = (Get-Item -LiteralPath $full).Length
                Send-Bytes $stream "HTTP/1.1 200 OK`r`nContent-Type: $ct`r`nContent-Length: $len`r`nConnection: close`r`nCache-Control: $cache`r`n`r`n" $null
            } else {
                $bytes = [System.IO.File]::ReadAllBytes($full)
                Send-Bytes $stream "HTTP/1.1 200 OK`r`nContent-Type: $ct`r`nContent-Length: $($bytes.Length)`r`nConnection: close`r`nCache-Control: $cache`r`n`r`n" $bytes
                Write-Host ("  200  {0,-42} {1,9:N0} B" -f $url, $bytes.Length) -ForegroundColor DarkGray
            }
        } else {
            $body = [System.Text.Encoding]::UTF8.GetBytes("Not Found: $url")
            Send-Bytes $stream "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n" $body
            Write-Host "  404  $url" -ForegroundColor DarkRed
        }
    } catch {
        # 空闲连接/浏览器预连接超时，忽略
    } finally {
        try { $client.Client.Shutdown([System.Net.Sockets.SocketShutdown]::Both) } catch { }
        try { $client.Close() } catch { }
    }
}
