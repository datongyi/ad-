<#
.SYNOPSIS
  知衡 AD 认知评估系统 — 本机离线中文语音组件一键安装脚本（Windows 11 / Windows 10 64位）

.DESCRIPTION
  自动将官方开源离线语音程序（sherpa-onnx Windows 64位）和中文离线语音模型
  安装到 apps/desktop/resources/asr-bin/ 目录中。
  - 安装后 100% 在本机断网运行，患者语音绝不会上传到任何外部服务器；
  - 下载的文件已被 .gitignore 自动忽略，绝不会误提交进代码仓库；
  - 医院断网电脑可通过 U 盘拷入压缩包，用 -LocalBinArchive 与 -LocalModelArchive 离线解压安装。

.EXAMPLE
  # 默认在线下载 SenseVoice-Small 中文/方言离线模型（约 160MB）与语音程序
  .\scripts\download-asr-model.ps1

.EXAMPLE
  # 改用 Paraformer 普通话离线模型
  .\scripts\download-asr-model.ps1 -Model paraformer

.EXAMPLE
  # 仅检查当前电脑是否已安装好离线语音组件（不下载）
  .\scripts\download-asr-model.ps1 -CheckOnly

.EXAMPLE
  # 医院断网电脑使用 U 盘中的离线压缩包安装
  .\scripts\download-asr-model.ps1 -LocalBinArchive D:\usb\sherpa-onnx-win-x64.tar.bz2 -LocalModelArchive D:\usb\sensevoice.tar.bz2
#>
[CmdletBinding()]
param(
  [ValidateSet('sensevoice', 'paraformer')]
  [string]$Model = 'sensevoice',

  [string]$SherpaVersion = 'v1.11.3',

  # 可选国内加速前缀，例如：https://gh-proxy.com/
  [string]$MirrorPrefix = '',

  # 离线安装：提前通过 U 盘拷入的本地压缩包路径
  [string]$LocalBinArchive = '',
  [string]$LocalModelArchive = '',

  # 仅检查当前目录是否已就绪，不执行下载
  [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$TargetDir = Join-Path $RepoRoot 'apps\desktop\resources\asr-bin'

if (-not (Test-Path $TargetDir)) {
  New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
}

function Test-AsrReady {
  param([string]$Dir)
  $hasExe = (Test-Path (Join-Path $Dir 'sherpa-onnx-offline-websocket-server.exe')) -or `
            (Test-Path (Join-Path $Dir 'sherpa-onnx-offline.exe'))
  $onnxFiles = @(Get-ChildItem -Path $Dir -Filter '*.onnx' -File -ErrorAction SilentlyContinue)
  $hasTokens = Test-Path (Join-Path $Dir 'tokens.txt')
  return @{
    Ready = ($hasExe -and $onnxFiles.Count -gt 0 -and $hasTokens)
    HasExe = $hasExe
    OnnxFile = if ($onnxFiles.Count -gt 0) { $onnxFiles[0].Name } else { $null }
    HasTokens = $hasTokens
  }
}

$status = Test-AsrReady -Dir $TargetDir
if ($CheckOnly) {
  if ($status.Ready) {
    Write-Host "本机离线中文语音组件已就绪（模型：$($status.OnnxFile)），目录：$TargetDir" -ForegroundColor Green
    exit 0
  } else {
    Write-Host "尚未安装离线语音包（程序：$($status.HasExe)，模型：$($status.OnnxFile)，词表：$($status.HasTokens)）。" -ForegroundColor Yellow
    Write-Host "未安装时软件仍可正常使用鼠标和数字小键盘录入；如需语音转写，请运行：.\scripts\download-asr-model.ps1"
    exit 0
  }
}

if (-not (Get-Command tar -ErrorAction SilentlyContinue)) {
  throw '当前系统缺少 tar 解压工具，请在 Windows 10 (1803+) 或 Windows 11 上运行本脚本。'
}

$BinFileName = "sherpa-onnx-$SherpaVersion-win-x64-static.tar.bz2"
$BinUrl = "${MirrorPrefix}https://github.com/k2-fsa/sherpa-onnx/releases/download/$SherpaVersion/$BinFileName"

if ($Model -eq 'sensevoice') {
  $ModelFileName = 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2'
  $ModelDesc = 'SenseVoice-Small 中文与常见方言离线模型（约 160MB）'
} else {
  $ModelFileName = 'sherpa-onnx-paraformer-zh-2023-09-14.tar.bz2'
  $ModelDesc = 'Paraformer 普通话高精度离线模型（约 220MB）'
}
$ModelUrl = "${MirrorPrefix}https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$ModelFileName"

$TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("zhiheng-asr-install-" + [System.Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $TempDir | Out-Null

function Get-ArchiveFile {
  param(
    [string]$LocalPath,
    [string]$DownloadUrl,
    [string]$DestPath,
    [string]$Label
  )
  if (-not [string]::IsNullOrWhiteSpace($LocalPath)) {
    if (-not (Test-Path $LocalPath)) {
      throw "找不到指定的本地离线包：$LocalPath"
    }
    Write-Host "使用本地离线包（$Label）：$LocalPath"
    return (Resolve-Path $LocalPath).Path
  }
  Write-Host "正在下载 $Label..."
  Write-Host "  来源：$DownloadUrl"
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest -Uri $DownloadUrl -OutFile $DestPath -UseBasicParsing
  return $DestPath
}

try {
  Write-Host '============================================================' -ForegroundColor Cyan
  Write-Host ' 知衡 AD 认知评估系统 — 本机离线中文语音组件安装向导' -ForegroundColor Cyan
  Write-Host '============================================================' -ForegroundColor Cyan

  # 1. 下载或读取语音程序包
  $binArchive = Get-ArchiveFile `
    -LocalPath $LocalBinArchive `
    -DownloadUrl $BinUrl `
    -DestPath (Join-Path $TempDir $BinFileName) `
    -Label "sherpa-onnx Windows 64位语音程序 ($SherpaVersion)"

  $binExtractDir = Join-Path $TempDir 'bin'
  New-Item -ItemType Directory -Force -Path $binExtractDir | Out-Null
  Write-Host '[1/3] 正在解压离线语音程序...'
  tar -xf $binArchive -C $binExtractDir
  if ($LASTEXITCODE -ne 0) { throw '解压语音程序包失败，请检查文件是否完整。' }

  $wantedExes = @('sherpa-onnx-offline-websocket-server.exe', 'sherpa-onnx-offline.exe')
  $copiedExeCount = 0
  foreach ($exeName in $wantedExes) {
    $found = Get-ChildItem -Path $binExtractDir -Recurse -Filter $exeName -File -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) {
      Copy-Item -Path $found.FullName -Destination (Join-Path $TargetDir $exeName) -Force
      $copiedExeCount++
    }
  }
  if ($copiedExeCount -eq 0) {
    throw '压缩包中未找到 sherpa-onnx Windows 可执行文件，请确认下载的是 win-x64 版本。'
  }
  Get-ChildItem -Path $binExtractDir -Recurse -Filter '*.dll' -File -ErrorAction SilentlyContinue | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $TargetDir $_.Name) -Force
  }

  # 2. 下载或读取中文离线语音模型
  $modelArchive = Get-ArchiveFile `
    -LocalPath $LocalModelArchive `
    -DownloadUrl $ModelUrl `
    -DestPath (Join-Path $TempDir $ModelFileName) `
    -Label $ModelDesc

  $modelExtractDir = Join-Path $TempDir 'model'
  New-Item -ItemType Directory -Force -Path $modelExtractDir | Out-Null
  Write-Host "[2/3] 正在解压 $ModelDesc..."
  tar -xf $modelArchive -C $modelExtractDir
  if ($LASTEXITCODE -ne 0) { throw '解压语音模型包失败，请检查文件是否完整。' }

  # 优先选取体积更小、CPU 速度更快的 INT8 量化模型
  $onnxFile = Get-ChildItem -Path $modelExtractDir -Recurse -Filter '*int8*.onnx' -File -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $onnxFile) {
    $onnxFile = Get-ChildItem -Path $modelExtractDir -Recurse -Filter '*.onnx' -File -ErrorAction SilentlyContinue | Select-Object -First 1
  }
  $tokensFile = Get-ChildItem -Path $modelExtractDir -Recurse -Filter 'tokens.txt' -File -ErrorAction SilentlyContinue | Select-Object -First 1

  if (-not $onnxFile -or -not $tokensFile) {
    throw '模型包中缺少 .onnx 模型文件或 tokens.txt 词表文件。'
  }

  # 清理旧模型，避免多个 .onnx 并存造成误加载
  Get-ChildItem -Path $TargetDir -Filter '*.onnx' -File -ErrorAction SilentlyContinue | Remove-Item -Force
  Copy-Item -Path $onnxFile.FullName -Destination (Join-Path $TargetDir $onnxFile.Name) -Force
  Copy-Item -Path $tokensFile.FullName -Destination (Join-Path $TargetDir 'tokens.txt') -Force

  # 3. 写入说明与完成检查
  Write-Host '[3/3] 正在核验安装完整性...'
  $finalStatus = Test-AsrReady -Dir $TargetDir
  if (-not $finalStatus.Ready) {
    throw '安装后核验未通过，请重新执行脚本或检查磁盘剩余空间。'
  }

  Write-Host ''
  Write-Host '安装完成！本机离线中文语音已就绪：' -ForegroundColor Green
  Write-Host "  安装目录：$TargetDir"
  Write-Host "  语音模型：$($finalStatus.OnnxFile)"
  Write-Host '  隐私保障：100% 在本机电脑离线转写，患者录音绝不发往外部云端。'
  Write-Host '  仓库保护：上述大文件已被 .gitignore 自动忽略，不会提交进 Git。'
} finally {
  if (Test-Path $TempDir) {
    Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
