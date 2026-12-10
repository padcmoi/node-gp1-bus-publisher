import { createHash } from "node:crypto";
import type { Gp1Asset, Gp1FileContent, Gp1Method, Gp1Value } from "./declaration.js";

/** One call of GED Messenger's API, under its `/api/v1` routes: `path` starts after it, as `/assets/lookup?…`. */
export type Gp1GedMessengerRequest = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  json?: unknown;
  form?: FormData;
};

/** What GED Messenger answered: its HTTP status and its JSON body. */
export type Gp1GedMessengerAnswer = { status: number; body: unknown };

/**
 * GED Messenger as the application reaches it, with its own address and key: the function makes the call and gives
 * back the status and the body, whatever the status. It throws only when GED Messenger cannot be reached.
 */
export type Gp1GedMessengerCall = (request: Gp1GedMessengerRequest) => Promise<Gp1GedMessengerAnswer>;

/** A refusal of GED Messenger, with its code, or its silence (`GED_MESSENGER_UNAVAILABLE`). */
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
  files: readonly Gp1FileContent[];
  asset: Gp1Asset;
};

/**
 * What GED Messenger did with an input: its asset and status, the files deposited, those it already held, whether it
 * was processed, or the refusal that stopped it.
 */
export type Gp1GedMessengerDone = {
  assetId: string | null;
  status: string | null;
  deposited: string[];
  already: string[];
  processed: boolean;
  refusal: { code: string; message: string } | null;
};

// A document GP1 received: the only one sent for good. Any other is processed again.
const RECEIVED = "received";
// The documents GED Messenger no longer lets go: in GP1, or on their way to it.
const SENDING = new Set([RECEIVED, "queued", "sent"]);
// What GED Messenger answers a process with nothing left to send: no refusal.
const NOTHING_TO_PROCESS = "NOTHING_TO_PROCESS";

function field(value: unknown, key: string) {
  const held: unknown = typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
  return held;
}
const textOf = (value: unknown) => (typeof value === "string" ? value : "");

/** The asset an answer of GED Messenger carries, with the documents it holds and its data. */
function assetOf(body: unknown) {
  const asset = field(body, "data");
  const assetId = textOf(field(asset, "assetId"));
  if (!assetId) throw new Gp1GedMessengerRefusal("GED_MESSENGER_UNREADABLE", "GED Messenger answered an asset without assetId");
  const documents = field(asset, "documents");
  const data = field(asset, "data");
  const actorId = field(asset, "actorId");
  return {
    assetId,
    status: textOf(field(asset, "status")) || null,
    actorId: typeof actorId === "string" ? actorId : null,
    autoPurge: field(asset, "autoPurge") === true,
    data: typeof data === "object" && data !== null && !Array.isArray(data) ? { ...data } : {},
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

const sameData = (left: object, right: object) => JSON.stringify(left) === JSON.stringify(right);

/** One call: its body on a 2xx, null on a 404 when the caller expects an absence, a refusal otherwise. */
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
 * The asset of the record (namespace, pk) is found again, or created. A file it already holds, the same bytes under
 * the same category, is not deposited again; a file it holds under another category, not yet on its way, leaves it.
 * The new files are deposited one call per category, the values join the data of the asset, then the asset is
 * processed, unless all it holds was already received by GP1 and nothing changed. A refusal of GED Messenger stops the
 * delivery and is given back with what was done before it.
 */
export async function deliverThroughGedMessenger(call: Gp1GedMessengerCall, delivery: Gp1GedMessengerDelivery) {
  const done: Gp1GedMessengerDone = {
    assetId: null,
    status: null,
    deposited: [],
    already: [],
    processed: false,
    refusal: null,
  };
  try {
    const { asset, created } = await assetFor(call, delivery);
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
    for (const document of left)
      await ask(call, {
        method: "DELETE",
        path: `/assets/${encodeURIComponent(asset.assetId)}/documents/${encodeURIComponent(document.documentId)}`,
      });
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
      await ask(call, { method: "POST", path: `/assets/${encodeURIComponent(asset.assetId)}/documents`, form });
      done.deposited.push(...given.map((file) => file.filename));
    }

    let dataChanged = created && Object.keys(delivery.data).length > 0;
    if (!created && Object.keys(delivery.data).length > 0) {
      const merged = { ...asset.data, ...delivery.data };
      if (!sameData(merged, asset.data)) {
        await ask(call, { method: "PUT", path: `/assets/${encodeURIComponent(asset.assetId)}/data`, json: { data: merged } });
        dataChanged = true;
      }
    }

    const unsent = documents.some((document) => document.status !== RECEIVED);
    if (fresh.length || unsent || dataChanged) {
      const processed = await ask(call, { method: "POST", path: `/assets/${encodeURIComponent(asset.assetId)}/process` }).catch(
        (error: unknown) => {
          // Everything already went to GP1 meanwhile: nothing to send, which is no refusal.
          if (error instanceof Gp1GedMessengerRefusal && error.code === NOTHING_TO_PROCESS) return null;
          throw error;
        }
      );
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

/**
 * The asset of the record in its namespace, found again, its person at the origin and its purge set again when they
 * changed; or a new one, the values in its data.
 */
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
      await ask(call, {
        method: "PATCH",
        path: `/assets/${encodeURIComponent(asset.assetId)}`,
        json: { ...(actorId === undefined ? {} : { actorId }), ...(autoPurge === undefined ? {} : { autoPurge }) },
      });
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
