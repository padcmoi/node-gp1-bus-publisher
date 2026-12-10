import { createHash } from "node:crypto";
import type { Gp1Asset, Gp1File, Gp1Method, Gp1Value } from "./declaration.js";

/** One call of GED Messenger's API, under its `/api/v1` routes: `path` starts after it, as `/assets/lookup?…`. */
export type Gp1GedMessengerRequest = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  json?: unknown;
  form?: FormData;
};

/** What GED Messenger answered: its HTTP status and its JSON body (null when it has none). */
export type Gp1GedMessengerAnswer = { status: number; body: unknown };

/** GED Messenger as the library reaches it: the answer whatever its status; it throws only when unreachable. */
export type Gp1GedMessengerCall = (request: Gp1GedMessengerRequest) => Promise<Gp1GedMessengerAnswer>;

/** Where GED Messenger is: its base address (no path) and its API key, sent as `X-Api-Key`. */
export type Gp1GedMessengerConfig = {
  apiBase: string | undefined;
  apiKey: string | undefined;
  /** Optional: the fetch to call it with, the global one otherwise. */
  fetch?: typeof fetch;
  /** Optional: how long a call may take, 120 s by default (a file may weigh 100 MB). */
  timeoutMs?: number;
};

/** A refusal of GED Messenger with its code, or its silence (`GED_MESSENGER_UNAVAILABLE`). */
export class Gp1GedMessengerRefusal extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

/** What one input hands GED Messenger: its record in GP1, the values and the files that go to it, and the asset. */
export type Gp1GedMessengerDelivery = {
  namespace: string;
  method: Gp1Method;
  pk: number | string;
  data: Record<string, Gp1Value>;
  files: readonly Gp1File[];
  asset: Gp1Asset;
  /**
   * The whole record: its data are put even when GED Messenger holds the same ones, and the asset is processed, so GP1
   * receives every value of it in one delivery, each time.
   */
  whole?: boolean;
};

/** What GED Messenger did with an input: its asset, the files, whether it was processed, or the refusal. */
export type Gp1GedMessengerDone = {
  assetId: string | null;
  status: string | null;
  deposited: string[];
  already: string[];
  removed: string[];
  processed: boolean;
  refusal: { code: string; message: string } | null;
};

const API_PREFIX = "/api/v1";
const TIMEOUT_MS = 120_000;
// A document GP1 received: the only one sent for good. Any other is processed again.
const RECEIVED = "received";
// The documents GED Messenger no longer lets go: in GP1, or on their way to it.
const SENDING = new Set([RECEIVED, "queued", "sent"]);
// An asset whose data no delivery has read yet: what it holds is kept and joined, never lost.
const NOT_DELIVERED = new Set(["open", "queued"]);
const OPEN = "open";
// GED Messenger answers a process with nothing new: no refusal.
const NOTHING_TO_PROCESS = "NOTHING_TO_PROCESS";

function field(value: unknown, key: string) {
  const held: unknown = typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
  return held;
}
const textOf = (value: unknown) => (typeof value === "string" ? value : "");

function jsonIn(text: string) {
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return null;
  }
}

/** GED Messenger called with its address and key, or null when either is missing. */
export function connectGedMessenger(config: Gp1GedMessengerConfig) {
  const base = (config.apiBase ?? "").trim().replace(/\/+$/, "");
  const key = (config.apiKey ?? "").trim();
  if (!base || !key) return null;
  const call: Gp1GedMessengerCall = async (request) => {
    const response = await (config.fetch ?? globalThis.fetch)(`${base}${API_PREFIX}${request.path}`, {
      method: request.method,
      headers: { "X-Api-Key": key, ...(request.json === undefined ? {} : { "Content-Type": "application/json" }) },
      body: request.form ?? (request.json === undefined ? undefined : JSON.stringify(request.json)),
      signal: AbortSignal.timeout(config.timeoutMs ?? TIMEOUT_MS),
    });
    return { status: response.status, body: jsonIn(await response.text()) };
  };
  return call;
}

/** The asset an answer of GED Messenger carries, with its data and the documents it holds. */
function assetOf(body: unknown) {
  const asset = field(body, "data");
  const assetId = textOf(field(asset, "assetId"));
  if (!assetId) throw new Gp1GedMessengerRefusal("GED_MESSENGER_UNREADABLE", "GED Messenger answered no asset");
  const documents = field(asset, "documents");
  const data = field(asset, "data");
  const actorId = field(asset, "actorId");
  const held: Record<string, unknown> = typeof data === "object" && data !== null && !Array.isArray(data) ? { ...data } : {};
  return {
    assetId,
    status: textOf(field(asset, "status")) || null,
    actorId: typeof actorId === "string" ? actorId : null,
    autoPurge: field(asset, "autoPurge") === true,
    data: held,
    documents: (Array.isArray(documents) ? documents : []).map((document: unknown) => ({
      documentId: textOf(field(document, "documentId")),
      sha256: textOf(field(document, "sha256")),
      filename: textOf(field(document, "filename")),
      category: textOf(field(document, "category")),
      status: textOf(field(document, "status")),
    })),
  };
}

/** The same bytes under the same category are the same document, whatever their name. */
const documentKey = (sha256: string, category: string) => `${sha256} ${category.toLowerCase()}`;

/** One call: its body on a 2xx, null on a 404 the caller expects, a refusal otherwise. */
async function ask(call: Gp1GedMessengerCall, request: Gp1GedMessengerRequest, absentIs404 = false) {
  let answer: Gp1GedMessengerAnswer;
  try {
    answer = await call(request);
  } catch (error) {
    throw new Gp1GedMessengerRefusal("GED_MESSENGER_UNAVAILABLE", error instanceof Error ? error.message : String(error));
  }
  if (answer.status === 404 && absentIs404) return null;
  if (answer.status >= 200 && answer.status < 300) return answer.body;
  const refusal = field(answer.body, "error");
  const code = textOf(field(refusal, "code")) || `HTTP_${answer.status}`;
  throw new Gp1GedMessengerRefusal(code, textOf(field(refusal, "message")) || `GED Messenger answered HTTP ${answer.status}`);
}

/**
 * HANDS ONE INPUT TO GED MESSENGER, WHICH DELIVERS IT TO GP1 IN ONE MESSAGE, VALUES AND FILES.
 *
 * 1. The asset of the record (namespace, pk) is found again, its person at the origin and purge set again when they
 *    changed, or created with the values.
 * 2. A file it holds under another category, not yet on its way, leaves it; a file it holds under the same category
 *    is not deposited again; the new files are deposited one call per category.
 * 3. A value that changed is put in its data: joined to the data still unsent (open, queued), alone otherwise, since
 *    a delivery reads all the data of the asset and those already delivered are not sent again.
 * 4. The asset is processed when something is new, a document is not received yet, or it is still open.
 * A refusal of GED Messenger stops the delivery and is given back with what was done before it.
 */
export async function deliverThroughGedMessenger(call: Gp1GedMessengerCall, delivery: Gp1GedMessengerDelivery) {
  const done: Gp1GedMessengerDone = {
    assetId: null,
    status: null,
    deposited: [],
    already: [],
    removed: [],
    processed: false,
    refusal: null,
  };
  try {
    const { asset, created } = await assetFor(call, delivery);
    const path = `/assets/${encodeURIComponent(asset.assetId)}`;
    done.assetId = asset.assetId;
    done.status = asset.status;
    const files = delivery.files.map((file) => ({ ...file, sha256: createHash("sha256").update(file.bytes).digest("hex") }));

    const left = asset.documents.filter((document) => {
      const given = files.filter((file) => file.sha256 === document.sha256);
      return (
        document.documentId !== "" &&
        !SENDING.has(document.status) &&
        given.length > 0 &&
        !given.some((file) => file.category.toLowerCase() === document.category.toLowerCase())
      );
    });
    for (const document of left) {
      await ask(call, { method: "DELETE", path: `${path}/documents/${encodeURIComponent(document.documentId)}` });
      done.removed.push(document.filename);
    }
    const documents = asset.documents.filter((document) => !left.includes(document));

    const held = new Set(documents.map((document) => documentKey(document.sha256, document.category)));
    const fresh: typeof files = [];
    for (const file of files) {
      const key = documentKey(file.sha256, file.category);
      if (held.has(key)) done.already.push(file.filename);
      else {
        held.add(key);
        fresh.push(file);
      }
    }
    for (const category of new Set(fresh.map((file) => file.category))) {
      const given = fresh.filter((file) => file.category === category);
      const form = new FormData();
      form.append("category", category);
      for (const file of given)
        form.append("files", new Blob([new Uint8Array(file.bytes)], { type: file.mimeType }), file.filename);
      await ask(call, { method: "POST", path: `${path}/documents`, form });
      done.deposited.push(...given.map((file) => file.filename));
    }

    const changed =
      !created &&
      (delivery.whole
        ? Object.keys(delivery.data).length > 0
        : Object.entries(delivery.data).some(([key, value]) => JSON.stringify(asset.data[key]) !== JSON.stringify(value)));
    if (changed) {
      const unsent = NOT_DELIVERED.has(asset.status ?? "") ? asset.data : {};
      await ask(call, { method: "PUT", path: `${path}/data`, json: { data: { ...unsent, ...delivery.data } } });
    }

    const pending = documents.some((document) => document.status !== RECEIVED);
    if (delivery.whole || fresh.length || pending || changed || asset.status === OPEN) {
      const processed = await ask(call, { method: "POST", path: `${path}/process` }).catch((error: unknown) => {
        if (error instanceof Gp1GedMessengerRefusal && error.code === NOTHING_TO_PROCESS) return null;
        throw error;
      });
      if (processed) {
        done.status = assetOf(processed).status;
        done.processed = true;
      }
    }
  } catch (error) {
    if (!(error instanceof Gp1GedMessengerRefusal)) throw error;
    done.refusal = { code: error.code, message: error.message };
  }
  return done;
}

/** The asset of the record found again, its person at the origin and purge set again; or a new one with the values. */
async function assetFor(call: Gp1GedMessengerCall, delivery: Gp1GedMessengerDelivery) {
  const query = new URLSearchParams({ namespace: delivery.namespace, id: String(delivery.pk) });
  const found = await ask(call, { method: "GET", path: `/assets/lookup?${query.toString()}` }, true);
  const { description, actorId, autoPurge } = delivery.asset;
  if (found) {
    const asset = assetOf(found);
    const change = {
      ...(actorId !== undefined && actorId !== asset.actorId ? { actorId } : {}),
      ...(autoPurge !== undefined && autoPurge !== asset.autoPurge ? { autoPurge } : {}),
    };
    if (Object.keys(change).length)
      await ask(call, { method: "PATCH", path: `/assets/${encodeURIComponent(asset.assetId)}`, json: change });
    return { asset, created: false };
  }
  const body = {
    namespace: delivery.namespace,
    id: delivery.pk,
    method: delivery.method,
    ...(description === undefined ? {} : { description }),
    ...(actorId === undefined ? {} : { actorId }),
    ...(autoPurge === undefined ? {} : { autoPurge }),
    ...(Object.keys(delivery.data).length ? { data: delivery.data } : {}),
  };
  return { asset: assetOf(await ask(call, { method: "POST", path: "/assets", json: body })), created: true };
}
