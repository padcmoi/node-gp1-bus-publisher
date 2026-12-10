# POC: node-gp1-bus-publisher

One NestJS application (Nest CLI) holds both integrations of the library, file for file:

- `src/gp1-ged-messenger/`: Parcours PPT's module, keys only. `envois/` holds one declaration per kind of file read
  by the AI (title deed, lease, service charges, diagnostics, Kbis, property sheet, ...), with their checks.
- `src/mail/`: plateforme-mail's, files only. `declarations/mail-pieces.declaration.ts` deposits the pieces of a mail
  under their categories.

A stand-in for GP1 GED Messenger (`ged-messenger/serve.js`) answers the routes the library calls, keeps assets and
files in memory, serves each file at its link, and when an asset is processed delivers its values and the files GP1
does not have yet in one message, as GED Messenger does. Every message delivered is listed at `GET /delivered`.

## Prove it

```bash
./prove.sh          # builds, proves, cleans up
KEEP=1 ./prove.sh   # leaves the stack running
```

1. Builds the library, packs it, installs the tarball in the NestJS application, starts GED Messenger and the
   application.
2. Sends every example of `proof/examples/` and checks, for each: the answer (`sent`, `reason`, `processed`,
   `deposited`, `already`, the keys held back by their check; a Parcours folder answers how many deliveries left
   in `processed`; every reading of a Parcours folder also reaches GP1 whole, by its GED piece, under `lectures`), then the message delivered to GP1, key for key and
   file for file, each file downloaded from its link and its sha256 checked. Exactly the expected messages, nothing
   else.
3. Restarts GED Messenger and proves again that values and files still reach GP1
   (`proof/apres-redemarrage/`: a Parcours folder not sent yet, and a mail).

| Example                    | Route                                     | What it proves                                            |
| -------------------------- | ----------------------------------------- | --------------------------------------------------------- |
| 01 titre de propriété      | `/gp1-ged-messenger/dossier/4121`         | every key of a deed reaches GP1                           |
| 02 code postal mal lu      | `/gp1-ged-messenger/dossier/4122`         | a value its RegExp refuses is held back, the others leave |
| 03 bail                    | `/gp1-ged-messenger/dossier/4121`         | an asset already delivered: only the new values leave     |
| 04, 05 décompte de charges | `/gp1-ged-messenger/dossier/4121`, `4123` | the syndic, and a malformed email held back               |
| 06, 07 diagnostics         | `/gp1-ged-messenger/dossier/4121`, `4124` | the DPE, and class H held back                            |
| 08 Kbis, 09 fiche bien     | `/gp1-ged-messenger/dossier/4125`, `4121` | one key each                                              |
| 10 RIB                     | `/gp1-ged-messenger/dossier/4121`         | no GP1 key: the reading leaves whole, under `lectures`    |
| 11 autre                   | `/gp1-ged-messenger/dossier/4121`         | no declaration: the reading leaves whole, too             |
| 12 bail rien lu            | `/gp1-ged-messenger/dossier/4121`         | no GP1 key read: the reading leaves whole                 |
| 13 pièces d'un mail        | `/mail/pieces/4121`                       | two PDFs deposited under their categories, delivered      |
| 14 mêmes pièces            | `/mail/pieces/4121`                       | already held: nothing deposited, nothing processed        |
| 15 aucune pièce            | `/mail/pieces/4121`                       | `NOTHING_TO_SEND`                                         |
| 16 dossier entier          | `/gp1-ged-messenger/dossier/4126`         | deed, lease, Kbis and RIB of a folder: ONE delivery       |
| 17 dossier renvoyé         | `/gp1-ged-messenger/dossier/4126`         | the same folder again: ONE delivery, every value again    |

## Services

| Service         | Port | Role                                                    |
| --------------- | ---- | ------------------------------------------------------- |
| `ged-messenger` | 4030 | GP1 GED Messenger stand-in, key `poc-ged-messenger-key` |
| `nestjs-app`    | 4010 | the application, both modules                           |
| `proof`         |      | runs `proof/prove.mjs` (profile `proof`)                |

## By hand

```bash
KEEP=1 ./prove.sh
curl -s -X POST localhost:4010/gp1-ged-messenger/dossier/4121 \
  -H 'content-type: application/json' --data @<(node -e 'console.log(JSON.stringify(require("./proof/examples/03-bail.json").corps))')
curl -s localhost:4030/delivered
docker compose --profile proof down -v --rmi local
```

To run the application on the host against the stand-in, copy `nestjs-app/.env.sample` to `nestjs-app/.env`.
