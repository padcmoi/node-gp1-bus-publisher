import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { Gp1BusModule } from "./gp1-bus/gp1-bus.module.js";
import { MailModule } from "./mail/mail.module.js";

/** Gp1BusModule is Parcours PPT's, file for file; MailModule stands in for plateforme-mail. */
@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), Gp1BusModule, MailModule] })
export class AppModule {}
