import { Module } from "@nestjs/common";
import { GedMessengerService } from "./ged-messenger.service.js";
import { GP1_BUS_OPTIONS, type Gp1BusModuleOptions } from "./gp1-bus.options.js";
import { Gp1BusService } from "./gp1-bus.service.js";
import { MailController } from "./mail.controller.js";

/**
 * Stands in for plateforme-mail's GedMessengerModule. It keeps the data from outside of the GP1 bus, read from the .env
 * field by field: the queue that receives everything (NEST_GP1_BUS_QUEUE) and the broker it is on
 * (NEST_GP1_BUS_PROTOCOL, _HOST, _PORT, _USER, _PASSWORD, _VHOST). It injects them into Gp1BusService, which hands them
 * to its own copy of the library.
 */
@Module({
  controllers: [MailController],
  providers: [
    {
      provide: GP1_BUS_OPTIONS,
      useFactory: () =>
        ({
          queue: process.env.NEST_GP1_BUS_QUEUE,
          protocol: process.env.NEST_GP1_BUS_PROTOCOL,
          host: process.env.NEST_GP1_BUS_HOST,
          port: process.env.NEST_GP1_BUS_PORT,
          user: process.env.NEST_GP1_BUS_USER,
          password: process.env.NEST_GP1_BUS_PASSWORD,
          vhost: process.env.NEST_GP1_BUS_VHOST,
        }) satisfies Gp1BusModuleOptions,
    },
    GedMessengerService,
    Gp1BusService,
  ],
})
export class MailModule {}
