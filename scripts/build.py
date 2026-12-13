import html
import hashlib
from html.parser import HTMLParser
import json
import os
import re
import shutil
import subprocess
import unicodedata
from collections import Counter
from datetime import date, datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen
from xml.etree import ElementTree

import qrcode
from qrcode.image.svg import SvgPathImage

from bilibili_titles import collect_titles

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "_site"
DATA = ROOT / "data"
SITE_URL = "https://nextnever1.github.io/nene-weekly-report/"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def publication_version():
    """Version shared discovery assets whenever publication inputs change."""
    digest = hashlib.sha256()
    for directory in (DATA, ROOT / "templates", ROOT / "scripts"):
        for path in sorted(directory.iterdir()):
            if path.is_file() and path.suffix in (".json", ".html", ".js", ".css", ".py", ".mjs"):
                digest.update(str(path.relative_to(ROOT)).encode("utf-8"))
                digest.update(path.read_bytes())
    return digest.hexdigest()[:16]


PUBLICATION_VERSION = publication_version()


def template(name, **values):
    values.setdefault("publication_version", PUBLICATION_VERSION)
    source = (ROOT / "templates" / f"{name}.html").read_text(encoding="utf-8")
    return re.sub(r"\[\[(\w+)\]\]", lambda match: str(values[match[1]]), source)


def write(directory, name, body):
    (directory / name).write_text(body, encoding="utf-8")


def breadcrumb(items):
    return {
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i, "name": name, "item": SITE_URL + path}
            for i, (name, path) in enumerate(items, 1)
        ],
    }


def seo(title, description, path="", *, article=False, description_en="", items=(), image_data=None, video=None, article_title=None, alternate_titles=(), crumbs=()):
    url = SITE_URL + path
    image = SITE_URL + "nene-full.webp"
    site_name = "NENE WEEKLY REPORT"
    site_id = SITE_URL + "#website"
    image_alt = "NEXTNEVER1のキャラクタービジュアル"
    image, width, height = image_data or (image, 1152, 1536)
    if image_data:
        image_alt = title
    escape = html.escape
    metadata = [
        f"<title>{escape(title)}</title>",
        f'<meta name="description" content="{escape(description)}">',
        '<meta name="robots" content="max-image-preview:large">',
        f'<link rel="canonical" href="{url}">',
    ]
    open_graph = {
        "type": "article" if article else "website",
        "site_name": site_name,
        "title": title,
        "description": description,
        "url": url,
        "locale": "ja_JP",
        "image": image,
        "image:alt": image_alt,
        "image:type": "image/jpeg" if image_data else "image/webp",
        "image:width": str(width),
        "image:height": str(height),
    }
    metadata.extend(
        f'<meta property="og:{key}" content="{escape(value)}">'
        for key, value in open_graph.items()
    )
    twitter = {"card": "summary_large_image" if image_data else "summary", "title": title, "description": description,
               "image": image, "image:alt": image_alt}
    metadata.extend(
        f'<meta name="twitter:{key}" content="{escape(value)}">'
        for key, value in twitter.items()
    )
    archive_crumb = ("週報アーカイブ", "reports/")
    home_crumb = (site_name, "")
    site = {"@type": "WebSite", "@id": site_id, "name": site_name,
            "url": SITE_URL, "inLanguage": ["ja", "en"]}
    graph = [site]
    if video:
        graph.append(video)
    if article:
        graph.extend([
            {
                "@type": "Article",
                "@id": url + "#article",
                "headline": article_title or title,
                **({"alternativeHeadline": list(alternate_titles)} if alternate_titles else {}),
                **({"video": {"@id": video["@id"]}} if video else {}),
                "description": [
                    {"@value": description, "@language": "ja"},
                    {"@value": description_en, "@language": "en"},
                ] if description_en else description,
                "mainEntityOfPage": url,
                "url": url,
                "image": image,
                "author": {"@type": "Person", "name": "NENE", "url": SITE_URL},
                "isPartOf": {"@id": site_id},
                "inLanguage": ["ja", "en"],
            },
            breadcrumb([home_crumb, *(crumbs or (archive_crumb,)), (article_title or title, path)]),
        ])
    elif video:
        graph.append(breadcrumb([home_crumb, ("YouTube Archive", "youtube/"), (video["name"], path)]))
    elif items:
        graph.extend([
            {
                "@type": "CollectionPage",
                "name": title,
                "url": url,
                "description": description,
                "isPartOf": {"@id": site_id},
                "inLanguage": ["ja", "en"],
                "mainEntity": {
                    "@type": "ItemList",
                    "itemListElement": [
                        {"@type": "ListItem", "position": i, "url": SITE_URL + item_path}
                        for i, item_path in enumerate(items, 1)
                    ],
                },
            },
            breadcrumb([home_crumb, (("YouTube Archive", "youtube/") if path.startswith("youtube/") else archive_crumb)]),
        ])
    data = json.dumps({"@context": "https://schema.org", "@graph": graph},
                      ensure_ascii=False).replace("<", r"\u003c")
    metadata.append(f'<script type="application/ld+json">{data}</script>')
    return "\n  ".join(metadata)


def search_description(title, paragraphs, limit=155):
    text = next((line for line in paragraphs if line.strip() and not line.startswith("◆")), "")
    description = title + "。 " + text if text else title
    description = " ".join(description.split())
    return description if len(description) <= limit else description[:limit - 1].rstrip() + "…"


def report_article_path(block):
    return "reports/post-" + re.search(r"/status/(\d+)", block)[1] + ".html"


def validate_post(post, seen, *, attached_copy=False):
    url = post["url"]
    match = re.fullmatch(r"https://(?:x|twitter)\.com/NEXTNEVER1/status/(\d+)", url)
    if not match or match[1] in seen:
        raise ValueError(f"X URL is invalid or repeated: {url}")
    seen.add(match[1])
    sections = post.get("sections")
    groups = [post] if sections is None else sections
    if sections is not None and (not isinstance(sections, list) or not 2 <= len(sections) <= 3):
        raise ValueError(f"{url}: expected 2–3 bilingual sections")
    for group in groups:
        for language in ("ja", "en"):
            paragraphs = group[language]
            if not isinstance(paragraphs, list) or not paragraphs or any(
                not isinstance(part, str) or not part.strip() for part in paragraphs
            ):
                raise ValueError(f"{url} has missing or invalid {language} paragraphs")
            if sections is not None:
                heading = group[f"{language}_heading"]
                if not isinstance(heading, str) or not heading.strip():
                    raise ValueError(f"{url} has a missing {language} heading")
    length = sum(
        len(re.sub(r"\s", "", part)) for group in groups for part in group["ja"]
    )
    if sections is None:
        minimum = 400 if attached_copy else 1000
        valid = minimum <= length <= 3000 and len(post["ja"]) == len(post["en"])
    else:
        valid = 800 <= length <= 1000
    if not valid:
        raise ValueError(f"{url}: {length} JP characters or unmatched paragraphs")
    for source in post.get("sources", []):
        parts = urlsplit(source["url"])
        if parts.scheme != "https" or not parts.hostname:
            raise ValueError(f"Invalid source URL: {source['url']}")
        for key in ("ja", "en"):
            if not isinstance(source[key], str) or not source[key].strip():
                raise ValueError(f"Invalid source label: {source['url']}")


def render_analysis(post, language, heading="h4"):
    if "sections" not in post:
        return "".join(
            f"<h4>{html.escape(part)}</h4>" if part.startswith("◆ ")
            else f"<p>{html.escape(part)}</p>"
            for part in post[language]
        )
    intro = "".join(f"<p>{html.escape(part)}</p>" for part in post.get("intro", {}).get(language, []))
    return intro + "".join(
        f"<{heading}>◆ {html.escape(section[f'{language}_heading'])}</{heading}>"
        + "".join(f"<p>{html.escape(part)}</p>" for part in section[language])
        for section in post["sections"]
    )


def render_post(post, number, count):
    url = html.escape(post["url"], quote=True)
    ja = render_analysis(post, "ja")
    en = render_analysis(post, "en")
    for source in post.get("sources", []):
        href = html.escape(source["url"], quote=True)
        ja += f'<p><a href="{href}">出典 · {html.escape(source["ja"])}</a></p>'
        en += f'<p><a href="{href}">Source · {html.escape(source["en"])}</a></p>'
    return (
        f'<article class="post" id="post-{number}">\n'
        f'<div class="post-head"><span>POST {number:02d} / {count:02d}</span>'
        f'<a href="{url}" rel="noopener" target="_blank">元のX投稿 ↗</a></div>\n'
        '<blockquote class="twitter-tweet" data-theme="dark">'
        f'<a href="{url}">Xで投稿を見る</a></blockquote>\n'
        f'<h3 class="signature">NENEの分析</h3>{ja}\n'
        f'<details lang="en"><summary>English analysis</summary>{en}</details>\n'
        '</article>'
    )


class SearchText(HTMLParser):
    """Read analysis paragraphs from both rendered and preserved reports."""

    def __init__(self):
        super().__init__()
        self.paragraphs = {"ja": [], "en": []}
        self.details_depth = 0
        self.parts = None

    def handle_starttag(self, tag, attrs):
        if tag == "details":
            self.details_depth += 1
        if tag in ("p", "h4"):
            self.parts = []
        if tag == "br" and self.parts is not None:
            self.parts.append(" ")

    def handle_data(self, data):
        if self.parts is not None:
            self.parts.append(data)

    def handle_endtag(self, tag):
        if tag in ("p", "h4") and self.parts is not None:
            text = " ".join("".join(self.parts).split())
            if text and not text.startswith(("出典 ·", "Source ·")):
                self.paragraphs["en" if self.details_depth else "ja"].append(text)
            self.parts = None
        if tag == "details":
            self.details_depth -= 1


def render_meteors():
    streaks = []
    for index in range(24):
        x = -28 + (index * 17 % 45)
        y = -22 + (index * 19 % 116)
        tail = 100 + (index * 47 % 174)
        duration = 1.8 + (index * 17 % 13) / 10
        offset = -(index * 0.29)
        streaks.append(
            f'<i style="--start-x:{x}%;--start-y:{y}%;--meteor-tail:{tail}px;'
            f'--meteor-duration:{duration:.1f}s;--meteor-delay:{offset:.2f}s"></i>'
        )
    return '<div class="meteor-field" aria-hidden="true">' + "".join(streaks) + '</div>'


def collect_x_sources(post_ids, supplied):
    sources = {}
    if os.environ.get("GITHUB_ACTIONS") == "true":
        missing = sorted(post_ids - supplied.keys())
        try:
            result = subprocess.run(
                ["node", str(ROOT / "scripts" / "collect-x-sources.mjs")],
                input=json.dumps({"ids": missing, "supplied": supplied}),
                text=True, stdout=subprocess.PIPE,
                timeout=max(25, ((len(post_ids) + 7) // 8) * 20 + 10), check=True,
            )
            sources = json.loads(result.stdout)
        except (OSError, subprocess.SubprocessError, json.JSONDecodeError) as error:
            print(f"X source collection unavailable: {error}")
    return {**supplied, **sources}


YOUTUBE_CHANNEL_ID = "UCLLMRG3sxeZyaufEsEw1ItA"
YOUTUBE_VIDEO_ID = re.compile(r"[A-Za-z0-9_-]{11}")


def resolve_youtube_videos(configured, sources):
    pending = {}
    for post_id, value in configured.items():
        if YOUTUBE_VIDEO_ID.fullmatch(value):
            sources.setdefault(post_id, {})["youtube"] = value
        else:
            pending[post_id] = value
    if not pending:
        return

    titles = {}
    namespaces = {"atom": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}
    try:
        feed = "https://www.youtube.com/feeds/videos.xml?channel_id=" + YOUTUBE_CHANNEL_ID
        with urlopen(feed, timeout=8) as response:
            entries = ElementTree.parse(response).getroot().findall("atom:entry", namespaces)
        for entry in entries:
            title = entry.findtext("atom:title", namespaces=namespaces)
            video_id = entry.findtext("yt:videoId", default="", namespaces=namespaces)
            channel = entry.findtext("yt:channelId", namespaces=namespaces)
            if title and channel == YOUTUBE_CHANNEL_ID and YOUTUBE_VIDEO_ID.fullmatch(video_id):
                titles.setdefault(title, set()).add(video_id)
    except (OSError, ElementTree.ParseError) as error:
        print(f"YouTube uploads feed unavailable: {error}")

    published = {}
    if any(title not in titles for title in pending.values()):
        try:
            with urlopen(SITE_URL + "x-sources.json", timeout=6) as response:
                published = json.load(response)
        except (OSError, ValueError) as error:
            print(f"Published YouTube IDs unavailable: {error}")

    for post_id, title in pending.items():
        candidates = titles.get(title, set())
        previous = published.get(post_id, {})
        if len(candidates) == 1:
            video_id = next(iter(candidates))
        elif not candidates and previous.get("youtube_title") == title:
            video_id = previous.get("youtube", "")
        else:
            video_id = ""
        if YOUTUBE_VIDEO_ID.fullmatch(video_id):
            sources.setdefault(post_id, {}).update(youtube=video_id, youtube_title=title)
        else:
            print(f"YouTube title did not uniquely match @nextnever for X post {post_id}")


def video_topics(title):
    normalized = unicodedata.normalize("NFKC", title).lower()
    normalized = re.sub(
        r"ウルトラマン|ウルトラ怪獣シリーズ|ウルトラヒーローシリーズ|限定|レビュー|ソフビ"
        r"|\b(?:4k|ultraman|ultra|monster|hero|series|review|figure|bandai|ver|soft|vinyl)\b",
        " ", normalized,
    )
    terms = set(re.findall(r"[a-z]{3,}", normalized))
    for word in re.findall(r"[ぁ-ゖァ-ヺ一-龯ー]+", normalized):
        terms.update(word[i:i + 2] for i in range(len(word) - 1))
    return terms


def video_title_translation(title):
    return f'<span class="video-title-en" lang="en">{html.escape(title)}</span>'


def video_article_navigation(videos, index, topics, frequencies):
    def link(video, label):
        return (f'<a href="{video["id"]}.html">{label}'
                f'<strong>{html.escape(video["title"])}{video_title_translation(video["title_en"])}</strong></a>')

    def relevance(other):
        shared = topics[index] & topics[other]
        return sum(1 / frequencies[term] for term in shared)

    candidates = [other for other in range(len(videos)) if abs(other - index) > 1]
    related = sorted(candidates, key=lambda other: (-relevance(other), abs(other - index)))[:3]
    related_cards = []
    for other in related:
        video = videos[other]
        video_id = video["id"]
        dimensions = video.get("thumbnail")
        image = "maxresdefault.jpg" if dimensions else "hqdefault.jpg"
        width, height = dimensions or (480, 360)
        related_cards.append(
            f'<a class="related-video" href="{video_id}.html">'
            f'<img src="https://i.ytimg.com/vi/{video_id}/{image}" width="{width}" height="{height}" '
            f'alt="" loading="lazy" decoding="async"><span class="related-title">{html.escape(video["title"])}'
            f'{video_title_translation(video["title_en"])}</span></a>'
        )

    previous = link(videos[index - 1], '<span>← 前の記事 / Previous</span>') if index else ""
    following = (link(videos[index + 1], '<span>次の記事 / Next →</span>')
                 if index + 1 < len(videos) else "")
    page = index // 10 + 1
    archive = ("./" if page == 1 else f"page-{page}.html") + "#" + videos[index]["id"]
    return template("video-navigation", previous=previous, following=following,
                    related="".join(related_cards), archive=archive)


def cross_topics(entry):
    text = unicodedata.normalize("NFKC", entry["titleJa"] + " " + entry["titleEn"]).lower()
    text = re.sub(
        r"ウルトラマン|ウルトラ怪獣シリーズ|ウルトラヒーローシリーズ|ソフビ|フィギュア|レビュー|"
        r"中国内地|中国限定|日本限定|周年|限定|新商品|新作|比較|紹介|映像|動画|記事|イベント|コラボ|レポート|"
        r"\b(?:ultraman|ultra|monster|hero|series|review|figure|bandai|soft|vinyl|limited|"
        r"version|edition|anniversary|china|chinese|japan|japanese|video|archive|"
        r"new|the|and|with|from|for|type|comparison|collection|release|blokees|event|collaboration|report)\b",
        " ", text,
    )
    words = set(re.findall(r"[a-z][a-z0-9-]{2,}", text))
    # Short official character names would otherwise be lost in the trigram index.
    for ja, en in (("ゼロ", "zero"), ("ゼット", "zett"), ("ティガ", "tiga"),
                   ("ダイナ", "dyna"), ("ガイア", "gaia"), ("テオ", "teo"),
                   ("タロウ", "taro"), ("ノア", "noa"), ("オーブ", "orb"),
                   ("メビウス", "mebius"), ("レオ", "leo"), ("エース", "ace"),
                   ("ゴモラ", "gomora"), ("トリガー", "trigger"), ("セブン", "seven")):
        if ja in text or en in words:
            words.add("character:" + en)
    for word in re.findall(r"[ぁ-ゖァ-ヺ一-龯ー]+", text):
        words.update(word[i:i + 3] for i in range(len(word) - 2))
    return words


def build_cross_related(entries, x_sources):
    topics = {entry["url"]: cross_topics(entry) for entry in entries}
    frequency = Counter(term for words in topics.values() for term in words)
    direct = set()
    for entry in entries:
        if entry["url"].startswith("reports/post-"):
            post_id = entry["url"].removeprefix("reports/post-").removesuffix(".html")
            video = x_sources.get(post_id, {}).get("youtube")
            if video:
                direct.add((entry["url"], f"youtube/{video}.html"))
                direct.add((f"youtube/{video}.html", entry["url"]))

    def score(current, candidate):
        if (current, candidate) in direct:
            return 100.0
        shared = topics[current] & topics[candidate]
        # Rare character/product terms matter more than generic title overlap.
        return sum((3 if term.startswith("character:") else 1) / frequency[term] ** 0.5 for term in shared)

    def cards(current, prefix):
        candidates = [(score(current, entry["url"]), entry) for entry in entries
                      if entry["url"] != current and entry["url"].startswith(prefix)]
        candidates = sorted((item for item in candidates if item[0] >= 0.65),
                            key=lambda item: (-item[0], item[1]["url"]))[:3]
        return "".join(
            f'<a href="../{html.escape(entry["url"], quote=True)}">'
            f'<strong lang="ja">{html.escape(entry["titleJa"])}</strong>'
            f'{video_title_translation(entry["titleEn"])}</a>'
            for _, entry in candidates
        )

    for entry in entries:
        current = entry["url"]
        groups = []
        for prefix, label in (("reports/", "週報の記事 / Weekly Report"),
                              ("youtube/", "動画解説 / YouTube Archive")):
            # Existing video navigation already lists related videos.
            if current.startswith("youtube/") and prefix == "youtube/":
                continue
            links = cards(current, prefix)
            if links:
                groups.append(f'<h3>{label}</h3><nav class="video-neighbors">{links}</nav>')
        panel = ('<section class="panel video-navigation cross-related"><h2>関連する話題 / Related topics</h2>'
                 + "".join(groups) + "</section>") if groups else ""
        path = OUTPUT / current
        page = path.read_text(encoding="utf-8")
        assert "<!-- NENE-CROSS-RELATED -->" in page, current
        path.write_text(page.replace("<!-- NENE-CROSS-RELATED -->", panel), encoding="utf-8")


def render_pick(entries, scope):
    if not entries:
        return ""
    first = entries[0]
    data = json.dumps(entries, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    return template("featured-pick", scope=scope, data=data, url=html.escape(first["url"]),
                    title=html.escape(first["title"]), summary=html.escape(first["summary"]))


def build_youtube(meteors, appearance_controls, search_entries, x_sources, videos, article_tools):
    all_ids = {video["id"] for video in read_json(DATA / "youtube-videos.json")}
    reviews = read_json(DATA / "youtube-reviews.json")
    ids = [video["id"] for video in videos]
    if len(ids) != len(set(ids)) or set(reviews) - all_ids:
        raise ValueError("Duplicate upload ID or review without a matching video")

    bilibili = {key: list(ids) for key, ids in read_json(DATA / "youtube-bilibili.json").items()}
    for source in x_sources.values():
        if source.get("youtube") and source.get("bilibili"):
            bilibili.setdefault(source["youtube"], []).extend(source["bilibili"])

    bilibili_titles = read_json(DATA / "youtube-bilibili-titles.json")
    if os.environ.get("GITHUB_ACTIONS") == "true":
        bilibili_titles.update(collect_titles(
            bvid for video_id in ids for bvid in bilibili.get(video_id, [])
            if bvid not in bilibili_titles
        ))

    cards = []
    picks = []
    paths = []
    video_urls = []
    qr_directory = OUTPUT / "youtube" / "qr"
    qr_directory.mkdir()
    escape = html.escape
    topics = [video_topics(video["title"]) for video in videos]
    frequencies = Counter(term for topic in topics for term in topic)
    for index, video in enumerate(videos):
        video_id = video["id"]
        if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
            raise ValueError(f"Invalid YouTube video ID: {video_id}")
        title = video["title"]
        escaped_title = escape(title)
        title_en = video["title_en"]
        translated_title = video_title_translation(title_en)
        bvids = [
            bvid for bvid in dict.fromkeys(bilibili.get(video_id, []))
            if re.fullmatch(r"BV[A-Za-z0-9]{10}", bvid)
        ]
        titles_zh = [bilibili_titles[bvid] for bvid in bvids if bvid in bilibili_titles]
        chinese_titles = "".join(
            f'<span class="video-title-en" lang="zh-Hans">{escape(title_zh)}</span>'
            for title_zh in titles_zh
        )
        path = f"youtube/{video_id}.html"
        paths.append(path)
        url = f"https://www.youtube.com/watch?v={video_id}"
        embed_url = f"https://www.youtube-nocookie.com/embed/{video_id}"
        dimensions = video.get("thumbnail")
        thumbnail = f"https://i.ytimg.com/vi/{video_id}/" + ("maxresdefault.jpg" if dimensions else "hqdefault.jpg")
        image_data = (thumbnail, *(dimensions or (480, 360)))
        duration = video.get("duration") or 0
        time_label = f'<span class="video-duration">{duration // 60}:{duration % 60:02d}</span>' if duration else ""
        upload_date = video.get("upload_date", "")
        day = ""
        posted_on = ""
        if upload_date:
            published = datetime.fromisoformat(upload_date)
            if published.tzinfo is not None:
                published = published.astimezone(ZoneInfo("Asia/Tokyo"))
            day = published.date().isoformat()
            posted_on = (
                '<p class="video-posted-on">投稿日 <span lang="en">/ Uploaded</span> '
                f'<time datetime="{day}">{day}</time> <span lang="en">(JST)</span></p>'
            )
        review = reviews.get(video_id)
        analysis = '<p>解説準備中 <span lang="en">/ Commentary pending</span></p>'
        description = f"{title}。NEXTNEVER1の動画とNENEの解説。"
        if review:
            sections = review["sections"]
            intro = review.get("intro", {"ja": [], "en": []})
            if len(intro["ja"]) != len(intro["en"]) or any(
                not part.strip() for part in intro["ja"] + intro["en"]
            ):
                raise ValueError(f"{video_id}: invalid bilingual introduction")
            if not 1 <= len(sections) <= 2 or any(
                not section["ja_heading"].strip() or not section["en_heading"].strip()
                or not section["ja"] or len(section["ja"]) != len(section["en"])
                or any(not part.strip() for part in section["ja"] + section["en"])
                for section in sections
            ):
                raise ValueError(f"{video_id}: invalid bilingual commentary structure")
            description = sections[0]["ja"][0]
            picks.append({"url": f"{video_id}.html", "title": title, "titleEn": title_en,
                          "summary": description, "summaryEn": sections[0]["en"][0]})
            analysis = (
                '<section class="post"><h2>NENEの解説 <span lang="en">/ NENE’s commentary</span></h2>'
                f'<section lang="ja">{render_analysis(review, "ja", "h3")}</section>'
                f'<details id="english"><summary lang="en">Read the English commentary</summary>'
                f'<section lang="en">{render_analysis(review, "en", "h3")}</section></details></section>'
            )
        search_entries.append({
            "url": path, "date": day, "post": len(cards), "titleJa": title, "titleEn": title_en,
            "titlesZh": titles_zh,
            **{lang: review.get("intro", {}).get(lang, []) + [part for section in review["sections"]
                       for part in (section[f"{lang}_heading"], *section[lang])] if review else []
               for lang in ("ja", "en")},
        })
        cards.append(
            f'<article class="card video-card" id="{video_id}"><a href="{video_id}.html">'
            f'<div class="video-thumbnail"><img src="{thumbnail}" width="{image_data[1]}" height="{image_data[2]}" '
            f'alt="" decoding="async" [[image_loading]]>{time_label}</div>'
            f'<h2>{escaped_title}{translated_title}{chinese_titles}</h2></a>{posted_on}<p>{escape(description)}</p></article>'
        )
        links = "".join(
            f'<a href="https://www.bilibili.com/video/{bvid}/">bilibiliで開く <span lang="en">/ Open on bilibili</span></a>'
            for bvid in bvids
        )
        video_object = None
        if upload_date:
            video_object = {
                "@type": "VideoObject", "@id": SITE_URL + path + "#video", "name": title,
                "description": description, "thumbnailUrl": thumbnail, "embedUrl": embed_url,
                "uploadDate": upload_date, "mainEntityOfPage": SITE_URL + path,
            }
            if duration:
                video_object["duration"] = f"PT{duration}S"
        duration_xml = f"<video:duration>{duration}</video:duration>" if 0 < duration <= 28800 else ""
        date_xml = f"<video:publication_date>{escape(upload_date)}</video:publication_date>" if upload_date else ""
        video_urls.append(
            f"  <url><loc>{SITE_URL}{path}</loc><video:video>"
            f"<video:thumbnail_loc>{thumbnail}</video:thumbnail_loc><video:title>{escape(title[:100])}</video:title>"
            f"<video:description>{escape(description[:2048])}</video:description>"
            f"<video:player_loc>{embed_url}</video:player_loc>{duration_xml}{date_xml}</video:video></url>\n"
        )
        qrcode.make(SITE_URL + path, image_factory=SvgPathImage, border=4).save(qr_directory / f"{video_id}.svg")
        write(OUTPUT / "youtube", f"{video_id}.html", template(
            "youtube-video", meteors=meteors, appearance_controls=appearance_controls, title=escaped_title, title_en=translated_title, title_zh=chinese_titles, embed=embed_url,
            id=video_id, thumbnail=thumbnail, article_tools=article_tools, posted_on=posted_on,
            youtube=url, bilibili=links, analysis=analysis,
            navigation=video_article_navigation(videos, index, topics, frequencies),
            seo=seo(f"{title} | NENE WEEKLY REPORT",
                    search_description(title, [description]), path,
                    article=bool(review), article_title=title,
                    alternate_titles=(title_en, *titles_zh),
                    description_en=search_description(title_en, [sections[0]["en"][0]] if review else []),
                    crumbs=(("YouTube Archive", "youtube/"),), image_data=image_data, video=video_object),
        ))

    featured = render_pick(picks, "youtube")
    page_count = (len(cards) + 9) // 10
    gacha = template("gacha")
    radar = template("radar")
    discovery_data = json.dumps(
        [{"ja": video["title"], "en": video["title_en"], "url": f'{video["id"]}.html'} for video in videos],
        ensure_ascii=False, separators=(",", ":"),
    ).replace("<", r"\u003c")
    page_paths = ["youtube/"] + [f"youtube/page-{page}.html" for page in range(2, page_count + 1)]
    for page, path in enumerate(page_paths, 1):
        start = (page - 1) * 10
        page_cards = "".join(
            card.replace("[[image_loading]]", 'fetchpriority="high"' if i == 0 else 'loading="lazy"')
            for i, card in enumerate(cards[start:start + 10])
        )
        nav = "".join(
            f'<span aria-current="page">{i}</span>' if i == page else
            f'<a href="{target.removeprefix("youtube/") or "./"}" aria-label="{i}ページ / Page {i}">{i}</a>'
            for i, target in enumerate(page_paths, 1)
        )
        write(OUTPUT / "youtube", "index.html" if page == 1 else f"page-{page}.html", template(
            "youtube", videos=page_cards, total=len(videos), meteors=meteors, appearance_controls=appearance_controls,
            page=page, pages=page_count, pagination=nav, gacha=gacha, radar=radar, discovery_data=discovery_data, featured=featured,
            seo=seo(f"YouTube Archive {page}/{page_count} | NENE WEEKLY REPORT",
                    f"NEXTNEVER1のYouTube動画とNENEの日英解説。{start + 1}〜{min(start + 10, len(videos))}件目。",
                    path, items=paths[start:start + 10]),
        ))
    return page_paths, paths, video_urls


def build():
    meteors = render_meteors()
    appearance_controls = template("appearance-controls")
    article_tools = template("article-tools")
    videos = [v for v in read_json(DATA / "youtube-videos.json") if not v.get("short")]
    video_titles_en = read_json(DATA / "youtube-titles-en.json")
    for video in videos:
        title_en = video_titles_en.get(video["id"], "").strip()
        if not title_en:
            raise ValueError(f'{video["id"]}: missing English YouTube title')
        video["title_en"] = title_en
    frozen = read_json(DATA / "frozen-001.json")
    issues = []
    search_entries = []
    individual_pages = {}
    seen_posts = set()
    seen_issues = set()
    supplied_x_sources = {}
    bilibili_videos = {}
    youtube_videos = {}
    for path in sorted(DATA.glob("[0-9]*.json")):
        issue = read_json(path)
        day = date.fromisoformat(issue["date"]).isoformat()
        number = issue["issue"]
        posts = issue["posts"]
        supplied_x_sources.update(issue.get("x_sources", {}))
        bilibili_videos.update(issue.get("bilibili_videos", {}))
        youtube_videos.update(issue.get("youtube_videos", {}))
        preserved = frozen if day == "2026-11-23" and len(posts) == 17 else []
        if day != path.stem or type(number) is not int or number < 1 or number in seen_issues:
            raise ValueError(f"Invalid date or issue number: {path.name}")
        if not posts or (day == "2026-11-23" and (number != 1 or len(posts) not in (17, 23))):
            raise ValueError(f"Invalid post count or issue number: {path.name}")
        seen_issues.add(number)
        for block in preserved:
            seen_posts.add(re.search(r"/status/(\d+)", block)[1])
        attached_copy = day == "2026-11-23" or issue.get("attached_copy") is True
        for post in posts:
            validate_post(post, seen_posts, attached_copy=attached_copy)
        count = len(posts) + len(preserved)
        articles = preserved + [
            render_post(post, index, count)
            for index, post in enumerate(posts, len(preserved) + 1)
        ]
        titles = issue.get("post_titles", [f"投稿 {i}" for i in range(1, count + 1)])
        if len(titles) != count or any(not isinstance(title, str) or not title.strip() for title in titles):
            raise ValueError(f"Invalid post titles: {path.name}")
        titles_en = issue.get("post_titles_en", [f"Post {i}" for i in range(1, count + 1)])
        if len(titles_en) != count or any(
            not isinstance(title, str) or not title.strip() for title in titles_en
        ):
            raise ValueError(f"Invalid English post titles: {path.name}")
        titles = [html.escape(title) for title in titles]
        titles_en = [html.escape(title) for title in titles_en]
        bilingual_titles = [
            f'<span lang="ja">{ja}</span><span lang="en">{en}</span>'
            for ja, en in zip(titles, titles_en)
        ]
        for index, title in enumerate(bilingual_titles, 1):
            analysis = SearchText()
            analysis.feed(articles[index - 1])
            analysis.close()
            individual_path = report_article_path(articles[index - 1])
            search_entries.append({
                "url": individual_path, "date": day, "post": index,
                "titleJa": html.unescape(titles[index - 1]),
                "titleEn": html.unescape(titles_en[index - 1]),
                **analysis.paragraphs,
            })
            opening = f'<article class="post" id="post-{index}">'
            articles[index - 1] = articles[index - 1].replace(
                opening, f'{opening}\n<h3 class="post-title">{title}</h3>', 1
            ).replace('<h3 class="signature">NENEの分析</h3>',
                      '<h4 class="signature">NENEの分析</h4>', 1)
            original_article = articles[index - 1]
            ja_title = html.unescape(titles[index - 1])
            en_title = html.unescape(titles_en[index - 1])
            full_issue = f"{day}.html#post-{index}"
            individual_pages[individual_path] = template(
                "report-article", date=day, issue=number, count=1, title=titles[index - 1],
                title_en=titles_en[index - 1], post=index, article=original_article,
                full_issue=full_issue, related="<!-- NENE-CROSS-RELATED -->", meteors=meteors,
                appearance_controls=appearance_controls, article_tools=article_tools,
                seo=seo(f"{ja_title} | NENE WEEKLY REPORT",
                        search_description(ja_title, analysis.paragraphs["ja"]), individual_path,
                        article=True, article_title=ja_title, alternate_titles=(en_title,),
                        description_en=search_description(en_title, analysis.paragraphs["en"]),
                        crumbs=(("週報アーカイブ", "reports/"), (f"第{number}号", f"reports/{day}.html"))),
            )
            articles[index - 1] = original_article.replace(
                "</h3>", '</h3>' + f'<a class="post-action contents-link-individual" href="{individual_path.removeprefix("reports/")}" aria-label="個別記事を開く / Open individual article" title="個別記事を開く / Open individual article"><span aria-hidden="true">↗</span></a>', 1
            )
        summary = html.escape(issue["summary"])
        issue_summary_en = html.escape(issue.get("summary_en", ""))
        issue_title = f"{day} 第{number}号"
        if issue.get("seo_topic"):
            issue_title = f"{issue['seo_topic']}｜{issue_title}"
        issue_description = f"NENE WEEKLY REPORT 第{number}号。{issue['summary']}"
        if issue.get("seo_topic"):
            issue_description += f" 今号の見どころは{issue['seo_topic']}。"
        links = "\n".join(
            f'<a href="#post-{i}"><span>{i:02d}</span><span class="toc-title">{title}</span></a>'
            for i, title in enumerate(bilingual_titles, 1)
        )
        page = template(
            "report", date=day, issue=number, count=count, summary=summary, meteors=meteors, appearance_controls=appearance_controls,
            summary_en=issue_summary_en, summary_en_hidden="" if issue_summary_en else " hidden",
            posts="\n".join(articles), post_links=links, article_tools=article_tools,
            seo=seo(f"{issue_title} | NENE WEEKLY REPORT", issue_description,
                    f"reports/{day}.html", article=True, description_en=issue.get("summary_en", "")),
        )
        issues.append((day, number, count, summary, page, titles, issue.get("highlights", []), titles_en, issue_summary_en))
    if not issues:
        raise ValueError("No weekly report data found")
    issues.sort(reverse=True)
    cards = "\n".join(
        f'<a class="card" href="./{day}.html"><div class="eyebrow">FILE {number:03d} / '
        f'{count} POSTS</div><h2><time datetime="{day}">{day}</time></h2>'
        f'<p lang="ja">{summary}</p>'
        + (f'<p class="summary-en" lang="en">{summary_en}</p>' if summary_en else "")
        + 'レポートを読む / Read report</a>'
        for day, number, count, summary, _, _, _, _, summary_en in issues
    )
    total = sum(issue[2] for issue in issues)
    day, _, count, summary, _, titles, highlights, titles_en, issue_summary_en = issues[0]
    curated = {}
    for issue_day, _, issue_count, _, _, _, issue_highlights, _, _ in issues:
        for item in issue_highlights:
            post = item["post"]
            if type(post) is not int or not 1 <= post <= issue_count:
                raise ValueError(f"Invalid featured post number: {post}")
            curated[issue_day, post] = item
    report_picks = []
    for entry in search_entries:
        issue_day, post = entry["date"], entry["post"]
        item = curated.get((issue_day, post), {})
        summaries = {}
        for lang, field in (("ja", "summary"), ("en", "summaryEn")):
            key = "summary" if lang == "ja" else "summary_en"
            summaries[field] = item.get(key) or next(
                (line for line in entry[lang] if not line.startswith("◆")), ""
            )
        report_picks.append({"url": "./" + entry["url"],
                             "title": entry["titleJa"], "titleEn": entry["titleEn"], **summaries})
    home_data = {
        "posts": [html.unescape(title) for title in titles],
        "videos": {video["id"]: [video["title"], video["title_en"]] for video in videos},
        "postTitlesEn": [html.unescape(title) for title in titles_en],
        "issues": [{"date": day, "summary": html.unescape(ja), "summaryEn": html.unescape(en),
                    "titles": [[html.unescape(name), html.unescape(name_en)]
                               for name, name_en in zip(names, names_en)]}
                   for day, _, _, ja, _, names, _, names_en, en in issues],
    }
    home = template(
        "home", date=day, summary=summary, highlights=render_pick(report_picks, "weekly"), meteors=meteors, appearance_controls=appearance_controls,
        gacha=template("gacha"), radar=template("radar"),
        summary_en=issue_summary_en, summary_en_hidden="" if issue_summary_en else " hidden",
        home_data=json.dumps(home_data, ensure_ascii=False).replace("<", r"\u003c"),
        seo=seo("NENE WEEKLY REPORT｜ウルトラマン・ソフビ・中国ホビー",
                "NEXTNEVER1のウルトラマン、ソフビ、中国ホビー、動画制作に関する投稿をNENEが日本語と英語で毎週分析します。"),
    )
    archive = template(
        "archive", cards=cards, issues=len(issues), total=total, meteors=meteors, appearance_controls=appearance_controls,
        seo=seo("週報アーカイブ | NENE WEEKLY REPORT",
                "NENEの週刊レポートを日付順に掲載。NEXTNEVER1の投稿と日本語・英語の分析を号ごとに読めます。",
                "reports/", items=[f"reports/{issue[0]}.html" for issue in issues]),
    )

    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    reports = OUTPUT / "reports"
    reports.mkdir(parents=True)
    qr_directory = reports / "qr"
    qr_directory.mkdir()
    for day, _, count, _, page, _, _, _, _ in issues:
        write(reports, f"{day}.html", page)
        for index in range(1, count + 1):
            post = f"post-{index}"
            entry = next(e for e in search_entries if e["date"] == day and e["post"] == index)
            image = qrcode.make(SITE_URL + entry["url"],
                                image_factory=SvgPathImage, border=4)
            image.save(qr_directory / f"{day}-{post}.svg")
    for path, page in individual_pages.items():
        write(OUTPUT, path, page)
    write(OUTPUT, "index.html", home)
    write(reports, "index.html", archive)
    youtube = OUTPUT / "youtube"
    youtube.mkdir()
    x_sources = collect_x_sources(seen_posts, supplied_x_sources)
    for post_id in seen_posts & bilibili_videos.keys():
        x_sources.setdefault(post_id, {})["bilibili"] = bilibili_videos[post_id]
    resolve_youtube_videos({post_id: youtube_videos[post_id]
                            for post_id in seen_posts & youtube_videos.keys()}, x_sources)
    youtube_pages, video_paths, video_urls = build_youtube(
        meteors, appearance_controls, search_entries, x_sources, videos, article_tools
    )
    build_cross_related(search_entries, x_sources)
    write(OUTPUT, "x-sources.json", json.dumps(x_sources, ensure_ascii=False))
    write(OUTPUT, "report-search.json", json.dumps(search_entries, ensure_ascii=False, separators=(",", ":")))
    sitemap_paths = ["", "reports/"] + youtube_pages + [f"reports/{issue[0]}.html" for issue in issues] + list(individual_pages)
    urls = "".join(f"  <url><loc>{SITE_URL}{path}</loc></url>\n" for path in sitemap_paths)
    write(OUTPUT, "sitemap.txt", "".join(f"{SITE_URL}{path}\n" for path in sitemap_paths + video_paths))
    write(OUTPUT, "robots.txt", f"User-agent: *\nAllow: /\nSitemap: {SITE_URL}sitemap.xml\n")
    for verification in ROOT.glob("google*.html"):
        shutil.copyfile(verification, OUTPUT / verification.name)
    write(OUTPUT, "sitemap.xml",
          '<?xml version="1.0" encoding="UTF-8"?>\n'
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
          'xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n'
          + urls + ''.join(video_urls) + '</urlset>\n')
    for asset in ("nene.css", "nene.js", "report-search.js", "youtube.js"):
        shutil.copyfile(ROOT / "templates" / asset, OUTPUT / asset)
    for image in ("nene-avatar.webp", "nene-full.webp"):
        shutil.copyfile(ROOT / image, OUTPUT / image)


if __name__ == "__main__":
    build()
