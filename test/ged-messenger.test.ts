import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  Gp1GedMessengerPublisher,
  defineGp1Declaration,
  defineGp1Declarations,
  type Gp1File,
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

const BASE = "http://ged-messenger.test";
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const urlOf = (url: string | URL | Request) => (url instanceof Request ? url.url : url.toString());
const methodOf = (method: string | undefined) => METHODS.find((held) => held === method) ?? "GET";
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
  /** The same GED Messenger behind its address, as the publisher fetches it. */
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    const path = urlOf(url).replace(`${BASE}/api/v1`, "");
    const body = init?.body;
    const request: Gp1GedMessengerRequest = {
      method: methodOf(init?.method),
      path,
      ...(body instanceof FormData ? { form: body } : {}),
      ...(typeof body === "string" ? { json: JSON.parse(body) } : {}),
    };
    const answered = await call(request);
    return new Response(JSON.stringify(answered.body), { status: answered.status });
  };
  return { call, fetch, assets, calls };
}

type Lot = { namespace: string; subject: string | null; actor: string; pieces: Gp1File[]; owner?: string | null };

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
  return new Gp1GedMessengerPublisher<Lot>({
    apiBase: BASE,
    apiKey: "test-key",
    fetch: messenger.fetch,
    declarations: defineGp1Declarations([pieces]),
    logger: { log: vi.fn(), warn: vi.fn() },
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
      reason: null,
      namespace: "folder:PATCH",
      keys: ["owner_last_name"],
      assetId: "a-1",
      status: "queued",
      deposited: ["rib.pdf", "cni.pdf", "cni-verso.pdf"],
      already: [],
      removed: [],
      processed: true,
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

    expect(answer).toMatchObject({ deposited: ["bail.pdf"], removed: ["bail.pdf"], processed: true });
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

    expect(answer).toMatchObject({ sent: true, processed: false, deposited: [], already: ["rib.pdf"] });
    expect(messenger.calls.map((call) => call.method)).toEqual(["GET"]);
  });

  it("sets the person at the origin again on an asset found under another, and joins the values to its unsent data", async () => {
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
      { actorId: "second@example.test" },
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
      message: "refused",
      namespace: "owner:PATCH",
      assetId: "a-1",
      deposited: ["rib.pdf"],
    });
  });

  it("says GED Messenger did not answer when it cannot be reached", async () => {
    const publisher = new Gp1GedMessengerPublisher<Lot>({
      apiBase: BASE,
      apiKey: "test-key",
      fetch: () => Promise.reject(new Error("connect ECONNREFUSED")),
      declarations: [pieces],
    });

    const answer = await publisher.send(4121, {
      namespace: "folder",
      subject: null,
      actor: "a@example.test",
      pieces: [file("a.pdf", "RIB", 1)],
    });

    expect(answer).toMatchObject({ sent: false, reason: "GED_MESSENGER_UNAVAILABLE", message: "connect ECONNREFUSED" });
  });
});

type Reading = { kind: string; rent?: number | null; zip?: string | null; name?: string | null };

const lease = defineGp1Declaration({
  name: "bail",
  namespace: "folder",
  method: "PATCH",
  match: (reading: Reading) => reading.kind === "lease",
  read: (reading) => reading,
  keys: (reading) => ({ rent_price: reading.rent, zip_code: reading.zip }),
  checks: { zip_code: /^\d{5}$/, rent_price: (value) => typeof value === "number" && value > 0 },
});

const company = defineGp1Declaration({
  name: "kbis",
  namespace: "folder",
  method: "PATCH",
  match: (reading: Reading) => reading.kind === "company",
  read: (reading) => reading,
  keys: (reading) => ({ society: reading.name }),
});

function keysPublisherOn(messenger: ReturnType<typeof gedMessenger>) {
  return new Gp1GedMessengerPublisher<Reading>({
    apiBase: `${BASE}/`,
    apiKey: " test-key ",
    fetch: messenger.fetch,
    declarations: defineGp1Declarations<Reading>([lease, company]),
    asset: (pk) => ({ description: `Dossier ${pk}`, autoPurge: true }),
  });
}

describe("keys through GED Messenger", () => {
  it("creates the asset with the values that pass their check, never a file", async () => {
    const messenger = gedMessenger();

    const answer = await keysPublisherOn(messenger).send(4121, { kind: "lease", rent: 750, zip: "13 001" });

    expect(answer).toMatchObject({
      declaration: "bail",
      sent: true,
      keys: ["rent_price"],
      rejected: [{ key: "zip_code", check: "/^\\d{5}$/" }],
      deposited: [],
      processed: true,
    });
    expect(messenger.calls.map((call) => call.method)).toEqual(["GET", "POST", "POST"]);
    expect(messenger.assets[0]?.data).toEqual({ rent_price: 750 });
    expect(messenger.calls[1]?.json).toEqual({
      namespace: "folder",
      id: 4121,
      method: "PATCH",
      description: "Dossier 4121",
      autoPurge: true,
      data: { rent_price: 750 },
    });
  });

  it("puts only the changed values on an asset already delivered, nothing when nothing changed", async () => {
    const messenger = gedMessenger();
    const publisher = keysPublisherOn(messenger);
    await publisher.send(4121, { kind: "lease", rent: 750 });
    const asset = messenger.assets[0];
    if (asset) asset.status = "received";
    messenger.calls.length = 0;

    const same = await publisher.send(4121, { kind: "lease", rent: 750 });
    const other = await publisher.send(4121, { kind: "lease", rent: 800, zip: "13001" });

    expect(same).toMatchObject({ sent: true, processed: false });
    expect(other).toMatchObject({ sent: true, processed: true, keys: ["rent_price", "zip_code"] });
    expect(messenger.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /assets/lookup?namespace=folder&id=4121",
      "GET /assets/lookup?namespace=folder&id=4121",
      "PUT /assets/a-1/data",
      "POST /assets/a-1/process",
    ]);
    expect(messenger.calls[2]?.json).toEqual({ data: { rent_price: 800, zip_code: "13001" } });
  });

  it("sends one record at a time: two inputs sent together are joined, never written over", async () => {
    const messenger = gedMessenger();
    const publisher = keysPublisherOn(messenger);

    await Promise.all([
      publisher.send(4121, { kind: "lease", rent: 750 }),
      publisher.send(4121, { kind: "lease", zip: "13001" }),
    ]);

    expect(messenger.assets).toHaveLength(1);
    expect(messenger.assets[0]?.data).toEqual({ rent_price: 750, zip_code: "13001" });
  });

  it("sends every input of a record in one delivery, a later value of a key prevailing", async () => {
    const messenger = gedMessenger();

    const answers = await keysPublisherOn(messenger).sendAll(4121, [
      { kind: "lease", rent: 750, zip: "13 001" },
      { kind: "company", name: "SCI TEST" },
      { kind: "other" },
      { kind: "lease", zip: "13001" },
    ]);

    expect(answers).toEqual([
      expect.objectContaining({
        declaration: "bail, kbis",
        namespace: "folder:PATCH",
        sent: true,
        keys: ["rent_price", "society", "zip_code"],
        rejected: [],
        processed: true,
      }),
    ]);
    expect(messenger.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /assets/lookup?namespace=folder&id=4121",
      "POST /assets",
      "POST /assets/a-1/process",
    ]);
    expect(messenger.assets[0]?.data).toEqual({ rent_price: 750, society: "SCI TEST", zip_code: "13001" });
  });

  it("sends the whole record again in one delivery, even when GED Messenger holds the same values", async () => {
    const messenger = gedMessenger();
    const publisher = keysPublisherOn(messenger);
    await publisher.sendAll(4121, [
      { kind: "lease", rent: 750 },
      { kind: "company", name: "SCI TEST" },
    ]);
    const asset = messenger.assets[0];
    if (asset) asset.status = "received";
    messenger.calls.length = 0;

    const answers = await publisher.sendAll(4121, [
      { kind: "lease", rent: 750 },
      { kind: "company", name: "SCI TEST" },
    ]);

    expect(answers).toEqual([expect.objectContaining({ sent: true, processed: true })]);
    expect(messenger.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /assets/lookup?namespace=folder&id=4121",
      "PUT /assets/a-1/data",
      "POST /assets/a-1/process",
    ]);
    expect(messenger.calls[1]?.json).toEqual({ data: { rent_price: 750, society: "SCI TEST" } });
  });

  it("sends nothing for a record when no declaration reads any of its inputs", async () => {
    const messenger = gedMessenger();

    expect(await keysPublisherOn(messenger).sendAll(4121, [{ kind: "other" }])).toEqual([]);
    expect(messenger.calls).toHaveLength(0);
  });

  it("says why nothing left: no declaration, nothing read, nothing to send, GED Messenger not configured", async () => {
    const messenger = gedMessenger();
    const publisher = keysPublisherOn(messenger);
    const blind = new Gp1GedMessengerPublisher<Reading>({ apiBase: "", apiKey: undefined, declarations: [lease] });

    expect(await publisher.send(1, { kind: "other" })).toMatchObject({ sent: false, reason: "NO_DECLARATION" });
    expect(await publisher.send(1, { kind: "lease", rent: null, zip: "" })).toMatchObject({
      sent: false,
      reason: "NOTHING_TO_SEND",
    });
    expect(await publisher.send(1, { kind: "lease", rent: -3 })).toMatchObject({
      reason: "NOTHING_TO_SEND",
      rejected: [{ key: "rent_price", check: "function rent_price" }],
    });
    expect(blind.configured).toBe(false);
    expect(await blind.send(1, { kind: "lease", rent: 750 })).toMatchObject({
      sent: false,
      reason: "GED_MESSENGER_NOT_CONFIGURED",
    });
    expect(messenger.calls).toHaveLength(0);
  });

  it("sends the API key under X-Api-Key, at the base address without its trailing slash", async () => {
    const seen: { url: string; key: string | null }[] = [];
    const messenger = gedMessenger();
    const publisher = new Gp1GedMessengerPublisher<Reading>({
      apiBase: `${BASE}/`,
      apiKey: " test-key ",
      fetch: (url, init) => {
        seen.push({ url: urlOf(url), key: new Headers(init?.headers).get("x-api-key") });
        return messenger.fetch(url, init);
      },
      declarations: [lease],
    });

    await publisher.send(4121, { kind: "lease", rent: 750 });

    expect(seen[0]).toEqual({ url: `${BASE}/api/v1/assets/lookup?namespace=folder&id=4121`, key: "test-key" });
  });
});
