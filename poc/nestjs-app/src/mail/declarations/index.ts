import { defineGp1Declarations } from "@gestionpratique/node-gp1-bus-publisher";
import { mailPieces } from "./mail-pieces.declaration.js";

// Everything the platform sends to GP1, injected into the GP1 bus library by Gp1BusService (gp1-bus.service.ts).
export const GP1_DECLARATIONS = defineGp1Declarations([mailPieces]);
