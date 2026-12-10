import { beforeEach, describe, expect, it, vi } from "vitest";
import { Gp1BusPublisher, defineGp1Declaration } from "../src/index.js";

// The broker: every message put on a queue is kept with the queue it was put on.
const broker = vi.hoisted(() => {
  const published: { queue: string; message: unknown }[] = [];
  const connect = vi.fn((connection: unknown) =>
    Promise.resolve({
      connection,
      on: () => undefined,
      close: () => Promise.resolve(),
      createConfirmChannel: () =>
        Promise.resolve({
          on: () => undefined,
          checkQueue: () => Promise.resolve(),
          sendToQueue: (queue: string, content: Buffer) => {
            const message: unknown = JSON.parse(content.toString());
            published.push({ queue, message });
            return true;
          },
          waitForConfirms: () => Promise.resolve(),
        }),
    })
  );
  return { published, connect };
});
vi.mock("amqplib", () => ({ default: { connect: broker.connect } }));

beforeEach(() => {
  broker.published.length = 0;
  broker.connect.mockClear();
});

type Reading = { kind: string; rib?: { iban: string | null } | null; lease?: { rent: number | null } | null };

const rib = defineGp1Declaration({
  name: "rib",
  namespace: "folder",
  method: "PATCH",
  match: (reading: Reading) => reading.kind === "rib",
  read: (reading) => reading.rib,
  keys: (read) => ({ iban: read.iban }),
  regex: { iban: /^FR\d{25}$/ },
});

const lease = defineGp1Declaration({
  name: "bail",
  namespace: "folder",
  method: "PATCH",
  match: (reading: Reading) => reading.kind === "lease",
  read: (reading) => reading.lease,
  keys: (read) => ({ rent_price_excluding_charges: read.rent }),
});

const QUEUE = "gp1.queue";
const BROKER = { host: "bus.test", protocol: "amqp", port: "5672", user: "gp1", password: "secret", vhost: "gp1" };

function publisherOn(queue: string | undefined) {
  const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const publisher = new Gp1BusPublisher<Reading>({ queue, ...BROKER, declarations: [rib, lease], logger });
  return { publisher, logger };
}

describe("Gp1BusPublisher", () => {
  it("sends an input under the injected declaration that matches it, on the queue it was instantiated with", async () => {
    const { publisher } = publisherOn(QUEUE);

    const answer = await publisher.send(4121, { kind: "lease", lease: { rent: 750 } });

    expect(answer).toMatchObject({
      sent: true,
      declaration: "bail",
      namespace: "folder:PATCH",
      keys: ["rent_price_excluding_charges"],
    });
    expect(publisher.queue).toBe(QUEUE);
    expect(broker.connect).toHaveBeenCalledWith({
      protocol: "amqp",
      hostname: "bus.test",
      port: 5672,
      username: "gp1",
      password: "secret",
      vhost: "gp1",
    });
    expect(broker.published).toHaveLength(1);
    expect(broker.published[0]?.queue).toBe(QUEUE);
    expect(broker.published[0]?.message).toMatchObject({
      namespace: "folder:PATCH",
      args: { pk: 4121, data: { rent_price_excluding_charges: 750 }, files: [] },
    });
  });

  it("sends nothing for an input no declaration matches", async () => {
    const { publisher } = publisherOn(QUEUE);

    expect(await publisher.send(4121, { kind: "other" })).toMatchObject({ sent: false, reason: "NO_DECLARATION" });
    expect(broker.published).toEqual([]);
  });

  it("sends nothing when the declaration reads nothing", async () => {
    const { publisher } = publisherOn(QUEUE);

    expect(await publisher.send(4121, { kind: "lease", lease: null })).toMatchObject({
      sent: false,
      declaration: "bail",
      reason: "NOTHING_READ",
    });
    expect(broker.published).toEqual([]);
  });

  it("sends nothing when the regex refused every value, and logs the key, not the value", async () => {
    const { publisher, logger } = publisherOn(QUEUE);

    const answer = await publisher.send(4121, { kind: "rib", rib: { iban: "FR76 0000" } });

    expect(answer).toMatchObject({ sent: false, reason: "NOTHING_TO_SEND", rejected: [{ key: "iban" }] });
    expect(broker.published).toEqual([]);
    expect(logger.warn.mock.calls[0]?.[0]).toContain("iban does not match");
    expect(logger.warn.mock.calls[0]?.[0]).not.toContain("FR76 0000");
  });

  it("sends nothing without a queue, and says so", async () => {
    const { publisher } = publisherOn(undefined);

    const answer = await publisher.send(4121, { kind: "rib", rib: { iban: "FR7600000000000000000000000" } });

    expect(answer).toMatchObject({ sent: false, reason: "BUS_NOT_CONFIGURED", keys: ["iban"] });
    expect(publisher.configured).toBe(false);
    expect(publisher.queue).toBeNull();
    await expect(
      publisher.publish({ namespace: "folder:PATCH", correlationId: "c-1", args: { pk: 4121, data: {}, files: [] } })
    ).rejects.toThrow("no queue");
    expect(broker.connect).not.toHaveBeenCalled();
  });

  it("connects in amqps on 5671 to the vhost / when protocol, port and vhost are empty", async () => {
    const publisher = new Gp1BusPublisher<Reading>({
      queue: QUEUE,
      host: "bus.test",
      user: "gp1",
      password: "secret",
      declarations: [lease],
      logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    await publisher.send(4121, { kind: "lease", lease: { rent: 750 } });

    expect(broker.connect).toHaveBeenCalledWith({
      protocol: "amqps",
      hostname: "bus.test",
      port: 5671,
      username: "gp1",
      password: "secret",
      vhost: "/",
    });
  });

  it("refuses a port or a protocol that is not one", () => {
    const options = { queue: QUEUE, host: "bus.test", user: "gp1", password: "secret", declarations: [lease] };
    expect(() => new Gp1BusPublisher({ ...options, port: "port" })).toThrow("is not a port");
    expect(() => new Gp1BusPublisher({ ...options, protocol: "http" })).toThrow("neither amqp nor amqps");
  });

  it("publishes nothing without a user or a password", async () => {
    const publisher = new Gp1BusPublisher<Reading>({
      queue: QUEUE,
      host: "bus.test",
      user: "gp1",
      password: "",
      declarations: [lease],
      logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    expect(await publisher.send(4121, { kind: "lease", lease: { rent: 750 } })).toMatchObject({
      sent: false,
      reason: "BUS_NOT_CONFIGURED",
    });
    expect(broker.connect).not.toHaveBeenCalled();
  });

  it("hands a declaration with files to GED Messenger, and says it is not configured without it", async () => {
    const withFiles = defineGp1Declaration({
      name: "pièce",
      namespace: "owner",
      method: "PATCH",
      read: (piece: { bytes: Uint8Array }) => piece,
      keys: () => ({}),
      files: (piece) => [{ filename: "rib.pdf", mimeType: "application/pdf", category: "RIB", bytes: piece.bytes }],
    });
    const publisher = new Gp1BusPublisher({
      queue: QUEUE,
      ...BROKER,
      declarations: [withFiles],
      logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    const answer = await publisher.send(4121, { bytes: new Uint8Array([1]) });

    expect(answer).toMatchObject({ sent: false, via: "ged-messenger", reason: "GED_MESSENGER_NOT_CONFIGURED", files: 1 });
    expect(broker.published).toEqual([]);
  });
});
