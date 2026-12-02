"""Find Bilibili video links in the original X post images."""
import io
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

from build import SITE_URL

from PIL import Image
import zxingcpp

SOURCE_INDEX = Path(__file__).resolve().parents[1] / "_site" / "x-sources.json"
VIDEO_PATH = re.compile(r"/video/(BV[A-Za-z0-9]{10})/?")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def trusted_host(url):
    parsed = urlsplit(url)
    if parsed.scheme == "https" and parsed.netloc == parsed.hostname:
        return parsed.hostname
    return None


def video_id(url):
    url = url.strip()
    for _ in range(5):
        host = trusted_host(url)
        if host in {"www.bilibili.com", "bilibili.com", "m.bilibili.com"}:
            match = VIDEO_PATH.fullmatch(urlsplit(url).path)
            return match[1] if match else None
        if host != "b23.tv":
            return None
        try:
            with build_opener(NoRedirect()).open(url, timeout=6):
                return None
        except HTTPError as error:
            with error:
                location = error.headers.get("Location")
                if error.code not in {301, 302, 303, 307, 308} or not location:
                    return None
                url = urljoin(url, location)
    return None


def scan_image(url):
    try:
        if trusted_host(url) != "pbs.twimg.com":
            return []
        with build_opener(NoRedirect()).open(url, timeout=8) as response:
            limit = 16 * 1024 * 1024
            data = response.read(limit + 1)
        if len(data) > limit:
            return []
        with Image.open(io.BytesIO(data)) as image:
            codes = zxingcpp.read_barcodes(image, formats=zxingcpp.BarcodeFormat.QRCode)
    except (OSError, ValueError, RuntimeError, Image.DecompressionBombError) as error:
        print(f"X image QR scan skipped: {error}")
        return []
    videos = []
    for code in codes:
        try:
            bvid = video_id(code.text)
        except (OSError, ValueError):
            continue
        if bvid:
            videos.append(bvid)
    return videos


def reuse_published_videos(sources):
    # Preserve previously resolved BV IDs when the QR short link stops resolving.
    try:
        with build_opener(NoRedirect()).open(SITE_URL + "x-sources.json", timeout=6) as response:
            published = json.load(response)
    except (OSError, ValueError) as error:
        print(f"Published Bilibili IDs unavailable: {error}")
        return
    for post_id, source in sources.items():
        if source.get("bilibili"):
            continue
        ids = published.get(post_id, {}).get("bilibili", [])
        if ids:
            source["bilibili"] = ids


def main():
    sources = json.loads(SOURCE_INDEX.read_text(encoding="utf-8"))
    reuse_published_videos(sources)
    pending = [source for source in sources.values() if not source.get("bilibili")]
    images = list(dict.fromkeys(
        url for source in pending for url in source.get("images", [])
    ))
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = dict(zip(images, pool.map(scan_image, images)))
    for source in pending:
        videos = dict.fromkeys(
            video for url in source.get("images", []) for video in results[url]
        )
        if videos:
            source["bilibili"] = list(videos)
    SOURCE_INDEX.write_text(json.dumps(sources, ensure_ascii=False), encoding="utf-8")
    print(f"Bilibili video QR codes found in {sum(bool(s.get('bilibili')) for s in sources.values())} posts")


if __name__ == "__main__":
    main()
