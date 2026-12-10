// Proves the library end to end. Each example is a reading as Parcours PPT hands it to its NestJS service, or the
// pieces of a mail as plateforme-mail hands them to it: it is sent to the POC's NestJS application, then the proof checks the
// answer, and the message GP1 received on its queue, key for key and file for file, each file downloaded from its link
// and its sha256 checked. Nothing else may reach GP1. Exit code 1 on the first difference.
//
//   node prove.mjs                         every example of examples/
//   node prove.mjs examples/03-bail.json   only these
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";

const APP = process.env.APP_URL;
const READER = process.env.READER_URL;
const WAIT_MS = Number(process.env.WAIT_MS ?? 30000);

const files =
  process.argv.length > 2
    ? process.argv.slice(2)
    : (await readdir("examples"))
        .filter((name) => name.endsWith(".json"))
        .sort()
        .map((name) => `examples/${name}`);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** What GP1 received so far; the reader may be restarting after a broker restart, so it is waited for. */
async function received() {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    try {
      const answer = await fetch(`${READER}/received`);
      if (answer.ok) return await answer.json();
    } catch {
      // the reader is restarting
    }
    if (Date.now() > until) throw new Error("the GP1 stand-in does not answer");
    await sleep(500);
  }
}

// The messages already matched to an example, and those GP1 had before the proof: never matched again.
const consumed = new Set();

/**
 * The message GP1 received for an answer: by its correlationId when the library published it, or, through GED
 * Messenger, which publishes it itself, the next one of its namespace and pk.
 */
async function receivedOf(answer, expected) {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    const message = (await received()).messages.find((entry) =>
      answer.correlationId
        ? entry.properties.correlationId === answer.correlationId
        : !consumed.has(entry.properties.correlationId) &&
          entry.body.namespace === expected.namespace &&
          isDeepStrictEqual(entry.body.args.pk, expected.args.pk)
    );
    if (message) {
      consumed.add(message.properties.correlationId);
      return message;
    }
    if (Date.now() > until) return null;
    await sleep(300);
  }
}

/** A file GP1 received: downloaded from its link, its size and its sha256 checked. */
async function downloaded(file) {
  const bytes = Buffer.from(await (await fetch(file.url)).arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return sha256 === file.sha256 && bytes.length === file.size;
}

const withoutLink = ({ id, url, ...file }) => file;

const show = (value) => JSON.stringify(value);
let failures = 0;
let sent = 0;
const before = await received();
for (const entry of before.messages) consumed.add(entry.properties.correlationId);

for (const file of files) {
  const example = JSON.parse(await readFile(file, "utf8"));
  const problems = [];
  const lines = [];

  const response = await fetch(`${APP}${example.route}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(example.corps),
  });
  const answer = await response.json();
  if (response.status !== 200) problems.push(`HTTP ${response.status}: ${show(answer)}`);

  const expected = example.attendu;
  if (answer.sent !== expected.reponse.sent) problems.push(`sent ${answer.sent}, expected ${expected.reponse.sent}`);
  if (expected.reponse.reason !== undefined && answer.reason !== expected.reponse.reason) {
    problems.push(`reason ${answer.reason}, expected ${expected.reponse.reason}`);
  }
  for (const key of ["via", "deposited", "already"]) {
    if (expected.reponse[key] !== undefined && !isDeepStrictEqual(answer[key], expected.reponse[key])) {
      problems.push(`${key} ${show(answer[key])}, expected ${show(expected.reponse[key])}`);
    }
  }
  const rejected = (answer.rejected ?? []).map((entry) => entry.key);
  if (expected.reponse.rejected && !isDeepStrictEqual(rejected, expected.reponse.rejected)) {
    problems.push(`rejected ${show(rejected)}, expected ${show(expected.reponse.rejected)}`);
  }

  if (answer.via === "ged-messenger" && answer.assetId) {
    lines.push(`par GED Messenger : asset ${answer.assetId}, déposés ${show(answer.deposited)}, déjà là ${show(answer.already)}`);
  }
  if (expected.gp1Recoit) {
    sent += 1;
    const message = await receivedOf(answer, expected.gp1Recoit);
    if (!message) {
      problems.push(`GP1 received nothing for ${expected.gp1Recoit.namespace} pk ${show(expected.gp1Recoit.args.pk)}`);
    } else {
      const { body, properties, queue } = message;
      if (body.namespace !== expected.gp1Recoit.namespace)
        problems.push(`namespace ${body.namespace}, expected ${expected.gp1Recoit.namespace}`);
      const args = { pk: body.args.pk, data: body.args.data, files: body.args.files.map(withoutLink) };
      if (!isDeepStrictEqual(args, expected.gp1Recoit.args)) {
        problems.push(`args ${show(args)}\n          expected ${show(expected.gp1Recoit.args)}`);
      }
      if (answer.correlationId && body.correlationId !== answer.correlationId)
        problems.push("the correlationId of the body differs");
      if (body.correlationId !== properties.correlationId) problems.push("the correlationId of the message differs");
      if (properties.contentType !== "application/json") problems.push(`contentType ${properties.contentType}`);
      if (!properties.persistent) problems.push("the message is not persistent");

      lines.push(`GP1 a reçu sur ${queue}  ${body.namespace}  pk ${show(body.args.pk)}  (persistant, ${properties.contentType})`);
      for (const [key, value] of Object.entries(body.args.data)) lines.push(`  ${key.padEnd(30)} = ${show(value)}`);
      for (const file of body.args.files) {
        const intact = await downloaded(file);
        if (!intact) problems.push(`${file.filename}: the file downloaded from ${file.url} differs`);
        lines.push(
          `  fichier ${file.filename} (${file.category}, ${file.mimeType}, ${file.size} octets) téléchargé par son lien, sha256 ${intact ? "vérifié" : "FAUX"}`
        );
      }
    }
  } else {
    lines.push(`rien n'est parti vers GP1 : ${answer.reason ?? "GED Messenger a déjà tout, rien à traiter"}`);
  }
  for (const entry of answer.rejected ?? []) lines.push(`  retenu par sa regex : ${entry.key} ${entry.regex}`);

  console.info(`${problems.length ? "ÉCHEC" : "OK   "} ${example.titre}`);
  console.info(`      POST ${example.route}`);
  for (const line of lines) console.info(`      ${line}`);
  for (const problem of problems) console.info(`      ✗ ${problem}`);
  console.info("");
  if (problems.length) failures += 1;
}

await sleep(1000);
const after = await received();
const arrived = after.boot === before.boot ? after.messages.length - before.messages.length : after.messages.length;
if (arrived !== sent) {
  failures += 1;
  console.info(`ÉCHEC GP1 a reçu ${arrived} messages, ${sent} attendus : un message est parti alors qu'il ne devait pas`);
} else {
  console.info(`GP1 a reçu exactement ${arrived} messages, ceux attendus, et rien d'autre`);
}

console.info(
  failures ? `\n${failures} ÉCHEC(S) sur ${files.length} exemples` : `\nPROUVÉ : ${files.length}/${files.length} exemples`
);
process.exit(failures ? 1 : 0);
