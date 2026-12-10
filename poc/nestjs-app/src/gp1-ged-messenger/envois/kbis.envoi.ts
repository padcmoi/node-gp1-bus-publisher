import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Kbis: the file read as `kbis`. */
export const envoiKbis = defineGp1Declaration({
  name: "kbis",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "kbis",
  read: (resultat) => resultat.kbis,
  keys: (kbis) => ({
    society: kbis.raisonSociale,
  }),
});
