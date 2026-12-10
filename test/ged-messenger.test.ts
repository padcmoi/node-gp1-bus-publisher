import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  Gp1BusPublisher,
  defineGp1Declaration,
  defineGp1Declarations,
  type Gp1FileContent,
  type Gp1GedMessengerRequest,
} from "../src/index.js";

type Held = { documentId: string; sha256: string; filename: string; category: string; status: string };
type Asset = {
  assetId: string;
  namespace: string;
  id: string;
  status: string;
  actorId: string | null;
  autoPurge: boolean;
  data: Record<string, unknown>;
  documents: Held[];
};

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
function fieldOf(value: unknown, key: string) {
  const held: unknown = typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
  return held;
}
const recordOf = (value: unknown) => {
  const record: Record<string, unknown> = {};
  if (typeof value === "object" && value !== null) for (const [key, held] of Object.entries(value)) record[key] = held;
  return record;
};

/** GED Messenger in memory: its asset routes, as the publisher calls them, and every call it received. */
function gedMessenger(options: { refuse?: { path: RegExp; code: string } } = {}) {
  const assets: Asset[] = [];
  const calls: Gp1GedMessengerRequest[] = [];
  const answer = (status: number, body: unknown) => ({ status, body });
  const view = (asset: Asset) => answer(200, { data: asset });
  const call = async (request: Gp1GedMessengerRequest) => {
    calls.push(request);
    if (options.refuse?.path.test(`${request.method} ${request.path}`))
      return answer(409, { error: { code: options.refuse.code, message: "refused" } });
    const [path, query] = request.path.split("?");
    const parts = (path ?? "").split("/").filter(Boolean);
    const asset = assets.find((held) => held.assetId === parts[1]);
    if (request.method === "GET" && parts[1] === "lookup") {
      const params = new URLSearchParams(query);
      const found = assets.find((held) => held.namespace === params.get("namespace") && held.id === params.get("id"));
      return found ? view(found) : answer(404, { error: { code: "ASSET_NOT_FOUND", message: "" } });
    }
    if (request.method === "POST" && parts.length === 1) {
      const body = recordOf(request.json);
      const actorId = body.actorId;
      const created: Asset = {
        assetId: `a-${assets.length + 1}`,
        namespace: String(body.namespace),
        id: String(body.id),
        status: "open",
        actorId: typeof actorId === "string" ? actorId : null,
        autoPurge: body.autoPurge === true,
        data: recordOf(body.data),
        documents: [],
      };
      assets.push(created);
      return view(created);
    }
    if (!asset) return answer(404, { error: { code: "ASSET_NOT_FOUND", message: "" } });
    if (request.method === "PATCH") {
      Object.assign(asset, recordOf(request.json));
      return view(asset);
    }
    if (request.method === "PUT" && parts[2] === "data") {
      asset.data = recordOf(fieldOf(request.json, "data"));
      return view(asset);
    }
    if (request.method === "DELETE" && parts[2] === "documents") {
      asset.documents = asset.documents.filter((document) => document.documentId !== parts[3]);
      return answer(200, { data: asset });
    }
    if (request.method === "POST" && parts[2] === "documents") {
      const given = request.form?.get("category");
      const category = typeof given === "string" ? given : "";
      for (const entry of request.form?.getAll("files") ?? []) {
        if (!(entry instanceof File)) continue;
        const file = entry;
        asset.documents.push({
          documentId: `d-${asset.documents.length + 1}-${file.name}`,
          sha256: sha(new Uint8Array(await file.arrayBuffer())),
          filename: file.name,
          category,
          status: "uploaded",
        });
      }
      return answer(201, { data: asset });
    }
    if (request.method === "POST" && parts[2] === "process") {
      const pending = asset.documents.filter((document) => document.status !== "received");
      if (!pending.length && !Object.keys(asset.data).length)
        return answer(409, { error: { code: "NOTHING_TO_PROCESS", message: "" } });
      for (const document of pending) document.status = "queued";
      asset.status = "queued";
      return view(asset);
    }
    return answer(400, { error: { code: "UNKNOWN_ROUTE", message: request.path } });
  };
  return { call, assets, calls };
}

type Lot = { namespace: string; subject: string | null; actor: string; pieces: Gp1FileContent[]; owner?: string | null };

const pieces = defineGp1Declaration({
  name: "pièces du mail",
  namespace: (lot) => lot.namespace,
  method: "PATCH",
  read: (lot: Lot) => lot,
  keys: (lot) => ({ owner_last_name: lot.owner }),
  files: (lot) => lot.pieces,
  asset: (lot) => ({ description: lot.subject, actorId: lot.actor, autoPurge: true }),
});

const file = (filename: string, category: string, content: number) => ({
  filename,
  mimeType: "application/pdf",
  category,
  bytes: new Uint8Array([content]),
});

function publisherOn(messenger: ReturnType<typeof gedMessenger>) {
  return new Gp1BusPublisher<Lot>({
    queue: undefined,
    host: undefined,
    user: undefined,
    password: undefined,
    gedMessenger: messenger.call,
    declarations: defineGp1Declarations([pieces]),
    logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
  });
}

describe("files through GED Messenger", () => {
  it("creates the asset of the record, deposits the files one call per category, then processes it", async () => {
    const messenger = gedMessenger();
    const lot = {
      namespace: "folder",
      subject: "Pièces",
      actor: "agent@example.test",
      owner: "Exemple",
      pieces: [file("rib.pdf", "RIB", 1), file("cni.pdf", "CNI", 2), file("cni-verso.pdf", "CNI", 3)],
    };

    const answer = await publisherOn(messenger).send(4121, lot);

    expect(answer).toMatchObject({
      sent: true,
      via: "ged-messenger",
      namespace: "folder:PATCH",
      assetId: "a-1",
      status: "queued",
      deposited: ["rib.pdf", "cni.pdf", "cni-verso.pdf"],
      already: [],
      processed: true,
      refusal: null,
    });
    expect(messenger.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /assets/lookup?namespace=folder&id=4121",
      "POST /assets",
      "POST /assets/a-1/documents",
      "POST /assets/a-1/documents",
      "POST /assets/a-1/process",
    ]);
    expect(messenger.calls[1]?.json).toEqual({
      namespace: "folder",
      id: 4121,
      method: "PATCH",
      description: "Pièces",
      actorId: "agent@example.test",
      autoPurge: true,
      data: { owner_last_name: "Exemple" },
    });
    expect(messenger.assets[0]?.documents.map((document) => `${document.filename} ${document.category}`)).toEqual([
      "rib.pdf RIB",
      "cni.pdf CNI",
      "cni-verso.pdf CNI",
    ]);
  });

  it("deposits a file only once: the same bytes under the same category are already held", async () => {
    const messenger = gedMessenger();
    const publisher = publisherOn(messenger);
    const lot = { namespace: "folder", subject: null, actor: "agent@example.test", pieces: [file("rib.pdf", "RIB", 1)] };

    await publisher.send(4121, lot);
    const again = await publisher.send(4121, { ...lot, pieces: [file("rib-copie.pdf", "rib", 1)] });

    expect(again).toMatchObject({ deposited: [], already: ["rib-copie.pdf"], processed: true });
    expect(messenger.assets[0]?.documents).toHaveLength(1);
  });

  it("takes out a file left under another category, not yet on its way, and deposits it under the new one", async () => {
    const messenger = gedMessenger();
    const publisher = publisherOn(messenger);
    const lot = { namespace: "folder", subject: null, actor: "agent@example.test", pieces: [file("bail.pdf", "Bail signé", 7)] };
    await publisher.send(4121, lot);
    const asset = messenger.assets[0];
    if (asset) for (const document of asset.documents) document.status = "refused";

    const answer = await publisher.send(4121, { ...lot, pieces: [file("bail.pdf", "Bail", 7)] });

    expect(answer).toMatchObject({ deposited: ["bail.pdf"], processed: true });
    expect(messenger.assets[0]?.documents.map((document) => document.category)).toEqual(["Bail"]);
  });

  it("does not process again an asset GP1 received entirely, when nothing changed", async () => {
    const messenger = gedMessenger();
    const publisher = publisherOn(messenger);
    const lot = { namespace: "folder", subject: null, actor: "agent@example.test", pieces: [file("rib.pdf", "RIB", 1)] };
    await publisher.send(4121, lot);
    const asset = messenger.assets[0];
    if (asset) for (const document of asset.documents) document.status = "received";
    messenger.calls.length = 0;

    const answer = await publisher.send(4121, lot);

    expect(answer).toMatchObject({ sent: false, processed: false, already: ["rib.pdf"] });
    expect(messenger.calls.map((call) => call.method)).toEqual(["GET"]);
  });

  it("sets the person at the origin again on an asset found under another, and adds the values to its data", async () => {
    const messenger = gedMessenger();
    const publisher = publisherOn(messenger);
    await publisher.send(4121, {
      namespace: "folder",
      subject: null,
      actor: "first@example.test",
      pieces: [file("a.pdf", "RIB", 1)],
    });

    await publisher.send(4121, {
      namespace: "folder",
      subject: null,
      actor: "second@example.test",
      owner: "Exemple",
      pieces: [file("a.pdf", "RIB", 1)],
    });

    expect(messenger.calls.filter((call) => call.method === "PATCH").map((call) => call.json)).toEqual([
      { actorId: "second@example.test", autoPurge: true },
    ]);
    expect(messenger.calls.filter((call) => call.method === "PUT").map((call) => call.json)).toEqual([
      { data: { owner_last_name: "Exemple" } },
    ]);
    expect(messenger.assets[0]?.actorId).toBe("second@example.test");
  });

  it("gives back a refusal of GED Messenger with its code and what was done before it", async () => {
    const messenger = gedMessenger({ refuse: { path: /^POST \/assets\/a-1\/process$/, code: "CATEGORY_REFUSED" } });
    const lot = { namespace: "owner", subject: null, actor: "agent@example.test", pieces: [file("rib.pdf", "RIB", 1)] };

    const answer = await publisherOn(messenger).send("A-17", lot);

    expect(answer).toMatchObject({
      sent: false,
      reason: "CATEGORY_REFUSED",
      namespace: "owner:PATCH",
      assetId: "a-1",
      deposited: ["rib.pdf"],
      refusal: { code: "CATEGORY_REFUSED", message: "refused" },
    });
  });

  it("says GED Messenger did not answer when it cannot be reached", async () => {
    const publisher = new Gp1BusPublisher<Lot>({
      queue: undefined,
      host: undefined,
      user: undefined,
      password: undefined,
      gedMessenger: () => Promise.reject(new Error("connect ECONNREFUSED")),
      declarations: [pieces],
      logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    const answer = await publisher.send(4121, {
      namespace: "folder",
      subject: null,
      actor: "a@example.test",
      pieces: [file("a.pdf", "RIB", 1)],
    });

    expect(answer).toMatchObject({
      sent: false,
      reason: "GED_MESSENGER_UNAVAILABLE",
      refusal: { message: "connect ECONNREFUSED" },
    });
  });
});
