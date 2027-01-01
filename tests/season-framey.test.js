const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const SeasonCore = require("../season-core");
const SeasonDurations = require("../season-durations");
const loadAlbumCover = require("../cover-art");

class Node {
  constructor() {
    this.children = [];
    this.className = "";
    this.attributes = {};
    this.dataset = {};
    this.style = { setProperty(name, value) { this[name] = value; } };
    this.handlers = {};
    this.textContent = "";
    this.clientWidth = 100;
    this.scrollLeft = 0;
    this.classList = {
      add: (...names) => this.updateClasses(names, true),
      remove: (...names) => this.updateClasses(names, false),
      contains: (name) => this.className.split(/\s+/).includes(name),
    };
  }
  updateClasses(names, add) {
    const classes = new Set(this.className.split(/\s+/).filter(Boolean));
    names.forEach((name) => add ? classes.add(name) : classes.delete(name));
    this.className = [...classes].join(" ");
  }
  append(...nodes) {
    for (const node of nodes) {
      node.remove();
      node.parent = this;
      this.children.push(node);
    }
  }
  appendChild(node) { this.append(node); }
  prepend(node) {
    node.remove();
    node.parent = this;
    this.children.unshift(node);
  }
  remove() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  replaceWith(node) {
    const index = this.parent.children.indexOf(this);
    node.remove();
    node.parent = this.parent;
    this.parent.children[index] = node;
    this.parent = null;
  }
  replaceChildren(...nodes) {
    this.children.forEach((node) => { node.parent = null; });
    this.children = [];
    this.append(...nodes);
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, handler) { this.handlers[name] = handler; }
  click() { if (!this.disabled) return this.handlers.click(); }
  querySelector(selector) {
    return this.children.flatMap((child) => [child, ...child.descendants()])
      .find((child) => child.classList.contains(selector.slice(1))) || null;
  }
  querySelectorAll(selector) {
    return this.descendants().filter((child) => child.classList.contains(selector.slice(1)));
  }
  contains(node) { return node === this || this.descendants().includes(node); }
  descendants() { return this.children.flatMap((child) => [child, ...child.descendants()]); }
  getBoundingClientRect() {
    const left = (this.parent?.parent?.children.indexOf(this.parent) || 0) * 100;
    const height = this.testHeight ?? 80;
    return { left, right: left + 80, top: 0, bottom: height, width: 80, height };
  }
  scrollIntoView() { this.scrollCalls = (this.scrollCalls || 0) + 1; }
  scrollTo({ left }) { this.scrollLeft = left; }
  focus() {
    this.focused = true;
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }
  animate(frames, options) { this.animation = { frames, options }; }
  get lastElementChild() { return this.children[this.children.length - 1]; }
  get parentNode() { return this.parent || null; }
}

function createFrameys(albums, reducedMotion = false, db = null, participants = []) {
  const nodes = new Map();
  const timers = new Map();
  const errors = [];
  const moderators = new Set(["x", "y", "moderator"]);
  const documentHandlers = new Map();
  let nextTimer = 0;
  const document = {
    createElement: () => Object.assign(new Node(), { ownerDocument: document }),
    createElementNS: () => Object.assign(new Node(), { ownerDocument: document }),
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, new Node());
      return nodes.get(id);
    },
    querySelectorAll(selector) {
      if (selector !== ".season-highlight-dot") return [];
      return Array.from({ length: 11 }, (_, i) => this.getElementById(`testHighlightDot${i}`));
    },
    addEventListener(name, callback) {
      if (!documentHandlers.has(name)) documentHandlers.set(name, new Set());
      documentHandlers.get(name).add(callback);
    },
    removeEventListener(name, callback) { documentHandlers.get(name)?.delete(callback); },
    dispatchEvent(event) { documentHandlers.get(event.type)?.forEach((callback) => callback(event)); },
  };
  const context = {
    document, SeasonCore, SeasonDurations, loadAlbumCover, db, URL,
    console: { error: (...args) => errors.push(args), warn: (...args) => console.warn(...args) },
    currentUser: { email: "x" },
    auth: { currentUser: { email: "x" }, onAuthStateChanged(callback) { this.callback = callback; } },
    isModerator: (email) => moderators.has(email),
    isTrackPreviewMode: () => false,
    getMonthKey: () => "2026-12",
    extractYouTubeVideoId: (url) => url.match(/(?:youtu\.be\/|[?&]v=)([a-zA-Z0-9_-]{11})/)?.[1] || "",
    window: { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: reducedMotion }) },
    setTimeout(callback, delay) {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    getAnimalEmojiForUser: () => "*",
    addRatingIndicator(row, rating) {
      const indicator = new Node();
      indicator.textContent = String(rating);
      row.append(indicator);
    },
  };
  vm.createContext(context);
  const source = fs.readFileSync(require.resolve("../season.js"), "utf8")
    .replace("  function stopListeners() {",
      "  globalThis.testHooks = { setSeason(value) { season = value; }, renderStats, makeBracketGame, makeLegacyGame, makeGameFlow };\n  function stopListeners() {");
  vm.runInContext(source, context);
  context.testHooks.setSeason({
    start: "2025-11", end: "2025-11", albums, participants, voters: ["x", "y"], durations: new Map(), frameyTimers: [],
    summary: SeasonCore.summarize(albums, "2026-12"),
    genres: SeasonDurations.summarizeGenres(albums),
  });
  context.testHooks.renderStats();
  return { nodes, timers, errors, moderators, context, ...context.testHooks };
}

function rated(id, title, rating) {
  return { id, title, monthKey: "2025-11", albumRatings: { user: rating } };
}

test("season covers retry YouTube artwork and fall back to the first track", () => {
  const album = {
    ...rated("a", "Album", 9),
    coverUrl: "https://i.ytimg.com/vi/cover/maxresdefault.jpg",
    tracks: [{ videoId: "track" }],
  };
  const app = createFrameys([album]);
  const highlights = app.nodes.get("seasonHighlights");
  const collage = highlights.children[0].querySelector(".season-album-collage-cover");
  const framey = highlights.children[9].querySelector(".season-result-cover");
  for (const cover of [collage, framey]) {
    const image = cover.children[0];
    assert.equal(image.src, album.coverUrl);
    assert.notEqual(image.loading, "lazy");
    for (const quality of ["sddefault", "hqdefault", "mqdefault", "default"]) {
      image.handlers.error();
      assert.equal(image.src, `https://i.ytimg.com/vi/cover/${quality}.jpg`);
    }
    image.handlers.error();
    assert.equal(image.src, "https://i.ytimg.com/vi/track/hqdefault.jpg");
  }
});

test("season covers use a track image when no cover URL exists", () => {
  const app = createFrameys([
    { ...rated("a", "Album", 9), tracks: [{ videoId: "track" }] },
    rated("b", "No artwork", 8),
  ]);
  const covers = app.nodes.get("seasonHighlights").children[0]
    .descendants().filter((node) => node.classList.contains("season-album-collage-cover"));
  assert.equal(covers[0].children[0].src, "https://i.ytimg.com/vi/track/hqdefault.jpg");
  assert.equal(covers[1].children.length, 0);
});

test("an expired non-YouTube cover falls back to the track and then a placeholder", () => {
  const app = createFrameys([{
    ...rated("a", "Album", 9),
    coverUrl: "https://example.test/expired.jpg",
    tracks: [{ videoId: "track" }],
  }]);
  const cover = app.nodes.get("seasonHighlights").children[0].querySelector(".season-album-collage-cover");
  const image = cover.children[0];
  image.handlers.error();
  assert.equal(image.src, "https://i.ytimg.com/vi/track/hqdefault.jpg");
  image.handlers.error();
  assert.equal(cover.children.length, 0);
});

function mockDatabase(entries = []) {
  const documents = new Map(entries);
  const subscribers = new Map();
  let nextId = 0;
  const snapshot = (id) => {
    const data = documents.get(id);
    return { exists: documents.has(id), data: () => data };
  };
  const db = {
    collection() {
      return {
        where() {
          return {
            where() {
              return { async get() { return { docs: [] }; } };
            },
          };
        },
        doc(id) {
          if (!id) id = `generated-${++nextId}`;
          return {
            id,
            onSnapshot(options, callback, onError) {
              if (typeof options === "function") {
                onError = callback;
                callback = options;
              }
              if (!subscribers.has(id)) {
                const callbacks = new Set();
                const errors = new Set();
                const notify = (value) => callbacks.forEach((handler) => handler(value));
                notify.callbacks = callbacks;
                notify.errors = errors;
                notify.error = (error) => errors.forEach((handler) => handler(error));
                subscribers.set(id, notify);
              }
              subscribers.get(id).callbacks.add(callback);
              if (onError) subscribers.get(id).errors.add(onError);
              callback(snapshot(id));
              return () => {
                subscribers.get(id)?.callbacks.delete(callback);
                if (onError) subscribers.get(id)?.errors.delete(onError);
              };
            },
            async set(data) {
              documents.set(id, data);
              subscribers.get(id)?.(snapshot(id));
            },
          };
        },
      };
    },
    async runTransaction(work) {
      let written;
      await work({
        async get(ref) { return snapshot(ref.id); },
        set(ref, data) { written = { id: ref.id, data }; },
      });
      if (written) {
        documents.set(written.id, written.data);
        subscribers.get(written.id)?.(snapshot(written.id));
      }
    },
  };
  return { db, documents, subscribers, snapshot };
}

function drawButton(body) {
  return body.children.find((node) => node.classList.contains("season-exclusion-picker"))
    .children.find((node) => node.textContent === "Draw bracket");
}

function selectExclusions(picker, indexes) {
  const inputs = picker.descendants().filter((node) => node.type === "checkbox");
  indexes.forEach((index) => {
    inputs[index].checked = true;
    inputs[index].handlers.change();
  });
  return inputs;
}

test("track bracket playback is independent of selection and votes", async () => {
  const album = {
    ...rated("album", "Album", 9),
    tracks: [
      { position: 1, title: "First", videoId: "abc123DEF45" },
      { position: 2, title: "Second", linkUrl: "https://example.test/track" },
      { position: 3, title: "Third", linkUrl: "javascript:alert(1)" },
    ],
    trackRatings: {
      a: { favorite: "1-First" },
      b: { favorite: "2-Second" },
      c: { favorite: "3-Third" },
    },
  };
  const { db, documents, subscribers, snapshot } = mockDatabase();
  const app = createFrameys([album], false, db);
  const container = new Node();
  app.makeBracketGame("favorites", container);
  const box = container.children[0];
  const body = box.children[1];
  const player = box.children[2];
  const picker = body.querySelector(".season-exclusion-picker");
  const controls = picker.descendants().filter((node) => node.classList.contains("season-track-play"));
  assert.equal(controls.length, 3);
  assert.equal(controls[1].href, "https://example.test/track");
  assert.equal(controls[1].target, "_blank");
  assert.equal(controls[2].disabled, true);
  controls[0].click();
  assert.ok(!player.classList.contains("hidden"));
  assert.equal(player.attributes["aria-label"], "Track player");
  assert.equal(player.attributes["aria-modal"], undefined);
  assert.equal(player.scrollCalls, undefined);
  assert.equal(player.children[2].src, "https://www.youtube.com/embed/abc123DEF45?autoplay=1&playsinline=1&rel=0");
  assert.equal(documents.size, 0);
  assert.ok(picker.descendants().filter((node) => node.type === "checkbox").every((node) => !node.checked));
  selectExclusions(picker, [2]);
  await drawButton(body).click();
  const key = "2025-11_2025-11_favorites_bracket";
  const game = documents.get(key);
  const matchup = body.descendants().filter((node) => node.classList.contains("season-match-choice"));
  assert.equal(matchup.length, 2);
  const bracket = body.querySelector(".season-bracket");
  assert.equal(bracket.descendants().filter((node) => node.classList.contains("season-track-play")).length, 2);
  const first = matchup.find((row) => row.children[0].textContent.includes("First"));
  first.children[1].click();
  const iframe = player.children[2];
  await first.children[0].click();
  assert.equal(player.children[2], iframe);
  assert.equal(Object.keys(SeasonCore.currentBracketMatch(documents.get(key)).votes).length, 1);
  subscribers.get(key)(snapshot(key));
  assert.equal(player.children[2], iframe);
  player.children[1].click();
  assert.ok(player.classList.contains("hidden"));
  assert.equal(player.children.length, 0);
  assert.equal(game.candidates.length, 3);
});

test("old track games resolve YouTube links without changing saved candidates", () => {
  const album = {
    ...rated("album", "Album", 9),
    tracks: [{ position: 1, title: "First", url: "https://youtu.be/abc123DEF45" }],
    trackRatings: { a: { leastFavorite: "1-First" } },
  };
  const candidate = SeasonCore.summarize([album], "2026-12").worstCandidates[0];
  const key = "2025-11_2025-11_worst";
  const previous = { candidates: [candidate, { ...candidate, id: "missing" }], voters: ["x", "y"],
    champion: 0, next: 1, votes: {}, eliminated: [], round: 1, tied: false, complete: false };
  const { db, documents } = mockDatabase([[key, previous]]);
  const app = createFrameys([album], false, db);
  const container = new Node();
  app.makeLegacyGame("worst", container);
  const box = container.children[0];
  const controls = box.children[1].descendants().filter((node) => node.classList.contains("season-track-play"));
  controls[0].click();
  assert.equal(box.children[2].children[2].src, "https://www.youtube.com/embed/abc123DEF45?autoplay=1&playsinline=1&rel=0");
  assert.equal(controls[1].disabled, true);
  assert.equal(documents.get(key), previous);
  app.nodes.get("seasonClose").click();
  assert.equal(box.children[2].children.length, 0);
});

test("playing another bracket entry replaces the player and closing the season stops it", async () => {
  const album = {
    ...rated("album", "Album", 9),
    tracks: [
      { position: 1, title: "First", videoId: "abc123DEF45" },
      { position: 2, title: "Second", videoId: "xyz987DEF45" },
    ],
    trackRatings: { a: { favorite: "1-First" }, b: { favorite: "2-Second" } },
  };
  const { db } = mockDatabase();
  const app = createFrameys([album], false, db);
  const container = new Node();
  app.makeBracketGame("favorites", container);
  const box = container.children[0];
  const body = box.children[1];
  const player = box.children[2];
  await drawButton(body).click();
  const bracket = body.querySelector(".season-bracket");
  const controls = bracket.descendants().filter((node) => node.classList.contains("season-track-play"));
  app.nodes.get("seasonGamesTab").click();
  controls[0].click();
  const first = player.children[2];
  controls[1].click();
  assert.notEqual(player.children[2], first);
  assert.notEqual(player.children[2].src, first.src);
  app.nodes.get("seasonStatsTab").click();
  assert.ok(player.classList.contains("hidden"));
  controls[0].click();
  app.nodes.get("seasonClose").click();
  assert.equal(player.children.length, 0);
  assert.ok(player.classList.contains("hidden"));
});

test("season sections separate stats, awards and games while preserving carousel and reveal state", () => {
  const app = createFrameys([rated("a", "Alpha", 9)], true);
  const track = app.nodes.get("seasonHighlights");
  const visibleSlides = () => track.children.filter((slide) => !slide.classList.contains("hidden"));
  const dots = app.context.document.querySelectorAll(".season-highlight-dot");
  app.nodes.get("seasonStatsTab").click();
  assert.equal(visibleSlides().length, 6);
  assert.equal(dots.filter((dot) => !dot.classList.contains("hidden")).length, 6);
  assert.equal(app.nodes.get("seasonGamesPanel").classList.contains("hidden"), true);
  app.nodes.get("seasonHighlightNext").click();
  assert.match(app.nodes.get("seasonHighlightPosition").textContent, /^2 \/ 6/);

  app.nodes.get("seasonAwardsTab").click();
  assert.equal(visibleSlides().length, 5);
  assert.equal(dots.filter((dot) => !dot.classList.contains("hidden")).length, 5);
  assert.equal(app.nodes.get("seasonAwardsTab").attributes["aria-pressed"], "true");
  assert.match(app.nodes.get("seasonHighlightPosition").textContent, /^1 \/ 5/);
  for (let i = 0; i < 3; i++) app.nodes.get("seasonHighlightNext").click();
  const award = track.children[9];
  award.children[1].children[1].click();
  assert.ok(!award.children[1].children[3].classList.contains("hidden"));
  app.nodes.get("seasonGamesTab").click();
  assert.equal(app.nodes.get("seasonHighlightsPanel").classList.contains("hidden"), true);
  assert.equal(app.nodes.get("seasonGamesPanel").classList.contains("hidden"), false);
  assert.equal(app.nodes.get("seasonGamesTab").attributes["aria-pressed"], "true");
  app.nodes.get("seasonAwardsTab").click();
  assert.equal(track.children[9], award);
  assert.ok(!award.children[1].children[3].classList.contains("hidden"));
  assert.match(app.nodes.get("seasonHighlightPosition").textContent, /^4 \/ 5/);
  assert.equal(track.scrollLeft, 300);
  track.handlers.keydown({ target: track, currentTarget: track, key: "End", preventDefault() {} });
  assert.match(app.nodes.get("seasonHighlightPosition").textContent, /^5 \/ 5/);
  assert.equal(app.nodes.get("seasonHighlightNext").disabled, false);
  track.scrollLeft = 200;
  track.handlers.scroll({ currentTarget: track });
  assert.match(app.nodes.get("seasonHighlightPosition").textContent, /^3 \/ 5/);
  app.nodes.get("seasonStatsTab").click();
  assert.match(app.nodes.get("seasonHighlightPosition").textContent, /^2 \/ 6/);
  assert.equal(track.scrollLeft, 100);
});

test("the last slide continues to the next section and starts awards at the beginning", () => {
  const app = createFrameys([rated("a", "Alpha", 9)], true);
  const track = app.nodes.get("seasonHighlights");
  const next = app.nodes.get("seasonHighlightNext");
  const end = () => track.handlers.keydown({ target: track, currentTarget: track, key: "End", preventDefault() {} });
  app.nodes.get("seasonAwardsTab").click();
  app.nodes.get("seasonHighlightNext").click();
  app.nodes.get("seasonStatsTab").click();
  end();
  assert.equal(next.disabled, false);
  assert.equal(next.textContent, "Next: Awards →");
  assert.equal(next.attributes["aria-controls"], "seasonHighlightsPanel");
  next.click();
  assert.equal(app.nodes.get("seasonAwardsTab").attributes["aria-pressed"], "true");
  assert.equal(app.nodes.get("seasonAwardsTab").focused, true);
  assert.match(app.nodes.get("seasonHighlightPosition").textContent, /^1 \/ 5/);
  assert.equal(next.textContent, "Next →");
  assert.equal(next.attributes["aria-controls"], "seasonHighlights");
  end();
  assert.equal(next.textContent, "Next: Games →");
  assert.equal(next.attributes["aria-controls"], "seasonGamesPanel");
  next.click();
  assert.equal(app.nodes.get("seasonGamesTab").attributes["aria-pressed"], "true");
  assert.equal(app.nodes.get("seasonGamesTab").focused, true);
  assert.equal(app.nodes.get("seasonGamesPanel").classList.contains("hidden"), false);
  assert.equal(app.nodes.get("seasonHighlightsPanel").classList.contains("hidden"), true);
  assert.equal(app.nodes.get("seasonPage").scrollCalls, 2);
});

test("carousel height follows the active slide and its changing content", () => {
  const app = createFrameys([rated("a", "Alpha", 9)]);
  const track = app.nodes.get("seasonHighlights");
  let observer;
  app.context.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observer = this; }
    observe(target) { this.target = target; }
    disconnect() { this.target = null; }
  };
  track.children[1].testHeight = 340;
  track.children[5].testHeight = 1600;
  app.nodes.get("seasonHighlightNext").click();
  assert.equal(track.style.height, "340px");
  assert.equal(observer.target, track.children[1]);
  track.children[1].testHeight = 470;
  observer.callback();
  assert.equal(track.style.height, "470px");
  app.nodes.get("seasonAwardsTab").click();
  assert.equal(track.style.height, "80px");
  assert.equal(observer.target, track.children[6]);
  app.nodes.get("seasonStatsTab").click();
  assert.equal(track.style.height, "470px");
  app.nodes.get("seasonClose").click();
  assert.equal(observer.target, null);
  assert.equal(track.style.height, "");
});

test("reveals the first-place award before the other monthly placement statistics", () => {
  const app = createFrameys([
    { ...rated("a", "Alpha", 9), addedBy: "a", addedByName: "Alice" },
    { ...rated("b", "Beta", 9), addedBy: "b", addedByName: "Bob" },
    { ...rated("c", "Charlie", 7), addedBy: "c", addedByName: "Carol" },
    { ...rated("d", "Delta", 5), addedBy: "d", addedByName: "Dave" },
  ], false, null, [
    { email: "a", name: "Alice", picture: "https://example.test/alice.png", monthKey: "2025-11" },
    { email: "b", name: "Bob", monthKey: "2025-11" },
    { email: "c", name: "Carol", monthKey: "2025-11" },
    { email: "d", name: "Dave", monthKey: "2025-11" },
    { email: "e", name: "Eve", monthKey: "2025-11" },
    { email: "hidden", name: "Hidden", monthKey: "2027-01" },
  ]);
  const slide = app.nodes.get("seasonHighlights").children[10];
  assert.equal(slide.children[0].children[0].textContent, "Monthly placement leader");
  const [nominees, button, status, results] = slide.children[1].children;
  assert.deepEqual(nominees.children.map((row) => row.children[1].children[0].textContent), ["Alice", "Bob", "Carol", "Dave", "Eve"]);
  assert.equal(nominees.children[0].children[0].children[0].src, "https://example.test/alice.png");
  nominees.children[0].children[0].children[0].handlers.error();
  assert.equal(nominees.children[0].children[0].children[0].textContent, "*");
  assert.equal(nominees.children[1].children[0].children[0].textContent, "*");
  assert.ok(results.classList.contains("hidden"));
  button.click();
  assert.ok(nominees.classList.contains("season-framey-concealing"));
  [...app.timers.values()].find(({ delay }) => delay === 400).callback();
  assert.equal(nominees.children[0].children[1].children[0].textContent, "Alice");
  assert.ok(nominees.classList.contains("season-framey-revealing"));
  assert.ok(results.classList.contains("hidden"));
  [...app.timers.values()].find(({ delay }) => delay === 2600).callback();
  assert.ok(nominees.classList.contains("season-framey-unblur"));
  [...app.timers.values()].find(({ delay }) => delay === 4100).callback();
  assert.ok(nominees.classList.contains("hidden"));
  assert.ok(!results.classList.contains("hidden"));
  const groups = results.children.slice(0, 3);
  assert.deepEqual(groups.map((group) => group.children[0].textContent),
    ["Most 1st places", "Most 2nd places", "Most 3rd places"]);
  assert.deepEqual(groups.map((group) => group.descendants().filter((node) =>
    node.classList.contains("season-placement-crown")).length), [2, 0, 0]);
  assert.deepEqual(groups.map((group) => group.lastElementChild.textContent), ["1 album each", "1 album", "1 album"]);
  const breakdown = results.children[3];
  assert.equal(breakdown.children[0].textContent, "Placements by member");
  const table = breakdown.children[1].children[0];
  assert.deepEqual(table.children[0].children[0].children.map((cell) => cell.textContent), ["Member", "1st", "2nd", "3rd"]);
  assert.deepEqual(table.children[1].children.map((row) => [
    row.children[0].children[0].children[1].textContent,
    ...row.children.slice(1).map((cell) => cell.textContent),
  ]), [
    ["Alice", "1", "0", "0"], ["Bob", "1", "0", "0"], ["Carol", "0", "1", "0"],
    ["Dave", "0", "0", "1"], ["Eve", "0", "0", "0"],
  ]);
  assert.match(status.textContent, /Full results/);
  app.renderStats();
  assert.equal(app.nodes.get("seasonHighlights").children[10], slide);
});

test("placement award supports reduced motion and unavailable first-place results", () => {
  const app = createFrameys([{ ...rated("a", "Alpha", 9), addedBy: "a", addedByName: "Alice" }], true);
  const body = app.nodes.get("seasonHighlights").children[10].children[1];
  body.children[1].click();
  assert.ok(body.children[0].classList.contains("hidden"));
  assert.ok(!body.children[3].classList.contains("hidden"));
  assert.equal(app.timers.size, 0);
  const empty = createFrameys([
    rated("b", "Unattributed", 9),
    { ...rated("c", "Second", 8), addedBy: "c", addedByName: "Carol" },
  ]);
  const emptyBody = empty.nodes.get("seasonHighlights").children[10].children[1];
  assert.equal(emptyBody.children[0].textContent, "No qualifying first-place albums yet.");
  assert.ok(!emptyBody.children[1].classList.contains("hidden"));
  assert.equal(emptyBody.children[1].children[1].children[1].children[1].textContent, "Carol");
});

test("reveals tied winners in place after the animation and preserves it on rerender", () => {
  const app = createFrameys([rated("z", "Zulu", 9), rated("a", "Alpha", 9), rated("b", "Beta", 7), rated("c", "Charlie", 5)]);
  const track = app.nodes.get("seasonHighlights");
  assert.equal(track.children.length, 11);
  const slide = track.children[9];
  const body = slide.children[1];
  const [contenders, button, status, results] = body.children;
  assert.ok(results.classList.contains("hidden"));
  assert.equal(contenders.children.length, 4);
  vm.runInContext("Math.random = () => 0", app.context);
  button.click();
  assert.equal(track.children[9], slide);
  assert.equal(button.disabled, true);
  assert.equal(contenders.attributes["aria-hidden"], "true");
  assert.ok(contenders.classList.contains("season-framey-concealing"));
  assert.ok(!contenders.classList.contains("season-framey-revealing"));
  assert.equal(contenders.children[3].children[1].children[0].textContent, "Zulu");
  assert.deepEqual([...app.timers.values()].map(({ delay }) => delay), [400]);
  [...app.timers.values()].find(({ delay }) => delay === 400).callback();
  assert.ok(!contenders.classList.contains("season-framey-concealing"));
  assert.ok(contenders.classList.contains("season-framey-revealing"));
  assert.equal(contenders.children[0].children[1].children[0].textContent, "Zulu");
  assert.match(contenders.children[0].children[0].animation.frames[0].transform, /translate\(200px, 0px\)/);
  assert.ok(contenders.children.every((row) => row.children[0].animation.options.duration === 2600));
  assert.deepEqual([...app.timers.values()].map(({ delay }) => delay), [400, 2600, 4100]);
  app.renderStats();
  assert.equal(track.children[9], slide);
  [...app.timers.values()].find(({ delay }) => delay === 2600).callback();
  assert.ok(contenders.classList.contains("season-framey-unblur"));
  assert.ok(body.children.some((node) => node.classList.contains("season-framey-celebrate")));
  [...app.timers.values()].find(({ delay }) => delay === 4100).callback();
  assert.ok(contenders.classList.contains("hidden"));
  assert.ok(!contenders.classList.contains("season-framey-revealing"));
  assert.ok(!results.classList.contains("hidden"));
  assert.equal(results.children[0].children[0].textContent, "Winners · 1st place");
  assert.equal(results.children[0].children[1].children.length, 2);
  assert.equal(results.children[1].children[0].textContent, "2nd place");
  assert.equal(results.children[2].children[0].textContent, "3rd place");
  assert.match(status.textContent, /Full results/);
});

test("reduced motion reveals immediately and empty awards have no reveal button", () => {
  const app = createFrameys([rated("a", "Album", 8)], true);
  const body = app.nodes.get("seasonHighlights").children[9].children[1];
  body.children[1].click();
  assert.ok(body.children[0].classList.contains("hidden"));
  assert.ok(!body.children[3].classList.contains("hidden"));
  assert.equal(app.timers.size, 0);

  const empty = createFrameys([]);
  const emptyBody = empty.nodes.get("seasonHighlights").children[9].children[1];
  assert.equal(emptyBody.children.length, 1);
  assert.equal(emptyBody.children[0].textContent, "No rated albums yet.");
});

test("shared brackets preserve previous games and reject stale matchup votes", async () => {
  const albums = [
    rated("a", "Alpha", 9),
    { ...rated("b", "Beta", 8), monthKey: "2025-12" },
    { ...rated("c", "Charlie", 7), monthKey: "2026-01" },
    { ...rated("d", "Delta", 6), monthKey: "2026-02" },
  ];
  const legacyKey = "2025-11_2025-11_albums";
  const bracketKey = `${legacyKey}_bracket`;
  const legacy = { candidates: albums, voters: ["x", "y"], champion: 0, next: 1,
    votes: {}, eliminated: [], round: 1, tied: false, complete: false };
  const { db, documents, subscribers, snapshot } = mockDatabase([[legacyKey, legacy]]);
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  app.makeLegacyGame("albums", container);
  assert.equal(container.children.length, 2);
  assert.match(container.children[1].children[0].textContent, /Previous game/);
  const bracketBody = container.children[0].children[1];
  await drawButton(bracketBody).click();
  assert.equal(documents.get(bracketKey).format, "single-elimination-v4");
  assert.equal(documents.get(legacyKey), legacy);
  const bracket = bracketBody.children.find((child) => child.classList.contains("season-bracket"));
  const columns = bracket.children[0].children.slice(1);
  assert.deepEqual(columns.map((column) => column.children[0].textContent), ["Semifinals", "Final", "Semifinals"]);
  const match = SeasonCore.currentBracketMatch(documents.get(bracketKey));
  const voteButtons = bracketBody.children.filter((child) => child.classList.contains("season-choice"));
  const staleButton = voteButtons[1];
  await voteButtons[0].click();
  app.context.currentUser.email = "y";
  app.context.auth.currentUser.email = "y";
  app.moderators.delete("y");
  subscribers.get(bracketKey)(snapshot(bracketKey));
  await bracketBody.children.find((child) => child.classList.contains("season-choice") &&
    child.textContent.startsWith(albums[match.first].title)).click();
  const second = SeasonCore.currentBracketMatches(documents.get(bracketKey))[1];
  const secondTitle = albums[second.first].title;
  await bracketBody.children.find((child) => child.classList.contains("season-choice") &&
    child.textContent.startsWith(secondTitle)).click();
  app.context.currentUser.email = "x";
  app.context.auth.currentUser.email = "x";
  subscribers.get(bracketKey)(snapshot(bracketKey));
  await bracketBody.children.find((child) => child.classList.contains("season-choice") &&
    child.textContent.startsWith(secondTitle)).click();
  await bracketBody.children.find((child) => child.classList.contains("season-advance-round")).click();
  assert.notEqual(SeasonCore.currentBracketMatch(documents.get(bracketKey)).id, match.id);
  const afterVote = documents.get(bracketKey);
  await staleButton.click();
  assert.equal(documents.get(bracketKey), afterVote);
  assert.match(app.nodes.get("seasonStatus").textContent, /matchup has changed/i);
  assert.equal(app.errors.length, 1);
  assert.equal(documents.get(legacyKey), legacy);
  const legacyBody = container.children[1].children[1];
  await legacyBody.children.find((child) => child.classList.contains("season-choice")).click();
  assert.equal(documents.get(legacyKey).votes.x, "a");
  assert.equal(documents.get(bracketKey), afterVote);
  subscribers.get(bracketKey)(snapshot(bracketKey));
  const final = SeasonCore.currentBracketMatch(documents.get(bracketKey));
  const finalTitle = afterVote.candidates[final.first].title;
  await bracketBody.children.find((child) => child.classList.contains("season-choice") && child.textContent.startsWith(finalTitle)).click();
  app.context.currentUser.email = "y";
  app.context.auth.currentUser.email = "y";
  subscribers.get(bracketKey)(snapshot(bracketKey));
  await bracketBody.children.find((child) => child.classList.contains("season-choice") && child.textContent.startsWith(finalTitle)).click();
  assert.equal(documents.get(bracketKey).complete, false);
  app.context.currentUser.email = "x";
  app.context.auth.currentUser.email = "x";
  subscribers.get(bracketKey)(snapshot(bracketKey));
  await bracketBody.children.find((child) => child.classList.contains("season-advance-round")).click();
  assert.equal(documents.get(bracketKey).complete, true);
  assert.ok(bracketBody.children.some((child) => child.textContent.includes(`Framey: ${finalTitle}`)));
  app.context.showCustomConfirm = async () => true;
  app.context.currentUser.email = "x";
  subscribers.get(bracketKey)(snapshot(bracketKey));
  await bracketBody.children.find((child) => child.classList.contains("season-reset-bracket")).click();
  assert.equal(documents.get(bracketKey).complete, false);
  assert.equal(documents.get(legacyKey).votes.x, "a");
});

test("an existing bracket allows votes on every current-round match without waiting", async () => {
  const albums = Array.from({ length: 10 }, (_, i) =>
    ({ ...rated(String(i), `Album ${i}`, 5), monthKey: `2025-${String(i + 1).padStart(2, "0")}` }));
  let game = SeasonCore.createRoundBracketGame(albums, ["x", "y"], [], () => 0);
  const matches = SeasonCore.currentBracketMatches(game);
  game = SeasonCore.castBracketVote(game, "x", albums[matches[0].first].id, () => 0, matches[0].id);
  const key = "2025-11_2025-11_albums_bracket";
  const { db, documents, subscribers, snapshot } = mockDatabase([[key, game]]);
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  const choice = (match) => body.children.find((node) =>
    node.classList.contains("season-choice") && node.textContent.startsWith(albums[match.first].title + " ·"));
  assert.equal(body.children.filter((node) => node.classList.contains("season-match-heading")).length, 5);
  assert.equal(body.querySelector(".season-bracket").descendants()
    .filter((node) => node.classList.contains("season-bracket-current")).length, 5);
  assert.equal(choice(matches[0]).disabled, true);
  assert.equal(choice(matches[4]).disabled, false);
  await choice(matches[4]).click();
  assert.equal(documents.get(key).matches.find((match) => match.id === matches[4].id).votes.x, albums[matches[4].first].id);
  assert.equal(choice(matches[4]).disabled, true);
  assert.equal(choice(matches[1]).disabled, false);

  const staleButton = choice(matches[2]);
  game = SeasonCore.castBracketVote(documents.get(key), "y", albums[matches[2].first].id, () => 0, matches[2].id);
  documents.set(key, game);
  subscribers.get(key)(snapshot(key));
  await staleButton.click();
  assert.equal(documents.get(key).matches.find((match) => match.id === matches[2].id).complete, false);
  assert.equal(documents.get(key).matches.find((match) => match.id === matches[2].id).votes.x, albums[matches[2].first].id);
  assert.equal(documents.get(key).matches.find((match) => match.id === matches[0].id).votes.x, albums[matches[0].first].id);
  assert.equal(body.children.filter((node) => node.classList.contains("season-match-heading")).length, 5);
});

test("voters see and reset their choice until a moderator advances the round", async () => {
  const albums = Array.from({ length: 4 }, (_, i) =>
    ({ ...rated(String(i), `Album ${i}`, 5), monthKey: `2025-0${i + 1}` }));
  let game = SeasonCore.createRoundBracketGame(albums, ["x", "y", "z"], [], () => 0);
  const matches = SeasonCore.editableRoundMatches(game);
  for (const match of matches) {
    for (const voter of ["y", "z"]) game = SeasonCore.editRoundVote(game, voter, match.id, albums[match.first].id);
  }
  const key = "2025-11_2025-11_albums_bracket";
  const { db, documents, subscribers, snapshot } = mockDatabase([[key, game]]);
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  const choice = (match, slot) => body.children.find((node) =>
    node.classList.contains("season-choice") && node.textContent.startsWith(albums[match[slot]].title + " ·"));
  await choice(matches[0], "first").click();
  assert.equal(choice(matches[0], "first").attributes["aria-pressed"], "true");
  assert.ok(choice(matches[0], "first").classList.contains("season-choice-selected"));
  assert.ok(body.children.some((node) => node.textContent === `You picked: ${albums[matches[0].first].title}`));
  assert.equal(body.children.find((node) => node.classList.contains("season-advance-round")).disabled, true);
  await body.children.find((node) => node.classList.contains("season-reset-vote")).click();
  assert.deepEqual(documents.get(key).matches[0].votes, {
    y: albums[matches[0].first].id, z: albums[matches[0].first].id,
  });
  assert.equal(choice(matches[0], "second").disabled, false);
  await choice(matches[0], "second").click();
  await choice(matches[1], "first").click();
  assert.equal(documents.get(key).matches[0].complete, false);
  app.context.currentUser.email = "y";
  app.context.auth.currentUser.email = "y";
  app.moderators.delete("y");
  subscribers.get(key)(snapshot(key));
  assert.equal(body.children.find((node) => node.classList.contains("season-advance-round")).disabled, true);
  app.context.currentUser.email = "x";
  app.context.auth.currentUser.email = "x";
  subscribers.get(key)(snapshot(key));
  const advance = body.children.find((node) => node.classList.contains("season-advance-round"));
  assert.equal(advance.disabled, false);
  await advance.click();
  assert.equal(SeasonCore.editableRoundMatches(documents.get(key))[0].round, 1);
  assert.ok(body.querySelector(".season-bracket").descendants()
    .some((node) => node.textContent.includes("Your vote")));
});

test("vote reset stays pending until both the write and matching snapshot arrive", async () => {
  for (const snapshotFirst of [true, false]) {
    const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
    let game = SeasonCore.createRoundBracketGame(albums, ["x", "y", "z"], [], () => 0);
    const match = SeasonCore.editableRoundMatches(game)[0];
    game = SeasonCore.editRoundVote(game, "x", match.id, albums[match.first].id);
    const key = "2025-11_2025-11_albums_bracket";
    const { db, documents, subscribers, snapshot } = mockDatabase([[key, game]]);
    let release;
    let calls = 0;
    const gate = new Promise((resolve) => { release = resolve; });
    db.runTransaction = async (work) => {
      calls++;
      let updated;
      await work({
        async get() { return snapshot(key); },
        set(ref, data) { updated = data; },
      });
      if (snapshotFirst) {
        documents.set(key, updated);
        subscribers.get(key)(snapshot(key));
      }
      await gate;
      if (!snapshotFirst) documents.set(key, updated);
    };
    const app = createFrameys(albums, false, db);
    const container = new Node();
    app.makeBracketGame("albums", container);
    const body = container.children[0].children[1];
    const reset = () => body.children.find((node) => node.classList.contains("season-reset-vote"));
    const feedback = () => body.children.find((node) => node.classList.contains("season-vote-feedback"));
    reset().focus();
    const waiting = reset().click();
    await new Promise(setImmediate);
    assert.equal(reset().textContent, "Resetting…");
    assert.equal(reset().attributes["aria-busy"], "true");
    assert.equal(app.context.document.activeElement, reset());
    assert.match(feedback().textContent, /Resetting/);
    assert.ok(body.children.filter((node) => node.classList.contains("season-choice")).every((node) => node.disabled));
    reset().click();
    assert.equal(calls, 1);
    release();
    await waiting;
    if (!snapshotFirst) {
      assert.equal(reset().textContent, "Resetting…");
      subscribers.get(key)(snapshot(key));
    }
    assert.equal(reset(), undefined);
    assert.equal(feedback().textContent, "Vote reset. Choose again.");
    assert.equal(body.children.filter((node) => node.classList.contains("season-choice"))[0].disabled, false);
    assert.equal(app.context.document.activeElement, body.children.find((node) => node.classList.contains("season-choice")));
    assert.equal(documents.get(key).matches[0].votes.x, undefined);
  }
});

test("a failed vote reset shows an inline error and allows retry", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  let game = SeasonCore.createRoundBracketGame(albums, ["x", "y"], [], () => 0);
  const match = SeasonCore.editableRoundMatches(game)[0];
  game = SeasonCore.editRoundVote(game, "x", match.id, albums[match.first].id);
  const key = "2025-11_2025-11_albums_bracket";
  const { db, documents, subscribers, snapshot } = mockDatabase([[key, game]]);
  let reject;
  db.runTransaction = () => new Promise((resolve, fail) => { reject = fail; });
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  const reset = () => body.children.find((node) => node.classList.contains("season-reset-vote"));
  const waiting = reset().click();
  subscribers.get(key)(snapshot(key));
  assert.equal(reset().textContent, "Resetting…");
  reject(new Error("Connection failed"));
  await waiting;
  assert.equal(documents.get(key), game);
  assert.equal(reset().textContent, "Reset my vote");
  assert.equal(reset().attributes["aria-disabled"], undefined);
  const feedback = body.children.find((node) => node.classList.contains("season-vote-feedback"));
  assert.equal(feedback.attributes.role, "alert");
  assert.equal(feedback.textContent, "Connection failed");
});

test("a failed game listener stops the reset spinner and reports the error", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  let game = SeasonCore.createRoundBracketGame(albums, ["x", "y"], [], () => 0);
  const match = SeasonCore.editableRoundMatches(game)[0];
  game = SeasonCore.editRoundVote(game, "x", match.id, albums[match.first].id);
  const key = "2025-11_2025-11_albums_bracket";
  const { db, subscribers } = mockDatabase([[key, game]]);
  let reject;
  db.runTransaction = () => new Promise((resolve, fail) => { reject = fail; });
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  const waiting = body.children.find((node) => node.classList.contains("season-reset-vote")).click();
  subscribers.get(key).error(new Error("Updates unavailable"));
  const feedback = body.children.find((node) => node.classList.contains("season-vote-feedback"));
  assert.equal(feedback.attributes.role, "alert");
  assert.equal(feedback.textContent, "Updates unavailable Reload the season to reconnect.");
  assert.equal(body.children.find((node) => node.classList.contains("season-reset-vote")).textContent, "Reset my vote");
  assert.equal(body.children.find((node) => node.classList.contains("season-reset-vote")).disabled, true);
  reject(new Error("Updates unavailable"));
  await waiting;
});

test("stale vote resets cannot erase a newer vote", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  let game = SeasonCore.createRoundBracketGame(albums, ["x", "y", "z"], [], () => 0);
  const match = SeasonCore.editableRoundMatches(game)[0];
  game = SeasonCore.editRoundVote(game, "x", match.id, albums[match.first].id);
  const key = "2025-11_2025-11_albums_bracket";
  const { db, documents, subscribers, snapshot } = mockDatabase([[key, game]]);
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const stale = container.children[0].children[1].children.find((node) => node.classList.contains("season-reset-vote"));
  game = SeasonCore.editRoundVote(game, "y", match.id, albums[match.first].id);
  documents.set(key, game);
  subscribers.get(key)(snapshot(key));
  await stale.click();
  assert.equal(documents.get(key), game);
  assert.match(app.nodes.get("seasonStatus").textContent, /changed/i);
});

test("advancing rejects stale votes and rechecks moderator permission", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  let game = SeasonCore.createRoundBracketGame(albums, ["x", "y", "z"], [], () => 0);
  const match = SeasonCore.editableRoundMatches(game)[0];
  for (const voter of game.voters) game = SeasonCore.editRoundVote(game, voter, match.id, albums[match.first].id);
  const key = "2025-11_2025-11_albums_bracket";
  const { db, documents, subscribers, snapshot } = mockDatabase([[key, game]]);
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  const stale = body.children.find((node) => node.classList.contains("season-advance-round"));
  game = SeasonCore.editRoundVote(game, "y", match.id, null);
  documents.set(key, game);
  subscribers.get(key)(snapshot(key));
  await stale.click();
  assert.equal(documents.get(key), game);
  assert.match(app.nodes.get("seasonStatus").textContent, /changed/i);
  game = SeasonCore.editRoundVote(game, "y", match.id, albums[match.first].id);
  documents.set(key, game);
  subscribers.get(key)(snapshot(key));
  const advance = body.children.find((node) => node.classList.contains("season-advance-round"));
  app.moderators.delete("x");
  await advance.click();
  assert.equal(documents.get(key), game);
  assert.match(app.nodes.get("seasonStatus").textContent, /moderator permission has changed/i);
});

test("reset requires confirmation and rejects votes from before a reset", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  const { db, documents, subscribers, snapshot } = mockDatabase();
  const key = "2025-11_2025-11_albums_bracket";
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  await drawButton(body).click();
  const original = documents.get(key);
  const staleVote = body.children.filter((child) => child.classList.contains("season-choice"))[1];
  await body.children.find((child) => child.classList.contains("season-choice")).click();
  const voted = documents.get(key);
  app.context.currentUser.email = "y";
  subscribers.get(key)(snapshot(key));
  let prompt;
  app.context.showCustomConfirm = async (message) => { prompt = message; return false; };
  await body.children.find((child) => child.classList.contains("season-reset-bracket")).click();
  assert.equal(documents.get(key), voted);
  assert.match(prompt, /clears all votes.*progress/);
  app.context.showCustomConfirm = async () => true;
  await body.children.find((child) => child.classList.contains("season-reset-bracket")).click();
  const reset = documents.get(key);
  assert.deepEqual(reset.matches, original.matches);
  assert.equal(reset.resetVersion, 1);
  assert.equal(reset.revision, 2);
  app.context.currentUser.email = "x";
  await staleVote.click();
  assert.equal(documents.get(key), reset);
  assert.match(app.nodes.get("seasonStatus").textContent, /matchup has changed/i);
  app.context.currentUser.email = "outsider";
  subscribers.get(key)(snapshot(key));
  assert.equal(body.children.find((child) => child.classList.contains("season-reset-bracket")), undefined);
});

test("a reset does not erase a vote received during confirmation", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  const { db, documents, subscribers, snapshot } = mockDatabase();
  const key = "2025-11_2025-11_albums_bracket";
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  await drawButton(body).click();
  let confirm;
  app.context.showCustomConfirm = () => new Promise((resolve) => { confirm = resolve; });
  const resetPromise = body.children.find((child) => child.classList.contains("season-reset-bracket")).click();
  const game = documents.get(key);
  const match = SeasonCore.currentBracketMatch(game);
  const updated = SeasonCore.castBracketVote(game, "y", game.candidates[match.first].id);
  documents.set(key, updated);
  subscribers.get(key)(snapshot(key));
  confirm(true);
  await resetPromise;
  assert.equal(documents.get(key), updated);
  assert.match(app.nodes.get("seasonStatus").textContent, /bracket has changed/i);
});

test("only moderators can reset, including moderators outside the voter list", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  const { db, documents, subscribers, snapshot } = mockDatabase();
  const key = "2025-11_2025-11_albums_bracket";
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  await drawButton(body).click();
  app.moderators.delete("y");
  app.context.currentUser.email = "y";
  subscribers.get(key)(snapshot(key));
  assert.equal(body.children.find((child) => child.classList.contains("season-reset-bracket")), undefined);
  assert.equal(body.children.find((child) => child.classList.contains("season-choice")).disabled, false);
  app.context.currentUser.email = "moderator";
  subscribers.get(key)(snapshot(key));
  assert.equal(body.children.find((child) => child.classList.contains("season-reset-bracket")).disabled, false);
  app.context.showCustomConfirm = async () => true;
  await body.children.find((child) => child.classList.contains("season-reset-bracket")).click();
  assert.equal(documents.get(key).resetVersion, 1);
});

test("moderator permission is rechecked after reset confirmation", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  const { db, documents } = mockDatabase();
  const key = "2025-11_2025-11_albums_bracket";
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  await drawButton(body).click();
  const original = documents.get(key);
  let confirm;
  app.context.showCustomConfirm = () => new Promise((resolve) => { confirm = resolve; });
  const pending = body.children.find((child) => child.classList.contains("season-reset-bracket")).click();
  app.moderators.delete("x");
  confirm(true);
  await pending;
  assert.equal(documents.get(key), original);
  assert.match(app.nodes.get("seasonStatus").textContent, /moderator permission has changed/i);
});

test("moderator controls refresh when the moderator list finishes loading", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  const { db } = mockDatabase();
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  await drawButton(body).click();
  app.moderators.delete("x");
  app.context.document.dispatchEvent({ type: "musicframe:moderators-changed" });
  assert.equal(body.children.find((child) => child.classList.contains("season-reset-bracket")), undefined);
  app.moderators.add("x");
  app.context.document.dispatchEvent({ type: "musicframe:moderators-changed" });
  assert.equal(body.children.find((child) => child.classList.contains("season-reset-bracket")).disabled, false);
  app.context.currentUser.email = "new-moderator";
  app.moderators.add("new-moderator");
  app.context.document.dispatchEvent({ type: "musicframe:moderators-changed" });
  assert.equal(body.children.find((child) => child.classList.contains("season-reset-bracket")).disabled, false);
});

test("previous brackets convert only after selection and confirmation", async () => {
  const candidates = Array.from({ length: 10 }, (_, i) => rated(String(i), `Album ${i}`, 5));
  const matches = [];
  for (let round = 0; round < 4; round++) {
    for (let position = 0; position < 16 / 2 ** (round + 1); position++) {
      matches.push({ id: `${round}-${position}`, round, position, first: null, second: null,
        winner: null, complete: false, bye: false, votes: {}, attempt: 1, tied: false });
    }
  }
  let next = 0;
  for (let position = 0; position < 8; position++) {
    const match = matches[position];
    match.first = next++;
    if (position < 6) {
      match.bye = true;
      match.complete = true;
      match.winner = match.first;
      const parent = matches.find((item) => item.round === 1 && item.position === Math.floor(position / 2));
      parent[position % 2 ? "second" : "first"] = match.first;
    } else {
      match.second = next++;
    }
  }
  const previous = { format: "single-elimination-v1", candidates, voters: ["x", "y"], matches, complete: false };
  const key = "2025-11_2025-11_albums_bracket";
  const { db, documents, subscribers, snapshot } = mockDatabase([[key, previous]]);
  const app = createFrameys(candidates, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  assert.equal(documents.get(key), previous);
  assert.ok(body.children.some((node) => node.textContent.includes("Previous bracket format")));
  const firstBracket = body.children.find((node) => node.classList.contains("season-bracket"));
  assert.ok(firstBracket.descendants().some((node) => node.textContent.includes("advances")));
  let prompt;
  app.context.showCustomConfirm = async (message) => { prompt = message; return false; };
  await body.children.find((node) => node.classList.contains("season-reset-bracket")).click();
  assert.equal(documents.get(key), previous);
  let picker = body.children.find((node) => node.classList.contains("season-exclusion-picker"));
  app.moderators.delete("x");
  app.context.document.dispatchEvent({ type: "musicframe:moderators-changed" });
  assert.equal(body.children.find((node) => node.classList.contains("season-reset-bracket")), undefined);
  assert.equal(body.children.find((node) => node.classList.contains("season-exclusion-picker")), undefined);
  app.moderators.add("x");
  app.context.document.dispatchEvent({ type: "musicframe:moderators-changed" });
  await body.children.find((node) => node.classList.contains("season-reset-bracket")).click();
  picker = body.children.find((node) => node.classList.contains("season-exclusion-picker"));
  const confirmButton = () => picker.children.find((node) => node.textContent === "Confirm reset");
  assert.equal(confirmButton().disabled, false);
  subscribers.get(key)(snapshot(key));
  picker = body.children.find((node) => node.classList.contains("season-exclusion-picker"));
  assert.equal(picker.descendants().filter((node) => node.type === "checkbox").length, 0);
  await confirmButton().click();
  assert.equal(documents.get(key), previous);
  assert.match(prompt, /new draw/);
  app.context.showCustomConfirm = async () => true;
  await confirmButton().click();
  const updated = documents.get(key);
  const firstRound = updated.matches.filter((match) => match.round === 0);
  assert.equal(updated.format, "single-elimination-v4");
  assert.equal(updated.roundExclusions.length, 0);
  assert.equal(firstRound.length, 5);
  assert.ok(firstRound.every((match) => !match.bye && match.first !== null && match.second !== null));
  assert.deepEqual(updated.candidates, candidates);
  assert.deepEqual(updated.voters, ["x", "y"]);
  assert.equal(updated.resetVersion, 1);
});

test("a new odd bracket excludes one entry and asks again when a later round is odd", async () => {
  const albums = Array.from({ length: 11 }, (_, i) =>
    ({ ...rated(String(i), `Album ${i}`, 5), monthKey: `${2025 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}` }));
  const { db, documents, subscribers, snapshot } = mockDatabase();
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  const picker = body.children[1];
  let button = drawButton(body);
  assert.equal(button.disabled, true);
  selectExclusions(picker, [0]);
  const key = "2025-11_2025-11_albums_bracket";
  subscribers.get(key)(snapshot(key));
  const refreshedPicker = body.children[1];
  assert.equal(refreshedPicker.descendants().filter((node) => node.type === "checkbox" && node.checked).length, 1);
  const inputs = refreshedPicker.descendants().filter((node) => node.type === "checkbox");
  button = drawButton(body);
  assert.equal(button.disabled, false);
  assert.ok(inputs.slice(1).every((input) => input.disabled));
  await button.click();
  const game = documents.get(key);
  assert.equal(game.format, "single-elimination-v4");
  assert.equal(game.roundExclusions.length, 1);
  assert.ok(body.children.some((node) => node.classList.contains("season-excluded-entries")));
  assert.ok(body.children.some((node) => node.textContent.includes("Match 1 of 5")));
  for (let i = 0; i < 5; i++) {
    const current = documents.get(key);
    const match = SeasonCore.currentBracketMatch(current);
    const winner = current.candidates[match.first].id;
    let updated = SeasonCore.castBracketVote(current, "x", winner);
    updated = SeasonCore.castBracketVote(updated, "y", winner);
    documents.set(key, updated);
    subscribers.get(key)(snapshot(key));
  }
  const awaiting = documents.get(key);
  assert.equal(awaiting.pendingRound, 1);
  assert.equal(awaiting.pendingEntrants.length, 5);
  const roundPicker = body.children.find((node) => node.classList.contains("season-exclusion-picker"));
  const roundInputs = selectExclusions(roundPicker, [0]);
  assert.equal(roundInputs.length, 5);
  await roundPicker.children.find((node) => node.textContent === "Eliminate entry").click();
  const resumed = documents.get(key);
  assert.equal(resumed.pendingRound, null);
  assert.equal(resumed.roundExclusions.length, 2);
  assert.equal(resumed.matches.filter((match) => match.round === 1 && match.first !== null && match.second !== null).length, 2);
  assert.ok(body.children.some((node) => node.textContent.includes("Match 1 of 2")));
  app.context.currentUser.email = "outsider";
  subscribers.get(key)(snapshot(key));
  assert.equal(body.children.find((node) => node.classList.contains("season-reset-bracket")), undefined);
});

test("conversion of an old bracket cannot erase a vote received during confirmation", async () => {
  const albums = [rated("a", "Alpha", 9), rated("b", "Beta", 8), rated("c", "Charlie", 7)];
  const key = "2025-11_2025-11_albums_bracket";
  const previous = SeasonCore.createBracketGame(albums, ["x", "y"], () => 0);
  const { db, documents, subscribers, snapshot } = mockDatabase([[key, previous]]);
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  body.children.find((node) => node.classList.contains("season-reset-bracket")).click();
  const picker = body.children.find((node) => node.classList.contains("season-exclusion-picker"));
  selectExclusions(picker, [0]);
  let confirm;
  app.context.showCustomConfirm = () => new Promise((resolve) => { confirm = resolve; });
  const pending = picker.children.find((node) => node.textContent === "Confirm reset").click();
  const match = SeasonCore.currentBracketMatch(previous);
  const updated = SeasonCore.castBracketVote(previous, "y", previous.candidates[match.first].id);
  documents.set(key, updated);
  subscribers.get(key)(snapshot(key));
  confirm(true);
  await pending;
  assert.equal(documents.get(key), updated);
  assert.match(app.nodes.get("seasonStatus").textContent, /bracket has changed/i);
});

test("a stale round exclusion cannot overwrite another participant's choice", async () => {
  const albums = Array.from({ length: 6 }, (_, i) => rated(String(i), `Album ${i}`, 5));
  let game = SeasonCore.createRoundBracketGame(albums, ["x"], [], () => 0);
  while (game.pendingRound === null) {
    const match = SeasonCore.currentBracketMatch(game);
    game = SeasonCore.castBracketVote(game, "x", game.candidates[match.first].id);
  }
  const key = "2025-11_2025-11_albums_bracket";
  const { db, documents, subscribers, snapshot } = mockDatabase([[key, game]]);
  const app = createFrameys(albums, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  const picker = body.children.find((node) => node.classList.contains("season-exclusion-picker"));
  selectExclusions(picker, [0]);
  const button = picker.children.find((node) => node.textContent === "Eliminate entry");
  const updated = SeasonCore.excludeBracketEntrant(game, "x", game.candidates[game.pendingEntrants[1]].id);
  documents.set(key, updated);
  subscribers.get(key)(snapshot(key));
  await button.click();
  assert.equal(documents.get(key), updated);
  assert.match(app.nodes.get("seasonStatus").textContent, /round has changed/i);
});

test("games unlock in order and relock if an earlier bracket is reset", async () => {
  const candidates = [rated("a", "Alpha", 9), rated("b", "Beta", 8)];
  const { db, documents, subscribers, snapshot } = mockDatabase();
  const app = createFrameys(candidates, false, db);
  app.setSeason({ start: "2025-11", end: "2025-11", voters: ["x"], albums: candidates,
    summary: { worstCandidates: candidates, favoriteCandidates: candidates, albumCandidates: candidates } });
  const container = new Node();
  app.makeGameFlow(container);
  const nav = container.children[0];
  const stages = container.children.slice(2, 5);
  const controls = container.children[5];
  assert.equal(stages[0].classList.contains("hidden"), false);
  assert.equal(stages[1].classList.contains("hidden"), true);
  assert.equal(nav.children[1].disabled, true);
  assert.equal(nav.children[2].disabled, true);
  await drawButton(stages[0].children[0].children[1]).click();
  const worstKey = "2025-11_2025-11_worst_bracket";
  const worst = documents.get(worstKey);
  const match = SeasonCore.currentBracketMatch(worst);
  documents.set(worstKey, SeasonCore.castBracketVote(worst, "x", worst.candidates[match.first].id));
  subscribers.get(worstKey)(snapshot(worstKey));
  assert.equal(nav.children[1].disabled, false);
  assert.equal(nav.children[2].disabled, true);
  controls.children[1].click();
  assert.equal(stages[1].classList.contains("hidden"), false);
  const favoriteDraw = drawButton(stages[1].children[0].children[1]);
  documents.set(worstKey, worst);
  subscribers.get(worstKey)(snapshot(worstKey));
  assert.equal(stages[0].classList.contains("hidden"), false);
  assert.equal(nav.children[1].disabled, true);
  await favoriteDraw.click();
  assert.equal(documents.has("2025-11_2025-11_favorites_bracket"), false);
  assert.match(app.nodes.get("seasonStatus").textContent, /finish the previous games/i);
});

test("mirrored brackets draw connections only after destinations are known", async () => {
  const candidates = Array.from({ length: 4 }, (_, i) => rated(String(i), `Album ${i}`, 5));
  let game = SeasonCore.createRoundBracketGame(candidates, ["x"], [], () => 0);
  const key = "2025-11_2025-11_albums_bracket";
  const { db, documents, subscribers, snapshot } = mockDatabase([[key, game]]);
  const app = createFrameys(candidates, false, db);
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  const layout = () => body.children.find((node) => node.classList.contains("season-bracket")).children[0];
  assert.deepEqual(layout().children.slice(1).map((column) => column.className),
    ["season-bracket-round season-bracket-left", "season-bracket-round season-bracket-final",
      "season-bracket-round season-bracket-right"]);
  assert.equal(layout().children[0].children.length, 0);
  for (let i = 0; i < 2; i++) {
    const match = SeasonCore.currentBracketMatch(game);
    game = SeasonCore.castBracketVote(game, "x", candidates[match.first].id);
  }
  documents.set(key, game);
  subscribers.get(key)(snapshot(key));
  assert.equal(layout().children[0].children.length, 2);
});

test("a moderator starts a shared period that opens for signed-in participants", async () => {
  const { db, documents, subscribers, snapshot } = mockDatabase();
  const moderator = createFrameys([], false, db);
  const participant = createFrameys([], false, db);
  participant.context.currentUser.email = "y";
  participant.context.auth.currentUser.email = "y";
  participant.moderators.delete("y");
  moderator.context.auth.callback();
  participant.context.auth.callback();
  moderator.nodes.get("startSharedFrameysBtn").click();
  assert.equal(moderator.nodes.get("seasonContent").classList.contains("hidden"), true);
  assert.equal(moderator.nodes.get("seasonSubmit").textContent, "Start for everyone");
  moderator.context.document.getElementById("seasonStart").value = "2025-11";
  moderator.context.document.getElementById("seasonEnd").value = "2026-10";
  await moderator.nodes.get("seasonForm").handlers.submit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(documents.get("frameySession").start, "2025-11");
  assert.equal(participant.nodes.get("seasonStart").value, "2025-11");
  assert.equal(participant.nodes.get("seasonEnd").value, "2026-10");
  assert.equal(participant.nodes.get("seasonPage").classList.contains("hidden"), false);
  assert.equal(participant.nodes.get("seasonPeriod").classList.contains("hidden"), true);
  assert.equal(participant.nodes.get("seasonContent").classList.contains("hidden"), false);
  assert.equal(participant.nodes.get("seasonSections").classList.contains("hidden"), false);
  assert.match(participant.nodes.get("seasonActivePeriod").textContent, /^Season: .*2025.*2026/);
  assert.equal(moderator.nodes.get("seasonActivePeriod").textContent, participant.nodes.get("seasonActivePeriod").textContent);
  assert.equal(participant.nodes.get("seasonChangePeriod").classList.contains("hidden"), true);
  assert.equal(moderator.nodes.get("seasonChangePeriod").classList.contains("hidden"), false);
  const lateParticipant = createFrameys([], false, db);
  lateParticipant.context.currentUser.email = "late";
  lateParticipant.context.auth.currentUser.email = "late";
  lateParticipant.context.auth.callback();
  await new Promise(setImmediate);
  assert.equal(lateParticipant.nodes.get("seasonStart").value, "2025-11");
  assert.equal(lateParticipant.nodes.get("seasonContent").classList.contains("hidden"), false);
  participant.nodes.get("seasonClose").click();
  assert.equal(participant.nodes.get("seasonToggle").focused, true);
  subscribers.get("frameySession")(snapshot("frameySession"));
  assert.equal(participant.nodes.get("seasonPage").classList.contains("hidden"), true);
  const saved = documents.get("frameySession");
  const pending = { ...saved, id: "another-session" };
  subscribers.get("frameySession")({ exists: true, data: () => pending, metadata: { hasPendingWrites: true } });
  assert.equal(participant.nodes.get("seasonPage").classList.contains("hidden"), true);
  participant.nodes.get("seasonToggle").click();
  await new Promise(setImmediate);
  assert.equal(participant.nodes.get("seasonContent").classList.contains("hidden"), false);
  participant.nodes.get("seasonGamesTab").click();
  participant.nodes.get("seasonChangePeriod").handlers.click();
  assert.equal(participant.nodes.get("seasonPeriod").classList.contains("hidden"), true);
  participant.nodes.get("seasonStart").value = "2024-01";
  await participant.nodes.get("seasonForm").handlers.submit({ preventDefault() {} });
  assert.equal(documents.get("frameySession"), saved);

  moderator.nodes.get("seasonChangePeriod").click();
  assert.match(moderator.nodes.get("seasonActivePeriod").textContent, /^Season: .*2025.*2026/);
  moderator.nodes.get("seasonStart").value = "2024-01";
  moderator.nodes.get("seasonEnd").value = "2024-12";
  await moderator.nodes.get("seasonForm").handlers.submit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(documents.get("frameySession").start, "2024-01");
  assert.equal(participant.nodes.get("seasonStart").value, "2024-01");
  assert.equal(participant.nodes.get("seasonGamesTab").attributes["aria-pressed"], "true");
  assert.equal(participant.nodes.get("seasonGamesPanel").classList.contains("hidden"), false);
  assert.equal(lateParticipant.nodes.get("seasonEnd").value, "2024-12");
  assert.match(participant.nodes.get("seasonActivePeriod").textContent, /^Season: .*2024.*2024/);
  assert.equal(lateParticipant.nodes.get("seasonActivePeriod").textContent, participant.nodes.get("seasonActivePeriod").textContent);
  const updated = documents.get("frameySession");
  moderator.context.currentUser.email = "outsider";
  moderator.nodes.get("startSharedFrameysBtn").click();
  assert.equal(documents.get("frameySession"), updated);
  assert.match(moderator.nodes.get("seasonStatus").textContent, /only.*moderators/i);
});

test("only moderators can choose a season when none has been started", async () => {
  const { db, documents } = mockDatabase();
  const app = createFrameys([], false, db);
  app.setSeason(null);
  app.context.currentUser.email = "participant";
  app.context.auth.currentUser.email = "participant";
  app.context.auth.callback();
  app.nodes.get("seasonToggle").click();
  assert.equal(app.nodes.get("seasonPeriod").classList.contains("hidden"), true);
  assert.match(app.nodes.get("seasonStatus").textContent, /waiting for a moderator/i);
  app.context.document.getElementById("seasonStart").value = "2025-11";
  app.context.document.getElementById("seasonEnd").value = "2026-12";
  await app.nodes.get("seasonForm").handlers.submit({ preventDefault() {} });
  assert.equal(documents.has("frameySession"), false);
  app.context.currentUser.email = "x";
  app.context.auth.currentUser.email = "x";
  app.context.auth.callback();
  app.nodes.get("seasonToggle").click();
  assert.equal(app.nodes.get("seasonPeriod").classList.contains("hidden"), false);
  assert.equal(app.nodes.get("seasonContent").classList.contains("hidden"), true);
  assert.equal(app.nodes.get("seasonSubmit").textContent, "Start for everyone");
  assert.equal(app.nodes.get("seasonStatus").textContent, "");
});

test("the starting moderator opens the season only after the shared write is acknowledged", async () => {
  const { db, documents, subscribers, snapshot } = mockDatabase();
  const collection = db.collection.bind(db);
  db.collection = (name) => {
    const result = collection(name);
    if (name === "config") {
      const doc = result.doc;
      result.doc = (id) => {
        const ref = doc(id);
        if (id === "frameySession") {
          const onSnapshot = ref.onSnapshot;
          ref.onSnapshot = (options, callback, onError) => {
            assert.equal(options.includeMetadataChanges, true);
            return onSnapshot(options, callback, onError);
          };
          ref.set = async (data) => {
            documents.set(id, data);
            subscribers.get(id)({ ...snapshot(id), metadata: { hasPendingWrites: true } });
          };
        }
        return ref;
      };
    }
    return result;
  };
  const app = createFrameys([], false, db);
  app.setSeason(null);
  app.context.auth.callback();
  app.nodes.get("startSharedFrameysBtn").click();
  app.context.document.getElementById("seasonStart").value = "2025-11";
  app.context.document.getElementById("seasonEnd").value = "2026-12";
  await app.nodes.get("seasonForm").handlers.submit({ preventDefault() {} });
  assert.equal(app.nodes.get("seasonContent").classList.contains("hidden"), true);
  subscribers.get("frameySession")({ ...snapshot("frameySession"), metadata: { hasPendingWrites: false } });
  await new Promise(setImmediate);
  assert.equal(app.nodes.get("seasonContent").classList.contains("hidden"), false);
});

test("only a moderator can draw a game, including when not a season voter", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  const { db, documents } = mockDatabase();
  const app = createFrameys(albums, false, db);
  app.context.currentUser.email = "participant";
  app.context.auth.currentUser.email = "participant";
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  assert.equal(drawButton(body).disabled, true);
  assert.match(body.children[1].textContent, /only moderators/i);
  await drawButton(body).handlers.click();
  assert.equal(documents.has("2025-11_2025-11_albums_bracket"), false);
  app.context.currentUser.email = "moderator";
  app.context.auth.currentUser.email = "moderator";
  app.context.document.dispatchEvent({ type: "musicframe:moderators-changed" });
  assert.equal(drawButton(body).disabled, false);
  await drawButton(body).click();
  assert.ok(documents.has("2025-11_2025-11_albums_bracket"));
});

test("a stale shared season cannot start a bracket after the period changes", async () => {
  const albums = [rated("a", "Alpha", 9), { ...rated("b", "Beta", 8), monthKey: "2025-12" }];
  const { db, documents } = mockDatabase([["frameySession", { id: "new-session" }]]);
  const app = createFrameys(albums, false, db);
  app.setSeason({
    start: "2025-11", end: "2025-11", sessionId: "old-session",
    albums, voters: ["x", "y"], durations: new Map(), frameyTimers: [],
    summary: SeasonCore.summarize(albums, "2026-12"),
  });
  const container = new Node();
  app.makeBracketGame("albums", container);
  const body = container.children[0].children[1];
  await drawButton(body).click();
  assert.equal(documents.has("2025-11_2025-11_albums_bracket"), false);
  assert.match(app.nodes.get("seasonStatus").textContent, /shared season has changed/i);
});
