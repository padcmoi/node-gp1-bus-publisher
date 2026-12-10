import * as nest from "@nestjs/common";
import { Gp1BusPublisher } from "@gestionpratique/node-gp1-bus-publisher";
import { GP1_DECLARATIONS } from "./declarations/index.js";
import type { MailPieces } from "./declarations/mail-pieces.declaration.js";
import { GedMessengerService } from "./ged-messenger.service.js";
import { GP1_BUS_OPTIONS, type Gp1BusModuleOptions } from "./gp1-bus.options.js";

// THE BRIDGE BETWEEN THE GP1 BUS LIBRARY (@gestionpratique/node-gp1-bus-publisher) AND THE PLATFORM.
//
// It receives from GedMessengerModule the data from outside, the queue that receives everything and the broker it is on,
// field by field, and instantiates the library once with them and its dependencies: every declaration of declarations/ and GED Messenger,
// called with the API's address and key. The pieces of a mail carry files: the library hands them to GED Messenger,
// which delivers them to GP1 on its own queue.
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

  // The pieces of a mail ticked for one namespace, sent to GP1 under the folder.
  send(folderId: number, pieces: MailPieces) {
    return this.publisher.send(folderId, pieces);
  }

  async onModuleDestroy() {
    await this.publisher.close();
  }
}
