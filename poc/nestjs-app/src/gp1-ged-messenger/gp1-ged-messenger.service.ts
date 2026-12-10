import { HttpException, HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import { Gp1GedMessengerPublisher } from "@gestionpratique/node-gp1-bus-publisher";
import type { EntreeGp1, LectureDuDossier } from "./envoi-gp1.js";
import { ENVOIS_GP1 } from "./envois/index.js";
import { GP1_GED_MESSENGER_OPTIONS, type Gp1GedMessengerModuleOptions } from "./gp1-ged-messenger.options.js";

/** A folder is synchronised at most once a minute, whoever asks and however often the page is reloaded. */
const SYNC_INTERVAL_MS = 60_000;

/** What leaves nothing without being a failure: no declaration, nothing read, no GP1 key. */
const NOTHING_TO_SAY = new Set(["NO_DECLARATION", "NOTHING_READ", "NOTHING_TO_SEND"]);

/**
 * THE BRIDGE BETWEEN THE LIBRARY (@gestionpratique/node-gp1-bus-publisher) AND PARCOURS.
 *
 * A folder goes to GP1 whole, in ONE delivery, each time it is sent: the GP1 keys of every reading and every reading
 * itself, joined by the library (`sendAll`), never one delivery per piece read, and every value even when GP1 already
 * has it.
 *
 * It receives from Gp1GedMessengerModule GP1 GED Messenger's base address and key, and instantiates the library once
 * with them and its dependencies: every declaration of `envois/`, the asset of a folder, and the logger. The asset is
 * the folder's, the one the end-of-journey handover files under too, purged by GED Messenger once GP1 received it.
 */
@Injectable()
export class Gp1GedMessengerService {
  private readonly publisher: Gp1GedMessengerPublisher<EntreeGp1>;
  /** When each folder was last synchronised, to refuse the next one within the minute. */
  private readonly synchronised = new Map<number, number>();

  constructor(@Inject(GP1_GED_MESSENGER_OPTIONS) options: Gp1GedMessengerModuleOptions) {
    this.publisher = new Gp1GedMessengerPublisher<EntreeGp1>({
      apiBase: options.apiBase,
      apiKey: options.apiKey,
      declarations: ENVOIS_GP1,
      asset: (numero) => ({ description: `Dossier propriétaire ${numero}`, autoPurge: true }),
      logger: new Logger("Gp1GedMessenger"),
    });
  }

  /** Sends a folder whose reading is over: every reading of it, in one delivery. */
  sendFolder(numero: number, lectures: readonly LectureDuDossier[]) {
    return this.deliver(numero, lectures);
  }

  /**
   * Sends again every reading of a folder at once, asked from its screen. Refused with 429 within a minute of the
   * last one, the seconds left said.
   */
  async synchronise(numero: number, lectures: readonly LectureDuDossier[]) {
    const now = Date.now();
    for (const [folder, at] of this.synchronised) if (now - at >= SYNC_INTERVAL_MS) this.synchronised.delete(folder);
    const last = this.synchronised.get(numero);
    if (last !== undefined) {
      const retryAfter = Math.ceil((SYNC_INTERVAL_MS - (now - last)) / 1000);
      throw new HttpException(
        { code: "SYNC_TOO_SOON", message: `folder ${numero} was synchronised less than a minute ago`, retryAfter },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
    this.synchronised.set(numero, now);
    return this.deliver(numero, lectures);
  }

  /**
   * One delivery: the GP1 keys of each reading and the whole folder, every reading of it (`envois/dossier.envoi.ts`),
   * and what left: the keys, those a check held back, the refusals.
   */
  private async deliver(numero: number, lectures: readonly LectureDuDossier[]) {
    const entrees: EntreeGp1[] = lectures.length ? [...lectures.map((lecture) => lecture.resultat), { lectures }] : [];
    const answers = await this.publisher.sendAll(numero, entrees);
    return {
      readings: lectures.length,
      processed: answers.filter((answer) => answer.processed).length,
      keys: [...new Set(answers.flatMap((answer) => (answer.sent ? answer.keys : [])))],
      rejected: answers.flatMap((answer) => answer.rejected),
      refused: answers
        .filter((answer) => !answer.sent && answer.reason !== null && !NOTHING_TO_SAY.has(answer.reason))
        .map((answer) => ({ declaration: answer.declaration, reason: answer.reason })),
    };
  }
}
