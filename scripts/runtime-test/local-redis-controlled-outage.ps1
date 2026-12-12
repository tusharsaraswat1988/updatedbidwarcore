param(
  [Parameter(Mandatory=$true)][string]$SignalPath,
  [int]$HoldDownSeconds = 8
)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$exe = "C:\Program Files\Memurai\memurai.exe"
$config = Join-Path $repo "scripts\runtime-test\redis-local-test.conf"
$signal = [IO.Path]::GetFullPath($SignalPath)
if (-not $signal.StartsWith($repo, [StringComparison]::OrdinalIgnoreCase)) { throw "Outage signal must be inside the repository test workspace." }
if (-not (Test-Path -LiteralPath $exe) -or -not (Test-Path -LiteralPath $config)) { throw "Local test Memurai binary/config is missing." }
$memurai = @(Get-Process -Name memurai -ErrorAction Stop)
if ($memurai.Count -ne 1 -or $memurai[0].Path -ne $exe) { throw "Expected exactly one identified local Memurai process; aborting." }
$tcp = [System.Net.Sockets.TcpClient]::new()
try { $tcp.Connect("127.0.0.1", 6379) } catch { throw "Local loopback Redis is not accepting connections; aborting." } finally { $tcp.Dispose() }
Stop-Process -Id $memurai[0].Id -Force
Set-Content -LiteralPath $signal -Value ([DateTime]::UtcNow.ToString("o")) -NoNewline
Start-Sleep -Seconds $HoldDownSeconds
$tcp = [System.Net.Sockets.TcpClient]::new()
$up = $false
try { $tcp.Connect("127.0.0.1", 6379); $up = $true } catch {} finally { $tcp.Dispose() }
if (-not $up) {
  Start-Process -FilePath $exe -ArgumentList ('"' + $config + '"') -WindowStyle Hidden | Out-Null
  $deadline = [DateTime]::UtcNow.AddSeconds(30)
  while ([DateTime]::UtcNow -lt $deadline) {
    Start-Sleep -Milliseconds 200
    $tcp = [System.Net.Sockets.TcpClient]::new()
    try { $tcp.Connect("127.0.0.1", 6379); $up = $true } catch {} finally { $tcp.Dispose() }
    if ($up) { break }
  }
}
if (-not $up) { throw "Local test Memurai did not restore; immediate manual restoration is required." }
Write-Output ("local test Memurai restored at {0}" -f [DateTime]::UtcNow.ToString("o"))
