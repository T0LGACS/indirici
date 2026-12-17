"""Link yapıştır, insin. Sadece bu bilgisayardan açılır: http://localhost:8765"""
import ctypes
import gc
import io
import itertools
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import webbrowser
import zipfile
from concurrent.futures import ThreadPoolExecutor
from ctypes import wintypes
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

import yt_dlp
from yt_dlp.utils import DownloadCancelled, determine_ext, sanitize_filename

PORT = 8765
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
OUT = Path.home() / "Downloads" / "video-indir"
TEMP = OUT / ".gecici"
LIST_LIMIT = 500
PHOTO_LIMIT = 50
FILE_LIMIT = 300  # "Sayfadaki medyayı topla" ile tek seferde inen dosya
# Kullanıcının kendi tarayıcı oturumu: giriş isteyen videolar için (KURULUM.txt). Kimseyle paylaşılmamalı.
COOKIES = Path(__file__).with_name("cerezler.txt")
PAGE = Path(__file__).with_name("index.html")
# Eklentiden verilen çerezler: site başına bir dosya, sadece o sitenin linklerinde kullanılır
COOKIE_DIR = Path(__file__).resolve().parent / "cerezler"
# YouTube yok: açık sekmeden alınan YouTube çerezleri kısa sürede geçersizleşiyor (yt-dlp SSS), zaten girişsiz iniyor
COOKIE_SITES = {"facebook.com", "instagram.com", "tiktok.com", "x.com", "twitch.tv", "kick.com", "reddit.com", "vimeo.com", "youtube.com"}
SITE_ALIASES = {"fb.watch": "facebook.com", "twitter.com": "x.com", "redd.it": "reddit.com", "youtu.be": "youtube.com"}
HERE = Path(__file__).resolve().parent


def find_ffmpeg():
    """FFmpeg kuruluysa ama PATH'te yoksa (kısayol eski PATH'le açılmış, elle kurulmuş) bilinen yerlerden PATH'e ekler."""
    if shutil.which("ffmpeg"):
        return
    local, home = Path(os.environ.get("LOCALAPPDATA", "")), Path.home()
    places = [local / "Microsoft/WinGet/Links", *local.glob("Microsoft/WinGet/Packages/Gyan.FFmpeg*/*/bin"),
              Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "ffmpeg/bin", Path("C:/ffmpeg/bin"),
              home / "scoop/shims", Path(os.environ.get("ProgramData", "C:/ProgramData")) / "chocolatey/bin"]
    for place in places:
        if (place / "ffmpeg.exe").exists():
            os.environ["PATH"] = f"{place}{os.pathsep}{os.environ.get('PATH', '')}"
            return


find_ffmpeg()
REPO = "T0LGACS/indirici"
# Tarayıcı eklentisi (eklenti/ klasörü): Firefox her POST'tan önce izin sorar (CORS ön isteği)
EXTENSION_ORIGIN = re.compile(r"(moz|chrome)-extension://[\w-]+")
BUSY = {"queued", "looking", "downloading", "recording", "photos", "processing", "confirm"}

# shortcut: liste bellekte durur, sunucu kapanınca silinir (dosyalar kalır); kalıcı geçmiş istenirse dosyaya yaz
jobs = {}
ids = itertools.count(1)
pool = ThreadPoolExecutor(max_workers=3)
space_lock = threading.Lock()

LOGIN_HINT = " Kendi hesabınla görebiliyorsan tarayıcı eklentisindeki \"Hesabınla dene\" düğmesine bas."
LOGIN = "Site bu video için giriş istiyor." + LOGIN_HINT

ERRORS = [
    ("playlist type is unviewable", "Bu bir YouTube Mix'i; YouTube bu listeleri indirmeye açmıyor. Şarkıları tek tek indirebilirsin."),
    ("unable to obtain file audio codec", "Bu videoda ses yok, MP3 çıkarılamadı. MP4 / Foto seçip tekrar dene."),
    ("no video formats found", "Burada inecek video ya da ses yok."),
    ("unsupported url", "Bu sayfada indirilebilir bir video bulunamadı."),
    ("drm", "Bu video kopya korumalı (DRM), inmez."),
    ("not currently live", "Kanal şu an yayında değil. Tek bir video ya da klip linki yapıştır."),
    ("offline", "Kanal şu an yayında değil. Tek bir video ya da klip linki yapıştır."),
    ("will begin in", "Yayın henüz başlamadı. Başlayınca tekrar dene."),
    ("premieres in", "Video henüz yayınlanmadı. Yayınlanınca tekrar dene."),
    ("follow this account", "Bu gönderi gizli bir hesaba ait, sadece takipçileri görebiliyor. Kendi hesabınla görebiliyorsan KURULUM.txt'deki çerez adımını yap."),
    ("private", "Bu video gizli, inmez."),
    ("subscriber", "Bu video sadece abonelere açık."),
    ("not a bot", "Site şu an bizi bot sandı. Biraz sonra tekrar dene."),
    ("login", LOGIN),
    ("logged-in", LOGIN),
    ("authentication", LOGIN),
    ("not found", "Video bulunamadı. Silinmiş ya da süresi dolmuş olabilir."),
    ("404", "Video bulunamadı. Silinmiş ya da süresi dolmuş olabilir."),
]


def explain(message):
    low = message.lower()
    for needle, text in ERRORS:
        if needle in low:
            return text
    return "İnmedi: " + message.removeprefix("ERROR: ").split("\n")[0][:200]


def percent(done_parts, parts, d):
    if d.get("fragment_count"):
        part = (d.get("fragment_index") or 0) / d["fragment_count"]
    else:
        total = d.get("total_bytes") or d.get("total_bytes_estimate")
        part = (d.get("downloaded_bytes") or 0) / total if total else 0
    return round(min(100, 100 * (done_parts + min(part, 1)) / max(parts, 1)), 1)


def site_of(url):
    """Linkin çerez verilebilen sitesi (facebook.com gibi), yoksa None."""
    host = (urlsplit(url).hostname or "").lower()
    for domain, site in [*SITE_ALIASES.items(), *((s, s) for s in COOKIE_SITES)]:
        if host == domain or host.endswith("." + domain):
            return site
    return None


def cookie_file(url):
    site = site_of(url)
    if site and (COOKIE_DIR / f"{site}.txt").exists():
        return COOKIE_DIR / f"{site}.txt"
    return COOKIES if COOKIES.exists() else None


def save_cookies(site, cookies):
    """Eklentinin okuduğu çerezleri yt-dlp/gallery-dl'in okuduğu Netscape biçiminde yazar."""
    if site not in COOKIE_SITES or not isinstance(cookies, list):
        raise ValueError("Bu site için çerez verilemez.")
    lines = ["# Netscape HTTP Cookie File"]
    for c in cookies:
        if not isinstance(c, dict):
            continue
        fields = [str(c.get(k) or "") for k in ("domain", "path", "name", "value")]
        if any(re.search(r"[\t\r\n]", f) for f in fields) or not fields[2]:
            continue
        domain, path, name, value = fields
        bare = domain.lstrip(".").lower()
        if not (bare == site or bare.endswith("." + site)):
            continue  # başka sitenin çerezi bu dosyaya girmesin
        sub = not c.get("hostOnly")
        expires = int(c.get("expirationDate") or 0)  # 0: oturum çerezi
        lines.append("\t".join([("." if sub else "") + bare, "TRUE" if sub else "FALSE", path or "/",
                                "TRUE" if c.get("secure") else "FALSE", str(expires), name, value]))
    if len(lines) == 1:
        raise ValueError(f"Tarayıcıda {site} çerezi yok. Önce o siteye giriş yap.")
    COOKIE_DIR.mkdir(exist_ok=True)
    (COOKIE_DIR / f"{site}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return len(lines) - 1


def valid_url(url):
    if not isinstance(url, str) or len(url) > 2000:
        return False
    try:
        parts = urlsplit(url)
    except ValueError:
        return False
    return parts.scheme in ("http", "https") and bool(parts.hostname)


def flatten(entries):
    for entry in entries or []:
        if not entry:
            continue
        if entry.get("_type") == "playlist":
            yield from flatten(entry.get("entries"))
        else:
            yield entry


def expected_bytes(info):
    """İnecek boyut; site söylemiyorsa bit hızı x süre, o da yoksa 0 (bilinmiyor)."""
    return sum(
        f.get("filesize") or f.get("filesize_approx")
        or (f.get("tbr") or 0) * 125 * (info.get("duration") or 0)
        for f in info.get("requested_formats") or [info]
    )


def reserve_space(job, items):
    """Yer yetmeyecekse indirmeyi hiç başlatmaz; aynı anda inenlerin payını da sayar."""
    # Görüntü ve ses birleşirken dosyanın ikinci kopyası oluşur
    need = 2 * sum(expected_bytes(i) for i in items)
    with space_lock:
        # İndirme bitince payın yarısı zaten diske yazılmış olur
        others = sum(j["need"] * (1 - j["percent"] / 200) for j in list(jobs.values()))
        free = max(0, shutil.disk_usage(OUT).free - others)
        if need > free:
            raise ValueError(
                f"Diskte yer yetmiyor. Bu indirme geçici olarak yaklaşık {need / 1024**3:.0f} GB istiyor, "
                f"kullanılabilir {free / 1024**3:.0f} GB var. Yer açıp tekrar dene."
            )
        job["need"] = need


def list_folder(title):
    """Listeden inenlerin klasörü: video-indir içinde listenin adıyla."""
    name = sanitize_filename(title or "Liste")[:80].rstrip(". ") or "Liste"  # Windows sonda nokta/boşluk sevmez
    return str(OUT / name)


def add_job(url, kind, title=None, parent=None, confirmed=False, pick=None, folder=None, quality=None, direct=None):
    job = {
        "id": next(ids), "parent": parent, "url": url, "format": kind, "state": "queued",
        "title": title, "percent": 0, "speed": None, "eta": None, "seconds": 0, "bytes": 0,
        "count": 0, "error": None, "files": [], "cancel": False, "need": 0, "confirmed": confirmed,
        "cookie_site": site_of(url), "used_cookies": False,
        "pick": pick,  # gönderideki fotoğraflardan seçilenler (1'den başlar), None ise hepsi
        "folder": folder or str(OUT),  # dosyaların ineceği yer
        "quality": quality,  # None/0: en yüksek; -1: 1080p'ye kadar her yerde açılan H.264; sayı: en fazla o yükseklik
        "direct": direct,  # sayfadan toplanan dosya adresleri: olduğu gibi indirilir (url sayfanın kendisi)
    }
    jobs[job["id"]] = job
    pool.submit(run, job)
    return job


def accept(job, pick=None, quality=None):
    """Onay bekleyen listeyi indirir; pick verilirse sadece o sıradaki videoları (0'dan başlar).
    quality verilirse (eklentideki seçimden) listenin videoları o kalitede iner."""
    # pop tek seferliktir: düğmeye iki kez basılırsa liste iki kez eklenmez
    entries = job.pop("entries", []) if job["state"] == "confirm" else []
    if isinstance(pick, list):
        chosen = {i for i in pick if type(i) is int}
        entries = [e for i, e in enumerate(entries) if i in chosen]
        if not entries and job["state"] == "confirm":
            job["state"] = "cancelled"  # hiçbiri seçilmedi
    if type(quality) is int and -1 <= quality <= 10_000:
        job["quality"] = quality
    folder = list_folder(job["title"])
    for url, title in entries:
        job["state"] = "list"
        add_job(url, job["format"], title, job["id"], folder=folder, quality=job["quality"])


def record(job, info, base):
    """Canlı yayını 'Kaydı bitir' denene ya da yayın bitene kadar kaydeder."""
    try:
        streams = [
            f for f in info.get("formats") or []
            if "m3u8" in (f.get("protocol") or "") and "none" not in (f.get("vcodec"), f.get("acodec"))
        ]
        if not streams:
            raise ValueError("Bu sitenin canlı yayını kaydedilemiyor.")
        stream = streams[-1]
        mp3 = job["format"] == "mp3"
        # MKV yarıda kesilse de açılır: site kapansa bile o ana kadarki kayıt diskte kalır
        target = Path(f"{base} {datetime.now():%Y-%m-%d %H.%M.%S}.{'mp3' if mp3 else 'mkv'}")
        output = ["-vn", "-c:a", "libmp3lame", "-q:a", "0"] if mp3 else ["-map", "0:v:0", "-map", "0:a:0", "-c", "copy"]
        headers = "".join(f"{k}: {v}\r\n" for k, v in (stream.get("http_headers") or {}).items())
        process = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-nostats", "-progress", "pipe:1", "-rw_timeout", "30000000",
             "-headers", headers, "-i", stream["url"], *output, "-n", str(target)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace",
            creationflags=subprocess.CREATE_NO_WINDOW,  # ffmpeg konsol programı: yoksa siyah pencere açılır
        )
        job["state"] = "recording"
        stopping, problem = False, ""
        for line in process.stdout:
            key, _, value = line.strip().partition("=")
            if key == "out_time_us" and value.isdigit():
                job["seconds"] = int(value) // 1_000_000
            elif key == "total_size" and value.isdigit():
                job["bytes"] = int(value)
            elif not re.fullmatch(r"\w+", key):
                problem = line.strip()
            if job["cancel"] and not stopping:
                stopping = True
                try:
                    process.stdin.write("q")
                    process.stdin.flush()
                except OSError:
                    pass  # ffmpeg tam o sırada kendisi bitti
        process.wait()
        if not target.exists() or not target.stat().st_size:
            raise ValueError("Yayın kaydedilemedi. " + problem[:200])
        if not mp3:
            job["state"] = "processing"
            final = target.with_name(target.name.removesuffix(".mkv") + ".mp4")
            done = subprocess.run(
                ["ffmpeg", "-v", "error", "-n", "-i", str(target), "-map", "0", "-c", "copy", "-movflags", "+faststart", str(final)],
                stdin=subprocess.DEVNULL, capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW,
            )
            if done.returncode == 0:
                target.unlink()
                target = final
            else:
                final.unlink(missing_ok=True)  # MKV kayıt duruyor, o da izlenir
        job["files"].append(str(target))
        job.update(state="done", percent=100)
    except ValueError as error:
        job.update(state="error", error=str(error))
    except Exception as error:
        job.update(state="error", error=explain(str(error)))


def save_photos(job, ydl, items):
    for item in items:
        if job["cancel"]:
            raise DownloadCancelled
        job["state"] = "photos"
        url = item["thumbnail"]
        name = (item.get("title") or "Instagram").replace("Video by", "Fotoğraf")[:80]
        target = Path(job["folder"]) / sanitize_filename(f"{name} [{item['id']}].{determine_ext(url, 'jpg')}")
        with ydl.urlopen(url) as response:
            target.write_bytes(response.read())
        job["files"].append(str(target))
        job["count"] += 1


def file_name(url, folder, used):
    """Adresin son parçasından dosya adı; aynı ad varsa sonuna sayı eklenir."""
    path = PurePosixPath(urlsplit(url).path)
    stem = sanitize_filename(urllib.parse.unquote(path.stem))[:80].rstrip(". ") or "dosya"
    ext = path.suffix[1:].lower()
    ext = ext if re.fullmatch(r"[a-z0-9]{2,5}", ext) else "bin"
    name, n = f"{stem}.{ext}", 2
    while name.lower() in used or (Path(folder) / name).exists():
        name, n = f"{stem} ({n}).{ext}", n + 1
    used.add(name.lower())
    return Path(folder) / name


def save_direct(job, cookies):
    """Sayfadan toplanan fotoğraf/video adreslerini tek tek indirir; inmeyenler atlanır."""
    used = set()
    with yt_dlp.YoutubeDL({"cookiefile": cookies, "quiet": True}) as ydl:
        for url in job["direct"]:
            if job["cancel"]:
                raise DownloadCancelled
            job["state"] = "downloading"
            target = file_name(url, job["folder"], used)
            try:
                with ydl.urlopen(yt_dlp.networking.Request(url, headers={"Referer": job["url"]})) as response:
                    # Dosya gibi görünen ama sayfa olan linkler (ör. Wikipedia "File:x.webm") atlanır
                    if response.headers.get("Content-Type", "").startswith("text/html"):
                        raise ValueError("sayfa, dosya değil")
                    with open(target, "wb") as out:
                        shutil.copyfileobj(response, out, 1 << 20)
            except Exception:
                target.unlink(missing_ok=True)
                continue
            job["files"].append(str(target))
            job["count"] += 1
            job["percent"] = round(100 * (job["direct"].index(url) + 1) / len(job["direct"]))


def gallery(job, temp, cookies=None):
    """Fotoğrafları gallery-dl ile indirir; bir şey indiyse dosyaları OUT içine taşır."""
    folder = temp / "foto"
    process = subprocess.Popen(
        [sys.executable, "-m", "gallery_dl", "--config-ignore", "-q", "--windows-filenames",
         "--range", ",".join(map(str, job["pick"])) if job["pick"] else f"1-{PHOTO_LIMIT}", "-D", str(folder),
         *(["--cookies", cookies] if cookies else []), "--", job["url"]],
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    while process.poll() is None:
        if job["cancel"]:
            process.kill()
            process.wait()
            raise DownloadCancelled
        job["count"] = len(list(folder.glob("*"))) if folder.exists() else 0
        if job["count"]:
            job["state"] = "photos"
        time.sleep(0.3)
    for file in sorted(folder.glob("*")) if folder.exists() else []:
        if file.suffix != ".part":
            target = Path(job["folder"]) / file.name
            os.replace(file, target)
            job["files"].append(str(target))


def image_link(url):
    """Sağ tıkla gelen doğrudan fotoğraf adresi mi (sitenin sayfası değil, resim dosyasının kendisi)?"""
    parts = urlsplit(url)
    return bool(re.search(r"\.(jpe?g|png|webp|gif|avif|heic)$", parts.path, re.I)) or parts.hostname == "pbs.twimg.com"


def video_sort(quality):
    """yt-dlp sıralaması. Kalite seçilince önce çözünürlük gelir (1080p üstü VP9/AV1 olur), aynı çözünürlükte H.264 seçilir."""
    if quality == -1:
        return ["vcodec:h264", "res:1080", "acodec:aac"]
    return ["res" if not quality else f"res:{quality}", "vcodec:h264", "acodec:aac"]


def short_side(path):
    """Videonun kısa kenarı (ffprobe ile); okunamazsa None."""
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                              "-of", "csv=p=0", str(path)], capture_output=True, text=True, timeout=30,
                             stdin=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW).stdout
        return min(int(n) for n in out.strip().split(",")[:2])
    except (OSError, ValueError, subprocess.SubprocessError):
        return None


def worse_copy_exists(ydl, item):
    """Aynı video klasörde, seçilen kaliteden düşük olarak duruyor mu?"""
    path = Path(ydl.prepare_filename(item)).with_suffix(".mp4")
    if not path.exists() or not item.get("height"):
        return False
    have = short_side(path)
    return have is not None and have < min(item["height"], item.get("width") or item["height"])


def qualities(url):
    """Videonun inebileceği kaliteler (kısa kenar), büyükten küçüğe: [2160, 1440, 1080, ...]"""
    with tempfile.TemporaryDirectory() as folder:
        cookies = str(shutil.copy(source, Path(folder) / "c.txt")) if (source := cookie_file(url)) else None
        options = {"quiet": True, "no_warnings": True, "noplaylist": True, "cookiefile": cookies}
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(url, download=False) or {}
    if info.get("_type") == "playlist" or info.get("is_live"):
        return []
    # Kalite kısa kenardır (yt-dlp'nin "res"i de öyle): dikey 1080x1920 video 1080p sayılır
    return sorted({min(f["height"], f.get("width") or f["height"]) for f in info.get("formats") or []
                   if f.get("height") and f.get("vcodec") not in (None, "none")}, reverse=True)


def media_list(url):
    """Gönderideki fotoğraf ve videolar, önizleme adresleriyle: [{"thumb": ..., "video": bool}], sırası indirmeyle aynı."""
    with tempfile.TemporaryDirectory() as folder:
        cookies = str(shutil.copy(source, Path(folder) / "c.txt")) if (source := cookie_file(url)) else None
        host = urlsplit(url).hostname or ""
        if host == "instagram.com" or host.endswith(".instagram.com"):
            options = {"quiet": True, "no_warnings": True, "cookiefile": cookies, "ignore_no_formats_error": True}
            with yt_dlp.YoutubeDL(options) as ydl:
                info = ydl.extract_info(url, download=False) or {}
            items = list(flatten(info["entries"])) if info.get("_type") == "playlist" else [info]
            return [{"thumb": i.get("thumbnail"), "video": bool(i.get("formats"))} for i in items][:PHOTO_LIMIT]
        result = subprocess.run(
            [sys.executable, "-m", "gallery_dl", "--config-ignore", "-j", "--range", f"1-{PHOTO_LIMIT}",
             *(["--cookies", cookies] if cookies else []), "--", url],
            capture_output=True, text=True, encoding="utf-8", timeout=60, stdin=subprocess.DEVNULL,
        )
    out = []
    for message in json.loads(result.stdout or "[]"):
        if message[0] == 3:  # 3: indirilecek dosya
            link, info = message[1], message[2]
            video = info.get("type") == "video" or info.get("extension") in ("mp4", "webm", "mov")
            # X fotoğrafının küçüğü: name=orig yerine name=small
            thumb = None if video else re.sub(r"name=\w+", "name=small", link)
            out.append({"thumb": thumb, "video": video})
    return out


class Log:
    def __init__(self):
        self.errors = []

    def debug(self, message):
        pass

    info = warning = debug

    def error(self, message):
        self.errors.append(message)


def run(job):
    log = Log()
    temp = TEMP / str(job["id"])
    Path(job["folder"]).mkdir(parents=True, exist_ok=True)
    finished = set()

    def check_cancel():
        if job["cancel"]:
            raise DownloadCancelled

    def on_progress(d):
        check_cancel()
        info = d["info_dict"]
        if d["status"] == "finished":
            finished.add(d["filename"])
        elif d["status"] == "downloading":
            parts = len(info.get("requested_formats") or [1])
            job.update(
                state="downloading",
                percent=percent(len(finished) % parts, parts, d),
                speed=d.get("speed"),
                eta=d.get("eta"),
            )

    def on_postprocess(d):
        if d["postprocessor"] == "MoveFiles":
            if d["status"] == "finished":
                # Buradaki yol taşınmadan önceki yol; dosya aynı adla OUT içine gider
                job["files"].append(str(Path(job["folder"]) / Path(d["info_dict"]["filepath"]).name))
        elif d["status"] == "started":
            job["state"] = "processing"

    cookies = None
    if source := cookie_file(job["url"]):
        # Kopya: yt-dlp çerez dosyasına geri yazıyor, aynı anda inen işler asıl dosyayı bozmasın
        temp.mkdir(parents=True, exist_ok=True)
        cookies = str(shutil.copy(source, temp / "cerezler.txt"))
        job["used_cookies"] = True

    options = {
        "cookiefile": cookies,
        "paths": {"home": job["folder"], "temp": str(temp)},
        "outtmpl": "%(title).80B [%(id)s].%(ext)s",
        "noplaylist": True,
        "extract_flat": "in_playlist",
        "playlistend": LIST_LIMIT,
        # Kolajdaki bir fotoğraf yanındaki videoları engellemesin; hatalar log'da toplanır
        # (True olursa MP3'e çevrilemeyen video da "indi" sayılıyor)
        "ignoreerrors": "only_download",
        "js_runtimes": {"node": {}},
        "concurrent_fragment_downloads": 16,
        "logger": log,
        "color": "never",
        "progress_hooks": [on_progress],
        "postprocessor_hooks": [on_postprocess],
    }
    host = urlsplit(job["url"]).hostname
    instagram = host == "instagram.com" or host.endswith(".instagram.com")
    if instagram:
        options["ignore_no_formats_error"] = True  # fotoğraflar "videosuz gönderi" olarak gelir
    if job["format"] == "mp3":
        options["format"] = "bestaudio/best"
        options["postprocessors"] = [
            {"key": "FFmpegExtractAudio", "preferredcodec": "mp3", "preferredquality": "0"}
        ]
    else:
        # H.264 her oynatıcıda açılır, o yüzden çözünürlükten önce gelir
        options["format_sort"] = video_sort(job["quality"])
        options["merge_output_format"] = "mp4"
        options["postprocessors"] = [{"key": "FFmpegVideoRemuxer", "preferedformat": "m4a>m4a/mp3>mp3/opus>opus/mp4"}]

    try:
        check_cancel()
        job["state"] = "looking"
        # Seçilen fotoğraflar (Instagram dışı): sırayı gallery-dl verdiği için indirmeyi de o yapar
        path = urlsplit(job["url"]).path
        # Facebook gönderisinin fotoğrafları (eklenti "media/set" linki verir) da gallery-dl ile
        photo_link = job["format"] == "mp4" and ("/photo/" in path or path.startswith("/media/set") or image_link(job["url"])
                                               or (job["pick"] and not instagram))
        if job["direct"]:
            save_direct(job, cookies)
            if not job["files"]:
                raise ValueError("Seçilen dosyaların hiçbiri inmedi (site izin vermiyor olabilir).")
        elif photo_link:
            gallery(job, temp, cookies)
        if not job["files"]:
            with yt_dlp.YoutubeDL(options) as ydl:
                info = ydl.extract_info(job["url"], download=False)
                check_cancel()
                if info:
                    job["title"] = info.get("title") or job["title"]
                    items = list(flatten(info["entries"])) if info.get("_type") == "playlist" else [info]
                    if any(i.get("_type") in ("url", "url_transparent") for i in items):
                        job["entries"] = [
                            (url, i.get("title")) for i in items
                            if valid_url(url := i.get("webpage_url") or i.get("url"))
                        ][:LIST_LIMIT]
                        job.update(state="confirm", count=len(job["entries"]))
                        if job["confirmed"]:  # eklentide "Tüm listeyi indir" denmiş, sitede bir daha sorma
                            accept(job)
                        return
                    if info.get("is_live"):
                        if job["parent"]:
                            raise ValueError("Canlı yayın, listeden atlandı. Kaydetmek için linkini ayrıca yapıştır.")
                        base = ydl.prepare_filename(info, outtmpl="%(title).80B [%(id)s]")
                        # Ayrı iş parçacığı: saatlerce süren kayıt indirme sırasını tıkamasın
                        threading.Thread(target=record, args=(job, info, base), daemon=True).start()
                        return
                    if job["pick"]:
                        items = [items[i - 1] for i in job["pick"] if i <= len(items)]
                    reserve_space(job, items)
                    photos = [i for i in items if instagram and not i.get("formats") and i.get("thumbnail")]
                    if photos:
                        for item in items:
                            if item.get("formats"):
                                ydl.process_ie_result(item, download=True)
                        if job["format"] == "mp4":
                            save_photos(job, ydl, photos)
                        elif not job["files"]:
                            raise ValueError("Bu bir fotoğraf gönderisi, ses yok. MP4 / Foto seçip tekrar dene.")
                    else:
                        for item in items if job["pick"] else [info]:
                            # Klasörde daha düşük kalitesi varsa yt-dlp "zaten inmiş" deyip atlamasın, üstüne yazsın
                            ydl.params["overwrites"] = job["format"] == "mp4" and worse_copy_exists(ydl, item)
                            ydl.process_ie_result(item, download=True)
            if not job["files"] and job["format"] == "mp4" and not photo_link:
                gallery(job, temp, cookies)
        if not job["files"]:
            raise ValueError(explain(log.errors[-1]) if log.errors else "Burada inecek bir şey bulunamadı.")
        job.update(state="done", percent=100)
    except DownloadCancelled:
        job["state"] = "cancelled"
    except ValueError as error:
        job.update(state="error", error=str(error))
    except Exception as error:
        job.update(state="error", error=explain(str(error)))
    finally:
        # İptalde yarım dosya yt-dlp nesnelerinde açık kalıyor, Windows açık dosyayı sildirmez
        gc.collect()
        shutil.rmtree(temp, ignore_errors=True)
        job["need"] = 0


def show_in_folder(path):
    """Dosyayı Gezgin'de seçili gösterir ve pencereyi öne getirir."""
    subprocess.Popen(f'explorer /select,"{path}"')
    # Penceresiz çalışan program başka pencereyi öne alamaz (Windows kuralı); Alt tuşu bu kilidi açar
    user32 = ctypes.windll.user32
    found = []

    def collect(hwnd, _):
        name = ctypes.create_unicode_buffer(64)
        title = ctypes.create_unicode_buffer(260)
        user32.GetClassNameW(hwnd, name, 64)
        user32.GetWindowTextW(hwnd, title, 260)
        if name.value == "CabinetWClass" and title.value.startswith(Path(path).parent.name):
            found.append(hwnd)
        return True

    callback = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)(collect)
    for _ in range(30):  # Gezgin penceresi en geç 3 saniyede açılır
        time.sleep(0.1)
        user32.EnumWindows(callback, 0)
        if found:
            user32.keybd_event(0x12, 0, 0, 0)
            user32.keybd_event(0x12, 0, 2, 0)
            user32.ShowWindow(found[0], 9)  # simge durumundaysa geri getir
            user32.SetForegroundWindow(found[0])
            return


def public(job):
    shown = {k: v for k, v in job.items() if k not in ("cancel", "entries", "need", "direct")} | {"files": [Path(f).name for f in job["files"]]}
    if job["state"] == "confirm":  # listeden seçebilmek için video adları
        shown["choices"] = [title or url for url, title in job.get("entries", [])]
    return shown


# --- Güncelleme: GitHub'daki surum.txt daha yeniyse sitede düğme çıkar ---
def version_tuple(text):
    try:
        return tuple(int(part) for part in text.strip().split("."))
    except ValueError:
        return ()


def local_version():
    return (HERE / "surum.txt").read_text(encoding="utf-8").strip()


update_check = {"time": 0, "latest": None}


def latest_version():
    # Saatte bir sor: sayfa her açıldığında GitHub'a gitmesin
    if time.time() - update_check["time"] > 3600:
        update_check["time"] = time.time()
        try:
            with urllib.request.urlopen(f"https://raw.githubusercontent.com/{REPO}/main/surum.txt", timeout=5) as r:
                update_check["latest"] = r.read(32).decode().strip()
        except (OSError, UnicodeDecodeError):
            update_check["latest"] = None
    return update_check["latest"]


def unpack(data):
    """GitHub zip'inden {göreli yol: içerik}. Klasör dışına yazmaya çalışan girişleri atar."""
    files = {}
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for info in z.infolist():
            parts = PurePosixPath(info.filename).parts[1:]  # baştaki "indirici-main/"
            if info.is_dir() or not parts or any(p in ("..", "") or ":" in p or "\\" in p for p in parts):
                continue
            files[Path(*parts)] = z.read(info)
    if Path("sunucu.py") not in files or Path("surum.txt") not in files:
        raise ValueError("Güncelleme paketi eksik geldi.")
    return files


def install_update():
    with urllib.request.urlopen(f"https://codeload.github.com/{REPO}/zip/refs/heads/main", timeout=60) as r:
        data = r.read(50_000_000)
    for rel, content in unpack(data).items():
        target = HERE / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)


def restart():
    time.sleep(0.5)  # cevap tarayıcıya ulaşsın
    server.shutdown()
    server.socket.close()  # portu bırak; server_close() açık bağlantıları beklerken takılıyor
    subprocess.Popen([str(Path(sys.executable).with_name("pythonw.exe")), str(HERE / "sunucu.py"), "--tarayici-acma"],
                     cwd=HERE, creationflags=subprocess.CREATE_NO_WINDOW)
    os._exit(0)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, body, kind="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if origin := self.extension_origin():
            self.send_header("Access-Control-Allow-Origin", origin)
        self.end_headers()
        self.wfile.write(data)

    def extension_origin(self):
        # Sadece eklentilere ve sadece "indir" isteğine izin: web siteleri hâlâ hiçbir şey yaptıramaz
        origin = self.headers.get("Origin", "")
        allowed = self.path in ("/api/jobs", "/api/cookies", "/api/media", "/api/qualities") or re.fullmatch(r"/api/jobs/\d+/(accept|cancel)", self.path)
        return origin if allowed and EXTENSION_ORIGIN.fullmatch(origin) else None

    def do_OPTIONS(self):
        origin = self.extension_origin()
        if self.headers.get("Host") not in HOSTS or not origin:
            return self.reply(403, {"error": "Yasak"})
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "POST")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self):
        if self.headers.get("Host") not in HOSTS:
            return self.reply(403, {"error": "Yasak"})
        if self.path == "/":
            return self.reply(200, PAGE.read_bytes(), "text/html")
        if self.path == "/api/jobs":
            return self.reply(200, [public(j) for j in reversed(list(jobs.values()))])
        if self.path == "/api/cookies":
            return self.reply(200, sorted(f.stem for f in COOKIE_DIR.glob("*.txt") if f.stem in COOKIE_SITES))
        if self.path == "/api/update":
            current, latest = local_version(), latest_version()
            newer = bool(latest) and version_tuple(latest) > version_tuple(current)
            return self.reply(200, {"current": current, "latest": latest, "available": newer})
        self.reply(404, {"error": "Yok"})

    def do_POST(self):
        # Host ve JSON şartı, gezdiğin başka bir sitenin bu sunucuya gizlice iş yaptırmasını engeller
        if self.headers.get("Host") not in HOSTS or self.headers.get("Content-Type") != "application/json":
            return self.reply(403, {"error": "Yasak"})
        try:
            size = int(self.headers.get("Content-Length") or 0)
            if not 0 <= size <= (500_000 if self.path in ("/api/cookies", "/api/jobs") else 10_000):
                raise ValueError
            body = json.loads(self.rfile.read(size) or b"{}")
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self.reply(400, {"error": "Geçersiz istek"})

        if self.path == "/api/jobs":
            if not valid_url(body.get("url")) or body.get("format") not in ("mp4", "mp3"):
                return self.reply(400, {"error": "Bu geçerli bir link değil."})
            pick = body.get("pick")
            if pick is not None and not (isinstance(pick, list) and pick and all(type(i) is int and 0 < i <= PHOTO_LIMIT for i in pick)):
                return self.reply(400, {"error": "Geçersiz seçim"})
            quality = body.get("quality")
            if quality is not None and not (type(quality) is int and -1 <= quality <= 10_000):
                return self.reply(400, {"error": "Geçersiz kalite"})
            direct = body.get("files")
            if direct is not None:
                if not (isinstance(direct, list) and 0 < len(direct) <= FILE_LIMIT and all(map(valid_url, direct))):
                    return self.reply(400, {"error": "Geçersiz dosya listesi"})
                title = body.get("title") if isinstance(body.get("title"), str) else None
                job = add_job(body["url"], "mp4", title=title, folder=list_folder(title or urlsplit(body["url"]).hostname),
                              direct=list(dict.fromkeys(direct)))
                return self.reply(201, public(job))
            job = add_job(body["url"], body["format"], confirmed=body.get("list") is True,
                          pick=sorted(set(pick)) if pick else None, quality=quality)
            return self.reply(201, public(job))

        if self.path == "/api/qualities":
            if not valid_url(body.get("url")):
                return self.reply(400, {"error": "Bu geçerli bir link değil."})
            try:
                return self.reply(200, qualities(body["url"]))
            except Exception as e:
                return self.reply(502, {"error": explain(str(e))})

        if self.path == "/api/media":
            if not valid_url(body.get("url")):
                return self.reply(400, {"error": "Bu geçerli bir link değil."})
            try:
                return self.reply(200, media_list(body["url"]))
            except Exception as e:
                return self.reply(502, {"error": explain(str(e))})

        if self.path == "/api/clear":
            # Sadece listeden siler; dosyalar klasörde kalır. Süren ve onay bekleyen işler kalır.
            busy = BUSY
            snapshot = list(jobs.values())
            for job in snapshot:
                kids_busy = any(j["parent"] == job["id"] and j["state"] in busy for j in snapshot)
                if job["state"] not in busy and not kids_busy:
                    jobs.pop(job["id"], None)
            return self.reply(200, {})

        if self.path == "/api/cookies":
            # Sadece eklenti verebilir (Origin'i web sayfaları taklit edemez); kullanıcı eklentide riskleri onayladı
            if not self.extension_origin():
                return self.reply(403, {"error": "Yasak"})
            try:
                count = save_cookies(body.get("site"), body.get("cookies"))
            except ValueError as e:
                return self.reply(400, {"error": str(e)})
            return self.reply(200, {"count": count})

        if self.path == "/api/cookies/delete":
            site = body.get("site")
            if site not in COOKIE_SITES:
                return self.reply(400, {"error": "Geçersiz site"})
            (COOKIE_DIR / f"{site}.txt").unlink(missing_ok=True)
            return self.reply(200, {})

        if self.path == "/api/update":
            if any(j["state"] in BUSY - {"confirm"} for j in list(jobs.values())):
                return self.reply(409, {"error": "Önce süren indirmeler bitsin, sonra güncelle."})
            try:
                install_update()
            except (OSError, ValueError, zipfile.BadZipFile) as e:
                return self.reply(502, {"error": f"Güncelleme indirilemedi: {e}"})
            # daemon=False şart: istek thread'inden doğan thread daemon olur, sunucu durunca beklenmeden ölür
            threading.Thread(target=restart, daemon=False).start()
            return self.reply(200, {})

        match = re.fullmatch(r"/api/jobs/(\d+)/(cancel|show|accept)", self.path)
        job = jobs.get(int(match[1])) if match else None
        if not job:
            return self.reply(404, {"error": "Yok"})
        if match[2] == "cancel":
            for target in [job, *(j for j in list(jobs.values()) if j["parent"] == job["id"])]:
                target["cancel"] = True
                if target["state"] in ("queued", "confirm"):
                    target["state"] = "cancelled"
        elif match[2] == "accept":
            accept(job, body.get("pick"), body.get("quality"))
        elif job["files"] and Path(job["files"][0]).exists():
            threading.Thread(target=show_in_folder, args=(job["files"][0],), daemon=True).start()
        else:
            return self.reply(404, {"error": "Dosya yerinde yok. Silinmiş ya da taşınmış."})
        self.reply(200, public(job))


class Server(ThreadingHTTPServer):
    # Windows'ta açık kalırsa aynı portta iki sunucu birden çalışabiliyor
    allow_reuse_address = False


if __name__ == "__main__":
    if sys.stderr is None:
        # Penceresiz (pythonw) çalışınca çıktı gidecek yer yok; yt-dlp uyarı yazarken çökmesin
        sys.stdout = sys.stderr = open(Path(__file__).with_name("sunucu.log"), "a", encoding="utf-8", buffering=1)
    address = f"http://localhost:{PORT}"
    open_browser = "--tarayici-acma" not in sys.argv
    try:
        server = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        print(f"Zaten açık: {address}")
        if open_browser:
            webbrowser.open(address)
        sys.exit()
    shutil.rmtree(TEMP, ignore_errors=True)
    OUT.mkdir(parents=True, exist_ok=True)
    print(f"Site açık: {address}\nKapatmak için bu pencereyi kapat.", flush=True)
    if open_browser:
        webbrowser.open(address)
    server.serve_forever()
