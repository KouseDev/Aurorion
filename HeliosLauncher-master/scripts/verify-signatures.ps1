# Requires real Authenticode signatures. No self-signed certificate or fake publisher.
param([string]$ExpectedPublisher = $env:AURORION_EXPECTED_PUBLISHER)
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($ExpectedPublisher)) {
    throw 'Set AURORION_EXPECTED_PUBLISHER to the exact subject display name verified by the certificate issuer.'
}
$version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot '../package.json') -Raw | ConvertFrom-Json).version
$dist = Join-Path $PSScriptRoot '../dist'
$paths = @(
    (Join-Path $dist "Aurorion-Launcher-setup-$version.exe"),
    (Join-Path $dist 'win-unpacked/Aurorion Launcher.exe')
)
foreach ($file in $paths) {
    $sig = Get-AuthenticodeSignature -LiteralPath $file
    if ($sig.Status -ne 'Valid' -or !$sig.SignerCertificate -or !$sig.TimeStamperCertificate) {
        throw "Missing valid, timestamped signing: $file ($($sig.Status))."
    }
    $name = $sig.SignerCertificate.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false)
    if ($name -cne $ExpectedPublisher) { throw "Publisher mismatch: $name" }
    Write-Output "Verified publisher: $name ($([IO.Path]::GetFileName($file)))"
}
