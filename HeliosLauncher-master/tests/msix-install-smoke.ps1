# Only run on an ephemeral Windows CI worker. Never distribute the test-signed file.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows') { throw 'Use apenas no runner Windows descartável.' }
$name = 'AurorionLauncher.Development'
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$source = (Resolve-Path "dist/store/Aurorion-Launcher-msix-development-$version-x64.msix").Path
$temp = Join-Path $env:RUNNER_TEMP ('AurorionMSIX-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $temp | Out-Null
$copy = Join-Path $temp 'development-test-signed.msix'
$cert = $null
$startProcess = $null
$installed = $null
$before = @(Get-ChildItem -LiteralPath $env:APPDATA -Directory -Filter 'aurorion-msix-smoke-*' | Select-Object -ExpandProperty FullName)
try {
    if (Get-AppxPackage -Name $name) { throw 'Test identity already installed.' }
    Copy-Item -LiteralPath $source -Destination $copy
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=AurorionLauncherDevelopment' -CertStoreLocation 'Cert:\CurrentUser\My' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -NotAfter (Get-Date).AddDays(1)
    $publicCert = Join-Path $temp 'ci-test.cer'
    Export-Certificate -Cert $cert -FilePath $publicCert | Out-Null
    Import-Certificate -FilePath $publicCert -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople' | Out-Null
    $sdk = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
    $tool = Get-ChildItem -Path "$sdk\10.*\x64\signtool.exe" -File | Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
    if (!$tool) { throw 'signtool.exe not found' }
    & $tool.FullName sign /fd SHA256 /sha1 $cert.Thumbprint /s My $copy
    if ($LASTEXITCODE -ne 0) { throw 'Test signing failed.' }
    Add-AppxPackage -Path $copy -ErrorAction Stop
    $installed = Get-AppxPackage -Name $name
    if (!$installed) { throw 'Package registration missing.' }
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.ComponentModel;
[ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IApplicationActivationManager {
    [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string appId, [MarshalAs(UnmanagedType.LPWStr)] string arguments, int options, out uint processId);
}
[ComImport, Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")] class ActivationManager {}
public static class AurorionCiActivation {
    public static int Launch(string id, string args) {
        var manager = (IApplicationActivationManager)new ActivationManager();
        uint pid;
        int hr = manager.ActivateApplication(id, args, 0, out pid);
        if(hr < 0) Marshal.ThrowExceptionForHR(hr);
        return (int)pid;
    }
}
'@
    $processId = [AurorionCiActivation]::Launch(($installed.PackageFamilyName+'!Aurorion'),'--aurorion-startup-smoke --aurorion-msix-smoke')
    $startProcess = [System.Diagnostics.Process]::GetProcessById($processId)
    # Open and keep the process handle before it exits (activation is not Start-Process).
    $null = $startProcess.Handle
    if (!$startProcess.WaitForExit(60000)) { throw 'MSIX application smoke timeout.' }
    $exitCode = $startProcess.ExitCode
    $after = @(Get-ChildItem -LiteralPath $env:APPDATA -Directory -Filter 'aurorion-msix-smoke-*' | Where-Object { $_.FullName -notin $before })
    if ($after.Count -ne 1) { throw 'MSIX writes are not visible to unpackaged processes.' }
    $resultFile = Join-Path $after[0].FullName 'startup-smoke-result.json'
    if (!(Test-Path -LiteralPath $resultFile)) { throw "MSIX did not report its renderer test result (exit code: $exitCode)." }
    $result = Get-Content -Raw -LiteralPath $resultFile | ConvertFrom-Json
    if (!$result.ok -or ($null -ne $exitCode -and $exitCode -ne 0)) { throw "MSIX renderer test failed (exit code: $exitCode): $($result.error)" }
    if (!(Test-Path (Join-Path $after[0].FullName 'Aurorion\performance.json'))) { throw 'MSIX did not persist settings in shared AppData.' }
    Remove-AppxPackage -Package $installed.PackageFullName
    $installed=$null
    if (!(Test-Path (Join-Path $after[0].FullName 'Aurorion\performance.json'))) { throw 'MSIX uninstall removed shared game preference data.' }
    Write-Output 'MSIX installation, activation, actual renderer, shared AppData and uninstall passed.'
} finally {
    if ($startProcess -and !$startProcess.HasExited) { $startProcess.Kill(); $startProcess.WaitForExit() }
    if ($installed) { Remove-AppxPackage -Package $installed.PackageFullName -ErrorAction SilentlyContinue }
    if ($cert) {
        Remove-Item -LiteralPath "Cert:\LocalMachine\TrustedPeople\$($cert.Thumbprint)" -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey -ErrorAction SilentlyContinue
    }
    Get-ChildItem -LiteralPath $env:APPDATA -Directory -Filter 'aurorion-msix-smoke-*' | Where-Object { $_.FullName -notin $before } | Remove-Item -Recurse -Force
    Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
}
