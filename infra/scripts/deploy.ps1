<#
.SYNOPSIS
  知衡 AD 认知评估系统 — 医院内网 15 分钟物理断网一键部署脚本（Windows Server）
.EXAMPLE
  .\deploy.ps1
  .\deploy.ps1 -EnableMonitoring
#>
[CmdletBinding()]
param(
  [switch]$EnableMonitoring
)

$ErrorActionPreference = 'Stop'
$DockerDir = Resolve-Path (Join-Path $PSScriptRoot '..\docker')
$EnvFile = Join-Path $DockerDir '.env'
$ImagesTar = Join-Path $DockerDir 'images.tar'

Write-Host '[1/5] 检查 Docker 与生产配置...'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw '未检测到 docker 命令，请先离线安装 Docker。'
}

if (-not (Test-Path $EnvFile)) {
  throw "未找到 $EnvFile，请先复制 .env.example 为 .env 并替换全部强密钥。"
}

if (Select-String -Path $EnvFile -Pattern 'CHANGE_ME' -Quiet) {
  throw "$EnvFile 仍包含 CHANGE_ME 占位密钥，禁止启动生产服务！"
}

foreach ($dir in @('certs', 'secrets', 'client-updates')) {
  New-Item -ItemType Directory -Force -Path (Join-Path $DockerDir $dir) | Out-Null
}

$certPath = Join-Path $DockerDir 'certs\hospital.crt'
$keyPath = Join-Path $DockerDir 'certs\hospital.key'
if (-not (Test-Path $certPath) -or -not (Test-Path $keyPath)) {
  throw "缺少院内 HTTPS 证书：$certPath 与 $keyPath。请放入医院内网 CA 签发证书。"
}

Write-Host '[2/5] 导入离线容器镜像...'
if (Test-Path $ImagesTar) {
  docker load -i $ImagesTar
  if ($LASTEXITCODE -ne 0) { throw 'docker load 导入离线镜像失败。' }
} else {
  Write-Host "提示：未找到 $ImagesTar，将使用本机已有镜像。"
}

Push-Location $DockerDir
try {
  Write-Host '[3/5] 校验 Compose 编排...'
  docker compose --env-file $EnvFile config -q
  if ($LASTEXITCODE -ne 0) { throw 'docker compose config 校验失败。' }

  Write-Host '[4/5] 启动服务端容器栈...'
  if ($EnableMonitoring) {
    docker compose --env-file $EnvFile --profile monitoring up -d
  } else {
    docker compose --env-file $EnvFile up -d
  }
  if ($LASTEXITCODE -ne 0) { throw 'docker compose up 失败。' }

  Write-Host '[5/5] 轮询健康检查 /api/v1/health...'
  $healthy = $false
  for ($i = 0; $i -lt 30; $i++) {
    docker exec zhiheng-ad-api node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>$null
    if ($LASTEXITCODE -eq 0) {
      $healthy = $true
      break
    }
    Start-Sleep -Seconds 3
  }

  if (-not $healthy) {
    docker compose --env-file $EnvFile logs --tail=60 api
    throw '等待 /api/v1/health 就绪超时。'
  }

  Write-Host '部署成功！所有核心组件状态均为 UP。' -ForegroundColor Green
  docker compose --env-file $EnvFile ps
} finally {
  Pop-Location
}
