(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SeasonCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function validMonth(value) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
  }

  function isNumericRating(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 10;
  }

  function ratingEntries(album, currentMonth) {
    return Object.entries(album.albumRatings || {})
      .filter(([email, rating]) => isNumericRating(rating) &&
        (album.monthKey < currentMonth || album.albumRatingsVisible?.[email] === true))
      .map(([email, rating]) => ({ email, rating }));
  }

  function ratingValues(album, currentMonth) {
    return ratingEntries(album, currentMonth).map(({ rating }) => rating);
  }

  function rankAlbumScores(albums, metric, lowest = false) {
    const groups = new Map();
    for (const album of albums) {
      const score = metric(album);
      if (!groups.has(score)) groups.set(score, []);
      groups.get(score).push(album);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => lowest ? a - b : b - a)
      .slice(0, 3)
      .map(([, group]) => group);
  }

  function monthlyPlacementStats(albums, participants, currentMonth) {
    const months = new Map();
    for (const album of albums) {
      if (!months.has(album.monthKey)) months.set(album.monthKey, []);
      months.get(album.monthKey).push(album);
    }
    const counts = [new Map(), new Map(), new Map()];
    const candidates = new Map();
    for (const [month, monthAlbums] of [...months.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const monthParticipants = participants.filter((participant) =>
        participant.monthKey === month && !participant.left && participant.email);
      const complete = monthAlbums.every((album) => album.votingEnded === true) ||
        (monthParticipants.length > 0 && monthAlbums.every((album) =>
          monthParticipants.every((participant) => album.albumRatingsVisible?.[participant.email] === true)));
      if (month >= currentMonth && !complete) continue;
      for (const participant of monthParticipants) {
        const previous = candidates.get(participant.email);
        if (!previous || month >= previous.monthKey) {
          candidates.set(participant.email, {
            email: participant.email, name: participant.name || previous?.name || "Unknown participant",
            picture: participant.picture || previous?.picture || "", monthKey: month,
          });
        }
      }
      for (const album of monthAlbums) {
        if (album.addedBy && !candidates.has(album.addedBy)) {
          candidates.set(album.addedBy, {
            email: album.addedBy, name: album.addedByName || "Unknown participant", picture: "", monthKey: month,
          });
        } else if (album.addedByName && candidates.get(album.addedBy)?.name === "Unknown participant") {
          candidates.get(album.addedBy).name = album.addedByName;
        }
      }
      const rated = monthAlbums.flatMap((album) => {
        const values = ratingValues(album, currentMonth);
        return values.length ? [{ album, mean: values.reduce((sum, value) => sum + value, 0) / values.length }] : [];
      });
      rankAlbumScores(rated, (item) => item.mean).forEach((group, rank) => {
        for (const { album } of group) {
          if (!album.addedBy) continue;
          const previous = counts[rank].get(album.addedBy);
          const participant = monthParticipants.find((person) => person.email === album.addedBy);
          const entry = previous || { email: album.addedBy, name: participant?.name || album.addedByName || "Unknown participant", count: 0 };
          entry.count++;
          counts[rank].set(album.addedBy, entry);
        }
      });
    }
    const leaders = counts.map((group) => {
      const entries = [...group.values()];
      if (!entries.length) return [];
      const max = Math.max(...entries.map((entry) => entry.count));
      return entries.filter((entry) => entry.count === max)
        .map((entry) => ({ ...entry, name: candidates.get(entry.email)?.name || entry.name }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
    });
    return {
      leaders,
      candidates: [...candidates.values()]
        .map((person) => ({ ...person, placements: counts.map((group) => group.get(person.email)?.count || 0) }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email)),
    };
  }

  function monthlyPlacementLeaders(albums, participants, currentMonth) {
    return monthlyPlacementStats(albums, participants, currentMonth).leaders;
  }

  function summarize(albums, currentMonth) {
    const rated = [];
    const tracks = [];
    for (const album of albums) {
      const ratingDetails = ratingEntries(album, currentMonth);
      const values = ratingDetails.map(({ rating }) => rating);
      if (values.length) {
        rated.push({
          id: album.id,
          title: album.title || "Untitled album",
          artist: album.artist || "",
          monthKey: album.monthKey,
          mean: values.reduce((sum, value) => sum + value, 0) / values.length,
          count: values.length,
          ratingDetails,
          positive: values.filter((value) => value >= 7).length,
          negative: values.filter((value) => value <= 3).length,
        });
      }
      for (const track of album.tracks || []) {
        const key = `${track.position}-${track.title}`;
        let favorites = 0;
        let least = 0;
        let ratingCount = 0;
        const ratingKinds = { favorite: 0, least: 0, liked: 0, disliked: 0, numeric: 0 };
        const ratingDetails = [];
        for (const [email, rating] of Object.entries(album.trackRatings || {})) {
          if (rating.favorite === key) favorites++;
          if (rating.leastFavorite === key) least++;
          const reaction = rating.favorite === key ? "favorite" :
            rating.leastFavorite === key ? "least" :
            Array.isArray(rating.liked) && rating.liked.includes(key) ? "liked" :
            Array.isArray(rating.disliked) && rating.disliked.includes(key) ? "disliked" : null;
          const numericRating = isNumericRating(rating.ratings?.[key]) &&
            (album.monthKey < currentMonth || rating.ratingsVisible?.[key] === true);
          if (reaction) ratingKinds[reaction]++;
          if (numericRating) ratingKinds.numeric++;
          if (reaction || numericRating) {
            ratingCount++;
            ratingDetails.push({ email, reaction, numeric: numericRating ? rating.ratings[key] : null });
          }
        }
        if (favorites || least || ratingCount) {
          tracks.push({
            id: `${album.id}:${key}`,
            albumId: album.id,
            title: track.title || "Untitled track",
            artist: album.artist || "",
            album: album.title || "Untitled album",
            monthKey: album.monthKey,
            favorites,
            least,
            ratingCount,
            ratingKinds,
            ratingDetails,
          });
        }
      }
    }
    const byMonth = new Map();
    for (const album of rated) {
      const previous = byMonth.get(album.monthKey);
      if (previous === undefined || album.mean > previous) byMonth.set(album.monthKey, album.mean);
    }
    const order = (a, b) => a.monthKey.localeCompare(b.monthKey) || a.id.localeCompare(b.id);
    return {
      rated,
      tracks,
      albumCandidates: rated.filter((album) => album.mean === byMonth.get(album.monthKey))
        .map(({ ratingDetails, ...album }) => album).sort(order),
      favoriteCandidates: tracks.filter((track) => track.favorites > 0).sort(order),
      worstCandidates: tracks.filter((track) => track.least > 0).sort(order),
    };
  }

  function parseDuration(value) {
    if (typeof value !== "string") return null;
    const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
    if (!match || !match.slice(1).some(Boolean)) return null;
    return Number(match[1] || 0) * 86400 + Number(match[2] || 0) * 3600 +
      Number(match[3] || 0) * 60 + Number(match[4] || 0);
  }

  async function fetchYouTubeDurations(albums, apiKey, fetchFn) {
    async function request(resource, params) {
      const query = new URLSearchParams({ ...params, key: apiKey });
      const response = await fetchFn(`https://www.googleapis.com/youtube/v3/${resource}?${query}`);
      if (!response.ok) {
        let body;
        try {
          body = await response.json();
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
        const apiError = body?.error;
        const reason = apiError?.details?.find((detail) => detail.reason)?.reason ||
          apiError?.errors?.[0]?.reason;
        const detail = typeof apiError?.message === "string" ? apiError.message.split(apiKey).join("[API key]") : "";
        const error = new Error(
          `YouTube ${resource} request failed (${response.status}${reason ? `, ${reason}` : ""}).` +
          (detail ? ` ${detail}` : "") +
          (response.status === 403 ? " Check API quota, YouTube Data API access and API key referrer restrictions." : ""),
        );
        const globalReasons = new Set([
          "quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded", "userRateLimitExceeded",
          "accessNotConfigured", "keyInvalid", "ipRefererBlocked", "API_KEY_INVALID",
          "API_KEY_HTTP_REFERRER_BLOCKED", "API_KEY_SERVICE_BLOCKED", "SERVICE_DISABLED",
        ]);
        error.global = response.status === 401 || response.status === 429 ||
          response.status >= 500 || globalReasons.has(reason);
        throw error;
      }
      return response.json();
    }

    const playlists = new Map();
    const albumVideos = new Map();
    const errors = new Map();
    for (const album of albums) {
      if (Number.isFinite(album.seasonDurationSeconds) && album.seasonDurationSeconds > 0) continue;
      let playlistId = album.playlistId;
      if (!playlistId && album.youtubeUrl) {
        try {
          const url = new URL(album.youtubeUrl);
          if (["youtube.com", "www.youtube.com", "music.youtube.com", "m.youtube.com"].includes(url.hostname)) {
            playlistId = url.searchParams.get("list");
          }
        } catch {
          // A malformed saved link cannot supply a playlist ID.
        }
      }
      if (!playlistId) {
        albumVideos.set(album.id, (album.tracks || []).map((track) => track.videoId));
        continue;
      }
      if (!playlists.has(playlistId)) {
        try {
          const videoIds = [];
          const seenPages = new Set();
          let pageToken;
          do {
            if (pageToken && seenPages.has(pageToken)) throw new Error("YouTube returned a repeated playlist page.");
            if (pageToken) seenPages.add(pageToken);
            const params = { part: "contentDetails", playlistId, maxResults: "50" };
            if (pageToken) params.pageToken = pageToken;
            const data = await request("playlistItems", params);
            if (!Array.isArray(data.items)) throw new Error("YouTube returned an invalid playlist.");
            videoIds.push(...data.items.map((item) => item.contentDetails?.videoId));
            pageToken = data.nextPageToken;
          } while (pageToken);
          playlists.set(playlistId, videoIds);
        } catch (error) {
          if (error.global || error instanceof TypeError) throw error;
          playlists.set(playlistId, null);
          const affected = errors.get(error.message) || [];
          affected.push(album.title || "Untitled album");
          errors.set(error.message, affected);
        }
      }
      albumVideos.set(album.id, playlists.get(playlistId));
    }

    const ids = [...new Set([...albumVideos.values()].flatMap((videos) => videos || []).filter(Boolean))];
    const durations = new Map();
    for (let i = 0; i < ids.length; i += 50) {
      const data = await request("videos", { part: "contentDetails", id: ids.slice(i, i + 50).join(",") });
      if (!Array.isArray(data.items)) throw new Error("YouTube returned an invalid video response.");
      for (const item of data.items) {
        const seconds = parseDuration(item.contentDetails?.duration);
        if (seconds !== null && seconds > 0) durations.set(item.id, seconds);
      }
    }
    const totals = new Map();
    for (const [albumId, videos] of albumVideos) {
      if (videos?.length && videos.every((id) => id && durations.has(id))) {
        totals.set(albumId, videos.reduce((sum, id) => sum + durations.get(id), 0));
      }
    }
    return {
      totals,
      errors: [...errors].map(([message, titles]) =>
        `Playlist for ${titles.slice(0, 3).join(", ")}${titles.length > 3 ? ` and ${titles.length - 3} more` : ""}: ${message}`),
    };
  }

  function castVote(game, email, candidateId) {
    if (!game.voters.includes(email)) throw new Error("You are not an eligible voter in this game.");
    if (game.complete) throw new Error("This game has already finished.");
    const champion = game.candidates[game.champion];
    const challenger = game.candidates[game.next];
    if (!champion || !challenger || ![champion.id, challenger.id].includes(candidateId)) {
      throw new Error("This matchup has changed. Please vote again.");
    }
    if (game.votes[email]) throw new Error("You have already voted in this matchup.");
    const votes = { ...game.votes, [email]: candidateId };
    if (!game.voters.every((voter) => votes[voter])) return { ...game, votes };
    const championVotes = Object.values(votes).filter((vote) => vote === champion.id).length;
    const challengerVotes = Object.values(votes).filter((vote) => vote === challenger.id).length;
    if (championVotes === challengerVotes) {
      return { ...game, votes: {}, round: game.round + 1, tied: true };
    }
    const championWon = championVotes > challengerVotes;
    const eliminated = [...game.eliminated, championWon ? challenger : champion];
    const winner = championWon ? game.champion : game.next;
    const next = game.next + 1;
    return {
      ...game, votes: {}, tied: false, round: 1, eliminated,
      champion: winner, next, complete: next >= game.candidates.length,
    };
  }

  function createBracketGame(candidates, voters, random = Math.random) {
    validateBracketCandidates(candidates, voters);
    const shuffled = candidates.map((_, index) => index);
    shuffleBracket(shuffled, random);
    return buildBracketGame(candidates, voters, shuffled);
  }

  function validateBracketCandidates(candidates, voters) {
    if (candidates.length < 2) throw new Error("At least two candidates are needed.");
    if (!voters.length) throw new Error("At least one eligible voter is needed.");
    if (new Set(candidates.map((candidate) => candidate.id)).size !== candidates.length) {
      throw new Error("Bracket candidates must have unique IDs.");
    }
  }

  function shuffleBracket(shuffled, random) {
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
  }

  function bracketSize(count) {
    return count < 1 ? 0 : 2 ** Math.floor(Math.log2(count));
  }

  function createSelectedBracketGame(candidates, voters, excludedIds, random = Math.random) {
    validateBracketCandidates(candidates, voters);
    const required = candidates.length - bracketSize(candidates.length);
    if (!Array.isArray(excludedIds)) throw new Error(`Select exactly ${required} valid entries to exclude.`);
    const excluded = new Set(excludedIds);
    const ids = new Set(candidates.map((candidate) => candidate.id));
    if (excluded.size !== excludedIds.length || excluded.size !== required || [...excluded].some((id) => !ids.has(id))) {
      throw new Error(`Select exactly ${required} valid entries to exclude.`);
    }
    const shuffled = candidates.map((_, index) => index).filter((index) => !excluded.has(candidates[index].id));
    shuffleBracket(shuffled, random);
    return { ...buildBracketGame(candidates, voters, shuffled, "single-elimination-v3"), excludedIds: [...excluded] };
  }

  function createRoundBracketGame(candidates, voters, excludedIds, random = Math.random) {
    validateBracketCandidates(candidates, voters);
    const required = candidates.length % 2;
    if (!Array.isArray(excludedIds) || excludedIds.length !== required ||
        (required && !candidates.some((candidate) => candidate.id === excludedIds[0]))) {
      throw new Error(`Select exactly ${required} valid entries to exclude.`);
    }
    const shuffled = candidates.map((_, index) => index)
      .filter((index) => !excludedIds.includes(candidates[index].id));
    shuffleBracket(shuffled, random);
    return {
      ...buildBracketGame(candidates, voters, shuffled, "single-elimination-v4"),
      roundExclusions: required ? [{ round: 0, candidateId: excludedIds[0] }] : [],
      pendingRound: null, pendingEntrants: [],
    };
  }

  function buildBracketGame(candidates, voters, shuffled, format = "single-elimination-v2") {
    const matches = [];
    let remaining = shuffled.length;
    for (let round = 0; remaining > 1; round++) {
      for (let position = 0; position < Math.ceil(remaining / 2); position++) {
        matches.push({
          id: `${round}-${position}`, round, position, first: null, second: null,
          winner: null, complete: false, bye: false, votes: {}, attempt: 1, tied: false,
        });
      }
      remaining = Math.ceil(remaining / 2);
      if (format === "single-elimination-v4" && remaining > 1 && remaining % 2) remaining--;
    }
    assignBracketRound(matches, 0, shuffled, shuffled.length - 1);
    return { format, candidates, voters, matches, complete: false, revision: 0, resetVersion: 0 };
  }

  function assignBracketRound(matches, round, entrants, byeIndex) {
    const remaining = entrants.slice();
    const bye = remaining.length % 2 ? remaining.splice(byeIndex, 1)[0] : null;
    const roundMatches = matches.filter((match) => match.round === round);
    for (let position = 0; position < roundMatches.length; position++) {
      const match = roundMatches[position];
      if (remaining.length) {
        match.first = remaining.shift();
        match.second = remaining.shift();
      } else {
        match.first = bye;
        match.second = null;
        match.winner = bye;
        match.complete = true;
        match.bye = true;
      }
    }
  }

  function nextBracketCounter(value) {
    const current = value === undefined ? 0 : value;
    if (!Number.isSafeInteger(current) || current < 0 || current >= Number.MAX_SAFE_INTEGER) {
      throw new Error("The bracket has an invalid revision.");
    }
    return current + 1;
  }

  function resetBracketGame(game, email, isModerator, random = Math.random) {
    if (!email || typeof isModerator !== "function" || !isModerator(email)) {
      throw new Error("Only moderators can reset brackets.");
    }
    if (!["single-elimination-v1", "single-elimination-v2", "single-elimination-v3", "single-elimination-v4"].includes(game.format) || !Array.isArray(game.candidates) ||
        game.candidates.length < 2 || !Array.isArray(game.voters) || !Array.isArray(game.matches)) {
      throw new Error("This bracket has an unsupported or invalid format.");
    }
    if (game.format === "single-elimination-v4" && !Array.isArray(game.roundExclusions)) {
      throw new Error("This bracket has invalid excluded entries.");
    }
    const initialExclusions = game.format === "single-elimination-v4"
      ? game.roundExclusions.filter((entry) => entry.round === 0) : [];
    const excluded = game.format === "single-elimination-v3" ? game.excludedIds :
      initialExclusions.map((entry) => entry.candidateId);
    if (!Array.isArray(excluded) || new Set(excluded).size !== excluded.length ||
        excluded.some((id) => !game.candidates.some((candidate) => candidate.id === id)) ||
        (game.format === "single-elimination-v3" && excluded.length !== game.candidates.length - bracketSize(game.candidates.length)) ||
        (game.format === "single-elimination-v4" && excluded.length !== game.candidates.length % 2)) {
      throw new Error("This bracket has invalid excluded entries.");
    }
    const count = game.candidates.length - excluded.length;
    const size = 2 ** Math.ceil(Math.log2(count));
    const byes = game.format === "single-elimination-v1" ? size - count : count % 2;
    const matchCount = game.format === "single-elimination-v1" ? size / 2 : Math.ceil(count / 2);
    const firstRound = game.matches.filter((match) => match.round === 0).sort((a, b) => a.position - b.position);
    if (firstRound.length !== matchCount || firstRound.some((match, index) =>
      match.position !== index || match.bye !== (game.format === "single-elimination-v1" ? index < byes : index >= matchCount - byes) ||
      !Number.isInteger(match.first) || match.first < 0 || match.first >= game.candidates.length ||
      (match.bye ? match.second !== null : !Number.isInteger(match.second) || match.second < 0 || match.second >= game.candidates.length))) {
      throw new Error("This bracket has an invalid first-round draw.");
    }
    const shuffled = firstRound.flatMap((match) => match.bye ? [match.first] : [match.first, match.second]);
    if (shuffled.length !== count || new Set(shuffled).size !== count ||
        shuffled.some((index) => excluded.includes(game.candidates[index].id))) {
      throw new Error("This bracket has an invalid first-round draw.");
    }
    const fresh = game.format === "single-elimination-v1"
      ? createBracketGame(game.candidates, game.voters, random)
      : buildBracketGame(game.candidates, game.voters, shuffled, game.format);
    return {
      ...game,
      ...fresh,
      ...(game.format === "single-elimination-v4"
        ? { roundExclusions: initialExclusions, pendingRound: null, pendingEntrants: [] } : {}),
      revision: nextBracketCounter(game.revision),
      resetVersion: nextBracketCounter(game.resetVersion),
    };
  }

  function resetSelectedBracketGame(game, email, excludedIds, isModerator, random = Math.random) {
    if (!["single-elimination-v1", "single-elimination-v2"].includes(game.format)) {
      throw new Error("This bracket does not need a new selection.");
    }
    const validated = resetBracketGame(game, email, isModerator, () => 0);
    const fresh = createSelectedBracketGame(game.candidates, game.voters, excludedIds, random);
    return { ...game, ...fresh, revision: validated.revision, resetVersion: validated.resetVersion };
  }

  function resetRoundBracketGame(game, email, excludedIds, isModerator, random = Math.random) {
    if (!["single-elimination-v1", "single-elimination-v2", "single-elimination-v3"].includes(game.format)) {
      throw new Error("This bracket does not need a new selection.");
    }
    const validated = resetBracketGame(game, email, isModerator, () => 0);
    const fresh = createRoundBracketGame(game.candidates, game.voters, excludedIds, random);
    const previous = { ...game };
    delete previous.excludedIds;
    return { ...previous, ...fresh, revision: validated.revision, resetVersion: validated.resetVersion };
  }

  function excludeBracketEntrant(game, email, candidateId) {
    if (!game.voters.includes(email)) throw new Error("You are not an eligible voter in this game.");
    if (game.format !== "single-elimination-v4" || game.complete ||
        !Number.isInteger(game.pendingRound) || !Array.isArray(game.pendingEntrants) ||
        game.pendingEntrants.length < 3 || game.pendingEntrants.length % 2 !== 1) {
      throw new Error("There is no round awaiting an exclusion.");
    }
    const selected = game.pendingEntrants.find((index) => game.candidates[index]?.id === candidateId);
    if (selected === undefined) throw new Error("This entry is not in the current round.");
    const remaining = game.pendingEntrants.filter((index) => index !== selected);
    const matches = game.matches.map((match) => ({ ...match, votes: { ...match.votes } }));
    assignBracketRound(matches, game.pendingRound, remaining, -1);
    return {
      ...game, matches, pendingRound: null, pendingEntrants: [],
      roundExclusions: [...game.roundExclusions, { round: game.pendingRound, candidateId }],
      revision: nextBracketCounter(game.revision),
    };
  }

  function currentBracketMatches(game) {
    const available = game.matches.filter((match) => !match.complete && match.first !== null && match.second !== null);
    if (!available.length) return [];
    const round = Math.min(...available.map((match) => match.round));
    return available.filter((match) => match.round === round);
  }

  function currentBracketMatch(game) {
    return currentBracketMatches(game)[0] || null;
  }

  function editableRoundMatches(game) {
    if (game.format !== "single-elimination-v4" || game.complete || game.pendingRound !== null) return [];
    const current = currentBracketMatches(game)[0];
    if (!current) return [];
    return game.matches.filter((match) =>
      match.round === current.round && !match.bye && match.first !== null && match.second !== null);
  }

  function editRoundVote(game, email, matchId, candidateId) {
    if (!game.voters.includes(email)) throw new Error("You are not an eligible voter in this game.");
    const current = editableRoundMatches(game).find((match) => match.id === matchId);
    if (!current) throw new Error("This matchup has changed. Please review the current round.");
    const candidates = [game.candidates[current.first], game.candidates[current.second]];
    if (candidateId !== null && !candidates.some((candidate) => candidate?.id === candidateId)) {
      throw new Error("This matchup has changed. Please review the current round.");
    }
    if (candidateId === null && !current.votes[email]) throw new Error("You have no vote to reset in this matchup.");
    if (candidateId !== null && current.votes[email]) throw new Error("Reset your vote before choosing again.");
    const matches = game.matches.map((match) => {
      const copy = { ...match, votes: { ...match.votes } };
      if (match.round === current.round && !match.bye) {
        copy.complete = false;
        copy.winner = null;
      }
      if (match.id === current.id) {
        if (candidateId === null) delete copy.votes[email];
        else copy.votes[email] = candidateId;
      }
      return copy;
    });
    return { ...game, matches, revision: nextBracketCounter(game.revision) };
  }

  function advanceBracketRound(game, email, isModerator) {
    if (!email || typeof isModerator !== "function" || !isModerator(email)) {
      throw new Error("Only moderators can advance the round.");
    }
    const round = editableRoundMatches(game);
    if (!round.length) throw new Error("There is no round ready to advance.");
    if (!game.voters.length || round.some((match) => {
      const ids = [game.candidates[match.first]?.id, game.candidates[match.second]?.id];
      return ids.some((id) => !id) || game.voters.some((voter) => !ids.includes(match.votes[voter]));
    })) {
      throw new Error("Everyone must vote in every match before the round can advance.");
    }
    const tiedIds = new Set(round.filter((match) =>
      game.voters.filter((voter) => match.votes[voter] === game.candidates[match.first].id).length * 2 === game.voters.length)
      .map((match) => match.id));
    const matches = game.matches.map((match) => {
      const copy = { ...match, votes: { ...match.votes } };
      if (match.round !== round[0].round || match.bye) return copy;
      copy.complete = false;
      copy.winner = null;
      if (tiedIds.has(match.id)) {
        copy.votes = {};
        copy.attempt++;
        copy.tied = true;
      } else {
        copy.tied = false;
        if (tiedIds.size) return copy;
        const firstId = game.candidates[match.first].id;
        const firstVotes = game.voters.filter((voter) => match.votes[voter] === firstId).length;
        copy.winner = firstVotes * 2 > game.voters.length ? match.first : match.second;
        copy.complete = true;
      }
      return copy;
    });
    const revision = nextBracketCounter(game.revision);
    if (tiedIds.size) return { ...game, matches, revision };
    const winners = matches.filter((match) => match.round === round[0].round).map((match) => match.winner);
    const nextRound = round[0].round + 1;
    if (!matches.some((match) => match.round === nextRound)) return { ...game, matches, revision, complete: true };
    if (winners.length % 2) {
      return { ...game, matches, revision, pendingRound: nextRound, pendingEntrants: winners };
    }
    assignBracketRound(matches, nextRound, winners, -1);
    return { ...game, matches, revision };
  }

  function castBracketVote(game, email, candidateId, random = Math.random, matchId = null) {
    if (!game.voters.includes(email)) throw new Error("You are not an eligible voter in this game.");
    if (game.complete) throw new Error("This game has already finished.");
    const available = currentBracketMatches(game);
    const current = matchId === null ? available[0] : available.find((match) => match.id === matchId);
    if (!current && matchId !== null) throw new Error("This matchup has changed. Please vote again.");
    if (!current) throw new Error("The bracket has no available matchup.");
    const first = game.candidates[current.first];
    const second = game.candidates[current.second];
    if (!first || !second || ![first.id, second.id].includes(candidateId)) {
      throw new Error("This matchup has changed. Please vote again.");
    }
    if (current.votes[email]) throw new Error("You have already voted in this matchup.");
    const matches = game.matches.map((match) => ({ ...match, votes: { ...match.votes } }));
    const match = matches.find((item) => item.id === current.id);
    match.votes[email] = candidateId;
    const revision = nextBracketCounter(game.revision);
    if (!game.voters.every((voter) => match.votes[voter])) return { ...game, matches, revision };
    const firstVotes = game.voters.filter((voter) => match.votes[voter] === first.id).length;
    const secondVotes = game.voters.filter((voter) => match.votes[voter] === second.id).length;
    if (firstVotes === secondVotes) {
      match.votes = {};
      match.attempt++;
      match.tied = true;
      return { ...game, matches, revision };
    }
    match.winner = firstVotes > secondVotes ? match.first : match.second;
    match.complete = true;
    match.tied = false;
    if (["single-elimination-v2", "single-elimination-v3", "single-elimination-v4"].includes(game.format)) {
      const round = matches.filter((item) => item.round === match.round);
      if (round.every((item) => item.complete)) {
        if (!matches.some((item) => item.round === match.round + 1)) {
          return { ...game, matches, revision, complete: true };
        }
        const winners = round.map((item) => item.winner);
        if (game.format === "single-elimination-v4" && winners.length % 2) {
          return { ...game, matches, revision, pendingRound: match.round + 1, pendingEntrants: winners };
        }
        if (game.format === "single-elimination-v3" && winners.length % 2) {
          throw new Error("This bracket has an invalid number of entrants.");
        }
        const byeIndex = winners.length % 2 ? Math.floor(random() * winners.length) : -1;
        assignBracketRound(matches, match.round + 1, winners, byeIndex);
      }
      return { ...game, matches, revision };
    }
    const parent = matches.find((item) => item.round === match.round + 1 && item.position === Math.floor(match.position / 2));
    if (!parent) return { ...game, matches, revision, complete: true };
    parent[match.position % 2 === 0 ? "first" : "second"] = match.winner;
    return { ...game, matches, revision };
  }

  return {
    validMonth, ratingValues, rankAlbumScores, monthlyPlacementStats, monthlyPlacementLeaders, summarize, parseDuration, fetchYouTubeDurations,
    castVote, createBracketGame, createSelectedBracketGame, createRoundBracketGame, bracketSize,
    currentBracketMatch, currentBracketMatches, editableRoundMatches, editRoundVote, advanceBracketRound,
    castBracketVote, excludeBracketEntrant, resetBracketGame, resetSelectedBracketGame,
    resetRoundBracketGame,
  };
});
