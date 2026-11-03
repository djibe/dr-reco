<#
.SYNOPSIS
    Create (or reuse) the self-signed code signing certificate used for test builds.

.DESCRIPTION
    Creates a code signing certificate in Cert:\CurrentUser\My, exports its public part
    and, unless -NoTrust, approves it in Cert:\CurrentUser\Root and
    Cert:\CurrentUser\TrustedPublisher so that Get-AuthenticodeSignature returns "Valid"
    on this machine.

    Such a certificate is only trusted where it is installed: an executable signed with
    it must never be published. Its only purpose is to exercise the signing pipeline
    (signtool, Tauri signCommand, verification) before an OV certificate is purchased.

.PARAMETER Subject
    Certificate subject. Must contain "Dr Reco" for automatic detection by
    sign-windows.ps1.

.PARAMETER Years
    Validity period, in years.

.PARAMETER ExportPath
    Where to export the public certificate (.cer). Defaults to
    src-tauri/target/dr-reco-test.cer (already git-ignored).

.PARAMETER NoTrust
    Do not approve the certificate in the CurrentUser trust stores.

.PARAMETER Force
    Create a new certificate even when a valid one already exists.
#>
[CmdletBinding()]
param(
    [string]$Subject = 'CN=Dr Reco (auto-signé), O=RecoMédicales, C=FR',
    [int]$Years = 3,
    [string]$ExportPath,
    [switch]$NoTrust,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$root = Split-Path -Parent $PSScriptRoot
if (-not $ExportPath) {
    $ExportPath = Join-Path $root 'src-tauri\target\dr-reco-test.cer'
}

# Reuse an existing certificate instead of piling up private keys in the store.
$certificate = Get-ChildItem -Path Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue |
    Where-Object { $_.Subject -eq $Subject -and $_.NotAfter -gt (Get-Date) } |
    Sort-Object -Property NotAfter -Descending |
    Select-Object -First 1
$reused = $null -ne $certificate

if ($certificate -and -not $Force) {
    Write-Host "Certificat existant réutilisé : $($certificate.Thumbprint)" -ForegroundColor DarkGray
}
else {
    $certificate = New-SelfSignedCertificate `
        -Type CodeSigningCert `
        -Subject $Subject `
        -KeyAlgorithm RSA `
        -KeyLength 3072 `
        -HashAlgorithm SHA256 `
        -KeyExportPolicy Exportable `
        -NotAfter (Get-Date).AddYears($Years) `
        -CertStoreLocation Cert:\CurrentUser\My
    Write-Host "Certificat de test créé : $($certificate.Thumbprint)" -ForegroundColor Green
}

$exportDirectory = Split-Path -Parent $ExportPath
if ($exportDirectory -and -not (Test-Path -LiteralPath $exportDirectory)) {
    New-Item -ItemType Directory -Path $exportDirectory -Force | Out-Null
}
Export-Certificate -Cert $certificate -FilePath $ExportPath -Type CERT | Out-Null
Write-Host "Certificat public exporté : $ExportPath"

if (-not $NoTrust) {
    foreach ($store in @('Root', 'TrustedPublisher')) {
        # certutil is used instead of Import-Certificate: adding a root certificate
        # through the .NET store can block on a security confirmation dialog.
        & certutil.exe -user -addstore -f $store $ExportPath | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-Host "Échec de l'approbation du certificat dans $store (code $LASTEXITCODE)." -ForegroundColor Yellow
        }
        else {
            Write-Host "Certificat approuvé dans Cert:\CurrentUser\$store"
        }
    }
}

Write-Host ''
Write-Host "Valide jusqu'au $($certificate.NotAfter.ToString('dd/MM/yyyy'))." -ForegroundColor Green
if ($reused) {
    Write-Host "Le certificat est déjà utilisé automatiquement par les builds locaux."
}
else {
    Write-Host "Les prochains builds le détectent automatiquement (sujet « Dr Reco »)."
}
Write-Host "Usage explicite : `$env:DR_RECO_SIGN_THUMBPRINT = '$($certificate.Thumbprint)'"
Write-Host "Autre poste de test : importer « $ExportPath » dans les magasins"
Write-Host "« Autorités de certification racines de confiance » et « Éditeurs approuvés »."
Write-Host 'Ne jamais publier un exécutable signé avec ce certificat.' -ForegroundColor Yellow
