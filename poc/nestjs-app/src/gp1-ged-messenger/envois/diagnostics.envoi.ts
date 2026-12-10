import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Diagnostics: the file read as `diagnostic` (one report or a bundle). */
export const envoiDiagnostics = defineGp1Declaration({
  name: "diagnostics",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "diagnostic",
  read: (resultat) => resultat.diagnostics,
  keys: (diagnostics) => ({
    dpe: diagnostics.dpe?.classeEnergie,
    date_dpe: diagnostics.diagnosticsPresents?.find((diagnostic) => diagnostic.type === "dpe")?.dateRealisation,
    date_limit_dpe: diagnostics.dpe?.validite,
  }),
  checks: {
    dpe: /^[A-G]$/,
  },
});
