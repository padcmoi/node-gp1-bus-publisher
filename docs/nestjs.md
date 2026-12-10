# NestJS integration

Every application builds its GP1 bus the same way, in one module:

1. **The module keeps the data from outside**: the queue that receives everything and its broker, read from the `.env`, under an injection token.
2. **The module injects them into `Gp1BusService`**, the service that is the bridge between the library and the application.
3. **`Gp1BusService` instantiates the library** with them and its dependencies: the declarations, the logger, and GED Messenger when files leave.
4. **The rest of the application only knows `Gp1BusService`**, received by its constructor like any Nest service.

```
.env  ->  Gp1BusModule (GP1_BUS_OPTIONS)  ->  Gp1BusService  ->  new Gp1BusPublisher({ queue, protocol, host, port, user, password, vhost, declarations, logger })
```

This is Parcours PPT's layout (`apps/nestjs/src/gp1-bus/`), the same as the POC's (`poc/nestjs-app/`):

```
src/gp1-bus/
  envoi-gp1.ts                      the input: a reading as the screen shows it
  envois/
    titre-propriete.envoi.ts        one business document: match, read, namespace, GP1 keys, regex
    bail.envoi.ts
    index.ts                        ENVOIS_GP1 = defineGp1Declarations([...])
  gp1-bus.options.ts                GP1_BUS_OPTIONS, the token of what the module keeps: { queue, protocol, host, port, user, password, vhost }
  gp1-bus.module.ts                 keeps the queue and the broker of the .env, injects them into Gp1BusService
  gp1-bus.service.ts                Gp1BusService: new Gp1BusPublisher({ queue, protocol, host, ..., declarations: ENVOIS_GP1, logger })
  gp1-bus.controller.ts             receives a reading, hands it to Gp1BusService
```

## 1) The module keeps the data from outside

```ts
// src/gp1-bus/gp1-bus.options.ts
import type { Gp1BusConnection } from "@gestionpratique/node-gp1-bus-publisher";

export const GP1_BUS_OPTIONS = Symbol("GP1_BUS_OPTIONS");

export type Gp1BusModuleOptions = Gp1BusConnection;
```

```ts
// src/gp1-bus/gp1-bus.module.ts
import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Gp1BusController } from "./gp1-bus.controller.js";
import { GP1_BUS_OPTIONS, type Gp1BusModuleOptions } from "./gp1-bus.options.js";
import { Gp1BusService } from "./gp1-bus.service.js";

@Module({
  controllers: [Gp1BusController],
  providers: [
    {
      provide: GP1_BUS_OPTIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        ({
          queue: config.get<string>("NEST_GP1_BUS_QUEUE"),
          protocol: config.get<string>("NEST_GP1_BUS_PROTOCOL"),
          host: config.get<string>("NEST_GP1_BUS_HOST"),
          port: config.get<string>("NEST_GP1_BUS_PORT"),
          user: config.get<string>("NEST_GP1_BUS_USER"),
          password: config.get<string>("NEST_GP1_BUS_PASSWORD"),
          vhost: config.get<string>("NEST_GP1_BUS_VHOST"),
        }) satisfies Gp1BusModuleOptions,
    },
    Gp1BusService,
  ],
  exports: [Gp1BusService],
})
export class Gp1BusModule {}
```

| Variable                | Role                                                                       |
| ----------------------- | -------------------------------------------------------------------------- |
| `NEST_GP1_BUS_QUEUE`    | The queue that receives everything: the one GP1's `rabbit_bus` listens to. |
| `NEST_GP1_BUS_PROTOCOL` | `amqps` or `amqp`. Empty: `amqps`.                                         |
| `NEST_GP1_BUS_HOST`     | The host of the broker.                                                    |
| `NEST_GP1_BUS_PORT`     | Its port. Empty: 5671 in `amqps`, 5672 in `amqp`.                          |
| `NEST_GP1_BUS_USER`     | The account the library connects with.                                     |
| `NEST_GP1_BUS_PASSWORD` | Its password (secret).                                                     |
| `NEST_GP1_BUS_VHOST`    | The vhost the queue is in. Empty: `/`.                                     |

The names are the application's own. The library never reads `process.env`: the module reads the `.env`, and the values reach the library through `Gp1BusService`.

## 2) The service: the bridge, it instantiates the library

```ts
// src/gp1-bus/gp1-bus.service.ts
import { Inject, Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { Gp1BusPublisher } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "./envoi-gp1.js";
import { ENVOIS_GP1 } from "./envois/index.js";
import { GP1_BUS_OPTIONS, type Gp1BusModuleOptions } from "./gp1-bus.options.js";

@Injectable()
export class Gp1BusService implements OnModuleDestroy {
  private readonly publisher: Gp1BusPublisher<ResultatLu>;

  constructor(@Inject(GP1_BUS_OPTIONS) options: Gp1BusModuleOptions) {
    this.publisher = new Gp1BusPublisher<ResultatLu>({
      queue: options.queue,
      protocol: options.protocol,
      host: options.host,
      port: options.port,
      user: options.user,
      password: options.password,
      vhost: options.vhost,
      declarations: ENVOIS_GP1,
      logger: new Logger("Gp1Bus"),
    });
  }

  get queue() {
    return this.publisher.queue;
  }

  send(numero: number, resultat: ResultatLu) {
    return this.publisher.send(numero, resultat);
  }

  async onModuleDestroy() {
    await this.publisher.close();
  }
}
```

What the service gives the library:

| Option         | Required | What it is                                                                                                                                  |
| -------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `queue`        | yes      | The queue that receives every message the library publishes: the queue GP1's `rabbit_bus` listens to. Kept by the module, from the `.env`.  |
| `protocol`     | no       | `amqps` or `amqp`. Empty: `amqps`. Kept by the module, from the `.env`.                                                                     |
| `host`         | yes      | The host of the broker. Kept by the module, from the `.env`.                                                                                |
| `port`         | no       | Its port, a number or its text. Empty: 5671 in `amqps`, 5672 in `amqp`. Kept by the module, from the `.env`.                                |
| `user`         | yes      | The account the library connects with. Kept by the module, from the `.env`.                                                                 |
| `password`     | yes      | Its password. Kept by the module, from the `.env`.                                                                                          |
| `vhost`        | no       | The vhost the queue is in. Empty: `/`. Kept by the module, from the `.env`.                                                                 |
| `declarations` | yes      | Every declaration of the application (section 4). The first one that matches an input sends it.                                             |
| `gedMessenger` | no       | The function that calls GED Messenger, for the declarations with files (section 5). Without it, they answer `GED_MESSENGER_NOT_CONFIGURED`. |
| `logger`       | no       | Nest's `Logger`, or `console` by default.                                                                                                   |

An empty `queue`, `host`, `user` or `password` is accepted: nothing is published, and `send` answers `BUS_NOT_CONFIGURED`. `queue` gives back the queue the library publishes on, `null` without one.

The service closes the connection to the broker on shutdown (`onModuleDestroy`): enable `app.enableShutdownHooks()`.

## 3) The application injects the service

A controller or a service of the module, or of a module that imports `Gp1BusModule`, receives `Gp1BusService` by its constructor:

```ts
// src/gp1-bus/gp1-bus.controller.ts
@Controller("gp1-bus")
export class Gp1BusController {
  constructor(private readonly gp1Bus: Gp1BusService) {}

  @Post("lecture/:numero")
  @HttpCode(200)
  lecture(@Param("numero", ParseIntPipe) numero: number, @Body() corps: { resultat: ResultatLu }) {
    return this.gp1Bus.send(numero, corps.resultat);
  }
}
```

## 4) The declarations, one file per business document

```ts
// src/gp1-bus/envois/titre-propriete.envoi.ts
import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

export const envoiTitrePropriete = defineGp1Declaration({
  name: "titre de propriété",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "acte",
  read: (resultat) => resultat.acte,
  keys: (acte) => ({
    address: acte.adresse,
    zip_code: acte.cp,
    city: acte.ville,
    area: acte.surface,
    type_propriete: acte.copropriete ? "copropriete" : undefined,
  }),
  regex: { zip_code: /^\d{5}$/, area: /^\d+(\.\d+)?$/ },
});
```

- `match` says which input the declaration applies to.
- `read` takes from the input what the keys are built from. Its type types the parameter of `keys`.
- The keys are the names of the GP1 fields. The regex keys are checked against them at compile time.

The list `Gp1BusService` injects into the library, declared with `defineGp1Declarations`:

```ts
// src/gp1-bus/envois/index.ts
import { defineGp1Declarations } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

export const ENVOIS_GP1 = defineGp1Declarations<ResultatLu>([envoiTitrePropriete, envoiBail /* … */]);
```

## 5) Files: through GED Messenger (plateforme-mail)

A declaration with `files` does not go onto the queue itself. It goes through GED Messenger, which:

- keeps the files;
- gives GP1 a link to download each one;
- delivers values and files in one message, on the queue GED Messenger is configured with;
- follows what GP1 answers.

Its module keeps the queue and the broker of the `.env` the same way, and `Gp1BusService` also injects into the library the function that calls GED Messenger, with the application's own address and key. This is plateforme-mail's layout (`api/src/ged-messenger/`):

```ts
// declarations/mail-pieces.declaration.ts
import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";

export type MailPieces = {
  namespace: string;
  description: string;
  actorId: string;
  pieces: { name: string; type: string; category: string; bytes: Uint8Array }[];
};

export const mailPieces = defineGp1Declaration({
  name: "pièces du mail",
  namespace: (lot) => lot.namespace,
  method: "PATCH",
  read: (lot: MailPieces) => lot,
  keys: () => ({}),
  files: (lot) =>
    lot.pieces.map((piece) => ({ filename: piece.name, mimeType: piece.type, category: piece.category, bytes: piece.bytes })),
  asset: (lot) => ({ description: lot.description, actorId: lot.actorId, autoPurge: true }),
});

// declarations/index.ts
export const GP1_DECLARATIONS = defineGp1Declarations([mailPieces]);

// gp1-bus.service.ts
@nest.Injectable()
export class Gp1BusService implements nest.OnModuleDestroy {
  private readonly publisher: Gp1BusPublisher<MailPieces>;

  constructor(
    @nest.Inject(GP1_BUS_OPTIONS) options: Gp1BusModuleOptions,
    @nest.Inject(GedMessengerService) gedMessenger: Pick<GedMessengerService, "request">
  ) {
    this.publisher = new Gp1BusPublisher<MailPieces>({
      queue: options.queue,
      protocol: options.protocol,
      host: options.host,
      port: options.port,
      user: options.user,
      password: options.password,
      vhost: options.vhost,
      declarations: GP1_DECLARATIONS,
      gedMessenger: (request) => gedMessenger.request(request),
      logger: new nest.Logger("Gp1Bus"),
    });
  }

  send(folderId: number, pieces: MailPieces) {
    return this.publisher.send(folderId, pieces);
  }

  async onModuleDestroy() {
    await this.publisher.close();
  }
}

// ged-messenger.module.ts: it keeps the queue and the broker of the .env, injects them into Gp1BusService
@Module({
  providers: [
    {
      provide: GP1_BUS_OPTIONS,
      useFactory: () =>
        ({
          queue: process.env.NEST_GP1_BUS_QUEUE,
          protocol: process.env.NEST_GP1_BUS_PROTOCOL,
          host: process.env.NEST_GP1_BUS_HOST,
          port: process.env.NEST_GP1_BUS_PORT,
          user: process.env.NEST_GP1_BUS_USER,
          password: process.env.NEST_GP1_BUS_PASSWORD,
          vhost: process.env.NEST_GP1_BUS_VHOST,
        }) satisfies Gp1BusModuleOptions,
    },
    GedMessengerService,
    Gp1BusService,
    Gp1DepositService,
  ],
})
export class GedMessengerModule {}

// gp1-deposit.service.ts: "Mettre dans GP1" receives Gp1BusService by its constructor
const answer = await this.gp1Bus.send(request.folderId, { namespace, description, actorId, pieces });
```

- `namespace` as a function: the namespace is read from the input.
- `files` gives each file's content, name, type and GP1 category.
- `asset` gives what the files are kept under: what it is about, the person at its origin, and whether GED Messenger purges it once GP1 received everything.
- `gedMessenger` receives `{ method, path, json?, form? }`, with `path` under `/api/v1`. It answers `{ status, body }` whatever the status, and throws only when GED Messenger cannot be reached.

What the library does with each input it hands to GED Messenger:

1. It finds the asset of the record (namespace, pk) again, or creates it.
2. It deposits the files, one call per category. A file already held, with the same bytes under the same category, is not deposited again.
3. It adds the values to the asset's data.
4. It processes the asset, unless GP1 already received everything and nothing changed.

The answer carries `assetId`, `status`, `deposited`, `already` and `processed`, or the `refusal` of GED Messenger.

## 6) Production notes

- The connection to the broker opens at the first message, stays open, and opens again after a loss.
- The queue belongs to GP1 and is never declared. A missing queue makes `send` throw: the caller logs it.
- `send` resolves once the broker has confirmed the message. The message is persistent.
- A regex warning names the key and the regex, never the value, which may be personal.
- `Gp1BusService` calls `close()` on shutdown (`onModuleDestroy`): enable `app.enableShutdownHooks()`.
