import type { Gp1Asset, Gp1DeclarationOf, Gp1Method } from "./declaration.js";
import { connectGedMessenger, deliverThroughGedMessenger, type Gp1GedMessengerConfig } from "./ged-messenger.js";
import { readGp1Declaration, type Gp1Read, type Gp1RejectedValue } from "./read.js";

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
 * Messenger, which delivers them to GP1. Handed every input of a record (`sendAll`), it delivers them together, once. One record (namespace, pk) at a time: two inputs of the same record sent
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

  /** The declaration an input falls under and what it reads from it, or the answer saying why nothing is read. */
  private readOf(input: TInput) {
    const declaration = this.options.declarations.find((candidate) => !candidate.match || candidate.match(input));
    if (!declaration) return { answer: { ...NOTHING, reason: "NO_DECLARATION" } satisfies Gp1SendAnswer };
    const read = readGp1Declaration(declaration, input);
    if (!read) return { answer: { ...NOTHING, declaration: declaration.name, reason: "NOTHING_READ" } satisfies Gp1SendAnswer };
    return { name: declaration.name, method: declaration.method, read };
  }

  /** Sends an input to GP1 under the pk of its record, after the send of the same record still under way. */
  send(pk: number | string, input: TInput) {
    const found = this.readOf(input);
    if ("answer" in found) return Promise.resolve(found.answer);
    return this.deliver(pk, found.name, found.method, found.read, false);
  }

  /**
   * Sends every input of a record at once, the whole record each time: what the declarations read from them is joined
   * per namespace and method, and leaves in ONE delivery to GP1, never one per input, even when GP1 already has the same
   * values. A key read from a later input prevails; an input no declaration reads is left out. One answer per delivery.
   */
  sendAll(pk: number | string, inputs: readonly TInput[]) {
    const joined = new Map<string, { names: string[]; method: Gp1Method; read: Gp1Read }>();
    for (const input of inputs) {
      const found = this.readOf(input);
      if ("answer" in found) continue;
      const key = `${found.read.namespace}:${found.method}`;
      const held = joined.get(key);
      if (!held) {
        joined.set(key, { names: [found.name], method: found.method, read: found.read });
        continue;
      }
      if (!held.names.includes(found.name)) held.names.push(found.name);
      const data = { ...held.read.data, ...found.read.data };
      held.read = {
        namespace: held.read.namespace,
        data,
        keys: Object.keys(data),
        rejected: [...held.read.rejected, ...found.read.rejected].filter((refused) => !(refused.key in data)),
        files: [...held.read.files, ...found.read.files],
        asset: { ...held.read.asset, ...found.read.asset },
      };
    }
    return Promise.all([...joined.values()].map((held) => this.deliver(pk, held.names.join(", "), held.method, held.read, true)));
  }

  /** Hands what was read to GED Messenger, after the send of the same record still under way. */
  private deliver(pk: number | string, name: string, method: Gp1Method, read: Gp1Read, whole: boolean) {
    const answer: Gp1SendAnswer = {
      ...NOTHING,
      declaration: name,
      namespace: `${read.namespace}:${method}`,
      keys: read.keys,
      rejected: read.rejected,
    };
    const where = `${name}, ${read.namespace} ${pk}`;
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
          method,
          pk,
          data: read.data,
          files: read.files,
          asset: { ...this.options.asset?.(pk), ...read.asset },
          whole,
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
