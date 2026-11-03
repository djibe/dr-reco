<#
.SYNOPSIS
    Sign a Windows binary or installer with an Authenticode signature.

.DESCRIPTION
    Called by Tauri (bundle.windows.signCommand) with %1 replaced by the path of the
    file to sign; it can also be run manually:

        ./scripts/sign-windows.ps1 -Path src-tauri/target/release/dr-reco.exe

    The signing identity is selected from the environment, first match wins:
        1. DR_RECO_SIGN_PFX (+ DR_RECO_SIGN_PFX_PASSWORD)  certificate file
        2. DR_RECO_SIGN_THUMBPRINT                         installed certificate
        3. an installed code signing certificate whose subject contains "Dr Reco"

    Other environment variables:
        DR_RECO_SIGNING=off             skip signing (fast local builds)
        DR_RECO_SIGN_TIMESTAMP_URL=...  RFC 3161 timestamp server
        DR_RECO_SIGN_NO_TIMESTAMP=1     sign without timestamp (offline / test certificate)

    Exit codes: 0 = signed or intentionally skipped, 1 = signing failed,
                2 = no signing identity while -RequireSignature or -Check was requested.

.NOTES
    The signature is applied with SHA-256 and timestamped, so it survives the
    certificate expiration. Without a certificate the script only warns, unless
    -RequireSignature is passed.
#>
[CmdletBinding()]
param(
    # File to sign (provided by Tauri through %1).
    [Parameter(Position = 0)]
    [string]$Path,

    # Fail when no signing identity is configured (release builds).
    [switch]$RequireSignature,

    # Only report whether a signing identity is available (used by build-win.ps1).
    [switch]$Check,

    # Description embedded in the signature (installer UAC prompt).
    [string]$Description = 'Dr Reco'
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

function Get-SignTool {
    $command = Get-Command signtool.exe -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }

    $roots = @()
    foreach ($base in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
        if ($base) { $roots += (Join-Path $base 'Windows Kits\10\bin') }
    }

    $candidates = @()
    foreach ($root in $roots) {
        if (-not (Test-Path -LiteralPath $root)) { continue }
        foreach ($directory in Get-ChildItem -LiteralPath $root -Directory) {
            $executable = Join-Path $directory.FullName 'x64\signtool.exe'
            if (-not (Test-Path -LiteralPath $executable)) { continue }
            $version = try { [version]$directory.Name } catch { [version]'0.0.0.0' }
            $candidates += [pscustomobject]@{ Path = $executable; Version = $version }
        }
    }

    if (-not $candidates) { return $null }
    return ($candidates | Sort-Object -Property Version -Descending | Select-Object -First 1).Path
}

function Find-SigningIdentity {
    if ($env:DR_RECO_SIGN_PFX) {
        if (-not (Test-Path -LiteralPath $env:DR_RECO_SIGN_PFX)) {
            throw "Fichier PFX introuvable : $($env:DR_RECO_SIGN_PFX) (variable DR_RECO_SIGN_PFX)."
        }
        return [pscustomobject]@{
            Kind     = 'pfx'
            Pfx      = (Resolve-Path -LiteralPath $env:DR_RECO_SIGN_PFX).Path
            Password = $env:DR_RECO_SIGN_PFX_PASSWORD
            Label    = "fichier PFX $(Split-Path -Leaf $env:DR_RECO_SIGN_PFX)"
        }
    }

    if ($env:DR_RECO_SIGN_THUMBPRINT) {
        return [pscustomobject]@{
            Kind       = 'store'
            Thumbprint = $env:DR_RECO_SIGN_THUMBPRINT
            Label      = "certificat $($env:DR_RECO_SIGN_THUMBPRINT)"
        }
    }

    # Developer convenience: reuse the local test certificate when one is installed.
    $certificate = Get-ChildItem -Path Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue |
        Where-Object { $_.Subject -match 'Dr Reco' -and $_.NotAfter -gt (Get-Date) } |
        Sort-Object -Property NotAfter -Descending |
        Select-Object -First 1
    if ($certificate) {
        return [pscustomobject]@{
            Kind       = 'store'
            Thumbprint = $certificate.Thumbprint
            Label      = "$($certificate.Subject) (certificat local)"
        }
    }

    return $null
}

function Invoke-SignTool {
    param([string[]]$Arguments)

    # A native command writing to stderr aborts the script when
    # $ErrorActionPreference is 'Stop' (PowerShell 5.1), so relax it while running.
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $script:signTool @Arguments 2>&1
        $code = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previous
    }

    # Native stderr lines become ErrorRecord objects: keep their message only.
    $lines = foreach ($item in $output) {
        if ($item -is [System.Management.Automation.ErrorRecord]) { $item.Exception.Message.Trim() }
        else { "$item".Trim() }
    }

    return [pscustomobject]@{
        Code   = $code
        Output = (($lines | Where-Object { $_ }) -join [Environment]::NewLine).Trim()
    }
}

if ($env:DR_RECO_SIGNING -eq 'off') {
    Write-Host "Signature ignorée (DR_RECO_SIGNING=off)." -ForegroundColor DarkGray
    exit 0
}

$script:signTool = Get-SignTool
$identity = Find-SigningIdentity

if (-not $script:signTool -or -not $identity) {
    Write-Host "Aucun certificat de signature configuré : les fichiers ne seront pas signés." -ForegroundColor Yellow
    Write-Host "  Certificat de test : npm run sign:test-cert" -ForegroundColor Yellow
    Write-Host "  Certificat réel    : DR_RECO_SIGN_PFX + DR_RECO_SIGN_PFX_PASSWORD, ou DR_RECO_SIGN_THUMBPRINT" -ForegroundColor Yellow
    if ($Check -or $RequireSignature) { exit 2 }
    exit 0
}

if ($Check) {
    Write-Host "Certificat de signature : $($identity.Label)" -ForegroundColor Green
    exit 0
}

if (-not $Path) {
    throw "Indiquez le fichier à signer avec -Path."
}
if (-not (Test-Path -LiteralPath $Path)) {
    throw "Fichier introuvable : $Path"
}
$target = (Resolve-Path -LiteralPath $Path).Path
$name = Split-Path -Leaf $target

$signArguments = @('sign', '/fd', 'SHA256', '/d', $Description)
switch ($identity.Kind) {
    'pfx' {
        $signArguments += @('/f', $identity.Pfx)
        if ($identity.Password) { $signArguments += @('/p', $identity.Password) }
    }
    'store' { $signArguments += @('/sha1', $identity.Thumbprint) }
}

$timestampUrl = 'http://timestamp.digicert.com'
if ($env:DR_RECO_SIGN_TIMESTAMP_URL) { $timestampUrl = $env:DR_RECO_SIGN_TIMESTAMP_URL }

# Prefer a RFC 3161 timestamp, fall back to the legacy Authenticode one, then sign
# without any timestamp (the signature then expires with the certificate).
$attempts = @()
if ($env:DR_RECO_SIGN_NO_TIMESTAMP -ne '1') {
    $attempts += , ($signArguments + @('/td', 'SHA256', '/tr', $timestampUrl) + $target)
    $attempts += , ($signArguments + @('/t', $timestampUrl) + $target)
}
$attempts += , ($signArguments + @($target))

$result = $null
for ($index = 0; $index -lt $attempts.Count; $index++) {
    $result = Invoke-SignTool -Arguments $attempts[$index]
    if ($result.Code -eq 0) { break }

    # Only fall back to another timestamp mode when the timestamp server is at fault.
    if ($result.Output -notmatch '(?i)timestamp|horodatage') { break }

    if ($index -eq 0 -and $attempts.Count -gt 1) {
        Write-Host "  Horodatage RFC 3161 refusé, tentative avec l'horodatage Authenticode..." -ForegroundColor Yellow
    }
    elseif ($index -eq 1 -and $attempts.Count -gt 2) {
        Write-Host "  Horodatage indisponible, signature sans horodatage..." -ForegroundColor Yellow
    }
}

if ($result.Code -ne 0) {
    Write-Host "Échec de la signature de '$name' :" -ForegroundColor Red
    Write-Host $result.Output -ForegroundColor Red
    exit 1
}

$signature = Get-AuthenticodeSignature -LiteralPath $target
$selfSigned = $signature.SignerCertificate -and ($signature.SignerCertificate.Subject -eq $signature.SignerCertificate.Issuer)
$timestamped = [bool]$signature.TimeStamperCertificate

if ($signature.Status -eq 'Valid') {
    $details = if ($timestamped) { 'horodatée' } else { 'sans horodatage' }
    Write-Host "Signé : $name ($details)" -ForegroundColor Green
    exit 0
}

if ($selfSigned) {
    # The test certificate is only trusted where its root is installed: this is
    # expected for local builds and must never reach a release.
    Write-Host "Signé avec le certificat de test : $name (statut Windows : $($signature.Status))" -ForegroundColor Yellow
    Write-Host "  Installez le certificat racine sur les postes de test : npm run sign:test-cert" -ForegroundColor Yellow
    exit 0
}

Write-Host "Signature créée mais invalide (statut : $($signature.Status)) : $name" -ForegroundColor Red
Write-Host $signature.StatusMessage -ForegroundColor Red
exit 1
