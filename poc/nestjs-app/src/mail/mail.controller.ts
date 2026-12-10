/**
 *   POST /mail/pieces/:folderId   { namespace, description, actorId, pieces: [{ name, type, category, base64 }] }
 *
 * The pieces of a mail ticked for one namespace, as plateforme-mail's "Mettre dans GP1" hands them to Gp1PublisherService.
 */
import { Body, Controller, HttpCode, Param, ParseIntPipe, Post } from "@nestjs/common";
import type { MailPieces } from "./declarations/mail-pieces.declaration.js";
import { Gp1PublisherService } from "./gp1-publisher.service.js";

type MailPiecesSent = Omit<MailPieces, "pieces"> & {
  pieces: { name: string; type: string; category: string; base64: string }[];
};

@Controller("mail")
export class MailController {
  constructor(private readonly gp1Publisher: Gp1PublisherService) {}

  @Post("pieces/:folderId")
  @HttpCode(200)
  pieces(@Param("folderId", ParseIntPipe) folderId: number, @Body() lot: MailPiecesSent) {
    return this.gp1Publisher.send(folderId, {
      ...lot,
      pieces: lot.pieces.map(({ base64, ...piece }) => ({ ...piece, bytes: Buffer.from(base64, "base64") })),
    });
  }
}
