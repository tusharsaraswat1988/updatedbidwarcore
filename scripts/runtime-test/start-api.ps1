param(
  [ValidateSet(4100, 4101)]
  [int]$Port = 4100
)

. (Join-Path $PSScriptRoot "Import-TestEnvironment.ps1")
$env:PORT = [string]$Port
$env:API_PORT = [string]$Port

Push-Location (Join-Path $repoRoot "artifacts\api-server")
try {
  node --enable-source-maps .\dist\index.mjs
} finally {
  Pop-Location
}
