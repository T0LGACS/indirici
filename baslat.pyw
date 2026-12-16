"""Penceresiz başlatıcı: siteyi açar, yt-dlp ve gallery-dl'i günceller.

Kısayollar bunu pythonw.exe ile çalıştırır. cmd kullanılmadığı için klasör ya da
kullanıcı adında boşluk olsa da çalışır.
"""
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
python = Path(sys.executable)
server = [str(python.with_name("pythonw.exe")), str(here / "sunucu.py"), *sys.argv[1:]]
update = [
    str(python.with_name("python.exe")), "-m", "pip", "install", "--user", "-q", "-U",
    "--disable-pip-version-check", "--no-warn-script-location", "yt-dlp[default,curl-cffi]", "gallery-dl",
]
quiet = {"cwd": here, "creationflags": subprocess.CREATE_NO_WINDOW}

if "--tarayici-acma" in sys.argv:
    # Bilgisayar açılışı: acele yok, önce güncelle
    subprocess.run(update, **quiet)
    subprocess.Popen(server, **quiet)
else:
    # Masaüstü: site hemen açılsın, güncelleme bir sonraki açılışta devreye girer
    subprocess.Popen(server, **quiet)
    subprocess.run(update, **quiet)
