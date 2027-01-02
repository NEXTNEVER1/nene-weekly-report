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
for index, item in enumerate(playlist.get("entries") or []):
    if not item:
        continue
    video_id = item.get("id")
    if not video_id:
        continue
    # Flat playlist entries omit publication timestamps. Resolve the newest ten
    # individually so the archive can preserve their actual upload dates.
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
    entries.append({
        "id": video_id,
        "title": detail.get("title") or item.get("title"),
        "upload_date": detail.get("upload_date") or item.get("upload_date"),
        "timestamp": detail.get("release_timestamp") or detail.get("timestamp") or item.get("release_timestamp") or item.get("timestamp"),
        "duration": detail.get("duration") or item.get("duration"),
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
