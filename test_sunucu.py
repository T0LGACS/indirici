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
print("tamam")
