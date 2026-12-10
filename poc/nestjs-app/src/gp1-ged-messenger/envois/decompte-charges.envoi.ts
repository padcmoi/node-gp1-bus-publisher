import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Décompte de charges: the file read as `charges` (statement or call for funds). */
export const envoiDecompteCharges = defineGp1Declaration({
  name: "décompte de charges",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "charges",
  read: (resultat) => resultat.charges,
  keys: (charges) => ({
    syndic_name: charges.syndic?.nom,
    syndic_email: charges.syndic?.email,
    syndic_phone: charges.syndic?.telephone,
  }),
  checks: {
    syndic_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    syndic_phone: /^\+?\d[\d .-]{8,18}\d$/,
  },
});
