"""Read publisher-supplied titles by Bilibili video ID."""
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
import json
import re
from urllib.request import Request, urlopen


class PageTitle(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = ""

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "meta" and fields.get("property") == "og:title":
            self.title = fields.get("content") or ""


def _read(url):
    request = Request(url, headers={"User-Agent": "NENE Weekly Report/1.0"})
    with urlopen(request, timeout=5) as response:
        return response.read(2_000_000).decode("utf-8")


def _title(bvid):
    try:
        result = json.loads(_read(f"https://api.bilibili.com/x/web-interface/view?bvid={bvid}"))
        info = result.get("data") or {}
        if info.get("bvid") == bvid and isinstance(info.get("title"), str):
            return info["title"].strip()
    except (OSError, ValueError):
        pass
    try:
        parser = PageTitle()
        parser.feed(_read(f"https://www.bilibili.com/video/{bvid}/"))
        return re.sub(r"_哔哩哔哩_bilibili$", "", parser.title).strip()
    except (OSError, ValueError):
        return ""


def collect_titles(video_ids):
    ids = sorted({vid for vid in video_ids if re.fullmatch(r"BV[A-Za-z0-9]{10}", vid)})
    with ThreadPoolExecutor(max_workers=8) as executor:
        titles = {vid: title for vid, title in zip(ids, executor.map(_title, ids)) if title}
    missing = [vid for vid in ids if vid not in titles]
    print(f"Bilibili titles: {len(titles)}/{len(ids)}")
    if missing:
        print("Bilibili titles unavailable: " + ", ".join(missing))
    return titles
