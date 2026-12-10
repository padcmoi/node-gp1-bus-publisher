import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Bail: the file read as `bail`. */
export const envoiBail = defineGp1Declaration({
  name: "bail",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "bail",
  read: (resultat) => resultat.bail,
  keys: (bail) => ({
    rent_price_excluding_charges: bail.loyerMensuel,
    rent_charges_price: bail.chargesMensuelles,
  }),
  checks: {
    rent_price_excluding_charges: /^\d+(\.\d+)?$/,
    rent_charges_price: /^\d+(\.\d+)?$/,
  },
});
