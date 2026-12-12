param(
  [string]$LogPath = "tmp/bidwar-runtime-test/redis-outage-restore.log",
  [int]$OutageDetectionTimeoutSeconds = 30,
  [int]$RestoreTimeoutSeconds = 30
)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$log = Join-Path $repo $LogPath
$exe = "C:\Program Files\Memurai\memurai.exe"
$config = Join-Path $repo "scripts\runtime-test\redis-local-test.conf"
if (-not (Test-Path -LiteralPath $exe) -or -not (Test-Path -LiteralPath $config)) { throw "Local test Memurai binary/config is missing." }
function Test-LocalRedis {
  $tcp = [System.Net.Sockets.TcpClient]::new()
  try {
    $pending = $tcp.BeginConnect("127.0.0.1", 6379, $null, $null)
    if (-not $pending.AsyncWaitHandle.WaitOne(250)) { return $false }
    $tcp.EndConnect($pending)
    return $true
  } catch { return $false } finally { $tcp.Dispose() }
}
function Write-LocalLog([string]$Message) {
  Add-Content -LiteralPath $log -Value ("{0} {1}" -f [DateTime]::UtcNow.ToString("o"), $Message)
}
$deadline = [DateTime]::UtcNow.AddSeconds($OutageDetectionTimeoutSeconds)
$sawOpen = $false
while ([DateTime]::UtcNow -lt $deadline) {
  if (Test-LocalRedis) { $sawOpen = $true }
  elseif ($sawOpen) { break }
  Start-Sleep -Milliseconds 100
}
if (-not $sawOpen -or (Test-LocalRedis)) { Write-LocalLog "restore_guard_result=NO_OUTAGE_DETECTED"; exit 2 }
Write-LocalLog "local_test_redis_outage_detected; starting only configured loopback test instance"
Start-Process -FilePath $exe -ArgumentList @($config) -WindowStyle Hidden | Out-Null
$restoreDeadline = [DateTime]::UtcNow.AddSeconds($RestoreTimeoutSeconds)
while ([DateTime]::UtcNow -lt $restoreDeadline) {
  if (Test-LocalRedis) { Write-LocalLog "local_test_redis_listener_restored=127.0.0.1:6379"; exit 0 }
  Start-Sleep -Milliseconds 200
}
Write-LocalLog "local_test_redis_listener_restore=TIMEOUT"
exit 1
