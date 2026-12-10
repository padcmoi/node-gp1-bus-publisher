import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Gp1GedMessengerController } from "./gp1-ged-messenger.controller.js";
import { GP1_GED_MESSENGER_OPTIONS, type Gp1GedMessengerModuleOptions } from "./gp1-ged-messenger.options.js";
import { Gp1GedMessengerService } from "./gp1-ged-messenger.service.js";

/**
 * THE GP1 GED MESSENGER MODULE. It keeps the data from outside, read from the .env: GP1 GED Messenger, its base address
 * (NEST_GP1_GED_MESSENGER_API_BASE) and its API key (NEST_GP1_GED_MESSENGER_API_KEY). It injects them into
 * Gp1GedMessengerService, which hands them to the library with every declaration of `envois/`.
 */
@Module({
  controllers: [Gp1GedMessengerController],
  providers: [
    {
      provide: GP1_GED_MESSENGER_OPTIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        ({
          apiBase: config.get<string>("NEST_GP1_GED_MESSENGER_API_BASE"),
          apiKey: config.get<string>("NEST_GP1_GED_MESSENGER_API_KEY"),
        }) satisfies Gp1GedMessengerModuleOptions,
    },
    Gp1GedMessengerService,
  ],
  exports: [Gp1GedMessengerService],
})
export class Gp1GedMessengerModule {}
