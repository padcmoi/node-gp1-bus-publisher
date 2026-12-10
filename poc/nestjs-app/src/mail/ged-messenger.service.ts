import * as nest from "@nestjs/common";

/**
 * Stands in for plateforme-mail's api/src/ged-messenger/ged-messenger.service.ts: one call of GED Messenger with the
 * address and the key of the .env, under its /api/v1 routes, its status and its JSON answer whatever the status.
 */
@nest.Injectable()
export class GedMessengerService {
  private readonly base = (process.env.NEST_GP1_GED_MESSENGER_API_BASE ?? "").replace(/\/+$/, "");
  private readonly key = process.env.NEST_GP1_GED_MESSENGER_API_KEY ?? "";

  async request(request: { method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; path: string; json?: unknown; form?: FormData }) {
    const response = await fetch(`${this.base}/api/v1${request.path}`, {
      method: request.method,
      headers: { "X-Api-Key": this.key, ...(request.json === undefined ? {} : { "Content-Type": "application/json" }) },
      body: request.form ?? (request.json === undefined ? undefined : JSON.stringify(request.json)),
    });
    const text = await response.text();
    const body: unknown = text ? JSON.parse(text) : null;
    return { status: response.status, body };
  }
}
