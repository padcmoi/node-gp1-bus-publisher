import { defineGp1Declarations } from "@gestionpratique/node-gp1-bus-publisher";
import type { ResultatLu } from "../envoi-gp1.js";
import { envoiAssurancePno } from "./assurance-pno.envoi.js";
import { envoiBail } from "./bail.envoi.js";
import { envoiDecompteCharges } from "./decompte-charges.envoi.js";
import { envoiDiagnostics } from "./diagnostics.envoi.js";
import { envoiEtatDesLieux } from "./etat-des-lieux.envoi.js";
import { envoiFicheBien } from "./fiche-bien.envoi.js";
import { envoiKbis } from "./kbis.envoi.js";
import { envoiPieceIdentite } from "./piece-identite.envoi.js";
import { envoiRib } from "./rib.envoi.js";
import { envoiTaxeFonciere } from "./taxe-fonciere.envoi.js";
import { envoiTitrePropriete } from "./titre-propriete.envoi.js";

/** Every kind of file sent to GP1, injected into the library by Gp1GedMessengerService. A file read as `autre` has no declaration: nothing is sent for it. */
export const ENVOIS_GP1 = defineGp1Declarations<ResultatLu>([
  envoiTitrePropriete,
  envoiPieceIdentite,
  envoiRib,
  envoiKbis,
  envoiTaxeFonciere,
  envoiDecompteCharges,
  envoiAssurancePno,
  envoiBail,
  envoiEtatDesLieux,
  envoiFicheBien,
  envoiDiagnostics,
]);
