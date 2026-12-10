import type { DocumentReading, TitleDeedExtraction } from "@gestionpratique/gestlok-rental-domain";

/**
 * WHAT A FILE READ BY THE AI SENDS TO GP1, THROUGH THE API OF GP1 GED MESSENGER.
 *
 * One file per kind of file read, in `envois/`: a declaration of `@gestionpratique/node-gp1-bus-publisher`, the
 * key/values that go to GP1. It says which reading it applies to (`match`, on `typeReel`), what it reads from it
 * (`read`), the GP1 namespace, the method, and every GP1 key with the value of the reading it carries. Each key may have
 * a check (`checks`), optional: a regex its value must match, or a function that answers whether its value may leave,
 * so that no rubbish is sent as data. A key is the name of the GP1 field the value updates: a column of the folder
 * (`app_folder`) or of the folder's own tables (`app_foldersyndic`, `app_foldertypepropriete`), as the domain library
 * reads them from GP1 (`importGp1File`) and docs/TABLE-CHAMPS-MANDAT.md lists them. Gp1GedMessengerService injects
 * every declaration into the library, which puts the values in GP1 GED Messenger, which delivers them to GP1: never a
 * file.
 */

/** The reading of a file as the screen shows it: the deed under `acte`, a diagnostics report under `diagnostics`. */
export type ResultatLu = DocumentReading & {
  acte?: TitleDeedExtraction | null;
};
