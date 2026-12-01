"""Capture the official X embeds for the quote-card image picker."""

import asyncio
import json
import re
from pathlib import Path

from playwright.async_api import Error, async_playwright

SITE = Path(__file__).resolve().parents[1] / "_site"
INDEX = SITE / "x-sources.json"
PREVIEW = "http://localhost/x-embed-preview"


def post_ids():
    ids = set()
    for report in (SITE / "reports").glob("????-??-??.html"):
        ids.update(re.findall(
            r'https://(?:x|twitter)\.com/NEXTNEVER1/status/(\d+)(?=["?#])',
            report.read_text(encoding="utf-8"),
        ))
    return sorted(ids)


async def capture(context, queue, sources):
    page = await context.new_page()

    async def preview(route):
        post_id = route.request.url.rsplit("/", 1)[-1]
        await route.fulfill(content_type="text/html", body=(
            '<!doctype html><meta charset="utf-8"><div id="post"></div>'
            '<script async src="https://platform.twitter.com/widgets.js"></script>'
            '<script>window.addEventListener("load", () => '
            f'window.twttr?.widgets.createTweet("{post_id}", document.querySelector("#post"), '
            '{theme: "dark", dnt: true}));</script>'
        ))

    await page.route(PREVIEW + "/*", preview)
    try:
        while not queue.empty():
            post_id = queue.get_nowait()
            try:
                await page.goto(f"{PREVIEW}/{post_id}", wait_until="domcontentloaded", timeout=12000)
                frame = page.locator("#post iframe").first
                inside = frame.content_frame
                await inside.locator('article, [role="article"], [data-testid="tweetText"]').first.wait_for(
                    state="visible", timeout=12000,
                )
                await inside.locator(f'a[href*="/status/{post_id}"]').first.wait_for(
                    state="attached", timeout=3000,
                )
                await inside.locator("body").evaluate(
                    "body => Promise.race([Promise.all([...body.querySelectorAll('img')]"
                    ".map(image => image.decode().catch(() => {}))), "
                    "new Promise(resolve => setTimeout(resolve, 2000))])"
                )
                relative = f"x-card-screenshots/{post_id}.png"
                await frame.screenshot(path=SITE / relative, animations="disabled", timeout=5000)
                sources.setdefault(post_id, {})["screenshot"] = relative
            except Error as error:
                print(f"X screenshot skipped for {post_id}: {str(error).splitlines()[0]}", flush=True)
    finally:
        await page.close()


async def main():
    sources = json.loads(INDEX.read_text(encoding="utf-8"))
    ids = post_ids()
    (SITE / "x-card-screenshots").mkdir(exist_ok=True)
    queue = asyncio.Queue()
    for post_id in ids:
        queue.put_nowait(post_id)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch()
        context = await browser.new_context(viewport={"width": 620, "height": 1200}, device_scale_factor=2)
        await asyncio.gather(*(capture(context, queue, sources) for _ in range(min(4, len(ids)))))
        await browser.close()
    INDEX.write_text(json.dumps(sources, ensure_ascii=False), encoding="utf-8")
    print(f"X screenshots captured: {sum('screenshot' in source for source in sources.values())}/{len(ids)}")


if __name__ == "__main__":
    asyncio.run(main())
