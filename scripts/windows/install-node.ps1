# Node.js LTS ni nodejs.org dan yuklab olib o'rnatish (ishga_tushirish.bat chaqiradi).
# winget mavjud bo'lmagan yoki ishlamagan holat uchun zaxira usul.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $arch = switch ($env:PROCESSOR_ARCHITECTURE) { 'ARM64' { 'arm64' } 'x86' { 'x86' } default { 'x64' } }
    if ($env:PROCESSOR_ARCHITEW6432 -eq 'AMD64') { $arch = 'x64' }

    Write-Host "      Eng so'nggi LTS versiya aniqlanmoqda..."
    $index = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -UseBasicParsing
    $lts = $index | Where-Object { $_.lts -and ([int]($_.version.TrimStart('v').Split('.')[0]) -ge 22) } | Select-Object -First 1
    if (-not $lts) { throw "LTS versiya topilmadi" }
    $v = $lts.version

    $url = "https://nodejs.org/dist/$v/node-$v-$arch.msi"
    $msi = Join-Path $env:TEMP "node-$v-$arch.msi"
    Write-Host "      Yuklab olinmoqda: $url"
    Invoke-WebRequest -Uri $url -OutFile $msi -UseBasicParsing

    Write-Host "      O'rnatilmoqda: Node.js $v (administrator ruxsati so'raladi)..."
    $p = Start-Process -FilePath 'msiexec.exe' -ArgumentList "/i `"$msi`" /passive /norestart" -Verb RunAs -Wait -PassThru
    Remove-Item $msi -ErrorAction SilentlyContinue
    if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) { throw "msiexec xato kodi: $($p.ExitCode)" }
    Write-Host "      Node.js $v o'rnatildi."
    exit 0
}
catch {
    Write-Host ""
    Write-Host "  [XATO] Node.js ni avtomatik o'rnatib bo'lmadi: $($_.Exception.Message)"
    Write-Host "         https://nodejs.org saytidan LTS versiyani qo'lda yuklab o'rnating."
    exit 1
}
