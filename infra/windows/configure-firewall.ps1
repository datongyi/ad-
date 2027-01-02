<#
.SYNOPSIS
  知衡 AD 认知评估系统 — Windows 11/10 安装期防火墙规则配置脚本（仅限纯断网兜底双屏模式）
.DESCRIPTION
  仅对 Windows Defender 防火墙的 Domain（域）与 Private（专用）配置文件放行客户端本地双屏端口，
  严禁开放 Public（公用网络）配置文件！须由 .exe/.msi 安装器在管理员权限下调用。
.EXAMPLE
  .\configure-firewall.ps1 -Port 18443
  .\configure-firewall.ps1 -Remove
#>
[CmdletBinding()]
param(
  [ValidateRange(1024, 65535)]
  [int]$Port = 18443,
  [string]$RuleName = 'ZhiHeng AD Assess - Local DualScreen LAN Fallback',
  [switch]$Remove
)

$ErrorActionPreference = 'Stop'

# 先删除旧同名规则，保证幂等重复执行不堆积脏规则
netsh advfirewall firewall delete rule name="$RuleName" 2>$null | Out-Null

if ($Remove) {
  Write-Host "已清理防火墙规则：$RuleName"
  exit 0
}

# 强制仅放行 Domain 与 Private 网段，绝对禁止 Public 网段暴露
netsh advfirewall firewall add rule `
  name="$RuleName" `
  dir=in `
  action=allow `
  protocol=TCP `
  localport=$Port `
  profile=domain,private `
  enable=yes `
  description="Allow local dual-screen tablet pairing in hospital Domain/Private networks only (Tier-3 offline fallback)."

if ($LASTEXITCODE -ne 0) {
  throw "配置 Windows 防火墙规则失败，请确认已以管理员权限运行。"
}

Write-Host "已为端口 TCP/$Port 配置仅限 Domain/Private 网段的防火墙入站规则。" -ForegroundColor Green
