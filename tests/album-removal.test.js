const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

class Element {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.style = { setProperty() {} };
    this.handlers = {};
    this.classList = { add() {}, remove() {}, contains: () => false };
  }
  appendChild(child) { this.children.push(child); }
  addEventListener(event, handler) { this.handlers[event] = handler; }
  setAttribute() {}
}

function renderAlbums({ user = { email: "owner" }, moderator = false, revealed = false, confirmed = true } = {}) {
  const grid = new Element();
  const albums = [
    { id: "own", title: "Own", addedBy: "owner" },
    { id: "other", title: "Other", addedBy: "other" },
    { id: "locked", title: "Locked", addedBy: "owner", locked: true },
  ];
  const deleted = [];
  const loaded = [];
  const actions = [];
  const context = {
    document: {
      getElementById: () => grid,
      createElement: () => new Element(),
      querySelector: () => null,
    },
    window: { currentParticipants: [] },
    currentUser: user,
    currentDate: new Date(),
    ALBUM_GRADIENTS: ["gradient"],
    areParticipantIdentitiesRevealed: () => revealed,
    getParticipantColors: () => [{ border: "", shadow: "" }],
    sanitizeArtist: (artist) => artist || "",
    sanitizeAlbumTitle: (title) => title,
    isModerator: () => moderator,
    showCustomConfirm: async () => confirmed,
    showCustomAlert: async () => {},
    getMonthKey: () => "current-month",
    loadAlbums: async (monthKey) => loaded.push(monthKey),
    showEditLinksModal: (id) => actions.push(["edit", id]),
    showLockConfirmModal: (id) => actions.push(["lock", id]),
    showUnlockConfirmModal: (id) => actions.push(["unlock", id]),
    showLockedInfoModal: () => actions.push(["locked"]),
    db: {
      collection: () => ({
        doc: (id) => ({
          get: async () => ({ exists: true, data: () => albums.find((album) => album.id === id) }),
          delete: async () => deleted.push(id),
        }),
      }),
    },
    console: { log() {}, warn() {}, error() {} },
  };
  const source = fs.readFileSync(require.resolve("../script.js"), "utf8");
  const deletion = source.slice(source.indexOf("async function deleteAlbum("), source.indexOf("// Show modal to add album"));
  const rendering = source.slice(source.indexOf("function updateAlbums("), source.indexOf("// Highlight participant when hovering over their album"));
  vm.createContext(context);
  vm.runInContext(`${deletion}\n${rendering}`, context);
  context.updateAlbums(albums);
  const cards = grid.children.map((wrapper) => wrapper.children.find((child) => child.className === "album-card"));
  const deleteButtons = cards.map((card) => card.children.find((child) => child.className === "delete-album-btn"));
  return { cards, deleteButtons, deleted, loaded, actions };
}

test("owner can edit and lock their album before identities are revealed", () => {
  const { cards, actions } = renderAlbums();
  const edit = cards[0].children.find((child) => child.className === "edit-btn");
  const lock = cards[0].children.find((child) => child.className === "lock-btn");
  assert.ok(edit);
  assert.ok(lock);
  let stopped = 0;
  const event = { stopPropagation() { stopped++; } };
  edit.handlers.click(event);
  lock.handlers.click(event);
  assert.equal(stopped, 2);
  assert.deepEqual(actions, [["edit", "own"], ["lock", "own"]]);
  assert.equal(cards[1].children.find((child) => child.className === "edit-btn" || child.className.startsWith("lock-btn")), undefined);
  assert.equal(cards[0].dataset.addedBy, undefined);
});

test("locked owner controls preserve lock behavior before reveal", () => {
  const owner = renderAlbums();
  const locked = owner.cards[2].children.find((child) => child.className === "lock-btn locked");
  assert.ok(locked);
  locked.handlers.click({ stopPropagation() {} });
  assert.deepEqual(owner.actions, [["locked"]]);

  const moderator = renderAlbums({ moderator: true });
  const unlock = moderator.cards[2].children.find((child) => child.className === "lock-btn locked");
  unlock.handlers.click({ stopPropagation() {} });
  assert.deepEqual(moderator.actions, [["unlock", "locked"]]);
  assert.equal(moderator.cards[1].children.find((child) => child.className === "edit-btn" || child.className.startsWith("lock-btn")), undefined);
});

test("owner can delete their unlocked album while other identities remain hidden", async () => {
  const { cards, deleteButtons, deleted, loaded } = renderAlbums();
  assert.ok(deleteButtons[0]);
  assert.equal(deleteButtons[1], undefined);
  assert.equal(deleteButtons[2], undefined);
  assert.equal(cards[0].dataset.addedBy, undefined);
  let stopped = false;
  await deleteButtons[0].handlers.click({ stopPropagation() { stopped = true; } });
  assert.equal(stopped, true);
  assert.deepEqual(deleted, ["own"]);
  assert.deepEqual(loaded, ["current-month"]);
});

test("cancelling removal leaves the album intact", async () => {
  const { deleteButtons, deleted, loaded } = renderAlbums({ confirmed: false });
  await deleteButtons[0].handlers.click({ stopPropagation() {} });
  assert.deepEqual(deleted, []);
  assert.deepEqual(loaded, []);
});

test("moderator and anonymous deletion controls preserve reveal and lock rules", () => {
  const ownerRevealed = renderAlbums({ revealed: true });
  assert.ok(ownerRevealed.deleteButtons[0]);
  assert.equal(ownerRevealed.deleteButtons[1], undefined);
  assert.equal(ownerRevealed.deleteButtons[2], undefined);

  const hidden = renderAlbums({ moderator: true });
  assert.ok(hidden.deleteButtons[0]);
  assert.equal(hidden.deleteButtons[1], undefined);
  assert.ok(hidden.deleteButtons[2]);

  const revealed = renderAlbums({ moderator: true, revealed: true });
  assert.ok(revealed.deleteButtons[1]);
  assert.ok(revealed.deleteButtons[2]);

  const anonymous = renderAlbums({ user: null });
  assert.ok(anonymous.deleteButtons.every((button) => button === undefined));
});
