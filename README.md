# @gestionpratique/node-gp1-bus-publisher

Declare what an application hands GP1, and the library hands it to **GP1 GED Messenger**, which delivers it to GP1.

GED Messenger is the only way to GP1. The library never touches RabbitMQ: it calls GED Messenger's API with its base
address and its key. What leaves is declared by templates, one file per business document:

- **keys only**: GP1 keys with their values (Parcours PPT: what the AI read in a lease, a title deed);
- **files only**: PDFs, each under a category of the namespace (plateforme-mail: the pieces of a mail);
- **both**: values and files in the same delivery.

```
.env  ->  module (base address, key)  ->  service  ->  new Gp1GedMessengerPublisher({ apiBase, apiKey, declarations, asset?, logger? })
                                                             |
                                                             v
                                                  GED Messenger: asset found or created, files deposited,
                                                  values put in its data, processed  ->  GP1
```

The application's service instantiates the library once and injects its dependencies; the rest of the application only
knows the service.

## Install

```bash
npm i @gestionpratique/node-gp1-bus-publisher@next
```

Every release is a release candidate, `1.0.0-rc.N`, published under the `next` dist-tag. The package ships ESM and
CommonJS with types, runs on Node 18+ and has no runtime dependency (it uses the global `fetch`).

## A declaration

```ts
import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";

/** Bail: the file read as `bail`. */
export const envoiBail = defineGp1Declaration({
  name: "bail",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "bail",
  read: (resultat) => resultat.bail,
  keys: (bail) => ({
    rent_price_excluding_charges: bail.loyerMensuel,
    rent_charges_price: bail.chargesMensuelles,
  }),
  checks: {
    rent_price_excluding_charges: /^\d+(\.\d+)?$/,
    rent_charges_price: (value) => typeof value === "number" && value >= 0,
  },
});
```

| Field          | Required | What it does                                                                                                |
| -------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `name`         | yes      | Business label, in the logs and the answer.                                                                 |
| `namespace`    | yes      | GED Messenger namespace of the record: a string, or a function of what was read.                            |
| `method`       | yes      | Verb GP1 receives the record under: `POST`, `PUT`, `PATCH`, `DELETE`.                                       |
| `match(input)` | no       | Whether the declaration applies to the input. Without it, it applies to every input.                        |
| `read(input)`  | yes      | What the declaration reads from the input. `null` or `undefined`: nothing leaves.                           |
| `keys(read)`   | no       | Each GP1 key with its value. `null`, `undefined`, `''` and `[]` never leave.                                |
| `checks`       | no       | Per key, a `RegExp` its text must match or a function that answers `true`. A value that fails is held back. |
| `files(read)`  | no       | Files to deposit: `{ filename, mimeType, category, bytes }`.                                                |
| `asset(read)`  | no       | The asset's `description`, `actorId` (person at the origin) and `autoPurge`.                                |

A RegExp check applies to every element of a list; an object never passes a RegExp. A function check sees the value
whole. The answer names the key and the check that held a value back, never the value itself, since it may be
personal.

The list of an application: `defineGp1Declarations([envoiTitrePropriete, envoiBail, ...])`. The first declaration
whose `match` accepts the input is used.

## The publisher

```ts
import { Gp1GedMessengerPublisher } from "@gestionpratique/node-gp1-bus-publisher";

const publisher = new Gp1GedMessengerPublisher<ResultatLu>({
  apiBase: options.apiBase, // base address, no path
  apiKey: options.apiKey, // sent as X-Api-Key
  declarations: ENVOIS_GP1,
  asset: (pk) => ({ description: `Dossier propriétaire ${pk}`, autoPurge: true }), // optional
  logger: new Logger("Gp1GedMessenger"), // optional: { log, warn }
  // fetch, timeoutMs (120 s by default): optional
});

const answer = await publisher.send(4121, resultat);
const answers = await publisher.sendAll(4121, resultats); // every reading of folder 4121, in ONE delivery
```

`asset` gives the asset of every record from its pk; what a declaration's `asset` returns prevails over it.
`publisher.configured` says whether a base address and a key were given.

### What `send(pk, input)` does

1. Picks the declaration, reads the input, keeps the values that pass their check.
2. Finds the asset of the record (namespace, pk) by `GET /assets/lookup`, or creates it with the values
   (`POST /assets`). On an asset found, a changed `actorId` or `autoPurge` is set again (`PATCH`).
3. Files: a file held under another category and not yet on its way leaves the asset (`DELETE`); a file already held
   under the same category (same sha256) is not deposited again; the new ones are deposited, one call per category.
4. Values: only when one changed. GED Messenger replaces the data whole and a delivery reads them all: the data still
   unsent (asset `open` or `queued`) are joined, those already delivered are not sent again (`PUT /data`).
5. Processes the asset (`POST /process`) when something is new, a document is not received yet, or the asset is still
   open. `NOTHING_TO_PROCESS` is no refusal.

One record at a time: two inputs of the same record sent together are chained, never written over each other.

### What `sendAll(pk, inputs)` does

Every input of one record at once, the whole record each time: what the declarations read from them is joined per
namespace and method, a key read from a later input prevailing, files put together, then handed to GED Messenger,
its data put even when GED Messenger holds the same ones and the asset processed, so the record reaches GP1 in ONE
delivery with every value on every call, never one per input and never nothing because GP1 already had them. An input no declaration reads is left out. It answers one
`Gp1SendAnswer` per namespace and method, its `declaration` naming every declaration joined (`"bail, kbis"`), and an
empty list when nothing was read.

### The answer

```ts
{
  declaration: 'bail',          // null when none matched
  namespace: 'folder:PATCH',
  sent: true,                   // GED Messenger took it, no refusal
  reason: null,                 // why nothing left, see below
  message: null,                // GED Messenger's message for a refusal
  keys: ['rent_price_excluding_charges', 'rent_charges_price'],
  rejected: [],                 // [{ key, check }]
  assetId: '…', status: 'queued',
  deposited: [], already: [], removed: [],
  processed: true,
}
```

| `reason`                       | Meaning                                                          |
| ------------------------------ | ---------------------------------------------------------------- |
| `NO_DECLARATION`               | No declaration matches the input.                                |
| `NOTHING_READ`                 | The declaration read nothing from the input.                     |
| `NOTHING_TO_SEND`              | No value passed and no file: no call to GED Messenger.           |
| `GED_MESSENGER_NOT_CONFIGURED` | No base address or no key.                                       |
| `GED_MESSENGER_UNAVAILABLE`    | GED Messenger could not be reached.                              |
| any other code                 | GED Messenger's own refusal (`HTTP_<status>` when it gave none). |

`send` never throws for GED Messenger: a refusal is an answer, with what was done before it.

## Lower level

- `readGp1Declaration(declaration, input)`: what an input carries (namespace, data, keys, rejected, files, asset).
- `connectGedMessenger({ apiBase, apiKey, fetch?, timeoutMs? })`: a call function, or `null` without address or key.
- `deliverThroughGedMessenger(call, delivery)`: steps 2 to 5 for one record.
- `Gp1GedMessengerRefusal`: the error a refusal travels as.

## Integration guides

- NestJS: [docs/nestjs.md](docs/nestjs.md)
- Express: [docs/express.md](docs/express.md)
- Proof of concept, Parcours PPT's module and plateforme-mail's in one NestJS application: [poc/README.md](poc/README.md)

## Development

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build
./poc/prove.sh   # end to end, Docker
```

## Configuration rule

The library never reads `process.env`. The application's module reads the base address and the key from its `.env`
and hands them to the service, which instantiates the library.
