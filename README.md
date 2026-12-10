# @gestionpratique/node-gp1-bus-publisher

Declare what an application sends to GP1, and it publishes on GP1's RabbitMQ bus.

In the application, one module and one service:

1. **The module keeps the data from outside**: the queue that receives everything and its broker, read from the `.env`.
2. **It injects them into the service**, the bridge between the library and the application.
3. **The service instantiates the library** with them and its dependencies: the declarations, the logger, GED Messenger for files.
4. **The rest of the application only knows the service.**

```
.env  ->  Gp1BusModule (GP1_BUS_OPTIONS)  ->  Gp1BusService  ->  new Gp1BusPublisher({ queue, protocol, host, port, user, password, vhost, declarations, logger })
```

A declaration describes one business document, such as a title deed. It holds:

- which input it applies to (`match`) and what it reads from it (`read`);
- the GP1 namespace it targets and the method;
- every GP1 key with the value it carries;
- optionally, a regex per key so a malformed value never leaves;
- optionally, the files sent along with the values, which go through GED Messenger.

The library knows no business. Each application writes its declarations, one file per document, and its service injects them into the `Gp1BusPublisher` it instantiates. The library then picks the declaration of each input it is given. It never reads `process.env`: the module reads the queue and the broker from the `.env`, and they reach the library through the service.

## Install

The package is public, under the `gestionpratique` npm organization. Until a version is published there, pack it and install the tarball in the application:

```bash
# in this repository
npm ci && npm run build && npm pack
# in the application
cp gestionpratique-node-gp1-bus-publisher-<version>.tgz vendor/
npm i ./vendor/gestionpratique-node-gp1-bus-publisher-<version>.tgz
```

In a Docker build, copy `vendor/` before `npm ci`.

The package ships ESM and CommonJS with types. It runs on Node 18+ and resolves under `NodeNext`, `Node16` and `Bundler`.

## The message GP1 reads

```json
{
  "namespace": "folder:PATCH",
  "correlationId": "<uuid>",
  "args": { "pk": 4121, "data": { "zip_code": "13001" }, "files": [] }
}
```

- `namespace` is `<namespace>:<METHOD>`.
- `pk` is the primary key of the GP1 record, a number or a string.
- `data` holds the GP1 keys and their values.
- `files` lists the files, empty when only values leave.

The message is published as persistent JSON on the queue given to the constructor. It counts as sent once the broker confirms it.

## Quick start

One file per business document, in the application:

```ts
// src/gp1-bus/envois/titre-propriete.envoi.ts
import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";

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
  }),
  regex: { zip_code: /^\d{5}$/, area: /^\d+(\.\d+)?$/ },
});
```

The list of the application's declarations:

```ts
// src/gp1-bus/envois/index.ts
import { defineGp1Declarations } from "@gestionpratique/node-gp1-bus-publisher";

export const ENVOIS_GP1 = defineGp1Declarations<ResultatLu>([envoiTitrePropriete, envoiBail /* … */]);
```

The module keeps the data from outside, the queue and the broker of the `.env`, and injects them into the service:

```ts
// src/gp1-bus/gp1-bus.options.ts
export const GP1_BUS_OPTIONS = Symbol("GP1_BUS_OPTIONS");
export type Gp1BusModuleOptions = Gp1BusConnection;

// src/gp1-bus/gp1-bus.module.ts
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

The service, the bridge between the library and the application, instantiates the library with them, the declarations and the logger:

```ts
// src/gp1-bus/gp1-bus.service.ts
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

  send(numero: number, resultat: ResultatLu) {
    return this.publisher.send(numero, resultat);
  }

  async onModuleDestroy() {
    await this.publisher.close();
  }
}
```

The rest of the application receives `Gp1BusService` by its constructor and calls `send`:

```ts
await this.gp1Bus.send(4121, resultat);
```

The answer:

```json
{
  "declaration": "titre de propriété",
  "namespace": "folder:PATCH",
  "via": "bus",
  "keys": ["address", "zip_code"],
  "files": 0,
  "rejected": [],
  "sent": true,
  "correlationId": "<uuid>"
}
```

## The constructor of the library

What the service gives `new Gp1BusPublisher(...)`:

| Option         | Required | What it is                                                                                                                      |
| -------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `queue`        | yes      | The queue that receives every message the library publishes: the queue GP1's `rabbit_bus` listens to. From the `.env`.          |
| `protocol`     | no       | `amqps` or `amqp`. Empty: `amqps`.                                                                                              |
| `host`         | yes      | The host of the broker. From the `.env`.                                                                                        |
| `port`         | no       | Its port, a number or its text. Empty: 5671 in `amqps`, 5672 in `amqp`.                                                         |
| `user`         | yes      | The account the library connects with. From the `.env`.                                                                         |
| `password`     | yes      | Its password. From the `.env`.                                                                                                  |
| `vhost`        | no       | The vhost the queue is in. Empty: `/`.                                                                                          |
| `declarations` | yes      | Every declaration of the application. The first one that matches an input sends it.                                             |
| `gedMessenger` | no       | The function that calls GED Messenger, for the declarations with files. Without it, they answer `GED_MESSENGER_NOT_CONFIGURED`. |
| `logger`       | no       | `{ log, warn, error }`: Nest's `Logger`, or `console` by default.                                                               |

An empty `queue`, `host`, `user` or `password` is accepted: nothing is published, and `send` answers `BUS_NOT_CONFIGURED`.

## The rules `send` applies

| Case                                        | What happens                                                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| No declaration matches the input            | Nothing leaves: `{ sent: false, reason: "NO_DECLARATION" }`.                                                |
| Several declarations match                  | The first one in the injected list sends it.                                                                |
| `read` returns `null` or `undefined`        | Nothing leaves: `{ sent: false, reason: "NOTHING_READ" }`.                                                  |
| Value `null`, `undefined`, `""` or `[]`     | The key is left out: an update never empties a GP1 field.                                                   |
| Value refused by its regex                  | The key is left out and listed in `rejected`. The warning names the key and the regex, never the value.     |
| A list under a key with a regex             | Every element must match.                                                                                   |
| No key left and no file                     | Nothing leaves: `{ sent: false, reason: "NOTHING_TO_SEND" }`.                                               |
| Empty `queue`, `host`, `user` or `password` | Nothing leaves: `{ sent: false, reason: "BUS_NOT_CONFIGURED" }`.                                            |
| Declaration with files, no GED Messenger    | Nothing leaves: `{ sent: false, reason: "GED_MESSENGER_NOT_CONFIGURED" }`.                                  |
| GED Messenger refuses or does not answer    | `{ sent: false, reason: <its code> }`, with what was done before. Unreachable: `GED_MESSENGER_UNAVAILABLE`. |
| Queue missing on the broker                 | `send` throws. The queue belongs to GP1: it is checked, never declared.                                     |
| Connection or channel lost                  | The next `send` opens a new one.                                                                            |

## API

| Export                                                    | Role                                                                                                                                                                                                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Gp1BusPublisher<TInput>`                                 | The library, instantiated by the application's service: `new Gp1BusPublisher({ queue, protocol?, host, port?, user, password, vhost?, declarations, gedMessenger?, logger? })`, then `send(pk, input)`, `publish(message)`, `close()`, `configured`, `queue`. |
| `defineGp1Declaration(declaration)`                       | Declares a business document. It infers the input, what is read and the keys, and checks the regex keys against them.                                                                                                                                         |
| `defineGp1Declarations<TInput>([...])`                    | Declares the list of the application's declarations, all of one input: the list the service injects into the library.                                                                                                                                         |
| `buildGp1Message(declaration, pk, input)`                 | Builds the message of one declaration without publishing it: `{ message, keys, rejected }`, or `null` when nothing is read.                                                                                                                                   |
| `readGp1Declaration(declaration, input)`                  | What one input carries under its declaration: `{ namespace, data, keys, rejected, files, asset }`, or `null`.                                                                                                                                                 |
| `deliverThroughGedMessenger(call, delivery)`              | Hands one input to GED Messenger, what `send` does for a declaration with files.                                                                                                                                                                              |
| `Gp1Declaration<TInput, TRead, TKeys>`                    | `{ name, namespace, method, match?(input), read(input), keys(read), regex?, files?(read), asset?(read) }`.                                                                                                                                                    |
| `Gp1DeclarationOf<TInput>`                                | Any declaration of an input: the type of the injected list.                                                                                                                                                                                                   |
| `Gp1BusConnection`                                        | `{ queue, protocol?, host, port?, user, password, vhost? }`: what the module keeps from the `.env`.                                                                                                                                                           |
| `Gp1BusOptions<TInput>`                                   | The options of the constructor.                                                                                                                                                                                                                               |
| `Gp1SendAnswer`                                           | What `send` answers.                                                                                                                                                                                                                                          |
| `Gp1FileContent`                                          | `{ filename, mimeType, category, bytes }`, a file a declaration hands over.                                                                                                                                                                                   |
| `Gp1File`                                                 | `{ id, category, filename, mimeType, size, sha256, url }`, the entry GP1 receives from GED Messenger.                                                                                                                                                         |
| `Gp1Asset`                                                | `{ description?, actorId?, autoPurge? }`, what GED Messenger keeps the files under.                                                                                                                                                                           |
| `Gp1GedMessengerCall`                                     | `(request) => Promise<{ status, body }>`, the function that calls GED Messenger.                                                                                                                                                                              |
| `Gp1BusLogger`                                            | `{ log, warn, error }`: Nest's `Logger` or `console`.                                                                                                                                                                                                         |
| `Gp1Message`, `Gp1Value`, `Gp1Method`, `Gp1RejectedValue` | The message and value types.                                                                                                                                                                                                                                  |

## Files: through GED Messenger

A declaration with `files` goes through GED Messenger, which keeps the files and delivers values and files to GP1 in one message, with a link per file. The module keeps the queue and the broker of the `.env` the same way, and the service also injects into the library the function that calls GED Messenger. When the namespace depends on the input, `namespace` is a function:

```ts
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

@nest.Injectable()
export class Gp1BusService {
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
      declarations: defineGp1Declarations([mailPieces]),
      gedMessenger: (request) => gedMessenger.request(request),
      logger: new nest.Logger("Gp1Bus"),
    });
  }

  send(folderId: number, pieces: MailPieces) {
    return this.publisher.send(folderId, pieces);
  }
}
```

The answer carries `via: "ged-messenger"`, the asset (`assetId`, `status`), the files `deposited` and those `already` held, and whether the asset was `processed`. The [NestJS guide](./docs/nestjs.md#5-files-through-ged-messenger-plateforme-mail) details it.

## Integration guides

- [NestJS](./docs/nestjs.md)
- [Express](./docs/express.md)
- [POC](./poc/README.md): `./poc/prove.sh` proves it on Parcours PPT's own declarations, and on files through a GED Messenger stand-in, then checks every key and every file GP1 receives.
- [Why this library exists](./docs/context/request.md)

## Development

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

## Configuration rule

- The library never reads `process.env`.
- The application's module reads the queue and the broker from the `.env` and injects them into its service, which gives them to the library's constructor.
