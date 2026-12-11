$ErrorActionPreference = 'Stop'

if (-not $env:CAPACITOR_SERVER_URL) {
    throw 'Set CAPACITOR_SERVER_URL to the deployed TTG HTTPS address before building an APK.'
}

$serverUri = $null
if (-not [Uri]::TryCreate($env:CAPACITOR_SERVER_URL, [UriKind]::Absolute, [ref]$serverUri)) {
    throw 'CAPACITOR_SERVER_URL must be an absolute URL.'
}

$isProductionHttps = $serverUri.Scheme -eq 'https' -and $serverUri.Host -notmatch 'example|invalid|localhost'
$isLanHttp = $false
if ($serverUri.Scheme -eq 'http' -and $env:TTG_ANDROID_ALLOW_LAN_HTTP -eq '1') {
    $ipAddress = $null
    if ([System.Net.IPAddress]::TryParse($serverUri.Host, [ref]$ipAddress) -and
        $ipAddress.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
        $octets = $ipAddress.GetAddressBytes()
        $isPrivateAddress = $octets[0] -eq 10 -or
            ($octets[0] -eq 172 -and $octets[1] -ge 16 -and $octets[1] -le 31) -or
            ($octets[0] -eq 192 -and $octets[1] -eq 168)
        $isLanHttp = $isPrivateAddress -and $serverUri.Host -notin @('10.0.2.2')
    }
}

if (-not $isProductionHttps -and -not $isLanHttp) {
    throw 'Use the deployed TTG HTTPS host, or explicitly opt in to an RFC1918 LAN IP with TTG_ANDROID_ALLOW_LAN_HTTP=1 for a debug-only build.'
}
if ($isLanHttp) {
    Write-Warning 'Building a local debug APK for an HTTP LAN address. Keep the phone on the same trusted network and do not distribute this build.'
}

npm run android:icon
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

npm run android:sync
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Push-Location (Join-Path $PSScriptRoot '..\android')
try {
    & .\gradlew.bat assembleDebug
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}
