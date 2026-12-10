import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** RIB: the file read as `rib`. No GP1 field is known for its values: nothing is sent. */
export const envoiRib = defineGp1Declaration({
  name: "rib",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "rib",
  read: (resultat) => resultat.rib,
  keys: () => ({}),
});
