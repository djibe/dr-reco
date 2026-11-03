<#
.SYNOPSIS
    Verify the Authenticode signature of the Dr Reco artifacts.

.DESCRIPTION
    Checks the release executable and the generated MSI/NSIS installers:
      - a signature is present;
      - Windows reports the signature as valid;
      - the signer matches -ExpectedSubject (when provided);
      - the signature is timestamped, so it survives the certificate expiration.

    A self-signed certificate (test builds) is reported as a warning instead of a
    failure: it proves the pipeline works but is only trusted on machines where the
    certificate is installed.

.PARAMETER Path
    Files or directories to verify. Defaults to src-tauri/target/release/dr-reco.exe
    and everything under src-tauri/target/release/bundle.

.PARAMETER ExpectedSubject
    Expected signer subject (substring match). Defaults to $env:DR_RECO_SIGN_SUBJECT.

.PARAMETER AllowUnsigned
    Accept unsigned artifacts (contributor build without certificate).

.PARAMETER AllowUntimestamped
    Accept signatures without timestamp.

.PARAMETER WriteChecksums
    Write a SHA256SUMS.txt file next to the artifacts.

.NOTES
    Exit codes: 0 = all artifacts correctly signed, 1 = at least one check failed.
#>
[CmdletBinding()]
param(
    [string[]]$Path,
    [string]$ExpectedSubject = $env:DR_RECO_SIGN_SUBJECT,
    [switch]$AllowUnsigned,
    [switch]$AllowUntimestamped,
    [switch]$WriteChecksums,
    [string]$ChecksumPath
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$root = Split-Path -Parent $PSScriptRoot
$releaseDirectory = Join-Path $root 'src-tauri\target\release'

function Get-Artifacts {
    param([string[]]$InputPath)

    $files = @()
    foreach ($item in $InputPath) {
        if (Test-Path -LiteralPath $item -PathType Container) {
            $files += Get-ChildItem -LiteralPath $item -Recurse -File |
                Where-Object { $_.Extension -in '.exe', '.msi' } |
                Select-Object -ExpandProperty FullName
        }
        elseif (Test-Path -LiteralPath $item) {
            $files += (Resolve-Path -LiteralPath $item).Path
        }
        else {
            Write-Host "Fichier ignoré (introuvable) : $item" -ForegroundColor Yellow
        }
    }
    return $files
}

if ($Path) {
    $files = Get-Artifacts -InputPath $Path
}
else {
    # Only the artifacts of the current version: older installers may still be
    # lying around in the bundle directories and are not signed anymore.
    $version = (Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json).version
    $files = @()

    $executable = Join-Path $releaseDirectory 'dr-reco.exe'
    if (Test-Path -LiteralPath $executable) {
        $files += (Resolve-Path -LiteralPath $executable).Path
    }

    $bundle = Join-Path $releaseDirectory 'bundle'
    if (Test-Path -LiteralPath $bundle) {
        $candidates = Get-Artifacts -InputPath $bundle
        $current = @($candidates | Where-Object { (Split-Path -Leaf $_) -like "*_$version*" })
        if ($current) {
            $files += $current
        }
        elseif ($candidates) {
            Write-Host "Aucun artéfact pour la version $version : vérification de tous les fichiers présents." -ForegroundColor Yellow
            $files += $candidates
        }
    }
}

if (-not $files) {
    Write-Host "Aucun artéfact à vérifier. Compilez d'abord (npm run tauri:build:win)." -ForegroundColor Red
    exit 1
}

$failures = 0
$warnings = 0

foreach ($file in $files) {
    $name = Split-Path -Leaf $file
    $signature = Get-AuthenticodeSignature -LiteralPath $file
    $signer = $signature.SignerCertificate
    $selfSigned = $signer -and ($signer.Subject -eq $signer.Issuer)
    $problems = New-Object System.Collections.Generic.List[string]
    $notes = New-Object System.Collections.Generic.List[string]

    if (-not $signer) {
        if ($AllowUnsigned) { $notes.Add('non signé') }
        else { $problems.Add('aucune signature') }
    }
    else {
        switch ("$($signature.Status)") {
            'Valid' { }
            'NotTrusted' {
                if ($selfSigned) { $notes.Add('racine auto-signée non approuvée sur ce poste') }
                else { $problems.Add('chaîne de certification non approuvée') }
            }
            'UnknownError' {
                if ($selfSigned) { $notes.Add('racine auto-signée non approuvée sur ce poste') }
                else { $problems.Add("signature non validable ($($signature.Status))") }
            }
            'HashMismatch' { $problems.Add('fichier modifié après signature (empreinte incorrecte)') }
            default { $problems.Add("statut de signature : $($signature.Status)") }
        }

        if ($ExpectedSubject -and ($signer.Subject -notlike "*$ExpectedSubject*")) {
            $problems.Add("signataire inattendu : $($signer.Subject)")
        }

        if ($signer.NotAfter -lt (Get-Date)) {
            $problems.Add("certificat expiré le $($signer.NotAfter.ToString('dd/MM/yyyy'))")
        }

        if (-not $signature.TimeStamperCertificate) {
            if ($selfSigned -or $AllowUntimestamped) { $notes.Add('sans horodatage') }
            else { $problems.Add("signature non horodatée : elle expirera avec le certificat") }
        }

        if ($selfSigned) { $notes.Add('certificat auto-signé : ne pas publier') }
    }

    $state = if ($problems.Count -gt 0) { 'ÉCHEC' } elseif ($notes.Count -gt 0) { 'ATTENTION' } else { 'OK' }
    $color = if ($problems.Count -gt 0) { 'Red' } elseif ($notes.Count -gt 0) { 'Yellow' } else { 'Green' }

    Write-Host ("[{0,-9}] {1}" -f $state, $name) -ForegroundColor $color
    if ($signer) {
        Write-Host "            signataire : $($signer.Subject)"
        $timestamp = if ($signature.TimeStamperCertificate) { 'oui' } else { 'non' }
        Write-Host "            horodatage : $timestamp"
    }
    foreach ($problem in $problems) { Write-Host "            - $problem" -ForegroundColor Red }
    foreach ($note in $notes) { Write-Host "            - $note" -ForegroundColor Yellow }

    if ($problems.Count -gt 0) { $failures++ }
    elseif ($notes.Count -gt 0) { $warnings++ }
}

if ($WriteChecksums) {
    if (-not $ChecksumPath) { $ChecksumPath = Join-Path $releaseDirectory 'SHA256SUMS.txt' }
    $lines = foreach ($file in $files) {
        $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $(Split-Path -Leaf $file)"
    }
    $directory = Split-Path -Parent $ChecksumPath
    if ($directory -and -not (Test-Path -LiteralPath $directory)) {
        New-Item -ItemType Directory -Path $directory -Force | Out-Null
    }
    Set-Content -LiteralPath $ChecksumPath -Value $lines -Encoding ASCII
    Write-Host ''
    Write-Host "Empreintes SHA-256 écrites dans $ChecksumPath"
}

Write-Host ''
if ($failures -gt 0) {
    Write-Host "$failures artéfact(s) en échec sur $($files.Count)." -ForegroundColor Red
    Write-Host "  Certificat de test : npm run sign:test-cert" -ForegroundColor Yellow
    Write-Host "  Certificat réel    : DR_RECO_SIGN_PFX + DR_RECO_SIGN_PFX_PASSWORD, ou DR_RECO_SIGN_THUMBPRINT" -ForegroundColor Yellow
    exit 1
}

if ($warnings -gt 0) {
    Write-Host "Signatures valides pour $($files.Count) artéfact(s), avec $warnings avertissement(s)." -ForegroundColor Yellow
}
else {
    Write-Host "Signatures valides pour $($files.Count) artéfact(s)." -ForegroundColor Green
}
exit 0
