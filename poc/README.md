# POC: node-gp1-bus-publisher

This POC proves the library end to end in a real NestJS application, `nestjs-app/`: a Nest CLI project (`nest build`), its data from outside in the environment (`.env`, read by `ConfigModule`).

Each module of the application is built the same way:

1. **The module keeps the data from outside**, read from the `.env` field by field: the queue that receives everything (`NEST_GP1_BUS_QUEUE`) and the broker it is on (`NEST_GP1_BUS_PROTOCOL`, `_HOST`, `_PORT`, `_USER`, `_PASSWORD`, `_VHOST`), under the injection token `GP1_BUS_OPTIONS`.
2. **The module injects them into `Gp1BusService`**, the bridge between the library and the application.
3. **`Gp1BusService` instantiates the library** with them and its dependencies: the declarations, the logger, and GED Messenger for files.
4. **The rest of the application only knows `Gp1BusService`**: a controller receives it by its constructor and calls `send`.

```
.env  ->  Gp1BusModule (GP1_BUS_OPTIONS)  ->  Gp1BusService  ->  new Gp1BusPublisher({ queue, protocol, host, port, user, password, vhost, declarations, logger })
```

The application holds two such modules:

- `gp1-bus/`: Parcours PPT's folder, file for file. One `*.envoi.ts` per kind of file the AI reads, and the route `POST /gp1-bus/lecture/:numero`.
- `mail/`: plateforme-mail, file for file for its declaration, its `Gp1BusService` and what its module keeps. GED Messenger is injected into its service, and the route `POST /mail/pieces/:folderId` stands in for "Mettre dans GP1".

Two stand-ins play the systems outside the application:

- GP1, which owns the queue and reads it;
- GED Messenger, which keeps the files, serves each one at its link, and delivers values and files to GP1 on its queue.

Each example is a real-shaped AI reading, or the pieces of a mail. The proof sends it and then reads what GP1 received on its queue. It compares every key, value and file with what is expected.

## Prove it

```bash
./prove.sh
```

1. It builds the library and the NestJS application (`nest build`), then starts RabbitMQ, the GP1 stand-in, the GED Messenger stand-in and the application.
2. It sends the 15 examples of `proof/examples/` and checks for each one:
   - the answer of the application;
   - the queue GP1 received it on, the namespace, `pk`, keys and values, plus the `correlationId`, `application/json` and persistence;
   - each file GP1 received: its category, name, type and size, downloaded from its link and its sha256 checked;
   - that nothing else reached GP1.
3. It restarts RabbitMQ and proves again that values (`examples/03-bail.json`) and a new file (`apres-redemarrage/mail-quittance.json`) reach GP1, so both have reconnected.
4. It stops everything and deletes the images it built (`KEEP=1 ./prove.sh` leaves the stack running).

The exit code is `1` on the first difference.

Output of a run:

```
OK    Titre de propriété, tout lu
      POST /gp1-bus/lecture/4121
      GP1 a reçu sur gp1.rabbit_bus  folder:PATCH  pk 4121  (persistant, application/json)
        address                        = "12 rue de l'Exemple"
        zip_code                       = "13001"
        city                           = "Marseille"
        area                           = 48.5
        type_propriete                 = "copropriete"
        numero_lots_copropriete        = "78, 216"

OK    Titre de propriété, code postal mal lu, adresse vide
      POST /gp1-bus/lecture/4122
      GP1 a reçu  folder:PATCH  pk 4122  (persistant, application/json)
        city                           = "Marseille"
        area                           = 31
        retenu par sa regex : zip_code /^\d{5}$/

OK    Bail
      POST /gp1-bus/lecture/4121
      GP1 a reçu  folder:PATCH  pk 4121  (persistant, application/json)
        rent_price_excluding_charges   = 750
        rent_charges_price             = 60

OK    Décompte de charges
      POST /gp1-bus/lecture/4121
      GP1 a reçu  folder:PATCH  pk 4121  (persistant, application/json)
        syndic_name                    = "Cabinet Syndic Exemple"
        syndic_email                   = "contact@syndic-exemple.test"
        syndic_phone                   = "04 91 00 00 00"

OK    Décompte de charges, e-mail du syndic mal lu
      POST /gp1-bus/lecture/4123
      GP1 a reçu  folder:PATCH  pk 4123  (persistant, application/json)
        syndic_name                    = "Cabinet Syndic Exemple"
        retenu par sa regex : syndic_email /^[^\s@]+@[^\s@]+\.[^\s@]+$/

OK    Diagnostics (DPE)
      POST /gp1-bus/lecture/4121
      GP1 a reçu  folder:PATCH  pk 4121  (persistant, application/json)
        dpe                            = "D"
        date_dpe                       = "2024-05-13"
        date_limit_dpe                 = "2034-05-12"

OK    Diagnostics, classe énergie H (n'existe pas)
      POST /gp1-bus/lecture/4124
      GP1 a reçu  folder:PATCH  pk 4124  (persistant, application/json)
        date_dpe                       = "2023-02-01"
        date_limit_dpe                 = "2033-01-31"
        retenu par sa regex : dpe /^[A-G]$/

OK    Kbis
      POST /gp1-bus/lecture/4125
      GP1 a reçu  folder:PATCH  pk 4125  (persistant, application/json)
        society                        = "SCI EXEMPLE"

OK    Fiche d'information du bien
      POST /gp1-bus/lecture/4121
      GP1 a reçu  folder:PATCH  pk 4121  (persistant, application/json)
        identifiant_fiscal             = "130010000001"

OK    RIB (aucun champ GP1 connu : rien ne part)
      POST /gp1-bus/lecture/4121
      rien n'est parti vers GP1 : NOTHING_TO_SEND

OK    Fichier lu comme « autre » (pas de déclaration : rien ne part)
      POST /gp1-bus/lecture/4121
      rien n'est parti vers GP1 : NO_DECLARATION

OK    Bail dont l'IA n'a rien lu
      POST /gp1-bus/lecture/4121
      rien n'est parti vers GP1 : NOTHING_READ

OK    plateforme-mail : RIB et bail d'un mail mis dans GP1, namespace « owner », par GED Messenger
      POST /mail/pieces/4121
      par GED Messenger : asset a4908d60-…, déposés ["rib.pdf","bail.pdf"], déjà là []
      GP1 a reçu sur gp1.rabbit_bus  owner:PATCH  pk 4121  (persistant, application/json)
        fichier rib.pdf (RIB, application/pdf, 58 octets) téléchargé par son lien, sha256 vérifié
        fichier bail.pdf (Bail, application/pdf, 59 octets) téléchargé par son lien, sha256 vérifié

OK    plateforme-mail : les mêmes pièces mises une 2e fois (GED Messenger les a, rien ne repart)
      POST /mail/pieces/4121
      par GED Messenger : asset a4908d60-…, déposés [], déjà là ["rib.pdf","bail.pdf"]
      rien n'est parti vers GP1 : GED Messenger a déjà tout, rien à traiter

OK    plateforme-mail : aucune pièce cochée (rien ne part)
      POST /mail/pieces/4121
      rien n'est parti vers GP1 : NOTHING_TO_SEND

GP1 a reçu exactement 10 messages, ceux attendus, et rien d'autre

PROUVÉ : 15/15 exemples
== RabbitMQ restarted, the application reconnects
OK    Bail
      ...
OK    plateforme-mail : une quittance ajoutée au même dossier, après le redémarrage de RabbitMQ
      ...
        fichier quittance.pdf (Quittance, application/pdf, 64 octets) téléchargé par son lien, sha256 vérifié

PROUVÉ : 2/2 exemples
```

## Services

| Service         | Host port (local only) | Role                                                                                                                               |
| --------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `rabbitmq`      | 5672, 15672 (UI)       | The broker                                                                                                                         |
| `gp1-reader`    | 4020                   | Stands in for GP1: owns and declares the queue `gp1.rabbit_bus`, prints every message, lists them on `GET /received`               |
| `ged-messenger` | 4030                   | Stands in for GED Messenger: its `/api/v1/assets` routes behind `X-Api-Key`, the files at their link, delivers on `gp1.rabbit_bus` |
| `nestjs-app`    | 4010                   | The NestJS application: Parcours PPT's `gp1-bus` module and plateforme-mail's, `NEST_GP1_BUS_QUEUE=gp1.rabbit_bus`                 |
| `proof`         |                        | `proof/prove.mjs`, run by `prove.sh` (compose profile `proof`)                                                                     |

Set the host ports with `POC_RABBITMQ_PORT`, `POC_RABBITMQ_UI_PORT`, `POC_READER_PORT`, `POC_GED_MESSENGER_PORT` and `POC_APP_PORT`.

## The NestJS application

```
nestjs-app/
  nest-cli.json, tsconfig.json, tsconfig.build.json, package.json   a Nest CLI project: npm run build = nest build
  .env.sample                         the data from outside: the queue, its broker, GED Messenger's address and key
  Dockerfile                          packs the library, installs it, nest build, npm run start:prod
src/
  main.ts                             NestFactory.create(AppModule), shutdown hooks
  app.module.ts                       ConfigModule (the .env), Gp1BusModule, MailModule
  gp1-bus/                            Parcours PPT's folder, file for file
    envoi-gp1.ts                      the input: a reading as the screen shows it (ResultatLu)
    envois/titre-propriete.envoi.ts   acte        -> folder:PATCH  address, zip_code, city, area, type_propriete, numero_lots_copropriete
    envois/decompte-charges.envoi.ts  charges     -> folder:PATCH  syndic_name, syndic_email, syndic_phone
    envois/bail.envoi.ts              bail        -> folder:PATCH  rent_price_excluding_charges, rent_charges_price
    envois/diagnostics.envoi.ts       diagnostic  -> folder:PATCH  dpe, date_dpe, date_limit_dpe
    envois/kbis.envoi.ts              kbis        -> folder:PATCH  society
    envois/fiche-bien.envoi.ts        ficheBien   -> folder:PATCH  identifiant_fiscal
    envois/rib, piece-identite, taxe-fonciere, assurance-pno, etat-des-lieux: no GP1 field known, nothing leaves
    envois/index.ts                   ENVOIS_GP1 = defineGp1Declarations([...]), the list Gp1BusService injects
    gp1-bus.options.ts                GP1_BUS_OPTIONS, the token of what the module keeps: { queue, protocol, host, port, user, password, vhost }
    gp1-bus.module.ts                 keeps the queue and the broker of the .env, field by field (ConfigService), injects them into Gp1BusService
    gp1-bus.service.ts                Gp1BusService: new Gp1BusPublisher({ queue, protocol, host, ..., declarations: ENVOIS_GP1, logger })
    gp1-bus.controller.ts             POST /gp1-bus/lecture/:numero  { resultat }  ->  gp1Bus.send(numero, resultat)
  mail/                               plateforme-mail
    declarations/                     plateforme-mail's api/src/ged-messenger/declarations/, file for file
    gp1-bus.options.ts                plateforme-mail's, file for file
    gp1-bus.service.ts                plateforme-mail's Gp1BusService, file for file: new Gp1BusPublisher({ queue, protocol, host, ..., declarations, gedMessenger, logger })
    ged-messenger.service.ts          stands in for plateforme-mail's GedMessengerService: request(), address and key from the .env
    mail.module.ts                    keeps the queue and the broker of the .env, injects them into Gp1BusService, as GedMessengerModule does
    mail.controller.ts                POST /mail/pieces/:folderId  { namespace, description, actorId, pieces }  ->  gp1Bus.send(folderId, pieces)
```

## By hand

The stack left running, the application can also run on the host, its `.env` copied from `.env.sample`:

```bash
KEEP=1 ./prove.sh
docker compose stop nestjs-app
(cd .. && npm ci && npm run build)
cd nestjs-app && cp .env.sample .env && npm install && npm run start:dev
```

Then:

```bash
curl -X POST http://127.0.0.1:4010/gp1-bus/lecture/4121 -H 'content-type: application/json' \
  -d '{"resultat":{"typeReel":"bail","bail":{"loyerMensuel":750,"chargesMensuelles":60}}}'
docker compose logs -f gp1-reader
docker compose --profile proof down -v --rmi local
```
