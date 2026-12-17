# Kaldırma: kaldir.bat bunu çalıştırır. Siteyi kapatır, kısayolları ve hesap çerezlerini siler;
# indirme araçlarını, programları ve klasörü sorarak kaldırır. İndirilen dosyalara dokunmaz.
# -Deneme: hiçbir şeyi değiştirmeden ne yapılacağını yazar.
param([switch]$Deneme)
$ErrorActionPreference = 'Stop'
function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Ask($question) {
    if ($Deneme) { Say "$question (deneme: evet sayıldı)"; return $true }
    (Read-Host "$question (E/H)") -match '^[eEyY]'
}
function Do-Step($text, [scriptblock]$action) {
    Say "  - $text"
    if (-not $Deneme) { & $action }
}

$here = $PSScriptRoot
Say "İNDİRİCİ KALDIRMA$(if ($Deneme) { ' (DENEME: hiçbir şey silinmez)' })`n" Cyan

# 1) Site kapanır (bu klasördeki sunucu.py, başka Python işlerine dokunmaz)
$server = Get-CimInstance Win32_Process -Filter "Name like 'python%'" |
    Where-Object { $_.CommandLine -and ($_.CommandLine.Contains("$here\sunucu.py") -or $_.CommandLine.Contains("$here\baslat.pyw")) }
foreach ($p in $server) { Do-Step "Site kapatılıyor (işlem $($p.ProcessId))" { Stop-Process -Id $p.ProcessId -Force } }

# 2) Kısayollar
foreach ($link in @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Indirici.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Startup')) 'Indirici.lnk'))) {
    if (Test-Path $link) { Do-Step "Kısayol siliniyor: $link" { Remove-Item $link -Force } }
}

# 3) Hesap çerezleri: başkasının eline geçmesin diye sormadan silinir
foreach ($secret in @("$here\cerezler", "$here\cerezler.txt")) {
    if (Test-Path $secret) { Do-Step "Hesap çerezleri siliniyor: $secret" { Remove-Item $secret -Recurse -Force } }
}

# 4) Yarım kalmış indirmelerin geçici dosyaları
$out = Join-Path $env:USERPROFILE 'Downloads\video-indir'
if (Test-Path "$out\.gecici") { Do-Step 'Geçici dosyalar siliniyor' { Remove-Item "$out\.gecici" -Recurse -Force } }

# 5) İndirme araçları ve programlar: başka işlerde de kullanılıyor olabilirler, sorulur
$python = (Get-Command python -ErrorAction SilentlyContinue).Source
if ($python -and $python -notlike '*WindowsApps*' -and (Ask "`nİndirme araçları (yt-dlp, gallery-dl) kaldırılsın mı?")) {
    Do-Step 'yt-dlp ve gallery-dl kaldırılıyor' { & $python -m pip uninstall -y -q yt-dlp gallery-dl }
}
Say "`nPython, FFmpeg ve Node.js başka programlar tarafından da kullanılabilir. Emin değilsen hayır de." Yellow
foreach ($p in @(@{ Name = 'Python'; Id = 'Python.Python.3.12' }, @{ Name = 'FFmpeg'; Id = 'Gyan.FFmpeg' }, @{ Name = 'Node.js'; Id = 'OpenJS.NodeJS.LTS' })) {
    if (Ask "$($p.Name) kaldırılsın mı?") { Do-Step "$($p.Name) kaldırılıyor" { winget uninstall --exact --id $p.Id --source winget } }
}

Say "`nTARAYICI EKLENTİSİ (elle kaldırılır):" Cyan
Say "  Chrome: adres çubuğuna chrome://extensions yaz, İndirici'de 'Kaldır'a bas."
Say "  Firefox: adres çubuğuna about:addons yaz, İndirici'nin '...' menüsünden 'Kaldır' de."
if (Test-Path $out) { Say "`nİndirdiğin dosyalar silinmedi: $out" Green }

# 6) Klasörün kendisi: bu betik içinden çalıştığı için kapandıktan sonra silinir
$isOurs = (Test-Path "$here\sunucu.py") -and (Test-Path "$here\kur.ps1")  # yanlış klasörü silmemek için
if ($isOurs -and (Ask "`nİndirici klasörü de silinsin mi? ($here)")) {
    Do-Step 'Klasör birkaç saniye içinde silinecek' {
        Start-Process cmd -ArgumentList '/c', "timeout /t 3 /nobreak >nul & rmdir /s /q `"$here`"" -WindowStyle Hidden
    }
}
Say "`nKALDIRMA BİTTİ." Cyan
