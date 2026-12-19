[CmdletBinding()]
param(
    [switch]$IncludeBrowser
)

$ErrorActionPreference = 'Continue'
$repoRoot = Split-Path -Parent $PSScriptRoot
$appDir = Join-Path $repoRoot 'apps/ad-assessment-workbench'
$results = [System.Collections.Generic.List[object]]::new()

function Invoke-Check([string]$Name, [scriptblock]$Action) {
    Write-Host "`n== $Name ==" -ForegroundColor Cyan
    try {
        & $Action
        if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" }
        $script:results.Add([pscustomobject]@{ Check = $Name; Status = 'PASS'; Detail = 'completed' })
    } catch {
        $script:results.Add([pscustomobject]@{ Check = $Name; Status = 'FAIL'; Detail = $_.Exception.Message })
        Write-Host "FAIL: $($_.Exception.Message)" -ForegroundColor Red
    }
}

$python = Get-Command py -ErrorAction SilentlyContinue
$pythonArgs = @('-3')
if (-not $python) { $python = Get-Command python -ErrorAction SilentlyContinue; $pythonArgs = @() }
$node = Get-Command node -ErrorAction SilentlyContinue

Invoke-Check 'Dataset validation' {
    if (-not $python) { throw 'Python 3.10+ is required; configure py or python.' }
    & $python.Source @pythonArgs (Join-Path $repoRoot 'scripts/validate_datasets.py')
    if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" }
}
Invoke-Check 'Unified result database contract' {
    if (-not $python) { throw 'Python 3.10+ is required; configure py or python.' }
    & $python.Source @pythonArgs -B (Join-Path $PSScriptRoot 'verify_unified_results.py')
    if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" }
}
Invoke-Check 'Shared dataset interoperability' {
    if (-not $python) { throw 'Python 3.10+ is required; configure py or python.' }
    Push-Location $appDir
    try { & $python.Source @pythonArgs -B shared_dataset_tests.py; if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" } } finally { Pop-Location }
}
Invoke-Check 'Clinical rule tests' {
    if (-not $node) { throw 'Node.js is required; configure PATH.' }
    Push-Location $appDir
    try { & $node.Source clinical-tests.cjs; if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" } } finally { Pop-Location }
}
Invoke-Check 'Server tests' {
    if (-not $python) { throw 'Python 3.10+ is required; configure py or python.' }
    Push-Location $appDir
    try { & $python.Source @pythonArgs -B server_tests.py; if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" } } finally { Pop-Location }
}
Invoke-Check 'Transactional projection and v1.0.0 release SQL' {
    Push-Location $appDir
    try { & $python.Source @pythonArgs -B projection_tests.py; if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" } } finally { Pop-Location }
}
Invoke-Check 'HTTP session, role, CSRF and audit' {
    Push-Location $appDir
    try { & $python.Source @pythonArgs -B access_tests.py; if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" } } finally { Pop-Location }
}
Invoke-Check 'Offline tests' {
    if (-not $python) { throw 'Python 3.10+ is required; configure py or python.' }
    Push-Location $appDir
    try { & $python.Source @pythonArgs -B offline-tests.py; if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" } } finally { Pop-Location }
}
if ($IncludeBrowser) {
    Invoke-Check 'Authenticated role workflow' {
        Push-Location $appDir
        try { & $python.Source @pythonArgs -B role_browser_test.py; if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" } } finally { Pop-Location }
    }
    Invoke-Check 'Browser tests' {
        if (-not $python) { throw 'Python 3.10+ is required; configure py or python.' }
        Push-Location $appDir
        try { & $python.Source @pythonArgs -B browser_test.py; if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" } } finally { Pop-Location }
    }
    Invoke-Check 'UX E2E tests' {
        if (-not $python) { throw 'Python 3.10+ is required; configure py or python.' }
        Push-Location $appDir
        try { & $python.Source @pythonArgs -B ux_e2e_test.py; if ($LASTEXITCODE -ne 0) { throw "退出码 $LASTEXITCODE" } } finally { Pop-Location }
    }
}

Write-Host "`nVerification summary" -ForegroundColor Cyan
$results | Format-Table -AutoSize
$failed = @($results | Where-Object Status -eq 'FAIL').Count
if ($failed -gt 0) { exit 1 }
exit 0
