// Stands in for GP1's rabbit_bus: it owns the queue, so it declares it, prints every message as GP1 receives it, and
// keeps them so the proof can check them (GET /received). `boot` changes at each start: the store starts empty again.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import amqplib from "amqplib";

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
const queue = process.env.GP1_BUS_QUEUE;
const boot = randomUUID();
const received = [];

createServer((request, response) => {
  if (request.url !== "/received") {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ boot, messages: received }));
}).listen(Number(process.env.PORT));

const connection = await amqplib.connect(broker);
// The broker gone, the reader stops and compose starts it again.
connection.on("error", (error) => console.error(`[gp1-reader] ${error.message}`));
connection.on("close", () => process.exit(1));
const channel = await connection.createChannel();
await channel.assertQueue(queue, { durable: true });
console.info(`[gp1-reader] reading ${queue}`);

await channel.consume(queue, (delivered) => {
  if (!delivered) return;
  const { contentType, correlationId, deliveryMode } = delivered.properties;
  const body = JSON.parse(delivered.content.toString());
  received.push({ queue, properties: { contentType, correlationId, persistent: deliveryMode === 2 }, body });
  console.info(`[gp1-reader] ${contentType}, correlationId ${correlationId}, persistent ${deliveryMode === 2}`);
  console.info(JSON.stringify(body, null, 2));
  channel.ack(delivered);
});
