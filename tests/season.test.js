const test = require("node:test");
const assert = require("node:assert/strict");
const {
  summarize, rankAlbumScores, monthlyPlacementStats, monthlyPlacementLeaders, parseDuration, fetchYouTubeDurations, castVote, validMonth,
  createBracketGame, createSelectedBracketGame, bracketSize, currentBracketMatch, currentBracketMatches, castBracketVote,
  createRoundBracketGame, editableRoundMatches, editRoundVote, advanceBracketRound,
  excludeBracketEntrant, resetBracketGame, resetSelectedBracketGame, resetRoundBracketGame,
} = require("../season-core");

const isModerator = (email) => email === "x" || email === "moderator";

test("ranks the top three distinct album scores with all ties", () => {
  const albums = [
    { id: "a", mean: 5 }, { id: "b", mean: 4 }, { id: "c", mean: 6 },
    { id: "d", mean: 8 }, { id: "e", mean: 10 }, { id: "f", mean: 10 },
  ];
  const ids = (groups) => groups.map((group) => group.map((album) => album.id));
  assert.deepEqual(ids(rankAlbumScores(albums, (album) => album.mean)), [["e", "f"], ["d"], ["c"]]);
  assert.deepEqual(ids(rankAlbumScores(albums, (album) => album.mean, true)), [["b"], ["a"], ["c"]]);
  assert.deepEqual(ids(rankAlbumScores(albums, (album) => Math.abs(album.mean - 5), true)), [["a"], ["b", "c"], ["d"]]);
  assert.deepEqual(ids(rankAlbumScores(albums.slice(0, 1), (album) => album.mean)), [["a"]]);
  assert.deepEqual(rankAlbumScores([], (album) => album.mean), []);
});

test("counts shared monthly placements and keeps unfinished months private", () => {
  const album = (id, monthKey, addedBy, rating, extra = {}) => ({
    id, monthKey, addedBy, addedByName: addedBy.toUpperCase(), albumRatings: { voter: rating }, ...extra,
  });
  const albums = [
    album("1", "2025-11", "a", 10), album("2", "2025-11", "b", 10),
    album("3", "2025-11", "a", 8), album("4", "2025-11", "b", 6),
    album("5", "2025-12", "a", 9), album("6", "2025-12", "b", 7), album("7", "2025-12", "a", 5),
    album("8", "2026-12", "b", 9, { votingEnded: true, albumRatingsVisible: { voter: true } }),
    album("9", "2026-12", "a", 7, { votingEnded: true, albumRatingsVisible: { voter: true } }),
    album("10", "2026-12", "b", 5, { votingEnded: true, albumRatingsVisible: { voter: true } }),
    album("11", "2027-01", "a", 10, { albumRatingsVisible: { voter: true } }),
  ];
  const leaders = monthlyPlacementLeaders(albums, [], "2026-12");
  assert.deepEqual(leaders.map((group) => group.map(({ name, count }) => [name, count])),
    [[["A", 2], ["B", 2]], [["A", 2]], [["B", 2]]]);
  assert.deepEqual(monthlyPlacementStats(albums, [], "2026-12").candidates.map(({ name, placements }) => [name, placements]),
    [["A", [2, 2, 1]], ["B", [2, 1, 2]]]);
  albums[8].votingEnded = false;
  const unfinished = monthlyPlacementLeaders(albums, [], "2026-12");
  assert.deepEqual(unfinished.map((group) => group.map(({ name, count }) => [name, count])),
    [[["A", 2]], [["A", 1], ["B", 1]], [["A", 1], ["B", 1]]]);
});

test("ranks all albums even when attribution is missing and accepts fully revealed current months", () => {
  const albums = [
    { id: "a", monthKey: "2026-12", albumRatings: { voter: 10 }, albumRatingsVisible: { voter: true } },
    { id: "b", monthKey: "2026-12", addedBy: "b", addedByName: "Backup",
      albumRatings: { voter: 8 }, albumRatingsVisible: { voter: true } },
  ];
  const participants = [{ monthKey: "2026-12", email: "voter" }, { monthKey: "2026-12", email: "b", name: "Bee", left: true }];
  const leaders = monthlyPlacementLeaders(albums, participants, "2026-12");
  assert.deepEqual(leaders.map((group) => group.map(({ name, count }) => [name, count])), [[], [["Backup", 1]], []]);
  albums[0].albumRatingsVisible.voter = false;
  assert.deepEqual(monthlyPlacementLeaders(albums, participants, "2026-12"), [[], [], []]);
});

test("placement candidates use eligible participants and their available avatars", () => {
  const albums = [
    { id: "b", monthKey: "2025-12", addedBy: "b", addedByName: "Bob", albumRatings: { voter: 9 } },
    { id: "a", monthKey: "2025-11", addedBy: "a", addedByName: "Alice", albumRatings: { voter: 9 } },
    { id: "hidden", monthKey: "2026-12", addedBy: "secret", albumRatings: { voter: 10 }, albumRatingsVisible: { voter: true } },
  ];
  const participants = [
    { monthKey: "2025-12", email: "a", name: "Alice Updated" },
    { monthKey: "2025-11", email: "a", name: "Alice", picture: "avatar" },
    { monthKey: "2025-11", email: "c", name: "Carol" },
    { monthKey: "2026-12", email: "secret", name: "Hidden" },
  ];
  const { candidates, leaders } = monthlyPlacementStats(albums, participants, "2026-12");
  assert.deepEqual(candidates.map(({ email, name, picture, placements }) => [email, name, picture, placements]),
    [["a", "Alice Updated", "avatar", [1, 0, 0]], ["b", "Bob", "", [1, 0, 0]], ["c", "Carol", "", [0, 0, 0]]]);
  assert.deepEqual(leaders[0].map((person) => person.name), ["Alice Updated", "Bob"]);
});

test("selected brackets require exactly the entries needed for a power-of-two field", () => {
  for (const [count, required] of [[2, 0], [8, 0], [11, 3], [40, 8]]) {
    const candidates = Array.from({ length: count }, (_, i) => ({ id: String(i) }));
    const excluded = candidates.slice(0, required).map((candidate) => candidate.id);
    assert.equal(bracketSize(count), count - required);
    const game = createSelectedBracketGame(candidates, ["x"], excluded, () => 0);
    assert.deepEqual(game.excludedIds, excluded);
    assert.equal(game.matches.filter((match) => match.round === 0).length, (count - required) / 2);
    assert.throws(() => createSelectedBracketGame(candidates, ["x"], null), /Select exactly/);
    assert.throws(() => createSelectedBracketGame(candidates, ["x"], [...excluded, "unknown"]), /Select exactly/);
    if (required) {
      assert.throws(() => createSelectedBracketGame(candidates, ["x"], excluded.slice(1)), /Select exactly/);
      assert.throws(() => createSelectedBracketGame(candidates, ["x"], [...excluded.slice(0, -1), "unknown"]), /Select exactly/);
      assert.throws(() => createSelectedBracketGame(candidates, ["x"], Array(required).fill(excluded[0])), /Select exactly/);
    }
  }
});

test("selected entries compete through every round without byes and reset preserves the draw", () => {
  const candidates = Array.from({ length: 11 }, (_, i) => ({ id: String(i) }));
  const excluded = ["0", "1", "2"];
  const initial = createSelectedBracketGame(candidates, ["x"], excluded, () => 0);
  const firstRound = initial.matches.filter((match) => match.round === 0);
  assert.deepEqual(new Set(firstRound.flatMap((match) => [candidates[match.first].id, candidates[match.second].id])),
    new Set(candidates.map((candidate) => candidate.id).filter((id) => !excluded.includes(id))));
  let game = initial;
  while (!game.complete) {
    const match = currentBracketMatch(game);
    assert.ok(match);
    assert.ok(!excluded.includes(candidates[match.first].id));
    assert.ok(!excluded.includes(candidates[match.second].id));
    game = castBracketVote(game, "x", candidates[match.first].id);
  }
  assert.equal(game.matches.length, 7);
  assert.ok(game.matches.every((match) => match.complete && !match.bye));
  const reset = resetBracketGame(game, "x", isModerator);
  assert.deepEqual(reset.matches, initial.matches);
  assert.deepEqual(reset.excludedIds, excluded);
  assert.equal(reset.revision, game.revision + 1);
  assert.equal(reset.resetVersion, 1);
  const invalid = { ...game, excludedIds: ["0", "1", "3"] };
  assert.throws(() => resetBracketGame(invalid, "x", isModerator), /invalid first-round draw/);
});

test("old bracket conversion retains candidates and voters while making a selected draw", () => {
  const candidates = Array.from({ length: 11 }, (_, i) => ({ id: String(i) }));
  const old = { ...createBracketGame(candidates, ["x", "y"], () => 0), revision: 5, resetVersion: 2, start: "2025-11" };
  assert.throws(() => resetSelectedBracketGame(old, "outsider", ["0", "1", "2"], isModerator), /moderators/);
  assert.throws(() => resetSelectedBracketGame(old, "x", ["0"], isModerator), /Select exactly/);
  const converted = resetSelectedBracketGame(old, "x", ["0", "1", "2"], isModerator, () => 0);
  assert.equal(converted.format, "single-elimination-v3");
  assert.deepEqual(converted.candidates, candidates);
  assert.deepEqual(converted.voters, ["x", "y"]);
  assert.deepEqual(converted.excludedIds, ["0", "1", "2"]);
  assert.equal(converted.revision, 6);
  assert.equal(converted.resetVersion, 3);
  assert.equal(converted.start, "2025-11");
  assert.equal(converted.matches.filter((match) => match.round === 0).length, 4);
});

test("odd rounds require exactly one manual elimination and all others play without byes", () => {
  for (const count of [3, 10, 11, 40]) {
    const candidates = Array.from({ length: count }, (_, i) => ({ id: String(i) }));
    const initialExclusions = count % 2 ? ["0"] : [];
    assert.throws(() => createRoundBracketGame(candidates, ["x"], ["unknown"]), /Select exactly/);
    if (count % 2) assert.throws(() => createRoundBracketGame(candidates, ["x"], []), /Select exactly/);
    let game = createRoundBracketGame(candidates, ["x"], initialExclusions, () => 0);
    assert.equal(game.matches.filter((match) => match.round === 0).length, Math.floor(count / 2));
    const excluded = new Set(initialExclusions);
    while (!game.complete) {
      if (game.pendingRound !== null) {
        assert.equal(currentBracketMatch(game), null);
        assert.equal(game.pendingEntrants.length % 2, 1);
        assert.throws(() => excludeBracketEntrant(game, "outsider", candidates[game.pendingEntrants[0]].id), /eligible/);
        assert.throws(() => excludeBracketEntrant(game, "x", "not-a-winner"), /not in the current round/);
        const id = candidates[game.pendingEntrants[0]].id;
        excluded.add(id);
        game = excludeBracketEntrant(game, "x", id);
      } else {
        const match = currentBracketMatch(game);
        assert.ok(match);
        assert.ok(!excluded.has(candidates[match.first].id));
        assert.ok(!excluded.has(candidates[match.second].id));
        game = castBracketVote(game, "x", candidates[match.first].id);
      }
    }
    assert.ok(game.matches.every((match) => match.complete && !match.bye));
    assert.equal(game.matches.length + game.roundExclusions.length, count - 1);
    assert.equal(game.roundExclusions.length, excluded.size);
  }
});

test("round-based resets preserve only the first draw and initial exclusion", () => {
  const candidates = Array.from({ length: 11 }, (_, i) => ({ id: String(i) }));
  const initial = createRoundBracketGame(candidates, ["x"], ["0"], () => 0);
  let game = initial;
  while (game.pendingRound === null) {
    const match = currentBracketMatch(game);
    game = castBracketVote(game, "x", candidates[match.first].id);
  }
  game = excludeBracketEntrant(game, "x", candidates[game.pendingEntrants[0]].id);
  assert.equal(game.roundExclusions.length, 2);
  const reset = resetBracketGame(game, "x", isModerator);
  assert.deepEqual(reset.matches, initial.matches);
  assert.deepEqual(reset.roundExclusions, [{ round: 0, candidateId: "0" }]);
  assert.equal(reset.pendingRound, null);
  assert.deepEqual(reset.pendingEntrants, []);
  assert.equal(reset.revision, game.revision + 1);
  assert.equal(reset.resetVersion, 1);
});

test("a tied matchup is revoted before round exclusions are requested", () => {
  const candidates = Array.from({ length: 6 }, (_, i) => ({ id: String(i) }));
  let game = createRoundBracketGame(candidates, ["x", "y"], [], () => 0);
  const match = currentBracketMatch(game);
  game = castBracketVote(game, "x", candidates[match.first].id);
  game = castBracketVote(game, "y", candidates[match.second].id);
  assert.equal(currentBracketMatch(game).tied, true);
  assert.equal(game.pendingRound, null);
  assert.equal(game.roundExclusions.length, 0);
});

test("voters can complete current-round matches in any order and resolve ties independently", () => {
  const candidates = Array.from({ length: 10 }, (_, i) => ({ id: String(i) }));
  let game = createRoundBracketGame(candidates, ["x", "y"], [], () => 0);
  const matches = currentBracketMatches(game);
  assert.equal(matches.length, 5);
  const vote = (email, match, slot = "first") => {
    game = castBracketVote(game, email, candidates[match[slot]].id, () => 0, match.id);
  };
  for (const match of [...matches].reverse()) vote("x", match);
  assert.equal(currentBracketMatches(game).length, 5);
  assert.throws(() => vote("x", matches[4]), /already voted/);
  vote("y", matches[3]);
  vote("y", matches[1], "second");
  assert.equal(game.matches.find((match) => match.id === matches[1].id).tied, true);
  for (const match of [matches[4], matches[2], matches[0]]) vote("y", match);
  assert.equal(game.pendingRound, null);
  assert.deepEqual(currentBracketMatches(game).map((match) => match.id), [matches[1].id]);
  vote("x", matches[1]);
  vote("y", matches[1]);
  assert.equal(game.pendingRound, 1);
  assert.equal(game.pendingEntrants.length, 5);
  assert.throws(() => vote("x", matches[0]), /matchup has changed/);
});

test("moderators decide a fully voted round after voters can reset their own choices", () => {
  const candidates = Array.from({ length: 4 }, (_, i) => ({ id: String(i) }));
  let game = createRoundBracketGame(candidates, ["x", "y", "z"], [], () => 0);
  const matches = editableRoundMatches(game);
  assert.throws(() => advanceBracketRound(game, "y", isModerator), /moderators/);
  assert.throws(() => advanceBracketRound(game, "x", isModerator), /Everyone must vote/);
  assert.throws(() => editRoundVote(game, "outsider", matches[0].id, candidates[matches[0].first].id), /eligible/);
  for (const match of matches) {
    for (const voter of game.voters) game = editRoundVote(game, voter, match.id, candidates[match.first].id);
  }
  assert.equal(game.complete, false);
  assert.equal(editableRoundMatches(game).length, 2);
  assert.throws(() => editRoundVote(game, "x", matches[0].id, candidates[matches[0].second].id), /Reset your vote/);
  game = editRoundVote(game, "x", matches[0].id, null);
  assert.deepEqual(game.matches[0].votes, { y: candidates[matches[0].first].id, z: candidates[matches[0].first].id });
  assert.throws(() => advanceBracketRound(game, "x", isModerator), /Everyone must vote/);
  game = editRoundVote(game, "x", matches[0].id, candidates[matches[0].second].id);
  game = advanceBracketRound(game, "x", isModerator);
  assert.equal(editableRoundMatches(game).length, 1);
  assert.equal(game.matches[0].winner, matches[0].first);
  assert.throws(() => editRoundVote(game, "x", matches[0].id, null), /matchup has changed/i);
  const final = editableRoundMatches(game)[0];
  for (const voter of game.voters) game = editRoundVote(game, voter, final.id, candidates[final.first].id);
  assert.equal(game.complete, false);
  game = advanceBracketRound(game, "x", isModerator);
  assert.equal(game.complete, true);
});

test("moderator advancement resets only ties and preserves already finalized current-round votes", () => {
  const candidates = Array.from({ length: 4 }, (_, i) => ({ id: String(i) }));
  let game = createRoundBracketGame(candidates, ["x", "y"], [], () => 0);
  const [first, second] = editableRoundMatches(game);
  game = castBracketVote(game, "x", candidates[first.first].id, () => 0, first.id);
  game = castBracketVote(game, "y", candidates[first.first].id, () => 0, first.id);
  assert.equal(game.matches[0].complete, true);
  game = editRoundVote(game, "x", second.id, candidates[second.first].id);
  game = editRoundVote(game, "y", second.id, candidates[second.second].id);
  game = advanceBracketRound(game, "x", isModerator);
  assert.deepEqual(game.matches[0].votes, { x: candidates[first.first].id, y: candidates[first.first].id });
  assert.equal(game.matches[0].complete, false);
  assert.deepEqual(game.matches[1].votes, {});
  assert.equal(game.matches[1].attempt, 2);
  assert.equal(game.matches[1].tied, true);
  assert.throws(() => advanceBracketRound(game, "x", isModerator), /Everyone must vote/);
  game = editRoundVote(game, "x", second.id, candidates[second.first].id);
  game = editRoundVote(game, "y", second.id, candidates[second.first].id);
  game = advanceBracketRound(game, "x", isModerator);
  assert.equal(editableRoundMatches(game)[0].round, 1);
});

test("moderator advancement requests an exclusion for an odd next round", () => {
  const candidates = Array.from({ length: 10 }, (_, i) => ({ id: String(i) }));
  let game = createRoundBracketGame(candidates, ["x", "y", "z"], [], () => 0);
  for (const match of editableRoundMatches(game)) {
    for (const voter of game.voters) game = editRoundVote(game, voter, match.id, candidates[match.first].id);
  }
  game = advanceBracketRound(game, "moderator", isModerator);
  assert.equal(game.pendingRound, 1);
  assert.equal(game.pendingEntrants.length, 5);
  game = excludeBracketEntrant(game, "x", candidates[game.pendingEntrants[0]].id);
  assert.equal(editableRoundMatches(game).length, 2);
});

test("converting a v3 bracket restores all candidates and uses round-based exclusions", () => {
  const candidates = Array.from({ length: 11 }, (_, i) => ({ id: String(i) }));
  const previous = createSelectedBracketGame(candidates, ["x"], ["0", "1", "2"], () => 0);
  const converted = resetRoundBracketGame(previous, "x", ["3"], isModerator, () => 0);
  assert.equal(converted.format, "single-elimination-v4");
  assert.deepEqual(converted.candidates, candidates);
  assert.deepEqual(converted.roundExclusions, [{ round: 0, candidateId: "3" }]);
  assert.equal(converted.matches.filter((match) => match.round === 0).length, 5);
  assert.equal(Object.hasOwn(converted, "excludedIds"), false);
  assert.equal(converted.revision, 1);
  assert.equal(converted.resetVersion, 1);
});

test("summarizes monthly winners, track selections and rating visibility", () => {
  const albums = [
    { id: "a", monthKey: "2025-11", title: "A", albumRatings: { a: 8, b: 6 },
      tracks: [{ position: 1, title: "Song" }],
      trackRatings: { a: { favorite: "1-Song" }, b: { favorite: "1-Song" } } },
    { id: "b", monthKey: "2025-11", title: "B", albumRatings: { a: 7 } },
    { id: "c", monthKey: "2026-12", title: "C", albumRatings: { a: 10, b: 2 },
      albumRatingsVisible: { a: true }, tracks: [{ position: 1, title: "Bad" }],
      trackRatings: { a: { leastFavorite: "1-Bad" } } },
    { id: "d", monthKey: "2026-12", title: "D", albumRatings: { a: 9 } },
  ];
  const result = summarize(albums, "2026-12");
  assert.deepEqual(result.albumCandidates.map((album) => album.id), ["a", "b", "c"]);
  assert.equal(result.rated.find((album) => album.id === "c").mean, 10);
  assert.equal(result.tracks.find((track) => track.title === "Song").favorites, 2);
  assert.equal(result.tracks.find((track) => track.title === "Song").albumId, "a");
  assert.deepEqual(result.worstCandidates.map((track) => track.title), ["Bad"]);
  assert.equal(result.rated.find((album) => album.id === "a").positive, 1);
  assert.equal(result.rated.find((album) => album.id === "a").negative, 0);
});

test("album rating details match the visible valid ratings and are excluded from game candidates", () => {
  const result = summarize([
    { id: "past", monthKey: "2025-11", albumRatings: { a: 0, b: 10, c: "8", d: 11 } },
    { id: "current", monthKey: "2026-12", albumRatings: { a: 5, b: 7, c: -1 },
      albumRatingsVisible: { a: true, b: false, c: true } },
    { id: "future", monthKey: "2027-01", albumRatings: { a: 8, b: 9 },
      albumRatingsVisible: { a: true } },
  ], "2026-12");
  assert.deepEqual(result.rated.map((album) => album.ratingDetails), [
    [{ email: "a", rating: 0 }, { email: "b", rating: 10 }],
    [{ email: "a", rating: 5 }],
    [{ email: "a", rating: 8 }],
  ]);
  assert.deepEqual(result.rated.map((album) => [album.mean, album.count]), [[5, 2], [5, 1], [8, 1]]);
  assert.ok(result.albumCandidates.every((album) => !Object.hasOwn(album, "ratingDetails")));
});

test("counts each person's track rating or reaction once without changing games", () => {
  const result = summarize([{
    id: "past", monthKey: "2025-11", title: "Album",
    tracks: [{ position: 1, title: "Rated" }, { position: 2, title: "Favorite" }],
    trackRatings: {
      a: { ratings: { "1-Rated": 0 }, favorite: "2-Favorite" },
      b: { ratings: { "1-Rated": 5 }, favorite: "2-Favorite" },
      c: { ratings: { "1-Rated": 10 }, favorite: "2-Favorite", leastFavorite: "1-Rated" },
      d: { ratings: { "1-Rated": "8" }, favorite: "2-Favorite" },
    },
  }], "2026-12");
  assert.equal(result.tracks.find((track) => track.title === "Rated").ratingCount, 3);
  assert.equal(result.tracks.find((track) => track.title === "Favorite").ratingCount, 4);
  assert.deepEqual(result.favoriteCandidates.map((track) => track.title), ["Favorite"]);
  assert.deepEqual(result.worstCandidates.map((track) => track.title), ["Rated"]);
});

test("counts all track reaction types and ignores notes without a rating", () => {
  const key = "9-Bow Down";
  const result = summarize([{
    id: "geese", monthKey: "2026-12", title: "Getting Killed",
    tracks: [{ position: 9, title: "Bow Down" }, { position: 7, title: "MADRIGAL" }],
    trackRatings: {
      a: { favorite: key, liked: ["7-MADRIGAL"], ratings: { [key]: 9 }, ratingsVisible: { [key]: true } },
      b: { liked: [key, "7-MADRIGAL"] },
      c: { liked: ["7-MADRIGAL"], disliked: [key], ratings: { [key]: 2 } },
      d: { leastFavorite: key },
      e: { notes: { [key]: { visible: true, text: "A note" } } },
      f: { ratings: { [key]: 7 } },
    },
  }], "2026-12");
  assert.equal(result.tracks.find((track) => track.title === "Bow Down").ratingCount, 4);
  assert.equal(result.tracks.find((track) => track.title === "MADRIGAL").ratingCount, 3);
  assert.deepEqual(result.tracks.find((track) => track.title === "Bow Down").ratingKinds,
    { favorite: 1, least: 1, liked: 1, disliked: 1, numeric: 1 });
  assert.deepEqual(result.tracks.find((track) => track.title === "MADRIGAL").ratingKinds,
    { favorite: 0, least: 0, liked: 3, disliked: 0, numeric: 0 });
  assert.deepEqual(result.tracks.find((track) => track.title === "Bow Down").ratingDetails, [
    { email: "a", reaction: "favorite", numeric: 9 },
    { email: "b", reaction: "liked", numeric: null },
    { email: "c", reaction: "disliked", numeric: null },
    { email: "d", reaction: "least", numeric: null },
  ]);
});

test("counts only visible numeric track ratings for current and future months", () => {
  const result = summarize([{
    id: "current", monthKey: "2026-12",
    tracks: [{ position: 1, title: "Track" }],
    trackRatings: {
      a: { ratings: { "1-Track": 0 }, ratingsVisible: { "1-Track": true } },
      b: { ratings: { "1-Track": 10 }, ratingsVisible: { "1-Track": false } },
      c: { ratings: { "1-Track": 7 } },
      d: { ratings: { "1-Track": 11 }, ratingsVisible: { "1-Track": true } },
    },
  }], "2026-12");
  assert.equal(result.tracks[0].ratingCount, 1);
  assert.deepEqual(result.tracks[0].ratingDetails, [{ email: "a", reaction: null, numeric: 0 }]);
});

test("parses YouTube ISO durations and validates months", () => {
  assert.equal(parseDuration("PT1H2M3S"), 3723);
  assert.equal(parseDuration("PT3M"), 180);
  assert.equal(parseDuration("P1DT2S"), 86402);
  assert.equal(parseDuration("not a duration"), null);
  assert.equal(parseDuration("P"), null);
  assert.equal(validMonth("2025-11"), true);
  assert.equal(validMonth("2025-13"), false);
});

test("fetches complete paginated playlists and falls back to stored track IDs", async () => {
  const calls = [];
  const fetchFn = async (value) => {
    const url = new URL(value);
    calls.push(url);
    if (url.pathname.endsWith("/playlistItems")) {
      return { ok: true, json: async () => url.searchParams.has("pageToken")
        ? { items: [{ contentDetails: { videoId: "one" } }, { contentDetails: { videoId: "two" } }] }
        : { items: [{ contentDetails: { videoId: "one" } }], nextPageToken: "page2" } };
    }
    return { ok: true, json: async () => ({ items: [
      { id: "one", contentDetails: { duration: "PT3M" } },
      { id: "two", contentDetails: { duration: "PT4M" } },
    ] }) };
  };
  const { totals, errors } = await fetchYouTubeDurations([
    { id: "playlist", youtubeUrl: "https://music.youtube.com/playlist?list=PL123", tracks: [{ videoId: "one" }] },
    { id: "same", playlistId: "PL123" },
    { id: "custom", tracks: [{ videoId: "two" }] },
    { id: "manual", playlistId: "not-fetched", seasonDurationSeconds: 100 },
    { id: "missing", tracks: [{ videoId: "one" }, {}] },
    { id: "unavailable", tracks: [{ videoId: "unavailable" }] },
  ], "key", fetchFn);
  assert.equal(totals.get("playlist"), 600);
  assert.equal(totals.get("same"), 600);
  assert.equal(totals.get("custom"), 240);
  assert.equal(totals.has("missing"), false);
  assert.equal(totals.has("unavailable"), false);
  assert.equal(totals.has("manual"), false);
  assert.equal(calls.filter((url) => url.pathname.endsWith("/playlistItems")).length, 2);
  assert.equal(calls.find((url) => url.pathname.endsWith("/videos")).searchParams.get("id"), "one,two,unavailable");
  assert.deepEqual(errors, []);
});

test("batches video duration requests at 50 IDs", async () => {
  const batches = [];
  const fetchFn = async (value) => {
    const ids = new URL(value).searchParams.get("id").split(",");
    batches.push(ids.length);
    return { ok: true, json: async () => ({
      items: ids.map((id) => ({ id, contentDetails: { duration: "PT1M" } })),
    }) };
  };
  const tracks = Array.from({ length: 51 }, (_, i) => ({ videoId: `v${i}` }));
  const { totals } = await fetchYouTubeDurations([{ id: "a", tracks }], "key", fetchFn);
  assert.deepEqual(batches, [50, 1]);
  assert.equal(totals.get("a"), 3060);
});

test("reports playlist failures without using an incomplete stored tracklist", async () => {
  const fetchFn = async (value) => {
    const url = new URL(value);
    if (url.pathname.endsWith("/playlistItems")) return { ok: false, status: 403, json: async () => ({
      error: { errors: [{ reason: "playlistForbidden" }], message: "Playlist is private." },
    }) };
    return { ok: true, json: async () => ({ items: [
      { id: "one", contentDetails: { duration: "PT3M" } },
    ] }) };
  };
  const result = await fetchYouTubeDurations([
    { id: "failed", title: "Failed", playlistId: "PL", tracks: [{ videoId: "one" }] },
    { id: "valid", tracks: [{ videoId: "one" }] },
  ], "key", fetchFn);
  assert.equal(result.totals.has("failed"), false);
  assert.equal(result.totals.get("valid"), 180);
  assert.match(result.errors[0], /Failed.*403/);
});

test("reports video lookup failure", async () => {
  await assert.rejects(fetchYouTubeDurations(
    [{ id: "a", tracks: [{ videoId: "one" }] }],
    "key",
    async () => ({ ok: false, status: 429, json: async () => ({}) }),
  ), /videos request failed \(429\)/);
});

test("stops after a project-wide 403 and reports YouTube's reason", async () => {
  let calls = 0;
  await assert.rejects(fetchYouTubeDurations([
    { id: "a", playlistId: "a" }, { id: "b", playlistId: "b" },
  ], "secret-key", async () => {
    calls++;
    return { ok: false, status: 403, json: async () => ({
      error: { message: "The request was blocked for secret-key", details: [{ reason: "API_KEY_HTTP_REFERRER_BLOCKED" }] },
    }) };
  }), (error) => {
    assert.match(error.message, /API_KEY_HTTP_REFERRER_BLOCKED/);
    assert.match(error.message, /referrer restrictions/);
    assert.doesNotMatch(error.message, /secret-key/);
    return true;
  });
  assert.equal(calls, 1);
});

test("groups repeated playlist-specific failures and preserves other results", async () => {
  const result = await fetchYouTubeDurations(
    Array.from({ length: 5 }, (_, i) => ({ id: `${i}`, title: `Album ${i}`, playlistId: `${i}` })),
    "key",
    async () => ({ ok: false, status: 403, json: async () => ({
      error: { errors: [{ reason: "playlistForbidden" }], message: "Playlist is private." },
    }) }),
  );
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /Album 0, Album 1, Album 2 and 2 more/);
});

test("reports an HTTP error even when YouTube returns no JSON", async () => {
  await assert.rejects(fetchYouTubeDurations(
    [{ id: "a", tracks: [{ videoId: "one" }] }], "key",
    async () => ({ ok: false, status: 503, json: async () => { throw new SyntaxError("invalid JSON"); } }),
  ), /videos request failed \(503\)/);
});

test("shared matchups require all eligible votes, revote ties and rank eliminated candidates", () => {
  const candidates = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const initial = { candidates, voters: ["x", "y"], champion: 0, next: 1,
    votes: {}, eliminated: [], round: 1, tied: false, complete: false };
  assert.throws(() => castVote(initial, "z", "a"), /eligible/);
  let game = castVote(initial, "x", "a");
  assert.throws(() => castVote(game, "x", "b"), /already voted/);
  game = castVote(game, "y", "b");
  assert.equal(game.tied, true);
  assert.equal(game.round, 2);
  assert.deepEqual(game.votes, {});
  game = castVote(game, "x", "b");
  game = castVote(game, "y", "b");
  assert.equal(game.champion, 1);
  assert.deepEqual(game.eliminated, [candidates[0]]);
  assert.throws(() => castVote(game, "x", "a"), /matchup has changed/);
  game = castVote(game, "x", "c");
  game = castVote(game, "y", "c");
  assert.equal(game.complete, true);
  assert.equal(game.candidates[game.champion].id, "c");
  assert.deepEqual(game.eliminated.map((item) => item.id), ["a", "b"]);
});

test("each bracket round pairs everyone except one random bye for odd counts", () => {
  for (let count = 2; count <= 17; count++) {
    const candidates = Array.from({ length: count }, (_, i) => ({ id: String(i) }));
    let game = createBracketGame(candidates, ["voter"], () => 0);
    const initial = game.matches.filter((match) => match.round === 0);
    assert.equal(initial.filter((match) => match.bye).length, count % 2);
    assert.deepEqual(initial.flatMap((match) => [match.first, match.second]).filter((i) => i !== null).sort((a, b) => a - b),
      candidates.map((_, i) => i));
    if (count > 2) assert.notEqual(initial[0].first, 0);
    let played = 0;
    let seenRound = -1;
    let remaining = count;
    while (!game.complete) {
      const match = currentBracketMatch(game);
      assert.ok(match);
      assert.ok(game.matches.filter((item) => item.round < match.round).every((item) => item.complete));
      if (seenRound !== match.round) {
        const round = game.matches.filter((item) => item.round === match.round);
        assert.equal(round.length, Math.ceil(remaining / 2));
        assert.equal(round.filter((item) => item.bye).length, remaining % 2);
        const entrants = round.flatMap((item) => [item.first, item.second]).filter((value) => value !== null);
        assert.equal(entrants.length, remaining);
        assert.equal(new Set(entrants).size, remaining);
        remaining = Math.ceil(remaining / 2);
        seenRound = match.round;
      }
      const winner = game.candidates[match.first].id;
      const previous = game;
      game = castBracketVote(game, "voter", winner, () => 0);
      assert.equal(previous.matches.find((item) => item.id === match.id).complete, false);
      played++;
    }
    assert.equal(played, count - 1);
    assert.equal(currentBracketMatch(game), null);
    assert.ok(game.candidates[game.matches[game.matches.length - 1].winner]);
    assert.throws(() => castBracketVote(game, "voter", "0"), /finished/);
  }
});

test("ten entrants all play first, then a random bye is drawn before the five-entrant round", () => {
  const candidates = Array.from({ length: 10 }, (_, i) => ({ id: String(i) }));
  let game = createBracketGame(candidates, ["voter"], () => 0);
  assert.equal(game.matches.filter((match) => match.round === 0 && !match.bye).length, 5);
  assert.ok(game.matches.filter((match) => match.round > 0).every((match) => match.first === null && !match.bye));
  const winners = [];
  for (let i = 0; i < 5; i++) {
    const match = currentBracketMatch(game);
    winners.push(match.first);
    game = castBracketVote(game, "voter", game.candidates[match.first].id, () => 0.99);
  }
  const nextRound = game.matches.filter((match) => match.round === 1);
  assert.equal(nextRound.filter((match) => match.bye).length, 1);
  assert.equal(nextRound.find((match) => match.bye).winner, winners[4]);
  assert.equal(nextRound.filter((match) => !match.bye).length, 2);
});

test("bracket voting enforces eligibility, detects stale choices and revotes ties", () => {
  const candidates = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const initial = createBracketGame(candidates, ["x", "y"], () => 0);
  const match = currentBracketMatch(initial);
  const first = candidates[match.first].id;
  const second = candidates[match.second].id;
  const bye = initial.matches.find((item) => item.bye);
  assert.throws(() => castBracketVote(initial, "z", first), /eligible/);
  assert.throws(() => castBracketVote(initial, "x", candidates[bye.first].id), /matchup has changed/);
  let game = castBracketVote(initial, "x", first);
  assert.throws(() => castBracketVote(game, "x", second), /already voted/);
  game = castBracketVote(game, "y", second);
  assert.equal(currentBracketMatch(game).tied, true);
  assert.equal(currentBracketMatch(game).attempt, 2);
  assert.deepEqual(currentBracketMatch(game).votes, {});
  game = castBracketVote(game, "x", second);
  game = castBracketVote(game, "y", second);
  const final = currentBracketMatch(game);
  assert.equal(final.round, 1);
  assert.deepEqual(new Set([final.first, final.second]), new Set([bye.first, match.second]));
});

test("a bracket needs voters and distinct candidates", () => {
  assert.throws(() => createBracketGame([{ id: "a" }], ["x"]), /two candidates/);
  assert.throws(() => createBracketGame([{ id: "a" }, { id: "b" }], []), /eligible voter/);
  assert.throws(() => createBracketGame([{ id: "a" }, { id: "a" }], ["x"]), /unique IDs/);
});

test("resetting a completed bracket preserves its draw and voters while clearing all progress", () => {
  const candidates = Array.from({ length: 5 }, (_, i) => ({ id: String(i) }));
  const initial = { ...createBracketGame(candidates, ["x", "y"], () => 0), start: "2025-11", type: "albums" };
  let game = initial;
  while (!game.complete) {
    const match = currentBracketMatch(game);
    const winner = game.candidates[match.first].id;
    game = castBracketVote(game, "x", winner);
    game = castBracketVote(game, "y", winner);
  }
  const reset = resetBracketGame(game, "x", isModerator);
  assert.deepEqual(reset.matches, initial.matches);
  assert.deepEqual(reset.candidates, candidates);
  assert.deepEqual(reset.voters, ["x", "y"]);
  assert.equal(reset.start, "2025-11");
  assert.equal(reset.type, "albums");
  assert.equal(reset.complete, false);
  assert.equal(reset.revision, game.revision + 1);
  assert.equal(reset.resetVersion, 1);
  assert.equal(game.complete, true);
  assert.throws(() => resetBracketGame(game, "y", isModerator), /moderators/);
  assert.throws(() => resetBracketGame(game, "x"), /moderators/);
  assert.deepEqual(resetBracketGame(game, "moderator", isModerator).voters, ["x", "y"]);
});

test("reset supports older saved revisions and refuses an invalid first-round draw", () => {
  const original = createBracketGame([{ id: "a" }, { id: "b" }, { id: "c" }], ["x"], () => 0);
  const { revision, resetVersion, ...older } = original;
  const reset = resetBracketGame(older, "x", isModerator);
  assert.equal(reset.revision, 1);
  assert.equal(reset.resetVersion, 1);
  assert.deepEqual(reset.matches, original.matches);
  const invalid = { ...older, matches: older.matches.map((match, index) =>
    index === 1 ? { ...match, first: older.matches[0].first } : match) };
  assert.throws(() => resetBracketGame(invalid, "x", isModerator), /invalid first-round draw/);
});

test("reset converts a previous-format bracket only when explicitly requested", () => {
  const candidates = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const match = (round, position, first, second, bye = false) => ({
    id: `${round}-${position}`, round, position, first, second,
    winner: bye ? first : null, complete: bye, bye, votes: {}, attempt: 1, tied: false,
  });
  const old = {
    format: "single-elimination-v1", candidates, voters: ["x"], complete: false,
    matches: [match(0, 0, 0, null, true), match(0, 1, 1, 2), match(1, 0, 0, null)],
  };
  const before = structuredClone(old);
  const playable = castBracketVote(old, "x", "b");
  assert.equal(currentBracketMatch(playable).round, 1);
  assert.deepEqual(old, before);
  const reset = resetBracketGame(old, "x", isModerator, () => 0);
  assert.equal(reset.format, "single-elimination-v2");
  assert.equal(reset.matches.filter((item) => item.round === 0 && item.bye).length, 1);
  assert.deepEqual(reset.candidates, candidates);
  assert.deepEqual(reset.voters, ["x"]);
  assert.equal(reset.resetVersion, 1);
  assert.deepEqual(old, before);
});
