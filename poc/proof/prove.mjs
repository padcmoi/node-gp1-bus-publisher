// Proves the library end to end. Each example is a reading as Parcours PPT hands it to its NestJS service, or the
// pieces of a mail as plateforme-mail hands them to it: it is sent to the POC's NestJS application, then the proof
// checks the answer, and the message GED Messenger delivered to GP1, key for key and file for file, each file
// downloaded from its link and its sha256 checked. Nothing else may reach GP1. Exit code 1 on the first difference.
//
//   node prove.mjs                         every example of examples/
//   node prove.mjs examples/03-bail.json   only these
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";

const APP = process.env.APP_URL;
const GED_MESSENGER = process.env.GED_MESSENGER_URL;

const files =
  process.argv.length > 2
    ? process.argv.slice(2)
    : (await readdir("examples"))
        .filter((name) => name.endsWith(".json"))
        .sort()
        .map((name) => `examples/${name}`);

/** What GED Messenger delivered to GP1 so far. */
async function delivered() {
  const answer = await fetch(`${GED_MESSENGER}/delivered`);
  if (!answer.ok) throw new Error(`the GED Messenger stand-in answered HTTP ${answer.status}`);
  return answer.json();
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
let expectedMessages = 0;
const before = await delivered();
// The messages already matched to an example, and those GP1 had before the proof: never matched again.
const consumed = new Set(before.messages.map((message) => message.correlationId));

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
  for (const key of ["sent", "reason", "processed", "deposited", "already"]) {
    if (expected.reponse[key] !== undefined && !isDeepStrictEqual(answer[key], expected.reponse[key])) {
      problems.push(`${key} ${show(answer[key])}, expected ${show(expected.reponse[key])}`);
    }
  }
  const rejected = (answer.rejected ?? []).map((entry) => entry.key);
  if (expected.reponse.rejected && !isDeepStrictEqual(rejected, expected.reponse.rejected)) {
    problems.push(`rejected ${show(rejected)}, expected ${show(expected.reponse.rejected)}`);
  }
  if (answer.assetId) {
    lines.push(
      `GED Messenger : asset ${answer.assetId} (${answer.status}), déposés ${show(answer.deposited)}, déjà là ${show(answer.already)}`
    );
  }

  const fresh = (await delivered()).messages.filter((message) => !consumed.has(message.correlationId));
  for (const message of fresh) consumed.add(message.correlationId);
  if (expected.gp1Recoit) {
    expectedMessages += 1;
    const message = fresh.find(
      (entry) => entry.namespace === expected.gp1Recoit.namespace && isDeepStrictEqual(entry.args.pk, expected.gp1Recoit.args.pk)
    );
    if (fresh.length !== 1) problems.push(`GP1 received ${fresh.length} messages for this example, 1 expected`);
    if (!message) {
      problems.push(`GP1 received nothing for ${expected.gp1Recoit.namespace} pk ${show(expected.gp1Recoit.args.pk)}`);
    } else {
      const args = { pk: message.args.pk, data: message.args.data, files: message.args.files.map(withoutLink) };
      if (!isDeepStrictEqual(args, expected.gp1Recoit.args)) {
        problems.push(`args ${show(args)}\n          expected ${show(expected.gp1Recoit.args)}`);
      }
      lines.push(`GP1 a reçu ${message.namespace}  pk ${show(message.args.pk)}`);
      for (const [key, value] of Object.entries(message.args.data)) lines.push(`  ${key.padEnd(30)} = ${show(value)}`);
      for (const held of message.args.files) {
        const intact = await downloaded(held);
        if (!intact) problems.push(`${held.filename}: the file downloaded from ${held.url} differs`);
        lines.push(
          `  fichier ${held.filename} (${held.category}, ${held.mimeType}, ${held.size} octets) téléchargé par son lien, sha256 ${intact ? "vérifié" : "FAUX"}`
        );
      }
    }
  } else {
    if (fresh.length) problems.push(`GP1 received ${fresh.length} messages, none expected`);
    lines.push(`rien n'est parti vers GP1 : ${answer.reason ?? "GED Messenger a déjà tout, rien à traiter"}`);
  }
  for (const entry of answer.rejected ?? []) lines.push(`  retenu par son contrôle : ${entry.key} ${entry.check}`);

  console.info(`${problems.length ? "ÉCHEC" : "OK   "} ${example.titre}`);
  console.info(`      POST ${example.route}`);
  for (const line of lines) console.info(`      ${line}`);
  for (const problem of problems) console.info(`      ✗ ${problem}`);
  console.info("");
  if (problems.length) failures += 1;
}

const after = await delivered();
const arrived = after.boot === before.boot ? after.messages.length - before.messages.length : after.messages.length;
if (arrived !== expectedMessages) {
  failures += 1;
  console.info(`ÉCHEC GP1 a reçu ${arrived} messages, ${expectedMessages} attendus`);
} else {
  console.info(`GP1 a reçu exactement ${arrived} messages, ceux attendus, et rien d'autre`);
}

console.info(
  failures ? `\n${failures} ÉCHEC(S) sur ${files.length} exemples` : `\nPROUVÉ : ${files.length}/${files.length} exemples`
);
process.exit(failures ? 1 : 0);
