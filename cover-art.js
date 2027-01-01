(function (root) {
  function loadAlbumCover(image, album, onFailure) {
    const sources = [];
    const add = (url) => {
      if (url && !sources.includes(url)) sources.push(url);
    };
    const original = album?.coverUrl;
    add(original);
    if (original && /^https?:\/\/(?:i\d?\.ytimg\.com|img\.youtube\.com)\/vi(?:_webp)?\//i.test(original)) {
      const qualities = ["maxresdefault", "sddefault", "hqdefault", "mqdefault", "default"];
      const match = original.match(/\/(maxresdefault|sddefault|hqdefault|mqdefault|default)(?=\.(?:jpg|webp)(?:[?#]|$))/i);
      if (match) {
        const index = qualities.indexOf(match[1].toLowerCase());
        for (const quality of qualities.slice(index + 1)) {
          add(original.replace(match[0], `/${quality}`));
        }
      }
    }
    const videoId = album?.tracks?.[0]?.videoId;
    if (videoId) add(`https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`);

    let index = 0;
    image.addEventListener("error", () => {
      index++;
      if (index < sources.length) {
        image.src = sources[index];
      } else {
        console.warn("Unable to load album cover:", original || "(no cover URL)");
        onFailure();
      }
    });
    if (sources.length) {
      image.src = sources[0];
      return true;
    }
    return false;
  }

  root.loadAlbumCover = loadAlbumCover;
  if (typeof module !== "undefined" && module.exports) module.exports = loadAlbumCover;
})(typeof globalThis !== "undefined" ? globalThis : window);
