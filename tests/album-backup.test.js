const test = require("node:test");
const assert = require("node:assert/strict");
const { albumPrefix, readAlbums } = require("../.github/scripts/album-backup");
const { parseArgs, restoreDocument } = require("../.github/scripts/restore-album");

test("reads every page at the same snapshot time", async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  const requests = [];
  global.fetch = async (url) => {
    requests.push(url);
    return {
      ok: true,
      json: async () => requests.length === 1
        ? { documents: [{ name: `${albumPrefix}a` }], nextPageToken: "next" }
        : { documents: [{ name: `${albumPrefix}b` }] },
    };
  };
  const readTime = "2026-03-01T00:00:00.000Z";
  assert.equal((await readAlbums(readTime)).length, 2);
  assert.equal(requests[0].searchParams.get("readTime"), readTime);
  assert.equal(requests[1].searchParams.get("readTime"), readTime);
  assert.equal(requests[1].searchParams.get("pageToken"), "next");
});

test("rejects empty or repeated results rather than saving a misleading backup", async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  global.fetch = async () => ({ ok: true, json: async () => ({}) });
  await assert.rejects(readAlbums("time"), /No albums returned/);
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ documents: [{ name: `${albumPrefix}a` }], nextPageToken: "same" }),
  });
  await assert.rejects(readAlbums("time"), /duplicate album document/);
});

test("requires an explicit album ID before restoring", () => {
  assert.throws(() => parseArgs(["backup.age", "--identity", "key", "--apply"]), /requires an album ID/);
  assert.deepEqual(parseArgs(["backup.age", "--identity", "key", "--id", "album", "--apply"]), {
    file: "backup.age", identity: "key", id: "album", apply: true,
  });
});

test("restore preserves typed fields and requires the document to be absent", async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  let write;
  global.fetch = async (url, options) => {
    write = JSON.parse(options.body).writes[0];
    return { ok: false, status: 409, text: async () => "already exists" };
  };
  const document = { name: `${albumPrefix}a`, fields: { createdAt: { timestampValue: "2026-03-01T00:00:00Z" } } };
  await assert.rejects(restoreDocument(document), /already exists/);
  assert.deepEqual(write.update, document);
  assert.deepEqual(write.currentDocument, { exists: false });
});
