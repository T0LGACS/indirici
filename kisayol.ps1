# Kisayollari kurar. Klasor tasinirsa yeniden calistir: kisayollar yeni yeri gosterir.
# Masaustu kisayolu siteyi acar; Baslangic kisayolu bilgisayar acilinca sessizce baslatir.
# Ikisi de pencere acmaz; site zaten aciksa yenisi baslamaz. baslat.bat pencereli calistirmak icin durur.
$python = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $python -or $python -like '*WindowsApps*') {
    'HATA: Python kurulu degil. KURULUM.txt dosyasindaki 1. adimi yap, sonra bunu yeniden calistir.'
    exit 1
}
'Indirme araclari kuruluyor (ilk seferde 1-2 dakika surebilir)...'
& $python -m pip install --user -q -U --disable-pip-version-check --no-warn-script-location "yt-dlp[default,curl-cffi]" gallery-dl
if ($LASTEXITCODE) { 'HATA: Araclar kurulamadi. Internet baglantisini kontrol edip yeniden calistir.'; exit 1 }
$pythonw = Join-Path (Split-Path $python) 'pythonw.exe'
$starter = Join-Path $PSScriptRoot 'baslat.pyw'
$links = @{
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Indirici.lnk') = "`"$starter`""
    (Join-Path ([Environment]::GetFolderPath('Startup')) 'Indirici.lnk') = "`"$starter`" --tarayici-acma"
}
foreach ($link in $links.Keys) {
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
    $s.TargetPath = $pythonw
    $s.Arguments = $links[$link]
    $s.WorkingDirectory = $PSScriptRoot
    $s.IconLocation = "$env:SystemRoot\System32\shell32.dll,122"
    $s.Save()
    "KISAYOL: $link"
}
