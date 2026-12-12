$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$testEnvPath = Join-Path $repoRoot ".env.test.local"
if (-not (Test-Path -LiteralPath $testEnvPath)) {
  throw "Missing $testEnvPath. Create the isolated test environment before starting BIDWAR."
}

$testEnvValues = @{}
foreach ($line in Get-Content -LiteralPath $testEnvPath) {
  if ([string]::IsNullOrWhiteSpace($line) -or $line.TrimStart().StartsWith("#")) { continue }
  $separator = $line.IndexOf("=")
  if ($separator -le 0) { continue }
  $name = $line.Substring(0, $separator).Trim()
  $value = $line.Substring($separator + 1)
  $testEnvValues[$name] = $value
  if ($name -ne "REDIS_URL") {
    [Environment]::SetEnvironmentVariable($name, $value, "Process")
  }
}

# The DB package prefers NEON_DATABASE_URL and DIRECT_DATABASE_URL overrides.
# Keep both hosted-database escape hatches disabled for this test process.
Remove-Item Env:NEON_DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:DATABASE_URL_UNPOOLED -ErrorAction SilentlyContinue

$testDatabase = [Uri]$env:DATABASE_URL
$testUser = [Uri]::UnescapeDataString(($testDatabase.UserInfo -split ":", 2)[0])
if (
  $testDatabase.Scheme -ne "postgresql" -or
  $testDatabase.Host -ne "127.0.0.1" -or
  $testDatabase.Port -ne 55432 -or
  $testDatabase.AbsolutePath -ne "/bidwar_test" -or
  $testUser -ne "bidwar_test_app"
) {
  throw "Refusing startup: DATABASE_URL is not the isolated localhost bidwar_test target."
}

# Redis is optional for PostgreSQL-only test work. Its only permitted test
# source is .env.test.local. Set an empty sentinel when disabled so bootstrap's
# dotenv load of repository .env cannot inject the production URL.
$fileRedisUrl = [string]$testEnvValues["REDIS_URL"]
$fileHasRedisUrl = -not [string]::IsNullOrWhiteSpace($fileRedisUrl)

$productionRedisUrl = ""
$productionEnvPath = Join-Path $repoRoot ".env"
if (Test-Path -LiteralPath $productionEnvPath) {
  foreach ($line in Get-Content -LiteralPath $productionEnvPath) {
    if ($line -match '^\s*REDIS_URL\s*=') {
      $productionRedisUrl = $line.Substring($line.IndexOf("=") + 1).Trim().Trim('"').Trim("'")
      break
    }
  }
}

if (-not $fileHasRedisUrl) {
  $env:REDIS_URL = ""
  Write-Output "Test Redis: disabled (PostgreSQL-only mode)."
} else {
  $testRedisUrl = $fileRedisUrl.Trim()
  $redisEnvironment = [string]$testEnvValues["BIDWAR_REDIS_ENV"]
  $redisDedicated = [string]$testEnvValues["BIDWAR_REDIS_ISOLATED_TEST_INSTANCE"]
  if (([string]$redisEnvironment).Trim().ToLowerInvariant() -ne "test" -or ([string]$redisDedicated).Trim().ToLowerInvariant() -ne "true") {
    throw "Redis URL is configured, but BIDWAR_REDIS_ENV=test and BIDWAR_REDIS_ISOLATED_TEST_INSTANCE=true are required before test startup."
  }
  try { $redisEndpoint = [Uri]$testRedisUrl } catch { throw "Test REDIS_URL is not a valid Redis URI. Value is redacted." }
  if ($redisEndpoint.Scheme -notin @("redis", "rediss") -or [string]::IsNullOrWhiteSpace($redisEndpoint.Host)) {
    throw "Test REDIS_URL must use redis:// or rediss:// with a valid host. Value is redacted."
  }
  if ($productionRedisUrl) {
    try { $productionRedisEndpoint = [Uri]$productionRedisUrl } catch { throw "Production REDIS_URL in repository .env is invalid; refusing test Redis startup." }
    if ($redisEndpoint.DnsSafeHost -eq $productionRedisEndpoint.DnsSafeHost -and $redisEndpoint.Port -eq $productionRedisEndpoint.Port) {
      throw "Refusing test startup: configured test Redis endpoint matches the protected production Redis endpoint. Value is redacted."
    }
  }
  # An isolated Redis service is required: DB indexes do not isolate Pub/Sub channels.
  $env:REDIS_URL = $testRedisUrl
  $tls = if ($redisEndpoint.Scheme -eq "rediss") { "TLS" } else { "plain TCP" }
  Write-Output ("Test Redis: explicitly attested dedicated test instance; endpoint={0}:{1}; transport={2}; credentials=<redacted>." -f $redisEndpoint.DnsSafeHost, $redisEndpoint.Port, $tls)
}
$env:WHATSAPP_PROVIDER = "disabled"
$env:STRICT_WHATSAPP_STARTUP = "false"
$env:COMMUNICATION_WORKER_ENABLED = "false"
$env:EMAIL_ENABLED = "false"
$env:AI_ASSISTANT_ENABLED = "false"
