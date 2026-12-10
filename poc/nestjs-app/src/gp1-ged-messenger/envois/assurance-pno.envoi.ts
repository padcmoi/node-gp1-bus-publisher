import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Assurance PNO: the file read as `pno`. No GP1 field is known for its values: nothing is sent. */
export const envoiAssurancePno = defineGp1Declaration({
  name: "assurance PNO",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "pno",
  read: (resultat) => resultat.pno,
  keys: () => ({}),
});
