import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Pièce d'identité: the file read as `cni` (identity card, passport, residence permit). No GP1 field is known for its values: nothing is sent. */
export const envoiPieceIdentite = defineGp1Declaration({
  name: "pièce d'identité",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "cni",
  read: (resultat) => resultat.cni,
  keys: () => ({}),
});
