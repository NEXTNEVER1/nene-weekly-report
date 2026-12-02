const english = document.getElementById("english");
if (english && new URL(location.href).searchParams.get("analysis") === "en") {
  english.open = true;
}
const legacyId = location.hash.slice(1);
if (document.getElementById("youtube-videos") && /^[A-Za-z0-9_-]{11}$/.test(legacyId)) {
  location.replace(new URL(legacyId + ".html", location.href));
}
