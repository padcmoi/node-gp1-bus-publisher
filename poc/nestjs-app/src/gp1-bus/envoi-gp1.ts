import type { DocumentReading, TitleDeedExtraction } from "@gestionpratique/gestlok-rental-domain";

/**
 * WHAT A FILE READ BY THE AI SENDS TO GP1, ON GP1'S RABBITMQ BUS.
 *
 * One file per kind of file read, in `envois/`: a declaration of the GP1 bus publisher (`@gestionpratique/node-gp1-bus-publisher`)
 * that says which reading it applies to (`match`, on `typeReel`), what it reads from it (`read`), the GP1 namespace,
 * the method, every GP1 key with the value of the reading it carries, and the regex a value must match to leave. A key
 * is the name of the GP1 field the value updates: a column of the folder (`app_folder`) or of the folder's own tables
 * (`app_foldersyndic`, `app_foldertypepropriete`), as the domain library reads them from GP1 (`importGp1File`) and
 * docs/TABLE-CHAMPS-MANDAT.md lists them. Every declaration is injected into the publisher by `gp1-bus.module.ts`.
 */

/** The reading of a file as the screen shows it: the deed under `acte`, a diagnostics report under `diagnostics`. */
export type ResultatLu = DocumentReading & {
  acte?: TitleDeedExtraction | null;
};
