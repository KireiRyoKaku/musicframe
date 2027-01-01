const test = require("node:test");
const assert = require("node:assert/strict");
const { deployRules } = require("../.github/scripts/deploy-firestore-rules");

test("validates and publishes the new ruleset to the Firestore release", async () => {
  const requests = [];
  const fetch = async (url, options) => {
    requests.push({ url, method: options.method, body: JSON.parse(options.body) });
    return {
      ok: true,
      json: async () => requests.length === 2 ? { name: "projects/project/rulesets/new" } : {},
    };
  };
  await deployRules("project", "rules", "token", fetch);
  assert.deepEqual(requests.map((request) => request.method), ["POST", "POST", "PATCH"]);
  assert.match(requests[0].url, /projects\/project:test$/);
  assert.equal(requests[1].body.source.files[0].content, "rules");
  assert.match(requests[2].url, /releases\/cloud\.firestore$/);
  assert.equal(requests[2].body.release.rulesetName, "projects/project/rulesets/new");
});

test("does not publish invalid rules or failed API requests", async () => {
  let calls = 0;
  const invalid = async () => {
    calls++;
    return { ok: true, json: async () => ({ issues: [{ severity: "ERROR", description: "invalid" }] }) };
  };
  await assert.rejects(deployRules("project", "rules", "token", invalid), /invalid/);
  assert.equal(calls, 1);
  await assert.rejects(deployRules("project", "rules", "token", async () => ({
    ok: false, status: 403, json: async () => ({ error: { message: "permission denied" } }),
  })), /permission denied/);
});
