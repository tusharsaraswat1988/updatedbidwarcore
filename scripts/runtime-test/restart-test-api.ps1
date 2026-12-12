param([ValidateSet(4100,4101)][int]$Port)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction Stop | Where-Object { $_.LocalAddress -in @("0.0.0.0", "127.0.0.1", "::") } | Select-Object -First 1
if (-not $listener) { throw "Expected test API listener on port $Port was not found." }
$proc = Get-Process -Id $listener.OwningProcess -ErrorAction Stop
if ($proc.ProcessName -ne "node") { throw "Port $Port is not owned by the expected Node API process." }
Stop-Process -Id $proc.Id -Force
$until = [DateTime]::UtcNow.AddSeconds(10)
do {
  Start-Sleep -Milliseconds 200
  $still = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -in @("0.0.0.0", "127.0.0.1", "::") }
} while ($still -and [DateTime]::UtcNow -lt $until)
if ($still) { throw "Test API $Port did not stop." }
$out = Join-Path $repo "tmp\bidwar-runtime-test\api-redis\api-$Port-recovery.stdout.log"
$err = Join-Path $repo "tmp\bidwar-runtime-test\api-redis\api-$Port-recovery.stderr.log"
$arg = '-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $repo "scripts\runtime-test\start-api.ps1") + '" -Port ' + $Port
Start-Process -FilePath "powershell.exe" -ArgumentList $arg -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
$until = [DateTime]::UtcNow.AddSeconds(60)
$ok = $false
do {
  Start-Sleep -Milliseconds 500
  try { $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/healthz" -TimeoutSec 2 -UseBasicParsing; $ok = $response.StatusCode -eq 200 } catch { $ok = $false }
} while (-not $ok -and [DateTime]::UtcNow -lt $until)
if (-not $ok) { throw "Test API $Port failed health after guarded restart." }
Write-Output ("apiPort={0}; health=200; restartedAt={1}" -f $Port, [DateTime]::UtcNow.ToString("o"))
