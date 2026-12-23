const test = require("node:test");
const assert = require("node:assert/strict");
const { entries, find, resolve, summarize, summarizeGenres } = require("../season-durations");

test("includes the 42 supplied durations and their stated sources", () => {
  const expected = [
    "0:41:00", "0:33:18", "0:33:00", "0:44:23", "0:41:00", "0:39:30",
    "1:10:00", "1:14:00", "1:11:00", "0:49:00", "0:40:11", "0:49:00",
    "0:25:00", "0:44:05", "0:57:14", "0:42:00", "0:47:00", "1:06:00",
    "0:43:07", "0:41:00", "0:55:29", "0:49:24", "0:47:23", "0:29:03",
    "0:38:00", "0:40:00", "0:28:00", "0:44:36", "0:42:32", "0:44:00",
    "0:40:00", "0:48:05", "0:41:59", "0:45:00", "1:13:00", "0:39:00",
    "0:45:00", "0:36:00", "0:27:00", "1:15:00", "0:39:00", "0:47:00",
  ];
  assert.deepEqual(entries.map((entry) => entry[2]), expected);
  assert.equal(find({ artist: "Jluch", title: "малко след" }).seconds, 1998);
  assert.equal(find({ artist: "Fleetwood Mac", title: "Rumours" }).source, "approximate, from memory");
  assert.equal(find({ artist: "L'Rain", title: "fata morgana" }).source, "approximate, from a review");
});

test("matches stored title variations without confusing different artists", () => {
  assert.equal(find({ artist: "Grafa - Topic", title: "Album - Синергия" }).seconds, 1980);
  assert.equal(find({ artist: "SE SO NEON", title: "〈NOW〉" }).seconds, 2645);
  assert.equal(find({ artist: "Tori Amos", title: "Scarlet’s Walk (2023 Remaster)" }).seconds, 4440);
  assert.equal(find({ artist: "Suede", title: "Suede - Antidepressants - Full Album (Official Audio) - 09 / 2025" }).seconds, 2370);
  assert.equal(resolve({
    artist: "Discothèques Souterraines 77-86 (80s Alternative)",
    title: "Suede - Antidepressants - Full Album (Official Audio) - 09 / 2025",
  }).seconds, 2370);
  assert.equal(find({ artist: "Another Artist", title: "Antidepressants" }), null);
  assert.equal(find({ artist: "Another Artist", title: "Revival" }), null);
  assert.equal(find({ artist: "YouTube Music", title: "BORN PINK" }).titleOnly, true);
  assert.equal(find({ artist: "", title: "Unknown" }), null);
});

test("prefers supplied figures, then previously saved values, then YouTube", () => {
  const album = { artist: "Jluch", title: "малко след" };
  assert.equal(resolve({ ...album, seasonDurationSeconds: 60 }, 100).seconds, 1998);
  assert.equal(resolve(album, 100).seconds, 1998);
  assert.deepEqual(resolve({ artist: "Other", title: "Unknown", seasonDurationSeconds: 60 }, 100), { seconds: 60, source: "manual" });
  assert.deepEqual(resolve({ artist: "Other", title: "Unknown" }, 100), { seconds: 100, source: "YouTube" });
  assert.equal(resolve({ artist: "Other", title: "Unknown" }), null);
});

test("summarizes known durations, including ties and excluding unknown albums", () => {
  const albums = [
    { id: "a", title: "A", artist: "Other", seasonDurationSeconds: 100 },
    { id: "b", title: "B", artist: "Other", seasonDurationSeconds: 100 },
    { id: "c", title: "C", artist: "Other" },
    { id: "d", title: "D", artist: "Other" },
  ];
  const result = summarize(albums, new Map([["c", 200]]));
  assert.equal(result.known, 3);
  assert.equal(result.seconds, 400);
  assert.deepEqual(result.shortest.map((item) => item.album.id), ["a", "b"]);
  assert.deepEqual(result.longest.map((item) => item.album.id), ["c"]);
  assert.equal(result.longest[0].source, "YouTube");
  assert.deepEqual(summarize([], new Map()), { seconds: 0, known: 0, shortest: [], longest: [] });
});

test("uses all supplied genres, including the four later additions", () => {
  const expected = [
    ["Indie pop", "soul"], ["Hip hop"], ["Pop"], ["Bulgarian folk", "electronic"],
    ["Alternative rock"], ["Alternative rock", "post-punk"], ["Jazz", "Afrobeat"],
    ["Art pop", "alternative rock"], ["Jazz fusion", "orchestral"], ["Art pop", "classical crossover"],
    ["Electronic", "R&B"], ["Pop"], ["K-pop"], ["Indie rock", "R&B"], ["Psychedelic rock"],
    ["Pop rock"], ["Roots rock"], ["Alternative pop"], ["Alternative rock"], ["Hard rock"],
    ["Heavy metal"], ["Indie", "alternative", "avant-garde rock"], ["Dark electro-pop"],
    ["Indie pop rock"], ["New wave"], ["Indie rock", "alternative rock"], ["Indie rock"],
    ["Anatolian psychedelic rock"], ["Hip hop"], ["Psychedelic rock", "orchestral"],
    ["Post-punk", "alternative rock"], ["Rock", "soul", "psychedelia"], ["Rock"],
    ["Alternative metal", "Balkan folk"], ["Experimental", "art rock"], ["Experimental pop"],
    ["Indie rock"], ["Alternative rock"], ["Experimental pop", "electronic folk"],
    ["R&B", "pop"], ["Soft rock"], ["Art pop"],
  ];
  const albums = entries.map(([artist, title]) => ({ artist, title }));
  const result = summarizeGenres(albums);
  assert.equal(result.known, 42);
  assert.deepEqual(result.albums.map((album) => album.genres), expected);
  assert.deepEqual(result.genres.find((genre) => genre.name === "Hip hop"),
    { name: "Hip hop", count: 2, albumIndexes: [1, 28] });
});

test("matches genre aliases, excludes unknown albums and groups case variants", () => {
  const albums = [
    { artist: "SE SO NEON", title: "〈NOW〉" },
    { artist: "Jin Monic", title: "Jin Monic" },
    { artist: "Another Artist", title: "Jin Monic" },
    { artist: "YouTube Music", title: "BORN PINK" },
    { artist: "", title: "Unknown" },
  ];
  const result = summarizeGenres(albums);
  assert.equal(result.known, 3);
  assert.deepEqual(result.albums.map((album) => album.status),
    ["found", "found", "not-provided", "found", "not-provided"]);
  assert.deepEqual(result.genres.find((genre) => genre.name.toLowerCase() === "indie rock"),
    { name: "Indie rock", count: 2, albumIndexes: [0, 1] });
  assert.deepEqual(result.albums[3].genres, ["K-pop"]);
  assert.deepEqual(summarizeGenres([]), { genres: [], known: 0, albums: [] });
});
