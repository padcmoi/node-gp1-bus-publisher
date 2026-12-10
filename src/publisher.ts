import { randomUUID } from "node:crypto";
import amqplib, { type ChannelModel, type ConfirmChannel, type Options } from "amqplib";
import type { Gp1DeclarationOf } from "./declaration.js";
import { deliverThroughGedMessenger, type Gp1GedMessengerCall, type Gp1GedMessengerDone } from "./ged-messenger.js";
import { readGp1Declaration, type Gp1Message, type Gp1RejectedValue } from "./message.js";

export type Gp1BusLogger = {
  log(message: string): void;
  warn(message: string): void;
  error(message: string): void;
};

/**
 * What became of one input. Always: whether it left, why not, and what it carried. On the bus: its correlationId.
 * Through GED Messenger: its asset and status, the files deposited and those already held, whether it was processed,
 * or the refusal that stopped it.
 */
export type Gp1SendAnswer = {
  sent: boolean;
  reason?: string;
  declaration?: string;
  namespace?: string;
  via?: "bus" | "ged-messenger";
  keys: string[];
  files: number;
  rejected: Gp1RejectedValue[];
  correlationId?: string;
} & Partial<Gp1GedMessengerDone>;

const answered = (answer: Gp1SendAnswer) => answer;

/**
 * Where the publisher publishes, field by field, read from the application's .env and kept by its module: the queue
 * that receives everything, and the broker it is on.
 */
export type Gp1BusConnection = {
  /** The queue that receives every message the publisher publishes: GP1's rabbit_bus queue. Empty: nothing is published. */
  queue: string | null | undefined;
  /** The host of the broker. Empty: nothing is published. */
  host: string | null | undefined;
  /** `amqps` (TLS) or `amqp`. Empty: `amqps`. */
  protocol?: string | null;
  /** The port of the broker, a number or its text in the .env. Empty: 5671 in `amqps`, 5672 in `amqp`. */
  port?: number | string | null;
  /** The account the publisher connects with. Empty: nothing is published. */
  user: string | null | undefined;
  /** Its password. Empty: nothing is published. */
  password: string | null | undefined;
  /** The vhost the queue is in. Empty: `/`. */
  vhost?: string | null;
};

/** What the application's service gives the publisher when it instantiates it: the connection and its dependencies. */
export type Gp1BusOptions<TInput> = Gp1BusConnection & {
  /** Every declaration of the application. The first one that matches an input sends it. */
  declarations: readonly Gp1DeclarationOf<TInput>[];
  /** GED Messenger, called by the application with its address and key, for the declarations with files; absent: they do not leave. */
  gedMessenger?: Gp1GedMessengerCall | null;
  logger?: Gp1BusLogger;
};

/** The queue and the connection to its broker, once the queue, the host, the user and the password are given. */
type Gp1Bus = { queue: string; connection: Options.Connect };

const textOf = (value: string | null | undefined) => (value ?? "").trim();

/** The queue and the connection to its broker, or null when one of the required fields is empty. */
function busOf(options: Gp1BusConnection) {
  const queue = textOf(options.queue);
  const hostname = textOf(options.host);
  const username = textOf(options.user);
  const password = options.password ?? "";
  if (!queue || !hostname || !username || !password) return null;
  const protocol = textOf(options.protocol).toLowerCase() || "amqps";
  if (protocol !== "amqp" && protocol !== "amqps")
    throw new Error(`Gp1BusPublisher: protocol ${protocol} is neither amqp nor amqps`);
  const given = textOf(typeof options.port === "number" ? String(options.port) : options.port);
  const port = given ? Number(given) : protocol === "amqps" ? 5671 : 5672;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Gp1BusPublisher: port ${given} is not a port`);
  const vhost = textOf(options.vhost) || "/";
  const bus: Gp1Bus = { queue, connection: { protocol, hostname, port, username, password, vhost } };
  return bus;
}

/**
 * THE PUBLISHER, INSTANTIATED ONCE BY THE APPLICATION'S SERVICE, THE BRIDGE BETWEEN THE LIBRARY AND THE APPLICATION:
 * THE QUEUE AND THE BROKER FROM ITS .ENV, ITS DEPENDENCIES INJECTED.
 *
 *   new Gp1BusPublisher({ queue, host, protocol?, port?, user, password, vhost?, declarations, gedMessenger?, logger? })
 *
 * `send` finds the declaration of an input and reads it. A declaration without files publishes its values on GP1's
 * queue; one with files hands values and files to GED Messenger, which keeps the files and delivers both to GP1 in one
 * message, on the queue GED Messenger is configured with. Without a queue or without GED Messenger, nothing leaves and
 * the answer says so. The bus connection opens at the first message, stays open, and opens again after a loss. The
 * queue belongs to GP1: it is checked, never declared. A message on the bus counts as sent once the broker confirmed
 * it; through GED Messenger, once its asset was processed.
 */
export class Gp1BusPublisher<TInput = unknown> {
  private opening: Promise<{ connection: ChannelModel; channel: ConfirmChannel }> | null = null;
  private readonly bus: Gp1Bus | null;
  private readonly gedMessenger: Gp1GedMessengerCall | null;
  private readonly declarations: readonly Gp1DeclarationOf<TInput>[];
  private readonly logger: Gp1BusLogger;

  constructor(options: Gp1BusOptions<TInput>) {
    this.bus = busOf(options);
    this.gedMessenger = options.gedMessenger ?? null;
    this.declarations = options.declarations;
    this.logger = options.logger ?? console;
  }

  /** Whether the queue and its broker (host, user, password) were given. */
  get configured() {
    return this.bus !== null;
  }

  /** The queue that receives every message the publisher publishes, or null when none was given. */
  get queue() {
    return this.bus?.queue ?? null;
  }

  /** Sends one input to GP1 under the first declaration that matches it. */
  async send(pk: number | string, input: TInput) {
    const declaration = this.declarations.find((candidate) => candidate.match?.(input) ?? true);
    if (!declaration) return answered({ sent: false, reason: "NO_DECLARATION", keys: [], files: 0, rejected: [] });
    const read = readGp1Declaration(declaration, input);
    if (!read)
      return answered({ declaration: declaration.name, sent: false, reason: "NOTHING_READ", keys: [], files: 0, rejected: [] });
    const namespace = `${read.namespace}:${declaration.method}`;
    const answer = {
      declaration: declaration.name,
      namespace,
      keys: read.keys,
      files: read.files.length,
      rejected: read.rejected,
    };
    for (const refused of read.rejected) {
      this.logger.warn(`${declaration.name}: ${refused.key} does not match ${refused.regex}, not sent`);
    }
    if (!read.keys.length && !read.files.length) return answered({ ...answer, sent: false, reason: "NOTHING_TO_SEND" });

    if (declaration.files) {
      if (!this.gedMessenger) {
        this.logger.warn(`${declaration.name}: no GED Messenger configured, ${namespace} pk ${pk} not sent`);
        return answered({ ...answer, via: "ged-messenger", sent: false, reason: "GED_MESSENGER_NOT_CONFIGURED" });
      }
      const done = await deliverThroughGedMessenger(this.gedMessenger, {
        namespace: read.namespace,
        method: declaration.method,
        pk,
        data: read.data,
        files: read.files,
        asset: read.asset,
      });
      if (done.refusal) {
        this.logger.warn(`${declaration.name}: GED Messenger refused ${namespace} pk ${pk}: ${done.refusal.code}`);
        return answered({ ...answer, ...done, via: "ged-messenger", sent: false, reason: done.refusal.code });
      }
      this.logger.log(
        `${declaration.name}: ${namespace} pk ${pk} through GED Messenger, asset ${done.assetId}, ${done.deposited.length} files deposited, ${done.already.length} already held, ${done.processed ? "processed" : "nothing to process"}`
      );
      return answered({ ...answer, ...done, via: "ged-messenger", sent: done.processed });
    }

    if (!this.bus) {
      this.logger.warn(`${declaration.name}: no queue, host, user or password configured, ${namespace} pk ${pk} not sent`);
      return answered({ ...answer, via: "bus", sent: false, reason: "BUS_NOT_CONFIGURED" });
    }
    const message: Gp1Message = { namespace, correlationId: randomUUID(), args: { pk, data: read.data, files: [] } };
    await this.publish(message);
    this.logger.log(
      `${declaration.name}: ${namespace} pk ${pk} on ${this.bus.queue}, ${read.keys.length} keys, ${message.correlationId}`
    );
    return answered({ ...answer, via: "bus", sent: true, correlationId: message.correlationId });
  }

  /**
   * Publishes a message, as buildGp1Message builds it, on the queue the publisher was instantiated with, and waits for
   * the broker to confirm it. Without a queue, a host, a user or a password, it throws.
   */
  async publish(message: Gp1Message) {
    const bus = this.bus;
    if (!bus) throw new Error("Gp1BusPublisher: no queue, host, user or password configured");
    const { channel } = await this.open(bus);
    channel.sendToQueue(bus.queue, Buffer.from(JSON.stringify(message)), {
      persistent: true,
      contentType: "application/json",
      correlationId: message.correlationId,
    });
    await channel.waitForConfirms();
  }

  async close() {
    const opened = await this.opening?.catch(() => null);
    this.opening = null;
    await opened?.connection.close().catch(() => undefined);
  }

  private open(bus: Gp1Bus) {
    this.opening ??= this.connect(bus).catch((error: unknown) => {
      this.opening = null;
      throw error;
    });
    return this.opening;
  }

  private async connect(bus: Gp1Bus) {
    const connection = await amqplib.connect(bus.connection);
    const forget = () => {
      this.opening = null;
    };
    connection.on("error", (error: Error) => this.logger.error(`connection: ${error.message}`));
    connection.on("close", forget);
    try {
      const channel = await connection.createConfirmChannel();
      channel.on("error", (error: Error) => this.logger.error(`channel: ${error.message}`));
      channel.on("close", () => {
        forget();
        connection.close().catch(() => undefined);
      });
      await channel.checkQueue(bus.queue);
      return { connection, channel };
    } catch (error) {
      await connection.close().catch(() => undefined);
      throw error;
    }
  }
}
