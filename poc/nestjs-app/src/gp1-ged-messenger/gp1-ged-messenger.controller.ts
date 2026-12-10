/**
 * THE KEYS AND VALUES READ BY THE AI, PUT IN GP1 THROUGH GP1 GED MESSENGER.
 *
 *   POST /gp1-ged-messenger/dossier/:numero                  { resultats }    a folder whose reading is over, in one delivery
 *   POST /gp1-ged-messenger/dossier/:numero/synchronisation  { resultats }    the same, asked from its screen, once a minute
 *
 * Called by the Nitro server with every reading of a folder: once the extraction API says its reading is over, or
 * when its screen asks for a synchronisation. The readings stay the Nitro's: nothing is kept here.
 * Gp1GedMessengerService picks its declaration in `envois/` and puts its values in GED Messenger.
 */
import { BadRequestException, Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import type { ResultatLu } from "./envoi-gp1.js";
import { Gp1GedMessengerService } from "./gp1-ged-messenger.service.js";

function estResultatLu(valeur: unknown): valeur is ResultatLu {
  return typeof valeur === "object" && valeur !== null && "typeReel" in valeur && typeof valeur.typeReel === "string";
}

function pkDe(numero: string) {
  const pk = Number(numero);
  if (!Number.isInteger(pk) || pk <= 0) throw new BadRequestException(`folder number « ${numero} » is not a GP1 pk`);
  return pk;
}

function resultatsDe(corps: { resultats?: unknown }) {
  if (!Array.isArray(corps.resultats)) throw new BadRequestException("resultats is missing");
  return corps.resultats.filter(estResultatLu);
}

@Controller("gp1-ged-messenger")
export class Gp1GedMessengerController {
  constructor(private readonly gp1GedMessenger: Gp1GedMessengerService) {}

  @Post("dossier/:numero")
  @HttpCode(200)
  async dossier(@Param("numero") numero: string, @Body() corps: { resultats?: unknown }) {
    return this.gp1GedMessenger.sendFolder(pkDe(numero), resultatsDe(corps));
  }

  @Post("dossier/:numero/synchronisation")
  @HttpCode(200)
  async synchronisation(@Param("numero") numero: string, @Body() corps: { resultats?: unknown }) {
    return this.gp1GedMessenger.synchronise(pkDe(numero), resultatsDe(corps));
  }
}
