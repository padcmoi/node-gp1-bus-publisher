import { Module } from "@nestjs/common";
import { GP1_PUBLISHER_OPTIONS, type Gp1PublisherOptions } from "./gp1-publisher.options.js";
import { Gp1PublisherService } from "./gp1-publisher.service.js";
import { MailController } from "./mail.controller.js";

/**
 * Stands in for plateforme-mail's GedMessengerModule. It keeps GED Messenger's base address and key from the .env and
 * injects them into Gp1PublisherService, which hands them to the library when it instantiates it.
 */
@Module({
  controllers: [MailController],
  providers: [
    {
      provide: GP1_PUBLISHER_OPTIONS,
      useFactory: () =>
        ({
          apiBase: process.env.NEST_GP1_GED_MESSENGER_API_BASE,
          apiKey: process.env.NEST_GP1_GED_MESSENGER_API_KEY,
        }) satisfies Gp1PublisherOptions,
    },
    Gp1PublisherService,
  ],
})
export class MailModule {}
