[CmdletBinding()]
param(
    [switch]$NoBrowser,
    [switch]$Background,
    [int]$Port = 8765
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$appDir = Join-Path $repoRoot 'apps/ad-assessment-workbench'
$serverPath = Join-Path $appDir 'server.py'

if (-not (Test-Path -LiteralPath $serverPath)) {
    throw "工作台入口不存在：$serverPath。请确认仓库文件完整。"
}

$python = Get-Command py -ErrorAction SilentlyContinue
$pythonArgs = @('-3')
if (-not $python) {
    $python = Get-Command python -ErrorAction SilentlyContinue
    $pythonArgs = @()
}
if (-not $python) {
    throw '找不到 Python。请安装 Python 3.10+，并在 PATH 中提供 py 或 python，然后重试。'
}

try {
    $versionText = & $python.Source @pythonArgs --version 2>&1
    if ($LASTEXITCODE -ne 0) { throw "Python 无法启动：$versionText" }
    $version = [version](($versionText -replace '[^0-9.]', '').Trim())
    if ($version -lt [version]'3.10') { throw "当前 Python 为 $versionText；工作台要求 Python 3.10 或更新版本。" }
} catch {
    throw "Python 检查失败：$($_.Exception.Message) 请确认 Python 安装及 PATH 配置。"
}

$listener = $null
try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    $listener.Start()
    $selectedPort = $Port
} catch {
    $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
    $probe.Start()
    $selectedPort = ([System.Net.IPEndPoint]$probe.LocalEndpoint).Port
    $probe.Stop()
    Write-Warning "端口 $Port 已被占用，改用空闲端口 $selectedPort。"
} finally {
    if ($listener) { $listener.Stop() }
}

$url = "http://127.0.0.1:$selectedPort/"
Write-Host "工作台地址：$url" -ForegroundColor Cyan
Write-Host '服务仅监听本机回环地址。按 Ctrl+C 停止前台服务。'
if (-not $NoBrowser) { Start-Process $url }

if ($Background) {
    $logDir = Join-Path $env:TEMP 'ad-assessment-workbench'
    New-Item -ItemType Directory -Force -Path $logDir | Out-Null
    $stdout = Join-Path $logDir "server-$selectedPort.log"
    $stderr = Join-Path $logDir "server-$selectedPort.err.log"
    $argumentList = @($pythonArgs + @('-B', 'server.py', '--demo', '--port', "$selectedPort"))
    $process = Start-Process -FilePath $python.Source -ArgumentList $argumentList -WorkingDirectory $appDir -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden
    Write-Host "后台服务 PID：$($process.Id)；日志：$stdout；错误日志：$stderr"
    exit 0
}

Push-Location $appDir
try {
    & $python.Source @pythonArgs -B server.py --demo --port $selectedPort
    if ($LASTEXITCODE -ne 0) {
        throw "服务以退出码 $LASTEXITCODE 结束。请检查端口占用、Python 版本和 apps/ad-assessment-workbench/server.py。"
    }
} finally {
    Pop-Location
}
