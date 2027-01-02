#!/usr/bin/env python3
"""Extract recent upload metadata from the channel in GitHub Actions."""
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

CHANNEL = "https://www.youtube.com/@nextnever/videos"
OUTPUT = Path("youtube-latest-extract.json")

cmd = [
    "yt-dlp",
    "--flat-playlist",
    "--dump-single-json",
    "--playlist-end", "50",
    "--ignore-errors",
    "--no-warnings",
    CHANNEL,
]
result = subprocess.run(cmd, check=True, text=True, capture_output=True)
playlist = json.loads(result.stdout)
entries = []
for item in playlist.get("entries") or []:
    if not item:
        continue
    video_id = item.get("id")
    if not video_id:
        continue
    entries.append({
        "id": video_id,
        "title": item.get("title"),
        "upload_date": item.get("upload_date"),
        "timestamp": item.get("release_timestamp") or item.get("timestamp"),
        "duration": item.get("duration"),
        "url": item.get("url") or f"https://www.youtube.com/watch?v={video_id}",
        "availability": item.get("availability"),
        "live_status": item.get("live_status"),
        "ie_key": item.get("ie_key"),
    })

payload = {
    "channel": playlist.get("channel") or playlist.get("uploader"),
    "channel_url": playlist.get("channel_url") or CHANNEL,
    "extracted_at": datetime.now(timezone.utc).isoformat(),
    "count": len(entries),
    "entries": entries,
}
OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"Extracted {len(entries)} recent uploads to {OUTPUT}")
