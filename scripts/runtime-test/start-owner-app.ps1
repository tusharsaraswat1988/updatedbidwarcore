param(
  [ValidateSet(4100, 4101, 4102)]
  [int]$ApiProxyPort = 4100,
  [ValidateRange(1024, 65535)]
  [int]$OwnerPort = 5175
)

. (Join-Path $PSScriptRoot "Import-TestEnvironment.ps1")
$env:PORT = [string]$OwnerPort
$env:OWNER_APP_PORT = [string]$OwnerPort
$env:FRONTEND_PORT = [string]$OwnerPort
$env:API_PORT = [string]$ApiProxyPort
$env:API_DEV_PROXY_TARGET = "http://127.0.0.1:$ApiProxyPort"

Push-Location (Join-Path $repoRoot "artifacts\owner-app")
try {
  pnpm exec vite --config .\vite.config.ts --host 127.0.0.1 --strictPort
} finally {
  Pop-Location
}
