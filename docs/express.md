# Express integration

## 1) A declaration per business document

```ts
// gp1/envois/kbis.envoi.ts
import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { Reading } from "../reading.js";

export const envoiKbis = defineGp1Declaration({
  name: "kbis",
  namespace: "folder",
  method: "PATCH",
  match: (reading: Reading) => reading.kind === "kbis",
  read: (reading) => reading.kbis,
  keys: (kbis) => ({ society: kbis.denomination, siret: kbis.siret }),
  checks: { siret: /^\d{14}$/ },
});
```

```ts
// gp1/envois/index.ts
export const ENVOIS_GP1 = defineGp1Declarations<Reading>([envoiKbis]);
```

## 2) The service: the bridge, it instantiates the library

```ts
// gp1/gp1-ged-messenger.service.ts
import { Gp1GedMessengerPublisher, type Gp1GedMessengerConfig } from "@gestionpratique/node-gp1-bus-publisher";

export function createGp1GedMessengerService(config: Pick<Gp1GedMessengerConfig, "apiBase" | "apiKey">) {
  const publisher = new Gp1GedMessengerPublisher<Reading>({
    ...config,
    declarations: ENVOIS_GP1,
    logger: console,
  });
  return { send: (pk: number, reading: Reading) => publisher.send(pk, reading) };
}
```

## 3) The application reads the .env and injects it

```ts
// app.ts
const gp1 = createGp1GedMessengerService({
  apiBase: process.env.GP1_GED_MESSENGER_API_BASE,
  apiKey: process.env.GP1_GED_MESSENGER_API_KEY,
});

app.post("/readings/:pk", express.json(), async (req, res) => {
  const answer = await gp1.send(Number(req.params.pk), req.body);
  res.status(answer.sent || answer.reason === "NOTHING_TO_SEND" ? 200 : 502).json(answer);
});
```

## 4) Files

A declaration with `files(read)` deposits them in the asset, each under its category, before the asset is processed:

```ts
files: (lot) => lot.pieces.map((piece) => ({
  filename: piece.name,
  mimeType: piece.type,
  category: piece.category,
  bytes: piece.bytes,
})),
asset: (lot) => ({ description: lot.subject, actorId: lot.sender, autoPurge: true }),
```

## 5) Production notes

- The base address and the key come from the deployment's variables, never from a committed file.
- The library holds no connection: nothing to close at shutdown.
- `send` never throws for GED Messenger: read `sent` and `reason` in the answer.
