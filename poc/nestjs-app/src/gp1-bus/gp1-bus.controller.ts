/**
 * THE KEYS AND VALUES READ BY THE AI, SENT TO GP1 ON ITS RABBITMQ BUS.
 *
 *   POST /gp1-bus/lecture/:numero   { resultat }   one file read, sent as declared in `envois/`
 *
 * Called by the Nitro server once it filed a reading. The reading stays the Nitro's: nothing is kept here. Gp1BusService
 * hands it to the library, which picks its declaration in `envois/` and sends it.
 */
import { BadRequestException, Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import type { ResultatLu } from "./envoi-gp1.js";
import { Gp1BusService } from "./gp1-bus.service.js";

function estResultatLu(valeur: unknown): valeur is ResultatLu {
  return typeof valeur === "object" && valeur !== null && "typeReel" in valeur && typeof valeur.typeReel === "string";
}

@Controller("gp1-bus")
export class Gp1BusController {
  constructor(private readonly gp1Bus: Gp1BusService) {}

  @Post("lecture/:numero")
  @HttpCode(200)
  async lecture(@Param("numero") numero: string, @Body() corps: { resultat?: unknown }) {
    const pk = Number(numero);
    if (!Number.isInteger(pk) || pk <= 0) throw new BadRequestException(`folder number « ${numero} » is not a GP1 pk`);
    if (!estResultatLu(corps.resultat)) throw new BadRequestException("resultat is missing or has no typeReel");
    return this.gp1Bus.send(pk, corps.resultat);
  }
}
