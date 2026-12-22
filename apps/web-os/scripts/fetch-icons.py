#!/usr/bin/env python3
"""Fetch all app-icon assets locally (run once; assets are committed in public/).

- Lucide glyphs for system/first-party apps + genres:
  jsDelivr lucide-static 0.469.0 (ISC licence) -> public/icons/lucide/<name>.svg
  Names come from src/lib/appIconData.ts (APP_LUCIDE / GENRE_LUCIDE / EXTRA_LUCIDE).
- Brand images for service apps: official apple-touch-icon / favicon first,
  Google s2 favicons (sz=128) as fallback -> normalised to 256x256 PNG
  in public/icons/apps/<id>.png via PIL.

Usage: python3 scripts/fetch-icons.py [--lucide-only | --services-only]
"""
import io
import re
import sys
from pathlib import Path

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DATA_TS = ROOT / "src" / "lib" / "appIconData.ts"
LUCIDE_DIR = ROOT / "public" / "icons" / "lucide"
APPS_DIR = ROOT / "public" / "icons" / "apps"
LUCIDE_VER = "0.469.0"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/126 Safari/537.36"}


def lucide_names():
    text = DATA_TS.read_text()
    names = set()
    for block in ("APP_LUCIDE", "GENRE_LUCIDE"):
        m = re.search(block + r"[^=]*=\s*\{(.*?)\};", text, re.S)
        for _, name in re.findall(r'(\w+):\s*"([\w-]+)"', m.group(1)):
            names.add(name)
    m = re.search(r"EXTRA_LUCIDE[^=]*=\s*\[(.*?)\]", text, re.S)
    names.update(re.findall(r'"([\w-]+)"', m.group(1)))
    return sorted(names)


def fetch_lucide():
    LUCIDE_DIR.mkdir(parents=True, exist_ok=True)
    ok, fail = [], []
    for name in lucide_names():
        dest = LUCIDE_DIR / f"{name}.svg"
        if dest.exists() and dest.stat().st_size > 100:
            ok.append(name)
            continue
        url = f"https://cdn.jsdelivr.net/npm/lucide-static@{LUCIDE_VER}/icons/{name}.svg"
        try:
            r = requests.get(url, headers=UA, timeout=20)
            if r.status_code == 200 and b"<svg" in r.content and b"lucide" in r.content:
                dest.write_bytes(r.content)
                ok.append(name)
            else:
                fail.append((name, r.status_code))
        except Exception as e:  # noqa: BLE001
            fail.append((name, str(e)))
    print(f"lucide: {len(ok)} ok, {len(fail)} failed")
    for name, why in fail:
        print(f"  MISSING {name}: {why}")
    return fail


def s2(domain):
    return f"https://www.google.com/s2/favicons?domain={domain}&sz=128"


# Ordered candidates per service app id (official sources first).
SERVICE_CANDIDATES = {
    "youtube": [s2("youtube.com"), "https://www.youtube.com/favicon.ico"],
    "youtubemusic": [s2("music.youtube.com")],
    "x": ["https://x.com/apple-touch-icon.png", s2("x.com"),
          "https://abs.twimg.com/favicons/twitter.3.ico"],
    "instagram": ["https://www.instagram.com/apple-touch-icon.png", s2("instagram.com")],
    "tiktok": ["https://www.tiktok.com/apple-touch-icon.png", s2("tiktok.com")],
    "twitch": ["https://www.twitch.tv/apple-touch-icon.png", s2("twitch.tv")],
    "mercari": ["https://jp.mercari.com/favicon.ico",
                "https://jp.mercari.com/apple-touch-icon.png", s2("jp.mercari.com")],
    "spotify": ["https://open.spotify.com/apple-touch-icon.png", s2("open.spotify.com"),
                s2("spotify.com")],
    "googlemaps": [s2("maps.google.com"), "https://maps.google.com/apple-touch-icon.png",
                   s2("google.com")],
    # mail.google.com/favicon.ico carries a 256px frame; drive uses the
    # official gstatic product icon (96px) — s2 returns only 20-32px.
    "gmail": ["https://mail.google.com/favicon.ico", s2("mail.google.com")],
    "googledrive": ["https://www.gstatic.com/images/branding/product/1x/drive_2020q4_96dp.png",
                    "https://drive.google.com/favicon.ico", s2("drive.google.com")],
    "wikipedia": ["https://ja.wikipedia.org/apple-touch-icon.png", s2("wikipedia.org")],
    "github": ["https://github.com/apple-touch-icon.png", s2("github.com")],
    "amazon": ["https://www.amazon.co.jp/apple-touch-icon.png", s2("amazon.co.jp")],
    "niconico": ["https://www.nicovideo.jp/apple-touch-icon.png", s2("nicovideo.jp")],
    "pixiv": ["https://www.pixiv.net/apple-touch-icon.png", s2("pixiv.net")],
    "note": ["https://note.com/apple-touch-icon.png", s2("note.com")],
    "yahoo": ["https://www.yahoo.co.jp/apple-touch-icon.png", s2("yahoo.co.jp")],
    "reddit": ["https://www.reddit.com/apple-touch-icon.png", s2("reddit.com")],
    "discord": ["https://discord.com/apple-touch-icon.png", s2("discord.com"),
                "https://discord.com/favicon.ico"],
    "bluesky": ["https://bsky.app/apple-touch-icon.png", s2("bsky.app")],
    "scratch": ["https://scratch.mit.edu/apple-touch-icon.png", s2("scratch.mit.edu"),
                "https://scratch.mit.edu/favicon.ico"],
}


def load_image(data: bytes):
    im = Image.open(io.BytesIO(data))
    if im.format == "ICO":
        # pick the largest frame the ICO offers
        try:
            sizes = im.ico.sizes()
            if sizes:
                im.size = max(sizes, key=lambda s: s[0] * s[1])
        except Exception:  # noqa: BLE001
            pass
    return im.convert("RGBA")


def normalise(im: Image.Image, size: int = 256) -> Image.Image:
    """Full-bleed images are cover-fitted; transparent glyphs are centred
    at ~78% on white, so every tile reads consistently."""
    alpha = im.getchannel("A")
    bbox = alpha.getbbox()
    coverage = 1.0
    if bbox:
        w, h = im.size
        coverage = ((bbox[2] - bbox[0]) * (bbox[3] - bbox[1])) / max(1, w * h)
    # getchannel("A") yields plain ints; a bare truthiness test would
    # call alpha=1 "opaque", so require near-full opacity explicitly.
    opaque_corners = all(
        alpha.getpixel(p) >= 240
        for p in [(0, 0), (im.size[0] - 1, 0), (0, im.size[1] - 1),
                  (im.size[0] - 1, im.size[1] - 1)]
    ) if im.size[0] > 2 else True
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    if coverage > 0.97 and opaque_corners:
        # cover: scale to fill then centre-crop
        scale = max(size / im.size[0], size / im.size[1])
        resized = im.resize((round(im.size[0] * scale), round(im.size[1] * scale)),
                            Image.LANCZOS)
        x = (resized.size[0] - size) // 2
        y = (resized.size[1] - size) // 2
        canvas.paste(resized.crop((x, y, x + size, y + size)), (0, 0))
    else:
        glyph = im.copy()
        if bbox:
            glyph = glyph.crop(bbox)
        glyph.thumbnail((int(size * 0.8), int(size * 0.8)), Image.LANCZOS)
        canvas.paste(glyph, ((size - glyph.size[0]) // 2,
                             (size - glyph.size[1]) // 2), glyph)
    return canvas.convert("RGB")


def fetch_services():
    APPS_DIR.mkdir(parents=True, exist_ok=True)
    report = []
    for app_id, urls in SERVICE_CANDIDATES.items():
        dest = APPS_DIR / f"{app_id}.png"
        if dest.exists() and dest.stat().st_size > 2000:
            report.append((app_id, "cached", ""))
            continue
        best = None  # (min_dim, url, image)
        for url in urls:
            try:
                r = requests.get(url, headers=UA, timeout=20)
                if r.status_code != 200 or len(r.content) < 200:
                    continue
                im = load_image(r.content)
                mind = min(im.size)
                if best is None or mind > best[0]:
                    best = (mind, url, im)
                if mind >= 96:
                    break
            except Exception:  # noqa: BLE001
                continue
        if best is None:
            report.append((app_id, "FAILED", "no candidate worked"))
            continue
        mind, url, im = best
        normalise(im).save(dest, "PNG", optimize=True)
        report.append((app_id, f"{mind}px", url))
    for app_id, size, url in report:
        print(f"  service {app_id}: {size} {url}")
    return report


if __name__ == "__main__":
    args = set(sys.argv[1:])
    if "--services-only" not in args:
        fetch_lucide()
    if "--lucide-only" not in args:
        fetch_services()
