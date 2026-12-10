import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Fiche d'information du bien (impôts): the file read as `ficheBien`. */
export const envoiFicheBien = defineGp1Declaration({
  name: "fiche d'information du bien",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "ficheBien",
  read: (resultat) => resultat.ficheBien,
  keys: (fiche) => ({
    identifiant_fiscal: fiche.numeroFiscalLocal,
  }),
});
