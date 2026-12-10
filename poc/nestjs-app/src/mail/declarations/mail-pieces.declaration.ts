import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";

// The pieces of a mail ticked for one namespace of GED Messenger: the namespace by its name, what the mail is about,
// the person who sends, and each piece read in the mail with the name of the category it goes under.
export interface MailPieces {
  namespace: string;
  description: string | null;
  actorId: string;
  pieces: { name: string; type: string; category: string; bytes: Uint8Array }[];
}

// THE PIECES OF A MAIL PUT IN GP1 (owner, 27/10/2026: "il faut implémenter mettre dans GP1, donc sur GED Messenger"):
// under the folder, in the namespace they were ticked for, with the verb GP1 receives them under, PATCH, since they are
// added to a folder that exists. Files only, no key: no GP1 field is read in a mail yet; a `keys` added here would send
// values with them. GED Messenger keeps the files and gives GP1 the link to each; its asset is described by the mail's subject, its person at
// the origin is the one who sends, by their email (owner, 27/10/2026: "dans la personne à l'origine tu dois récupérer
// l'adresse email"), and it is purged once GP1 received all of it (same day: "et quand tu crées un asset, purge").
export const mailPieces = defineGp1Declaration({
  name: "pièces du mail",
  namespace: (lot) => lot.namespace,
  method: "PATCH",
  read: (lot: MailPieces) => lot,
  files: (lot) =>
    lot.pieces.map((piece) => ({ filename: piece.name, mimeType: piece.type, category: piece.category, bytes: piece.bytes })),
  asset: (lot) => ({ description: lot.description, actorId: lot.actorId, autoPurge: true }),
});
