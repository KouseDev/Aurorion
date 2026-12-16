# Test an actual per-user installation in the ephemeral Windows CI machine.
$ErrorActionPreference = 'Stop'
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$setup = (Resolve-Path "dist/Aurorion-Launcher-setup-$version.exe").Path
$target = Join-Path $env:RUNNER_TEMP 'AurorionInstallerSmoke'
if (Test-Path -LiteralPath $target) { throw 'Installer test path already exists.' }
$process = Start-Process -FilePath $setup -ArgumentList @('/S','/currentuser',"/D=$target") -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Installer exit code $($process.ExitCode)" }
$executable = Join-Path $target 'Aurorion Launcher.exe'
if (!(Test-Path -LiteralPath $executable -PathType Leaf)) { throw 'Installed executable not found.' }
$env:AURORION_TEST_EXECUTABLE = $executable
node tests/run-startup-smoke.cjs
if ($LASTEXITCODE -ne 0) { throw 'Installed application startup failed.' }
Write-Output 'NSIS installer and installed app smoke test passed.'
