import { Inject, Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { Gp1BusPublisher } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "./envoi-gp1.js";
import { ENVOIS_GP1 } from "./envois/index.js";
import { GP1_BUS_OPTIONS, type Gp1BusModuleOptions } from "./gp1-bus.options.js";

/**
 * THE BRIDGE BETWEEN THE GP1 BUS LIBRARY AND PARCOURS.
 *
 * It receives from Gp1BusModule the data from outside, the queue that receives everything and the broker it is on,
 * field by field, and instantiates the library once with them and its dependencies: every declaration of `envois/` and the logger. The
 * application hands it a reading; the library picks its declaration and publishes it. An empty queue or broker:
 * nothing is sent, the answer says so.
 */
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

  /** The queue that receives everything, or null when the .env gives none. */
  get queue() {
    return this.publisher.queue;
  }

  /** Sends a reading to GP1, under the number of its folder. */
  send(numero: number, resultat: ResultatLu) {
    return this.publisher.send(numero, resultat);
  }

  async onModuleDestroy() {
    await this.publisher.close();
  }
}
