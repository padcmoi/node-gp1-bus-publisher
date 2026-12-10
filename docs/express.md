# Express integration

The application has one module and one service. The module keeps the data from outside, the queue that receives everything and its broker read from the `.env`, and injects them into the service. The service, the bridge between the library and the application, instantiates the library with them and its dependencies. The library never reads `process.env` itself.

## 1) A declaration per business document

```ts
// src/gp1-bus/envois/bail.envoi.ts
import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { Lecture } from "../lecture.js";

export const envoiBail = defineGp1Declaration({
  name: "bail",
  namespace: "folder",
  method: "PATCH",
  match: (lecture: Lecture) => lecture.type === "bail",
  read: (lecture) => lecture.bail,
  keys: (bail) => ({
    rent_price_excluding_charges: bail.loyerMensuel,
    rent_charges_price: bail.chargesMensuelles,
  }),
  regex: { rent_price_excluding_charges: /^\d+(\.\d+)?$/, rent_charges_price: /^\d+(\.\d+)?$/ },
});
```

## 2) The service: the bridge, it instantiates the library

```ts
// src/gp1-bus/gp1-bus.service.ts
import { Gp1BusPublisher, defineGp1Declarations, type Gp1BusConnection } from "@gestionpratique/node-gp1-bus-publisher";
import type { Lecture } from "./lecture.js";
import { envoiBail } from "./envois/bail.envoi.js";

export type Gp1BusModuleOptions = Gp1BusConnection;

export class Gp1BusService {
  private readonly publisher: Gp1BusPublisher<Lecture>;

  constructor(options: Gp1BusModuleOptions) {
    this.publisher = new Gp1BusPublisher<Lecture>({
      queue: options.queue,
      protocol: options.protocol,
      host: options.host,
      port: options.port,
      user: options.user,
      password: options.password,
      vhost: options.vhost,
      declarations: defineGp1Declarations<Lecture>([envoiBail]),
      logger: console,
    });
  }

  send(folderId: number, lecture: Lecture) {
    return this.publisher.send(folderId, lecture);
  }

  close() {
    return this.publisher.close();
  }
}
```

## 3) The module: it keeps the data from outside and injects them into the service

```ts
// src/gp1-bus/gp1-bus.module.ts
import { Gp1BusService } from "./gp1-bus.service.js";

export const gp1Bus = new Gp1BusService({
  queue: process.env.GP1_BUS_QUEUE,
  protocol: process.env.GP1_BUS_PROTOCOL,
  host: process.env.GP1_BUS_HOST,
  port: process.env.GP1_BUS_PORT,
  user: process.env.GP1_BUS_USER,
  password: process.env.GP1_BUS_PASSWORD,
  vhost: process.env.GP1_BUS_VHOST,
});
```

- `queue`: the queue that receives every message the library publishes, the one GP1's `rabbit_bus` listens to.
- `protocol`, `host`, `port`, `user`, `password`, `vhost`: the broker the queue is on, field by field.
- `declarations`: every declaration of the application.
- `gedMessenger`, optional: the function that calls GED Messenger, for the declarations with files (see the [NestJS guide](./nestjs.md#5-files-through-ged-messenger-plateforme-mail)).

## 4) Route usage

```ts
// src/routes/gp1-bus.routes.ts
import { Router } from "express";
import { gp1Bus } from "../gp1-bus/gp1-bus.module.js";
import type { Lecture } from "../gp1-bus/lecture.js";

export const gp1BusRouter = Router();

gp1BusRouter.post("/gp1-bus/lecture/:folderId", async (req, res, next) => {
  try {
    const answer = await gp1Bus.send(Number(req.params.folderId), req.body as Lecture);
    res.json(answer);
  } catch (error) {
    next(error);
  }
});
```

The answer is `{ declaration, namespace, via, keys, files, rejected, sent, reason?, correlationId? }`.

## 5) Shutdown

```ts
const server = app.listen(port);

process.on("SIGTERM", () => {
  server.close(() => {
    void gp1Bus.close();
  });
});
```

## 6) Production notes

- The connection opens at the first `send`, stays open, and opens again after a loss.
- The queue belongs to GP1 and is never declared. A missing queue makes `send` throw.
- `send` resolves once the broker has confirmed the message. The message is persistent.
- With an empty `queue`, `host`, `user` or `password`, `send` answers `BUS_NOT_CONFIGURED` and publishes nothing.
