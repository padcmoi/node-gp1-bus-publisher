import { defineGp1Declaration } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";

/** Titre de propriété: the file read as `acte`. */
export const envoiTitrePropriete = defineGp1Declaration({
  name: "titre de propriété",
  namespace: "folder",
  method: "PATCH",
  match: (resultat: ResultatLu) => resultat.typeReel === "acte",
  read: (resultat) => resultat.acte,
  keys: (acte) => ({
    address: acte.adresse,
    zip_code: acte.cp,
    city: acte.ville,
    area: acte.surface,
    type_propriete: acte.copropriete ? "copropriete" : undefined,
    numero_lots_copropriete: acte.lots
      ?.map((lot) => lot.num)
      .filter(Boolean)
      .join(", "),
  }),
  checks: {
    zip_code: /^\d{5}$/,
    area: /^\d+(\.\d+)?$/,
    numero_lots_copropriete: /^[\w-]+(, [\w-]+)*$/,
  },
});
