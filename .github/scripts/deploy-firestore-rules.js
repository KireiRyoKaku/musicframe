const fs = require("node:fs");

async function deployRules(project, source, token, fetchImpl = fetch) {
  if (!project || !source || !token) throw new Error("Project, rules, and access token are required.");
  const root = `https://firebaserules.googleapis.com/v1/projects/${encodeURIComponent(project)}`;
  async function request(url, method, data) {
    const response = await fetchImpl(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`Firebase Rules API: ${result.error?.message || response.status}`);
    return result;
  }

  const rules = { source: { files: [{ name: "firestore.rules", content: source }] } };
  const validation = await request(`${root}:test`, "POST", rules);
  const errors = (validation.issues || []).filter((issue) => issue.severity === "ERROR");
  if (errors.length) throw new Error(`Rules validation failed: ${errors.map((issue) => issue.description).join("; ")}`);
  const created = await request(`${root}/rulesets`, "POST", rules);
  if (!created.name) throw new Error("Firebase did not return a ruleset name.");
  await request(`${root}/releases/cloud.firestore`, "PATCH", {
    release: { name: `projects/${project}/releases/cloud.firestore`, rulesetName: created.name },
  });
}

if (require.main === module) {
  const project = JSON.parse(fs.readFileSync(".firebaserc", "utf8")).projects.default;
  const source = fs.readFileSync("firestore.rules", "utf8");
  deployRules(project, source, process.env.GOOGLE_ACCESS_TOKEN)
    .then(() => console.log("Firestore rules deployed."))
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { deployRules };
