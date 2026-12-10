import type { Gp1BusConnection } from "@gestionpratique/node-gp1-bus-publisher";

/** The injection token of what Gp1BusModule keeps from outside. */
export const GP1_BUS_OPTIONS = Symbol("GP1_BUS_OPTIONS");

/**
 * What Gp1BusModule keeps from outside, read from the .env field by field: the queue that receives everything, and the
 * broker it is on (protocol, host, port, user, password, vhost).
 */
export type Gp1BusModuleOptions = Gp1BusConnection;
