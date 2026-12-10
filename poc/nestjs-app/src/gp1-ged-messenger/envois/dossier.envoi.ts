import { defineGp1Declaration, type Gp1Value } from "@gestionpratique/node-gp1-bus-publisher";
import type { EntreeGp1 } from "../envoi-gp1.js";

/** A reading as GP1 receives it: the JSON it came in as, typed for the library. */
function enValeurGp1(valeur: unknown): Gp1Value {
  if (valeur === null || valeur === undefined) return null;
  if (typeof valeur === "string" || typeof valeur === "number" || typeof valeur === "boolean") return valeur;
  if (Array.isArray(valeur)) return valeur.map(enValeurGp1);
  if (typeof valeur === "object") return Object.fromEntries(Object.entries(valeur).map(([cle, v]) => [cle, enValeurGp1(v)]));
  return null;
}

/**
 * THE WHOLE FOLDER, EVERYTHING EXTRACTED (order of 10/12/2026: « on envoie tout, toutes les données que l'API
 * contient »). Every reading of the folder, whole, under `lectures`, by its GED piece: sent with the GP1 keys of the
 * other declarations, in the same delivery.
 */
export const envoiDossier = defineGp1Declaration({
  name: "dossier",
  namespace: "folder",
  method: "PATCH",
  match: (entree: EntreeGp1) => "lectures" in entree,
  read: (entree) => ("lectures" in entree ? entree.lectures : null),
  keys: (lectures) => ({
    lectures: Object.fromEntries(lectures.map((lecture) => [lecture.piece, enValeurGp1(lecture.resultat)])),
  }),
});
