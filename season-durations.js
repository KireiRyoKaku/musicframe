(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SeasonDurations = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const entries = [
    ["Bulgarian Cartrader", "Greetings from Soulgaria", "0:41:00", "provided figure"],
    ["Jluch", "малко след", "0:33:18", "looked up"],
    ["Grafa", "Синергия", "0:33:00", "provided figure"],
    ["TRIGAIDA", "POLET", "0:44:23", "looked up"],
    ["Tsar Pluh", "Най-после тишина", "0:41:00", "provided figure"],
    ["Suede", "Antidepressants", "0:39:30", "looked up", ["Suede - Antidepressants - Full Album (Official Audio) - 09 / 2025"], ["Discothèques Souterraines 77-86 (80s Alternative)"]],
    ["Ezra Collective", "Where I'm Meant To Be", "1:10:00", "approximate, from memory"],
    ["Tori Amos", "Scarlet's Walk", "1:14:00", "approximate, from memory", ["Scarlet's Walk (2023 Remaster)"]],
    ["Snarky Puppy", "Somni", "1:11:00", "looked up"],
    ["ROSALÍA", "LUX", "0:49:00", "approximate, from memory"],
    ["FKA twigs", "EUSEXUA Afterglow", "0:40:11", "looked up"],
    ["Chappell Roan", "The Rise and Fall of a Midwest Princess", "0:49:00", "approximate, from memory"],
    ["BLACKPINK", "BORN PINK", "0:25:00", "approximate, from memory"],
    ["SE SO NEON", "NOW", "0:44:05", "looked up", ["〈NOW〉"]],
    ["Acid Mothers Temple & the Melting Paraiso U.F.O.", "Holy Black Mountain Side", "0:57:14", "provided figure"],
    ["Panic! At The Disco", "Viva Las Vengeance", "0:42:00", "approximate, from memory"],
    ["Ariel Posen", "Bannatyne", "0:47:00", "provided figure"],
    ["Gorillaz", "The Mountain", "1:06:00", "approximate, from memory"],
    ["One Day Less", "Хартиени Цветя", "0:43:07", "looked up"],
    ["Halestorm", "Back From the Dead", "0:41:00", "approximate, from memory"],
    ["Revival", "Revival", "0:55:29", "provided figure"],
    ["ALI", "INTROVERSE", "0:49:24", "looked up"],
    ["Lunikk", "Unreal City", "0:47:23", "provided figure"],
    ["Hayes & Y", "Departures", "0:29:03", "looked up"],
    ["Клас", "Кадифе и порцелан", "0:38:00", "provided figure"],
    ["Jin Monic", "Jin Monic", "0:40:00", "provided figure"],
    ["hug or handshake", "Once Upon a Pink Sedan", "0:28:00", "provided figure"],
    ["Altın Gün", "Garip", "0:44:36", "looked up"],
    ["KNEECAP", "FENIAN", "0:42:32", "looked up"],
    ["King Gizzard & The Lizard Wizard", "Phantom Island", "0:44:00", "approximate, from memory"],
    ["Scarlet", "Понтика", "0:40:00", "provided figure"],
    ["Alabama Shakes", "I Must Be Dreaming", "0:48:05", "provided figure"],
    ["The Black Crowes", "A Pound of Feathers", "0:41:59", "looked up"],
    ["Smallman", "ОТВЪД", "0:45:00", "provided figure"],
    ["Anna von Hausswolff", "ICONOCLASTS", "1:13:00", "approximate, from memory"],
    ["L'Rain", "fata morgana", "0:39:00", "approximate, from a review"],
    ["Geese", "Getting Killed", "0:45:00", "approximate, from memory"],
    ["Queens Of The Stone Age", "Perfecth", "0:36:00", "provided figure"],
    ["Maria Arnal", "AMA", "0:27:00", "provided figure"],
    ["Janet Jackson", "The Velvet Rope", "1:15:00", "approximate, from memory"],
    ["Fleetwood Mac", "Rumours", "0:39:00", "approximate, from memory"],
    ["Kate Bush", "Hounds Of Love", "0:47:00", "approximate, from memory"],
  ];

  const genresByTitle = new Map([
    ["Greetings from Soulgaria", ["Indie pop", "soul"]],
    ["малко след", ["Hip hop"]],
    ["Синергия", ["Pop"]],
    ["POLET", ["Bulgarian folk", "electronic"]],
    ["Най-после тишина", ["Alternative rock"]],
    ["Antidepressants", ["Alternative rock", "post-punk"]],
    ["Where I'm Meant To Be", ["Jazz", "Afrobeat"]],
    ["Scarlet's Walk", ["Art pop", "alternative rock"]],
    ["Somni", ["Jazz fusion", "orchestral"]],
    ["LUX", ["Art pop", "classical crossover"]],
    ["EUSEXUA Afterglow", ["Electronic", "R&B"]],
    ["The Rise and Fall of a Midwest Princess", ["Pop"]],
    ["BORN PINK", ["K-pop"]],
    ["NOW", ["Indie rock", "R&B"]],
    ["Holy Black Mountain Side", ["Psychedelic rock"]],
    ["Viva Las Vengeance", ["Pop rock"]],
    ["Bannatyne", ["Roots rock"]],
    ["The Mountain", ["Alternative pop"]],
    ["Хартиени Цветя", ["Alternative rock"]],
    ["Back From the Dead", ["Hard rock"]],
    ["Revival", ["Heavy metal"]],
    ["INTROVERSE", ["Indie", "alternative", "avant-garde rock"]],
    ["Unreal City", ["Dark electro-pop"]],
    ["Departures", ["Indie pop rock"]],
    ["Кадифе и порцелан", ["New wave"]],
    ["Jin Monic", ["Indie rock", "alternative rock"]],
    ["Once Upon a Pink Sedan", ["Indie rock"]],
    ["Garip", ["Anatolian psychedelic rock"]],
    ["FENIAN", ["Hip hop"]],
    ["Phantom Island", ["Psychedelic rock", "orchestral"]],
    ["Понтика", ["Post-punk", "alternative rock"]],
    ["I Must Be Dreaming", ["Rock", "soul", "psychedelia"]],
    ["A Pound of Feathers", ["Rock"]],
    ["ОТВЪД", ["Alternative metal", "Balkan folk"]],
    ["ICONOCLASTS", ["Experimental", "art rock"]],
    ["fata morgana", ["Experimental pop"]],
    ["Getting Killed", ["Indie rock"]],
    ["Perfecth", ["Alternative rock"]],
    ["AMA", ["Experimental pop", "electronic folk"]],
    ["The Velvet Rope", ["R&B", "pop"]],
    ["Rumours", ["Soft rock"]],
    ["Hounds Of Love", ["Art pop"]],
  ]);

  function normalize(value) {
    return (value || "").normalize("NFKC").toLocaleLowerCase()
      .replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  }

  function find(album) {
    const title = normalize(album.title).replace(/^album\s*[:\-—–]\s*/, "");
    const artist = normalize(album.artist).replace(/\s*[-—–]\s*topic$/, "");
    const artistKnown = artist && !/^youtube(?: music)?$/.test(artist);
    const matches = entries.filter(([entryArtist, entryTitle, , , aliases = [], artistAliases = []]) =>
      [entryTitle, ...aliases].some((candidate) => normalize(candidate) === title) &&
      (!artistKnown || [entryArtist, ...artistAliases].some((candidate) => normalize(candidate) === artist)));
    if (matches.length !== 1) return null;
    const [artistName, titleName, duration, source] = matches[0];
    const [hours, minutes, seconds] = duration.split(":").map(Number);
    return { seconds: hours * 3600 + minutes * 60 + seconds, source, artist: artistName, title: titleName, titleOnly: !artistKnown };
  }

  function resolve(album, youtubeSeconds) {
    const provided = find(album);
    if (provided) {
      return {
        seconds: provided.seconds,
        source: `provided: ${provided.source}${provided.titleOnly ? " · title match, check artist" : ""}`,
      };
    }
    if (Number.isFinite(album.seasonDurationSeconds) && album.seasonDurationSeconds > 0) {
      return { seconds: album.seasonDurationSeconds, source: "manual" };
    }
    if (Number.isFinite(youtubeSeconds) && youtubeSeconds > 0) {
      return { seconds: youtubeSeconds, source: "YouTube" };
    }
    return null;
  }

  function summarize(albums, youtubeDurations) {
    const known = albums.flatMap((album) => {
      const duration = resolve(album, youtubeDurations.get(album.id));
      return duration ? [{ album, ...duration }] : [];
    });
    const seconds = known.reduce((sum, item) => sum + item.seconds, 0);
    if (!known.length) return { seconds, known: 0, shortest: [], longest: [] };
    const min = Math.min(...known.map((item) => item.seconds));
    const max = Math.max(...known.map((item) => item.seconds));
    return {
      seconds,
      known: known.length,
      shortest: known.filter((item) => item.seconds === min),
      longest: known.filter((item) => item.seconds === max),
    };
  }

  function summarizeGenres(albums) {
    const totals = new Map();
    let known = 0;
    const albumGenres = albums.map((album, index) => {
      const match = find(album);
      const genres = match && genresByTitle.get(match.title);
      if (!genres) return { status: "not-provided", genres: [] };
      known++;
      for (const genre of genres) {
        const key = normalize(genre);
        const existing = totals.get(key);
        if (existing) {
          existing.count++;
          existing.albumIndexes.push(index);
        } else {
          totals.set(key, { name: genre, count: 1, albumIndexes: [index] });
        }
      }
      return { status: "found", genres: [...genres] };
    });
    const genres = [...totals.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { genres, known, albums: albumGenres };
  }

  return { entries, find, resolve, summarize, summarizeGenres };
});
