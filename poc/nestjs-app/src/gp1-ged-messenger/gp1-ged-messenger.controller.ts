/**
 * THE KEYS AND VALUES READ BY THE AI, PUT IN GP1 THROUGH GP1 GED MESSENGER.
 *
 *   POST /gp1-ged-messenger/lecture/:numero   { resultat }   one file read, sent as declared in `envois/`
 *
 * Called by the Nitro server once it filed a reading. The reading stays the Nitro"s: nothing is kept here.
 * Gp1GedMessengerService picks its declaration in `envois/` and puts its values in GED Messenger.
 */
import { BadRequestException, Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import type { ResultatLu } from "./envoi-gp1.js";
import { Gp1GedMessengerService } from "./gp1-ged-messenger.service.js";

function estResultatLu(valeur: unknown): valeur is ResultatLu {
  return typeof valeur === "object" && valeur !== null && "typeReel" in valeur && typeof valeur.typeReel === "string";
}

@Controller("gp1-ged-messenger")
export class Gp1GedMessengerController {
  constructor(private readonly gp1GedMessenger: Gp1GedMessengerService) {}

  @Post("lecture/:numero")
  @HttpCode(200)
  async lecture(@Param("numero") numero: string, @Body() corps: { resultat?: unknown }) {
    const pk = Number(numero);
    if (!Number.isInteger(pk) || pk <= 0) throw new BadRequestException(`folder number « ${numero} » is not a GP1 pk`);
    if (!estResultatLu(corps.resultat)) throw new BadRequestException("resultat is missing or has no typeReel");
    return this.gp1GedMessenger.send(pk, corps.resultat);
  }
}
