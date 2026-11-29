import html
import json
import re
import shutil
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "_site"
DATA = ROOT / "data"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def template(name, **values):
    source = (ROOT / "templates" / f"{name}.html").read_text(encoding="utf-8")
    return re.sub(r"\[\[(\w+)\]\]", lambda match: str(values[match[1]]), source)


def write(directory, name, body):
    (directory / name).write_text(body, encoding="utf-8")


def validate_post(post, seen):
    url = post["url"]
    match = re.fullmatch(r"https://(?:x|twitter)\.com/NEXTNEVER1/status/(\d+)", url)
    if not match or match[1] in seen:
        raise ValueError(f"X URL is invalid or repeated: {url}")
    seen.add(match[1])
    for language in ("ja", "en"):
        paragraphs = post[language]
        if not isinstance(paragraphs, list) or not paragraphs or any(
            not isinstance(part, str) or not part.strip() for part in paragraphs
        ):
            raise ValueError(f"{url} has missing or invalid {language} paragraphs")
    length = sum(len(re.sub(r"\s", "", part)) for part in post["ja"])
    if not 1000 <= length <= 3000 or len(post["ja"]) != len(post["en"]):
        raise ValueError(f"{url}: {length} JP characters or unmatched paragraphs")
    for source in post.get("sources", []):
        parts = urlsplit(source["url"])
        if parts.scheme != "https" or not parts.hostname:
            raise ValueError(f"Invalid source URL: {source['url']}")
        for key in ("ja", "en"):
            if not isinstance(source[key], str) or not source[key].strip():
                raise ValueError(f"Invalid source label: {source['url']}")


def render_post(post, number, count):
    url = html.escape(post["url"], quote=True)
    ja = "".join(f"<p>{html.escape(part)}</p>" for part in post["ja"])
    en = "".join(f"<p>{html.escape(part)}</p>" for part in post["en"])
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


def build():
    frozen = read_json(DATA / "frozen-001.json")
    issues = []
    seen_posts = set()
    seen_issues = set()
    for path in sorted(DATA.glob("[0-9]*.json")):
        issue = read_json(path)
        day = date.fromisoformat(issue["date"]).isoformat()
        number = issue["issue"]
        posts = issue["posts"]
        preserved = frozen if day == "2026-11-23" else []
        if day != path.stem or type(number) is not int or number < 1 or number in seen_issues:
            raise ValueError(f"Invalid date or issue number: {path.name}")
        if not posts or (preserved and (number != 1 or len(posts) != 17)):
            raise ValueError(f"Invalid post count or issue number: {path.name}")
        seen_issues.add(number)
        for block in preserved:
            seen_posts.add(re.search(r"/status/(\d+)", block)[1])
        for post in posts:
            validate_post(post, seen_posts)
        count = len(posts) + len(preserved)
        articles = preserved + [
            render_post(post, index, count)
            for index, post in enumerate(posts, len(preserved) + 1)
        ]
        summary = html.escape(issue["summary"])
        page = template("report", date=day, issue=f"{number:03d}",
                        count=count, posts="\n".join(articles))
        issues.append((day, number, count, summary, page))
    if not issues:
        raise ValueError("No weekly report data found")
    issues.sort(reverse=True)
    cards = "\n".join(
        f'<a class="card" href="./{day}.html"><div class="eyebrow">FILE {number:03d} / '
        f'{count} POSTS</div><h2>{day}</h2><p>日本語分析・英語版・X公式埋め込み</p>'
        'OPEN REPORT →</a>'
        for day, number, count, _, _ in issues
    )
    total = sum(issue[2] for issue in issues)
    day, number, _, summary, _ = issues[0]
    home = template("home", date=day, number=number, issue=f"{number:03d}",
                    summary=summary, issues=f"{len(issues):02d}", total=total)
    archive = template("archive", cards=cards, issues=f"{len(issues):02d}", total=total)

    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    reports = OUTPUT / "reports"
    reports.mkdir(parents=True)
    for day, _, _, _, page in issues:
        write(reports, f"{day}.html", page)
    write(OUTPUT, "index.html", home)
    write(reports, "index.html", archive)
    for image in ("nene-avatar.webp", "nene-full.webp"):
        shutil.copyfile(ROOT / image, OUTPUT / image)


if __name__ == "__main__":
    build()
