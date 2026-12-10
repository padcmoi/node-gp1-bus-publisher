import type { Gp1Asset, Gp1DeclarationOf } from "./declaration.js";
import { connectGedMessenger, deliverThroughGedMessenger, type Gp1GedMessengerConfig } from "./ged-messenger.js";
import { readGp1Declaration, type Gp1RejectedValue } from "./read.js";

/** Where the publisher writes: the NestJS Logger fits, as does `console`. */
export type Gp1Logger = { log(message: string): void; warn(message: string): void };

/** What the application's service instantiates the publisher with: GED Messenger, its declarations, its logger. */
export type Gp1PublisherOptions<TInput> = Gp1GedMessengerConfig & {
  declarations: readonly Gp1DeclarationOf<TInput>[];
  /** Optional: the asset of every record, by its pk; what a declaration's `asset` gives prevails. */
  asset?(pk: number | string): Gp1Asset;
  logger?: Gp1Logger;
};

/**
 * What a send answers: the declaration and the record, the keys that left and those a check held back (never a
 * value), the asset with the files deposited, already held or removed, whether it was processed, or why nothing left:
 * NO_DECLARATION, NOTHING_READ, NOTHING_TO_SEND, GED_MESSENGER_NOT_CONFIGURED, or the code GED Messenger refused with.
 */
export type Gp1SendAnswer = {
  declaration: string | null;
  namespace: string | null;
  sent: boolean;
  reason: string | null;
  message: string | null;
  keys: string[];
  rejected: Gp1RejectedValue[];
  assetId: string | null;
  status: string | null;
  deposited: string[];
  already: string[];
  removed: string[];
  processed: boolean;
};

const NOTHING: Gp1SendAnswer = {
  declaration: null,
  namespace: null,
  sent: false,
  reason: null,
  message: null,
  keys: [],
  rejected: [],
  assetId: null,
  status: null,
  deposited: [],
  already: [],
  removed: [],
  processed: false,
};

const silent: Gp1Logger = { log: () => undefined, warn: () => undefined };

/**
 * THE PUBLISHER, INSTANTIATED ONCE BY THE APPLICATION'S SERVICE WITH ITS DEPENDENCIES.
 *
 * Handed an input, it picks the first declaration that matches it, reads its values and files, then hands them to GED
 * Messenger, which delivers them to GP1. One record (namespace, pk) at a time: two inputs of the same record sent
 * together never write over each other.
 */
export class Gp1GedMessengerPublisher<TInput> {
  private readonly call;
  private readonly logger: Gp1Logger;
  private readonly pending = new Map<string, Promise<Gp1SendAnswer>>();

  constructor(private readonly options: Gp1PublisherOptions<TInput>) {
    this.call = connectGedMessenger(options);
    this.logger = options.logger ?? silent;
  }

  /** Whether GED Messenger has a base address and a key. */
  get configured() {
    return this.call !== null;
  }

  /** Sends an input to GP1 under the pk of its record, after the send of the same record still under way. */
  send(pk: number | string, input: TInput) {
    const declaration = this.options.declarations.find((candidate) => !candidate.match || candidate.match(input));
    if (!declaration) return Promise.resolve<Gp1SendAnswer>({ ...NOTHING, reason: "NO_DECLARATION" });
    const read = readGp1Declaration(declaration, input);
    if (!read) return Promise.resolve<Gp1SendAnswer>({ ...NOTHING, declaration: declaration.name, reason: "NOTHING_READ" });
    const answer: Gp1SendAnswer = {
      ...NOTHING,
      declaration: declaration.name,
      namespace: `${read.namespace}:${declaration.method}`,
      keys: read.keys,
      rejected: read.rejected,
    };
    const where = `${declaration.name}, ${read.namespace} ${pk}`;
    for (const refused of read.rejected) this.logger.warn(`${where}: ${refused.key} held back by ${refused.check}`);
    if (!read.keys.length && !read.files.length) return Promise.resolve({ ...answer, reason: "NOTHING_TO_SEND" });
    const call = this.call;
    if (!call) {
      this.logger.warn(`${where}: GED Messenger has no base address or no key, nothing sent`);
      return Promise.resolve({ ...answer, reason: "GED_MESSENGER_NOT_CONFIGURED" });
    }

    const record = `${read.namespace} ${pk}`;
    const before = this.pending.get(record) ?? Promise.resolve(answer);
    const sending = before
      .catch(() => answer)
      .then(async () => {
        const done = await deliverThroughGedMessenger(call, {
          namespace: read.namespace,
          method: declaration.method,
          pk,
          data: read.data,
          files: read.files,
          asset: { ...this.options.asset?.(pk), ...read.asset },
        });
        const { refusal, ...asset } = done;
        if (refusal) this.logger.warn(`${where}: GED Messenger refused, ${refusal.code}`);
        else
          this.logger.log(
            `${where}: asset ${asset.assetId}, keys [${read.keys.join(", ")}], deposited [${asset.deposited.join(", ")}]` +
              `${asset.processed ? ", processed" : ""}`
          );
        return {
          ...answer,
          ...asset,
          sent: !refusal,
          reason: refusal?.code ?? null,
          message: refusal?.message ?? null,
        } satisfies Gp1SendAnswer;
      });
    this.pending.set(record, sending);
    const settle = () => {
      if (this.pending.get(record) === sending) this.pending.delete(record);
    };
    void sending.then(settle, settle);
    return sending;
  }
}
