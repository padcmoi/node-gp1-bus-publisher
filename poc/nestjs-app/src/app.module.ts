import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { Gp1GedMessengerModule } from "./gp1-ged-messenger/gp1-ged-messenger.module.js";
import { MailModule } from "./mail/mail.module.js";

/** Gp1GedMessengerModule is Parcours PPT's, file for file; MailModule stands in for plateforme-mail. */
@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), Gp1GedMessengerModule, MailModule] })
export class AppModule {}
