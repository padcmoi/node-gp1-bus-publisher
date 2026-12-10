import type { Gp1GedMessengerConfig } from "@gestionpratique/node-gp1-bus-publisher";

/** The injection token of what Gp1GedMessengerModule keeps from outside. */
export const GP1_GED_MESSENGER_OPTIONS = Symbol("GP1_GED_MESSENGER_OPTIONS");

/**
 * What Gp1GedMessengerModule keeps from outside, read from the .env: GP1 GED Messenger, the only way anything of the
 * journey enters GP1, its base address (no path) and the API key the library calls it with.
 */
export type Gp1GedMessengerModuleOptions = Pick<Gp1GedMessengerConfig, "apiBase" | "apiKey">;
