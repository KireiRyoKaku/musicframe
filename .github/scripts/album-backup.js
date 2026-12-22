const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const database = "projects/musicframeappstorage/databases/(default)/documents";
const baseUrl = `https://firestore.googleapis.com/v1/${database}`;
const albumPrefix = `${database}/albums/`;

async function requestJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`Firestore request failed: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function readAlbums(readTime) {
  const documents = [];
  const names = new Set();
  const tokens = new Set();
  let pageToken;
  do {
    const url = new URL(`${baseUrl}/albums`);
    url.searchParams.set("pageSize", "300");
    url.searchParams.set("readTime", readTime);
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const page = await requestJson(url);
    for (const document of page.documents || []) {
      if (!document.name?.startsWith(albumPrefix) || names.has(document.name)) {
        throw new Error("Firestore returned an invalid or duplicate album document.");
      }
      names.add(document.name);
      documents.push(document);
    }
    pageToken = page.nextPageToken;
    if (pageToken && tokens.has(pageToken)) throw new Error("Firestore repeated a page token.");
    if (pageToken) tokens.add(pageToken);
  } while (pageToken);
  if (!documents.length) throw new Error("No albums returned; refusing to create an empty backup.");
  documents.sort((a, b) => a.name.localeCompare(b.name));
  return documents;
}

function runAge(args, input) {
  const result = spawnSync("age", args, { input, maxBuffer: 256 * 1024 * 1024 });
  if (result.error) throw new Error(`Could not run age: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`age failed: ${result.stderr.toString("utf8").trim()}`);
  }
  return result.stdout;
}

async function backup() {
  const recipient = process.env.AGE_RECIPIENT;
  if (!recipient) throw new Error("Set AGE_RECIPIENT to your age public key.");
  const readTime = new Date(Date.now() - 15000).toISOString();
  const documents = await readAlbums(readTime);
  const plaintext = Buffer.from(JSON.stringify({ version: 1, readTime, documents }));
  const encrypted = runAge(["--encrypt", "--recipient", recipient], plaintext);
  if (!encrypted.length) throw new Error("age returned an empty backup.");
  const directory = path.join("backups", "albums");
  fs.mkdirSync(directory, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = path.join(directory, `albums-${timestamp}.json.age`);
  fs.writeFileSync(filename, encrypted, { flag: "wx" });
  console.log(filename.replace(/\\/g, "/"));
}

if (require.main === module) {
  backup().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { albumPrefix, baseUrl, readAlbums, requestJson, runAge };
