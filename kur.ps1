# Tek tıkla kurulum: kur.bat bunu çalıştırır. Gerekli programları kurar, kısayolları yapar,
# siteyi açar ve tarayıcı eklentisini kurdurur. Tekrar çalıştırmak zararsız: kurulu olanı atlar.
$ErrorActionPreference = 'Stop'
function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Stop-Setup($text) { Say "`nHATA: $text" Red; exit 1 }

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators')
if ($admin) { Stop-Setup 'Yönetici olarak çalıştırma (FFmpeg yönetici penceresinde kurulmuyor). kur.bat''a normal çift tıkla.' }
if ($PSScriptRoot -like "$env:TEMP*") { Stop-Setup 'Zip''in içinden çalıştırıyorsun. Önce zip''e sağ tıklayıp "Tümünü ayıkla" de, sonra çıkan klasördeki kur.bat''a tıkla.' }
if ($PSScriptRoot -like "$env:USERPROFILE\Downloads*") { Stop-Setup 'Klasör İndirilenler içinde; orada silinebilir. Klasörü Belgeler ya da Masaüstü gibi kalıcı bir yere taşıyıp kur.bat''ı oradan çalıştır.' }

function Refresh-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
# FFmpeg kuruluysa ama bu pencerenin PATH'inde yoksa (yeni kurulmuş, elle kurulmuş): bilinen yerlerde ara, PATH'e ekle
function Find-Ffmpeg {
    if (Get-Command ffmpeg -ErrorAction SilentlyContinue) { return $true }
    $places = @(
        "$env:LOCALAPPDATA\Microsoft\WinGet\Links",
        "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Gyan.FFmpeg*\*\bin",
        "$env:ProgramFiles\ffmpeg\bin", 'C:\ffmpeg\bin', "$env:USERPROFILE\scoop\shims", "$env:ProgramData\chocolatey\bin")
    $bin = $places | ForEach-Object { Get-Item "$_\ffmpeg.exe" -ErrorAction SilentlyContinue } | Select-Object -First 1
    if (-not $bin) { return $false }
    $env:Path = $bin.DirectoryName + ';' + $env:Path
    return $true
}
# Node.js kuruluysa ama bu pencerenin PATH'inde yoksa
function Find-Node {
    if (Get-Command node -ErrorAction SilentlyContinue) { return $true }
    $bin = "$env:ProgramFiles\nodejs", "$env:LOCALAPPDATA\Programs\nodejs" |
        ForEach-Object { Get-Item "$_\node.exe" -ErrorAction SilentlyContinue } | Select-Object -First 1
    if (-not $bin) { return $false }
    $env:Path = $bin.DirectoryName + ';' + $env:Path
    return $true
}
function Find-Python {
    $p = (Get-Command python -ErrorAction SilentlyContinue).Source
    if ($p -and $p -notlike '*WindowsApps*') { return $p }
    # Mağaza kısayolu (WindowsApps) gerçek Python değil; kurulduğu yere bak
    Get-ChildItem "$env:LOCALAPPDATA\Programs\Python\Python3*\python.exe", "$env:ProgramFiles\Python3*\python.exe" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
}

Say "İNDİRİCİ KURULUMU`n" Cyan
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Stop-Setup 'winget yok. Microsoft Store''dan "Uygulama Yükleyicisi"ni (App Installer) kurup tekrar dene.'
}

$programs = @(
    @{ Name = 'Python'; Id = 'Python.Python.3.12'; Have = { [bool](Find-Python) } },
    @{ Name = 'FFmpeg'; Id = 'Gyan.FFmpeg'; Have = { Find-Ffmpeg } },
    @{ Name = 'Node.js'; Id = 'OpenJS.NodeJS.LTS'; Have = { Find-Node } }
)
Refresh-Path  # pencere açıldıktan sonra kurulanlar da görünsün
$step = 1
foreach ($p in $programs) {
    if (& $p.Have) { Say "$step/3 $($p.Name) zaten kurulu." Green }
    else {
        Say "$step/3 $($p.Name) kuruluyor (birkaç dakika sürebilir, izin sorarsa Evet de)..." Yellow
        # Sadece winget deposu: Microsoft Store'a bakarken bazı bilgisayarlarda sertifika hatası çıkıyor (0x8a15005e)
        winget install --exact --id $p.Id --source winget --accept-source-agreements --accept-package-agreements
        Refresh-Path
        if (-not (& $p.Have)) { Stop-Setup "$($p.Name) kurulamadı. İnternet bağlantını kontrol edip kur.bat'ı yeniden çalıştır." }
    }
    $step++
}

$python = Find-Python
$env:Path = (Split-Path $python) + ';' + $env:Path  # kisayol.ps1 aynı Python'u bulsun
Say "`nİndirme araçları kuruluyor ve kısayollar yapılıyor..." Yellow
& "$PSScriptRoot\kisayol.ps1"
if ($LASTEXITCODE) { Stop-Setup 'Kısayollar yapılamadı (yukarıdaki mesaja bak).' }

Say "`nSite açılıyor..." Yellow
Start-Process (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Indirici.lnk')

Say "`nTARAYICI EKLENTİSİ (video sayfalarında İndir düğmesi çıkarır)" Cyan
# Mozilla'nın imzaladığı en yeni sürüm (firefox klasöründe); kurulduktan sonra Firefox kendini günceller
$firefoxXpi = Get-ChildItem "$PSScriptRoot\firefox\indirici-*.xpi" -ErrorAction SilentlyContinue |
    Sort-Object { [version]($_.BaseName -replace '^indirici-') } -Descending | Select-Object -First 1 -ExpandProperty FullName
$hasFirefox = Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\firefox.exe'
$hasChrome = Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe'
if ($hasFirefox -and $firefoxXpi) {
    Say "Firefox: açılan pencerede 'Ekle'ye bas." Green
    Start-Process firefox "`"$firefoxXpi`""
}
if ($hasChrome) {
    Set-Clipboard -Value "$PSScriptRoot\eklenti"
    Say @"
Chrome (bir kere yapılır, sonra eklenti kendini günceller):
  1) Açılan Chrome sayfasında sağ üstteki 'Geliştirici modu'nu aç.
  2) 'Paketlenmemiş öğe yükle'ye bas.
  3) Açılan pencerede üstteki adres çubuğuna Ctrl+V yapıp Enter'a bas, sonra 'Klasör seç' de.
     (Klasörün adresi panoya kopyalandı: $PSScriptRoot\eklenti)
"@ Green
    Start-Process chrome 'chrome://extensions'
}
if (-not $hasChrome -and -not $hasFirefox) { Say 'Chrome ya da Firefox bulunamadı; eklenti adımları KURULUM.txt''de.' }

Say "`nKURULUM BİTTİ. Masaüstündeki 'Indirici' kısayoluyla siteyi açabilirsin." Cyan
