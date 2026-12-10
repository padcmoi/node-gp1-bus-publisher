import { Inject, Injectable, Logger } from "@nestjs/common";
import { Gp1GedMessengerPublisher } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "./envoi-gp1.js";
import { ENVOIS_GP1 } from "./envois/index.js";
import { GP1_GED_MESSENGER_OPTIONS, type Gp1GedMessengerModuleOptions } from "./gp1-ged-messenger.options.js";

/**
 * THE BRIDGE BETWEEN THE LIBRARY (@gestionpratique/node-gp1-bus-publisher) AND PARCOURS.
 *
 * It receives from Gp1GedMessengerModule GP1 GED Messenger's base address and key, and instantiates the library once
 * with them and its dependencies: every declaration of `envois/`, the asset of a folder, and the logger. The asset is
 * the folder's, the one the end-of-journey handover files under too, purged by GED Messenger once GP1 received it.
 */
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

  /** Sends a reading to GP1, under the number of its folder. */
  send(numero: number, resultat: ResultatLu) {
    return this.publisher.send(numero, resultat);
  }
}
