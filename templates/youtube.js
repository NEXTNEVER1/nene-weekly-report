const english = document.getElementById("english");
if (english && new URL(location.href).searchParams.get("analysis") === "en") {
  english.open = true;
}
const legacyId = location.hash.slice(1);
if (document.getElementById("youtube-videos") && /^[A-Za-z0-9_-]{11}$/.test(legacyId)) {
  location.replace(new URL(legacyId + ".html", location.href));
}

const playerCover = document.querySelector(".video-player-cover");
const player = document.querySelector(".video-player-frame .video-player");
if (playerCover && player) {
  playerCover.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const playbackUrl = new URL(player.src);
    playbackUrl.searchParams.set("autoplay", "1");
    player.src = playbackUrl.href;
    player.removeAttribute("inert");
    playerCover.remove();
    player.focus();
  });
}
