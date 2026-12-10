import * as nest from "@nestjs/common";
import { Gp1GedMessengerPublisher } from "@gestionpratique/node-gp1-bus-publisher";
import { GP1_DECLARATIONS } from "./declarations/index.js";
import type { MailPieces } from "./declarations/mail-pieces.declaration.js";

// THE BRIDGE BETWEEN THE LIBRARY (@gestionpratique/node-gp1-bus-publisher) AND THE PLATFORM, as plateforme-mail has it.
//
// It instantiates the library once with GP1 GED Messenger's base address and key, NEST_GP1_GED_MESSENGER_API_BASE and
// NEST_GP1_GED_MESSENGER_API_KEY of the .env, and its dependencies: every declaration of declarations/ and the logger.
// The pieces of a mail are files: the library deposits them in the asset of the folder, then processes it.
@nest.Injectable()
export class Gp1PublisherService {
  private readonly publisher = new Gp1GedMessengerPublisher<MailPieces>({
    apiBase: process.env.NEST_GP1_GED_MESSENGER_API_BASE,
    apiKey: process.env.NEST_GP1_GED_MESSENGER_API_KEY,
    declarations: GP1_DECLARATIONS,
    logger: new nest.Logger("Gp1Publisher"),
  });

  // The pieces of a mail ticked for one namespace, sent to GP1 under the folder.
  send(folderId: number, pieces: MailPieces) {
    return this.publisher.send(folderId, pieces);
  }
}
