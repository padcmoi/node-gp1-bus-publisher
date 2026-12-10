import { Module } from "@nestjs/common";
import { Gp1PublisherService } from "./gp1-publisher.service.js";
import { MailController } from "./mail.controller.js";

/** Stands in for plateforme-mail's GedMessengerModule: the bridge to the library, and the route that feeds it. */
@Module({ controllers: [MailController], providers: [Gp1PublisherService] })
export class MailModule {}
