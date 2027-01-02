#!/usr/bin/env python3
"""Extract recent upload metadata from the channel in GitHub Actions."""
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from xml.etree import ElementTree

CHANNEL_ID = "UCLLMRG3sxeZyaufEsEw1ItA"
CHANNEL = "https://www.youtube.com/@nextnever/videos"
FEED = f"https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL_ID}"
OUTPUT = Path("youtube-latest-extract.json")
VIDEO_DATA = Path("data/youtube-videos.json")
ATOM = {"atom": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}


def atom_publications():
    """Return video IDs mapped to the original ISO-8601 publication timestamps."""
    request = Request(FEED, headers={"User-Agent": "Mozilla/5.0 NENE-WEEKLY-REPORT"})
    with urlopen(request, timeout=20) as response:
        root = ElementTree.parse(response).getroot()
    published = {}
    for entry in root.findall("atom:entry", ATOM):
        video_id = entry.findtext("yt:videoId", default="", namespaces=ATOM)
        timestamp = entry.findtext("atom:published", default="", namespaces=ATOM)
        if video_id and timestamp:
            # Validate the timestamp before using it as archive metadata.
            datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
            published[video_id] = timestamp
    return published


cmd = [
    "yt-dlp", "--flat-playlist", "--dump-single-json",
    "--playlist-end", "50", "--ignore-errors", "--no-warnings", CHANNEL,
]
result = subprocess.run(cmd, check=True, text=True, capture_output=True)
playlist = json.loads(result.stdout)

try:
    publications = atom_publications()
    print(f"Atom feed returned publication dates for {len(publications)} videos")
except (OSError, ElementTree.ParseError, ValueError) as error:
    publications = {}
    print(f"YouTube Atom feed unavailable: {error}")

entries = []
for index, item in enumerate(playlist.get("entries") or []):
    if not item:
        continue
    video_id = item.get("id")
    if not video_id:
        continue
    detail = item
    if index < 10:
        try:
            resolved = subprocess.run(
                ["yt-dlp", "--dump-single-json", "--no-warnings",
                 f"https://www.youtube.com/watch?v={video_id}"],
                check=True, text=True, capture_output=True, timeout=45,
            )
            detail = json.loads(resolved.stdout)
        except (subprocess.SubprocessError, json.JSONDecodeError):
            pass
    published = publications.get(video_id)
    upload_date = detail.get("upload_date") or item.get("upload_date")
    if published:
        upload_date = published
    entries.append({
        "id": video_id,
        "title": detail.get("title") or item.get("title"),
        "upload_date": upload_date,
        "published": published,
        "timestamp": detail.get("release_timestamp") or detail.get("timestamp") or item.get("release_timestamp") or item.get("timestamp"),
        "duration": detail.get("duration") or item.get("duration"),
        "url": item.get("url") or f"https://www.youtube.com/watch?v={video_id}",
        "availability": item.get("availability"),
        "live_status": item.get("live_status"),
        "ie_key": item.get("ie_key"),
    })

# Enrich the archive data before build.py runs. Atom's published timestamp is
# authoritative and build.py converts it to JST for display.
if VIDEO_DATA.exists() and publications:
    videos = json.loads(VIDEO_DATA.read_text(encoding="utf-8"))
    updated = 0
    for video in videos:
        published = publications.get(video.get("id"))
        if published and video.get("upload_date") != published:
            video["upload_date"] = published
            updated += 1
    VIDEO_DATA.write_text(
        json.dumps(videos, ensure_ascii=False, indent=2) + "\\n",
        encoding="utf-8",
    )
    print(f"Applied {updated} Atom publication dates to {VIDEO_DATA}")

payload = {
    "channel": playlist.get("channel") or playlist.get("uploader"),
    "channel_url": playlist.get("channel_url") or CHANNEL,
    "extracted_at": datetime.now(timezone.utc).isoformat(),
    "count": len(entries),
    "atom_dates": sum(bool(entry["published"]) for entry in entries),
    "entries": entries,
}
OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\\n", encoding="utf-8")
print(f"Extracted {len(entries)} recent uploads to {OUTPUT}")
