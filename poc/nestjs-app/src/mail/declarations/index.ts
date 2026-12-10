import { defineGp1Declarations } from "@gestionpratique/node-gp1-bus-publisher";
import { mailPieces } from "./mail-pieces.declaration.js";

// Everything the platform sends to GP1, injected into the library by Gp1PublisherService (gp1-publisher.service.ts).
export const GP1_DECLARATIONS = defineGp1Declarations([mailPieces]);
