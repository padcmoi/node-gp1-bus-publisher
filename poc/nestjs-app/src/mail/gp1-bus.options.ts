import type { Gp1BusConnection } from "@gestionpratique/node-gp1-bus-publisher";

// The injection token of what GedMessengerModule keeps from outside for the GP1 bus.
export const GP1_BUS_OPTIONS = Symbol("GP1_BUS_OPTIONS");

// What GedMessengerModule keeps from outside for the GP1 bus, read from the .env field by field: the queue that receives
// everything, and the broker it is on (protocol, host, port, user, password, vhost).
export type Gp1BusModuleOptions = Gp1BusConnection;
