import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Taxe foncière: the file read as `taxe`. No GP1 field is known for its values: nothing is sent. */
export const envoiTaxeFonciere = defineGp1Declaration({
  name: "taxe foncière",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "taxe",
  read: (resultat) => resultat.taxe,
  keys: () => ({}),
});
