const youtubeQuery = document.querySelector("#youtube-query");
const youtubeResults = document.querySelector("#youtube-results");
const youtubeVideos = Array.from(document.querySelectorAll("#youtube-videos article"));
const normalizeYoutubeText = (text) => text.normalize("NFKC").toLowerCase();
const youtubeIndex = youtubeVideos.map((video) => normalizeYoutubeText(video.textContent));

youtubeQuery.addEventListener("input", () => {
  const terms = normalizeYoutubeText(youtubeQuery.value).trim().split(/\s+/).filter(Boolean);
  let visible = 0;
  youtubeVideos.forEach((video, index) => {
    video.hidden = !terms.every((term) => youtubeIndex[index].includes(term));
    if (!video.hidden) visible += 1;
  });
  youtubeResults.textContent = terms.length ? `${visible} 件 / ${visible} results` : "";
});
