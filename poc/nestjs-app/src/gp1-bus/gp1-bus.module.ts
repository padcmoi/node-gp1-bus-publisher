import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Gp1BusController } from "./gp1-bus.controller.js";
import { GP1_BUS_OPTIONS, type Gp1BusModuleOptions } from "./gp1-bus.options.js";
import { Gp1BusService } from "./gp1-bus.service.js";

/**
 * THE GP1 BUS MODULE. It keeps the data from outside, read from the .env field by field: the queue that receives
 * everything (NEST_GP1_BUS_QUEUE) and the broker it is on (NEST_GP1_BUS_PROTOCOL, _HOST, _PORT, _USER, _PASSWORD,
 * _VHOST). It injects them into Gp1BusService, which hands them to the library.
 */
@Module({
  controllers: [Gp1BusController],
  providers: [
    {
      provide: GP1_BUS_OPTIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        ({
          queue: config.get<string>("NEST_GP1_BUS_QUEUE"),
          protocol: config.get<string>("NEST_GP1_BUS_PROTOCOL"),
          host: config.get<string>("NEST_GP1_BUS_HOST"),
          port: config.get<string>("NEST_GP1_BUS_PORT"),
          user: config.get<string>("NEST_GP1_BUS_USER"),
          password: config.get<string>("NEST_GP1_BUS_PASSWORD"),
          vhost: config.get<string>("NEST_GP1_BUS_VHOST"),
        }) satisfies Gp1BusModuleOptions,
    },
    Gp1BusService,
  ],
  exports: [Gp1BusService],
})
export class Gp1BusModule {}
