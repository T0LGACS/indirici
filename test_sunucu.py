import io
import zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import sunucu
from sunucu import expected_bytes, explain, flatten, percent, reserve_space, valid_url

assert valid_url("https://kick.com/x")
for bad in ("file:///C:/gizli.txt", "javascript:alert(1)", "http://", "merhaba", None, "http://[", "https://a.co/" + "x" * 2000):
    assert not valid_url(bad), bad

assert percent(0, 2, {"downloaded_bytes": 50, "total_bytes": 100}) == 25
assert percent(1, 2, {"downloaded_bytes": 100, "total_bytes": 100}) == 100
assert percent(0, 1, {"fragment_index": 3, "fragment_count": 4}) == 75
assert percent(0, 1, {"downloaded_bytes": 5}) == 0

assert "giriş" in explain("ERROR: [Reddit] x: Account authentication is required.")
assert explain("ERROR: bilinmeyen\nikinci satır") == "İnmedi: bilinmeyen"
channel = [{"_type": "playlist", "entries": [{"id": 1}, None, {"id": 2}]}, {"id": 3}]
assert [e["id"] for e in flatten(channel)] == [1, 2, 3]
GB = 1024**3
assert expected_bytes({"requested_formats": [{"filesize": 10}, {"filesize_approx": 5}]}) == 15
assert expected_bytes({"tbr": 8, "duration": 10}) == 10_000
assert expected_bytes({}) == 0


def fits(size, free, others=()):
    sunucu.jobs.clear()
    sunucu.jobs.update(enumerate(others))
    job = {"need": 0}
    with patch("sunucu.shutil.disk_usage", return_value=SimpleNamespace(free=free * GB)):
        try:
            reserve_space(job, [{"filesize": size * GB}])
        except ValueError:
            return False
    return job["need"] == 2 * size * GB


assert fits(100, 200) and not fits(100, 199)
assert not fits(50, 199, [{"need": 100 * GB, "percent": 0}])
assert fits(50, 150, [{"need": 100 * GB, "percent": 100}])

# Güncelleme: sürüm karşılaştırma ve zip'in klasör dışına yazamaması
assert sunucu.version_tuple("1.10") > sunucu.version_tuple("1.9") > sunucu.version_tuple("1.0") > sunucu.version_tuple("bozuk")


def make_zip(names):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name in names:
            z.writestr(name, "x")
    return buf.getvalue()


got = sunucu.unpack(make_zip(["indirici-main/sunucu.py", "indirici-main/surum.txt", "indirici-main/eklenti/arka.js",
                              "indirici-main/../kotu.py", "indirici-main/a/../../kotu2.py", "indirici-main/C:/kotu3.py"]))
assert sorted(map(str, got)) == sorted(["sunucu.py", "surum.txt", str(Path("eklenti/arka.js"))]), got
try:
    sunucu.unpack(make_zip(["indirici-main/index.html"]))
    raise AssertionError("eksik paket kabul edildi")
except ValueError:
    pass
# Eklenti izni: sadece eklenti adresleri
ok = sunucu.EXTENSION_ORIGIN.fullmatch
assert ok("moz-extension://711796eb-058d-478d-96df-59c68321357d") and ok("chrome-extension://abcdefghijklmnop")
for bad in ("https://kotu.com", "moz-extension://x.kotu.com", "null", "", "moz-extension://a/b"):
    assert not ok(bad), bad
# Çerezler: doğru siteye gitmeli, başka sitenin çerezi girmemeli, yt-dlp oturum çerezlerini de okumalı
assert sunucu.site_of("https://www.facebook.com/reel/1") == "facebook.com" == sunucu.site_of("https://fb.watch/x")
assert sunucu.site_of("https://twitter.com/a/status/1") == "x.com"
assert sunucu.site_of("https://youtu.be/1") == "youtube.com"
assert sunucu.site_of("https://facebook.com.kotu.com/x") is None
import tempfile
import yt_dlp
with tempfile.TemporaryDirectory() as d, patch("sunucu.COOKIE_DIR", Path(d)):
    count = sunucu.save_cookies("facebook.com", [
        {"domain": ".facebook.com", "path": "/", "name": "c_user", "value": "1", "secure": True, "expirationDate": 2e9},
        {"domain": "www.facebook.com", "hostOnly": True, "name": "oturum", "value": "2"},
        {"domain": ".google.com", "name": "baska", "value": "3"},
        {"domain": ".facebook.com", "name": "kotu\nsatir", "value": "4"},
    ])
    assert count == 2
    with yt_dlp.YoutubeDL({"cookiefile": str(Path(d) / "facebook.com.txt"), "quiet": True}) as ydl:
        names = sorted(c.name for c in ydl.cookiejar)
    assert names == ["c_user", "oturum"], names
    assert sunucu.cookie_file("https://www.facebook.com/reel/1") == Path(d) / "facebook.com.txt"
    assert sunucu.cookie_file("https://www.instagram.com/p/1") in (None, sunucu.COOKIES)
    for bad in (("youtube.com", []), ("facebook.com", "x"), ("facebook.com", [{"domain": ".google.com", "name": "a"}])):
        try:
            sunucu.save_cookies(*bad)
            raise AssertionError(bad)
        except ValueError:
            pass
print("tamam")

assert "Mix" in sunucu.explain("ERROR: [youtube:tab] RDx: YouTube said: This playlist type is unviewable.")

# Listeden seçerek indirme: sadece seçilen sıradakiler eklenir, ikinci onay bir şey eklemez
_added = []
_real_add = sunucu.add_job
sunucu.add_job = lambda url, kind, title=None, parent=None, confirmed=False, folder=None, quality=None: _added.append((url, title, parent))
_job = {"id": 99, "title": "Deneme", "quality": None, "state": "confirm", "format": "mp3", "entries": [("u0", "a"), ("u1", None), ("u2", "c")]}
assert sunucu.public(_job | {"cancel": False, "need": 0, "files": []})["choices"] == ["a", "u1", "c"]
sunucu.accept(_job, [2, 0, "x", 7])
assert _added == [("u0", "a", 99), ("u2", "c", 99)] and _job["state"] == "list", _added
from pathlib import Path as _P
assert _P(sunucu.list_folder('Pop: "En iyi" / 2026...')).parent == sunucu.OUT
assert not sunucu.list_folder("x.").endswith(".") and _P(sunucu.list_folder(None)).name == "Liste"
sunucu.accept(_job, [1])
assert len(_added) == 2
sunucu.add_job = _real_add
print("secim tamam")

assert sunucu.video_sort(-1)[0] == "vcodec:h264" and sunucu.video_sort(None)[0] == sunucu.video_sort(0)[0] == "res" and sunucu.video_sort(2160)[0] == "res:2160"
print("kalite tamam")

_seen = []
sunucu.add_job = lambda url, kind, title=None, parent=None, confirmed=False, folder=None, quality=None: _seen.append(quality)
_job = {"id": 98, "title": "K", "quality": None, "state": "confirm", "format": "mp4", "entries": [("u", "a")]}
sunucu.accept(_job, [0], 2160)
assert _seen == [2160], _seen
_job = {"id": 97, "title": "K", "quality": None, "state": "confirm", "format": "mp4", "entries": [("u", "a")]}
sunucu.accept(_job, [0], "kotu")
assert _seen == [2160, None], _seen
print("liste kalite tamam")

assert sunucu.image_link("https://scontent.cdninstagram.com/v/a/b/123_n.jpg?stp=x") and sunucu.image_link("https://pbs.twimg.com/media/ABC?format=jpg")
assert not sunucu.image_link("https://www.youtube.com/watch?v=x") and not sunucu.image_link("https://www.facebook.com/photo/?fbid=1")
print("resim linki tamam")

# Sayfadan toplanan dosyalar: ad adresten, çakışınca sayı
import tempfile as _tf
with _tf.TemporaryDirectory() as d:
    used = set()
    a = sunucu.file_name("https://x.com/img/kedi%20foto.JPG?w=1", d, used)
    b = sunucu.file_name("https://y.com/a/kedi%20foto.jpg", d, used)
    c = sunucu.file_name("https://y.com/", d, used)
    assert (a.name, b.name, c.name) == ("kedi foto.jpg", "kedi foto (2).jpg", "dosya.bin"), (a.name, b.name, c.name)
print("dosya adi tamam")
