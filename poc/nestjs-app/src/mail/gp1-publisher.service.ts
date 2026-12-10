import * as nest from "@nestjs/common";
import { Gp1GedMessengerPublisher } from "@gestionpratique/node-gp1-bus-publisher";
import { GP1_DECLARATIONS } from "./declarations/index.js";
import type { MailPieces } from "./declarations/mail-pieces.declaration.js";
import { GP1_PUBLISHER_OPTIONS, type Gp1PublisherOptions } from "./gp1-publisher.options.js";

// THE BRIDGE BETWEEN THE LIBRARY (@gestionpratique/node-gp1-bus-publisher) AND THE PLATFORM, as plateforme-mail has it.
//
// It receives from MailModule GED Messenger's base address and key, and instantiates the library once with them and its
// dependencies: every declaration of declarations/ and the logger. The pieces of a mail are files: the library deposits
// them in the asset of the folder, then processes it.
@nest.Injectable()
export class Gp1PublisherService {
  private readonly publisher: Gp1GedMessengerPublisher<MailPieces>;

  constructor(@nest.Inject(GP1_PUBLISHER_OPTIONS) options: Gp1PublisherOptions) {
    this.publisher = new Gp1GedMessengerPublisher<MailPieces>({
      apiBase: options.apiBase,
      apiKey: options.apiKey,
      declarations: GP1_DECLARATIONS,
      logger: new nest.Logger(Gp1PublisherService.name),
    });
  }

  // The pieces of a mail ticked for one namespace, sent to GP1 under the folder.
  send(folderId: number, pieces: MailPieces) {
    return this.publisher.send(folderId, pieces);
  }
}
