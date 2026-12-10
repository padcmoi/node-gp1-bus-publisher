import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** État des lieux: the file read as `edl`. No GP1 field is known for its values: nothing is sent. */
export const envoiEtatDesLieux = defineGp1Declaration({
  name: "état des lieux",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "edl",
  read: (resultat) => resultat.edl,
  keys: () => ({}),
});
