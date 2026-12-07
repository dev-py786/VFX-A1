param(
  [Parameter(Mandatory = $true)]
  [string]$ExecutablePath
)

$ErrorActionPreference = 'Stop'
$resolvedExecutable = (Resolve-Path -LiteralPath $ExecutablePath).Path

$startInfo = [System.Diagnostics.ProcessStartInfo]::new()
$startInfo.FileName = $resolvedExecutable
$startInfo.UseShellExecute = $false
$startInfo.Environment['FARAZ_PORTABLE_SMOKE_TEST'] = '1'

$process = [System.Diagnostics.Process]::Start($startInfo)
if ($null -eq $process) {
  throw 'Windows could not start the packaged portable executable.'
}

try {
  if (-not $process.WaitForExit(60000)) {
    try { $process.Kill($true) } catch {}
    throw 'Portable startup smoke test timed out after 60 seconds.'
  }

  $exitCode = $process.ExitCode
  if ($exitCode -ne 0) {
    throw "Portable startup smoke test failed with exit code $exitCode."
  }

  Write-Host 'Portable startup smoke test passed: Electron launched, loaded the bundled runtime, and the local API health endpoint responded.'
}
finally {
  $process.Dispose()
}
