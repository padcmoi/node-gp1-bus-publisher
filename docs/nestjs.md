# NestJS integration

One folder per application, the same shape everywhere:

```
src/gp1-ged-messenger/
  envoi-gp1.ts                        the input type the declarations read
  envois/                             one declaration per business document
    titre-propriete.envoi.ts
    bail.envoi.ts
    ...
    index.ts                          the list injected into the library
  gp1-ged-messenger.options.ts        what the module keeps from outside
  gp1-ged-messenger.module.ts         reads the .env, injects it into the service
  gp1-ged-messenger.service.ts        the bridge: instantiates the library
  gp1-ged-messenger.controller.ts     optional: the route that feeds it
```

## 1) The declarations

Keys only (Parcours PPT):

```ts
import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Titre de propriété: the file read as `acte`. */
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
  checks: {
    zip_code: /^\d{5}$/,
    area: /^\d+(\.\d+)?$/,
  },
});
```

Files only (plateforme-mail):

```ts
import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";

export interface MailPieces {
  namespace: string;
  description: string | null;
  actorId: string;
  pieces: { name: string; type: string; category: string; bytes: Uint8Array }[];
}

export const mailPieces = defineGp1Declaration({
  name: "pièces du mail",
  namespace: (lot) => lot.namespace,
  method: "PATCH",
  read: (lot: MailPieces) => lot,
  files: (lot) =>
    lot.pieces.map((piece) => ({ filename: piece.name, mimeType: piece.type, category: piece.category, bytes: piece.bytes })),
  asset: (lot) => ({ description: lot.description, actorId: lot.actorId, autoPurge: true }),
});
```

Both: give a declaration `keys` and `files`; values and files leave in the same delivery.

The list:

```ts
import { defineGp1Declarations } from "@gestionpratique/node-gp1-bus-publisher";

export const ENVOIS_GP1 = defineGp1Declarations<ResultatLu>([envoiTitrePropriete, envoiBail /* ... */]);
```

## 2) The module keeps the data from outside

```ts
// gp1-ged-messenger.options.ts
import type { Gp1GedMessengerConfig } from "@gestionpratique/node-gp1-bus-publisher";

export const GP1_GED_MESSENGER_OPTIONS = Symbol("GP1_GED_MESSENGER_OPTIONS");
export type Gp1GedMessengerModuleOptions = Pick<Gp1GedMessengerConfig, "apiBase" | "apiKey">;
```

```ts
// gp1-ged-messenger.module.ts
@Module({
  controllers: [Gp1GedMessengerController],
  providers: [
    {
      provide: GP1_GED_MESSENGER_OPTIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        ({
          apiBase: config.get<string>("NEST_GP1_GED_MESSENGER_API_BASE"),
          apiKey: config.get<string>("NEST_GP1_GED_MESSENGER_API_KEY"),
        }) satisfies Gp1GedMessengerModuleOptions,
    },
    Gp1GedMessengerService,
  ],
  exports: [Gp1GedMessengerService],
})
export class Gp1GedMessengerModule {}
```

## 3) The service: the bridge, it instantiates the library

```ts
@Injectable()
export class Gp1GedMessengerService {
  private readonly publisher: Gp1GedMessengerPublisher<ResultatLu>;

  constructor(@Inject(GP1_GED_MESSENGER_OPTIONS) options: Gp1GedMessengerModuleOptions) {
    this.publisher = new Gp1GedMessengerPublisher<ResultatLu>({
      apiBase: options.apiBase,
      apiKey: options.apiKey,
      declarations: ENVOIS_GP1,
      asset: (numero) => ({ description: `Dossier propriétaire ${numero}`, autoPurge: true }),
      logger: new Logger("Gp1GedMessenger"),
    });
  }

  /** Every reading of a folder whose reading is over: one delivery to GP1, never one per piece. */
  sendFolder(numero: number, resultats: readonly ResultatLu[]) {
    return this.publisher.sendAll(numero, resultats);
  }
}
```

The rest of the application injects `Gp1GedMessengerService` and calls `sendFolder`. Parcours PPT's service also
keeps the readings each folder was last sent with, and sends nothing when they did not change (the POC's copy,
`poc/nestjs-app/src/gp1-ged-messenger`). Nothing to close: the library holds no
connection, each call is a `fetch`.

## 4) The route (optional)

```ts
@Controller("gp1-ged-messenger")
export class Gp1GedMessengerController {
  constructor(private readonly gp1GedMessenger: Gp1GedMessengerService) {}

  @Post("dossier/:numero")
  @HttpCode(200)
  dossier(@Param("numero", ParseIntPipe) numero: number, @Body() corps: { resultats: ResultatLu[] }) {
    return this.gp1GedMessenger.sendFolder(numero, corps.resultats);
  }
}
```

## 5) Tests

The library calls the global `fetch` at each call: `vi.stubGlobal('fetch', ...)` stands in for GED Messenger in a
spec, or pass `fetch` in the options.

## 6) Production notes

- `NEST_GP1_GED_MESSENGER_API_BASE` (base address, no path) and `NEST_GP1_GED_MESSENGER_API_KEY` come from the CI
  variables, never from a committed file.
- A key created in GED Messenger as a test key makes every asset it creates a test asset.
- Without one of them, `send` answers `GED_MESSENGER_NOT_CONFIGURED` and logs a warning: nothing leaves.
- The logs carry the keys that left and those held back, never a value.
