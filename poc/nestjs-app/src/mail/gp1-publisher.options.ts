import type { Gp1GedMessengerConfig } from "@gestionpratique/node-gp1-bus-publisher";

// The injection token of what MailModule keeps from outside for the library.
export const GP1_PUBLISHER_OPTIONS = Symbol("GP1_PUBLISHER_OPTIONS");

// What MailModule keeps from outside for the library: GP1 GED Messenger's base address and key,
// NEST_GP1_GED_MESSENGER_API_BASE and NEST_GP1_GED_MESSENGER_API_KEY of the .env.
export type Gp1PublisherOptions = Pick<Gp1GedMessengerConfig, "apiBase" | "apiKey">;
