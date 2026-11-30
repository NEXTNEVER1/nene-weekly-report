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


def render_analysis(post, language):
    if "sections" not in post:
        return "".join(
            f"<h4>{html.escape(part)}</h4>" if part.startswith("◆ ")
            else f"<p>{html.escape(part)}</p>"
            for part in post[language]
        )
    return "".join(
        f"<h4>◆ {html.escape(section[f'{language}_heading'])}</h4>"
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
        preserved = frozen if day == "2026-11-23" and len(posts) == 17 else []
        if day != path.stem or type(number) is not int or number < 1 or number in seen_issues:
            raise ValueError(f"Invalid date or issue number: {path.name}")
        if not posts or (day == "2026-11-23" and (number != 1 or len(posts) not in (17, 23))):
            raise ValueError(f"Invalid post count or issue number: {path.name}")
        seen_issues.add(number)
        for block in preserved:
            seen_posts.add(re.search(r"/status/(\d+)", block)[1])
        for post in posts:
            validate_post(post, seen_posts, attached_copy=day == "2026-11-23")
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
