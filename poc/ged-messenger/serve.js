// Stands in for GP1 GED Messenger: the routes under /api/v1 the library calls, behind X-Api-Key. It keeps the assets
// and their files in memory, serves each file at the link GP1 downloads it from (GET /files/:documentId), and when an
// asset is processed it publishes its values and the files GP1 does not have yet in one message, on its own queue
// (GP1_QUEUE), as GED Messenger does. GP1's verdict is not played: a file published counts as received.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import amqplib from "amqplib";

const { PORT, API_KEY, GP1_QUEUE, PUBLIC_URL } = process.env;
// The broker, field by field, as GED Messenger reads it: an empty protocol is amqps.
const protocol = process.env.RABBITMQ_PROTOCOL || "amqps";
const broker = {
  protocol,
  hostname: process.env.RABBITMQ_HOST,
  port: Number(process.env.RABBITMQ_PORT || (protocol === "amqps" ? 5671 : 5672)),
  username: process.env.RABBITMQ_USER,
  password: process.env.RABBITMQ_PASSWORD,
  vhost: process.env.RABBITMQ_VHOST || "/",
};
const assets = new Map();
const files = new Map();
let opening = null;

/** The broker, opened at the first delivery and again after a loss. */
function channel() {
  opening ??= amqplib
    .connect(broker)
    .then(async (connection) => {
      const forget = () => {
        opening = null;
      };
      connection.on("error", forget);
      connection.on("close", forget);
      const confirm = await connection.createConfirmChannel();
      confirm.on("error", forget);
      confirm.on("close", forget);
      return confirm;
    })
    .catch((error) => {
      opening = null;
      throw error;
    });
  return opening;
}

const viewOf = (asset) => ({
  data: {
    assetId: asset.assetId,
    namespace: asset.namespace,
    id: asset.id,
    method: asset.method,
    description: asset.description,
    actorId: asset.actorId,
    autoPurge: asset.autoPurge,
    status: asset.status,
    data: asset.data,
    documents: asset.documents.map(({ documentId, sha256, filename, category, mimeType, size, status }) => ({
      documentId,
      sha256,
      filename,
      category,
      mimeType,
      size,
      status,
    })),
  },
});

const refusal = (status, code, message) => ({ status, body: { error: { code, message } } });

async function deliver(asset) {
  const pending = asset.documents.filter((document) => document.status !== "received");
  if (!pending.length && !asset.dataChanged) return refusal(409, "NOTHING_TO_PROCESS", "GP1 already has everything");
  const message = {
    namespace: `${asset.namespace}:${asset.method}`,
    correlationId: randomUUID(),
    args: {
      pk: asset.id,
      data: asset.data,
      files: pending.map((document) => ({
        id: document.documentId,
        category: document.category,
        filename: document.filename,
        mimeType: document.mimeType,
        size: document.size,
        sha256: document.sha256,
        url: `${PUBLIC_URL}/files/${document.documentId}`,
      })),
    },
  };
  const confirm = await channel();
  confirm.sendToQueue(GP1_QUEUE, Buffer.from(JSON.stringify(message)), {
    persistent: true,
    contentType: "application/json",
    correlationId: message.correlationId,
  });
  await confirm.waitForConfirms();
  for (const document of pending) document.status = "received";
  asset.dataChanged = false;
  asset.status = "sent";
  console.info(`[ged-messenger] ${message.namespace} pk ${asset.id} on ${GP1_QUEUE}, ${pending.length} files`);
  return { status: 200, body: viewOf(asset) };
}

async function answer(method, url, headers, body) {
  const json = () => JSON.parse(body.toString() || "{}");
  const parts = url.pathname.split("/").filter(Boolean);
  if (method === "GET" && parts[0] === "health") return { status: 200, body: { ok: true } };
  if (method === "GET" && parts[0] === "files") {
    const file = files.get(parts[1]);
    return file ? { status: 200, raw: file.bytes, type: file.mimeType } : refusal(404, "FILE_NOT_FOUND", "no such file");
  }
  if (headers["x-api-key"] !== API_KEY) return refusal(401, "API_KEY_INVALID", "bad key");
  const [api, version, collection, assetId, sub, documentId] = parts;
  if (api !== "api" || version !== "v1" || collection !== "assets") return refusal(404, "ROUTE_NOT_FOUND", url.pathname);

  if (method === "GET" && assetId === "lookup") {
    const namespace = url.searchParams.get("namespace");
    const id = url.searchParams.get("id");
    const found = [...assets.values()].find((asset) => asset.namespace === namespace && String(asset.id) === id);
    return found ? { status: 200, body: viewOf(found) } : refusal(404, "ASSET_NOT_FOUND", "no asset");
  }
  if (method === "POST" && !assetId) {
    const given = json();
    const asset = {
      assetId: randomUUID(),
      namespace: given.namespace,
      id: given.id,
      method: given.method,
      description: given.description ?? null,
      actorId: given.actorId ?? null,
      autoPurge: given.autoPurge ?? false,
      status: "open",
      data: given.data ?? {},
      dataChanged: Object.keys(given.data ?? {}).length > 0,
      documents: [],
    };
    assets.set(asset.assetId, asset);
    return { status: 201, body: viewOf(asset) };
  }

  const asset = assets.get(assetId);
  if (!asset) return refusal(404, "ASSET_NOT_FOUND", "no asset");
  if (method === "PATCH" && !sub) {
    const given = json();
    for (const key of ["description", "actorId", "autoPurge"]) if (key in given) asset[key] = given[key];
    return { status: 200, body: viewOf(asset) };
  }
  if (method === "PUT" && sub === "data") {
    asset.data = json().data ?? {};
    asset.dataChanged = true;
    return { status: 200, body: viewOf(asset) };
  }
  if (method === "POST" && sub === "documents") {
    const form = await new Response(body, { headers: { "content-type": headers["content-type"] } }).formData();
    const category = form.get("category");
    for (const file of form.getAll("files")) {
      const bytes = Buffer.from(await file.arrayBuffer());
      const document = {
        documentId: randomUUID(),
        sha256: createHash("sha256").update(bytes).digest("hex"),
        filename: file.name,
        category,
        mimeType: file.type,
        size: bytes.length,
        status: "uploaded",
      };
      asset.documents.push(document);
      files.set(document.documentId, { bytes, mimeType: document.mimeType });
    }
    return { status: 201, body: viewOf(asset) };
  }
  if (method === "DELETE" && sub === "documents") {
    asset.documents = asset.documents.filter((document) => document.documentId !== documentId);
    return { status: 200, body: viewOf(asset) };
  }
  if (method === "POST" && sub === "process") return deliver(asset);
  return refusal(404, "ROUTE_NOT_FOUND", url.pathname);
}

createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    const result = await answer(
      request.method,
      new URL(request.url, "http://ged-messenger"),
      request.headers,
      Buffer.concat(chunks)
    );
    if (result.raw) response.writeHead(result.status, { "content-type": result.type }).end(result.raw);
    else response.writeHead(result.status, { "content-type": "application/json" }).end(JSON.stringify(result.body));
  } catch (error) {
    console.error(`[ged-messenger] ${error.message}`);
    response.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: { code: "INTERNAL" } }));
  }
}).listen(Number(PORT), () => console.info(`[ged-messenger] on ${PORT}, delivers on ${GP1_QUEUE}`));
