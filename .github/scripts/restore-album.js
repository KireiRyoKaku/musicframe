const { albumPrefix, baseUrl, requestJson, runAge } = require("./album-backup");

function parseArgs(args) {
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--apply") {
      options.apply = true;
    } else if (arg === "--identity" || arg === "--id") {
      if (!args[i + 1] || args[i + 1].startsWith("--")) throw new Error(`Missing value for ${arg}.`);
      options[arg.slice(2)] = args[++i];
    } else if (!arg.startsWith("--") && !options.file) {
      options.file = arg;
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }
  if (!options.file || !options.identity) {
    throw new Error("Usage: node .github/scripts/restore-album.js BACKUP --identity KEY [--id ALBUM_ID] [--apply]");
  }
  if (options.apply && !options.id) throw new Error("--apply requires an album ID.");
  return options;
}

async function restoreDocument(document) {
  if (!document.fields || typeof document.fields !== "object") throw new Error("Album fields are missing.");
  await requestJson(`${baseUrl}:commit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [{ update: { name: document.name, fields: document.fields }, currentDocument: { exists: false } }],
    }),
  });
}

async function restore() {
  const options = parseArgs(process.argv.slice(2));
  const plaintext = runAge(["--decrypt", "--identity", options.identity, options.file]);
  const snapshot = JSON.parse(plaintext.toString("utf8"));
  if (snapshot.version !== 1 || !Array.isArray(snapshot.documents)) {
    throw new Error("Invalid or unsupported backup format.");
  }
  const documents = snapshot.documents.filter((document) => {
    if (typeof document.name !== "string" || !document.name.startsWith(albumPrefix)) {
      throw new Error("Backup contains an invalid album document.");
    }
    const id = document.name.slice(albumPrefix.length);
    if (!id || id.includes("/")) throw new Error("Backup contains an invalid album ID.");
    return !options.id || id === options.id;
  });
  if (!documents.length) throw new Error("No matching album found.");
  if (options.id && documents.length !== 1) throw new Error("Album ID is duplicated in the backup.");
  for (const document of documents) {
    const id = document.name.slice(albumPrefix.length);
    console.log(`${id}: ${document.fields?.artist?.stringValue || "(unknown artist)"} - ${document.fields?.title?.stringValue || "(unknown title)"}`);
  }
  if (!options.apply) {
    console.log("Preview only; nothing was written.");
    return;
  }
  await restoreDocument(documents[0]);
  console.log("Album restored. Existing documents are never overwritten.");
}

if (require.main === module) {
  restore().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, restoreDocument };
