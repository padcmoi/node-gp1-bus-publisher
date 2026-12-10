# CHANGELOG

## [1.0.0-rc.6] - 2026-12-10

### Changed

- The POC's Parcours PPT module sends everything extracted: every reading of the folder, whole, by its GED piece, under `lectures` (`envois/dossier.envoi.ts`), with the GP1 keys of each reading, in the same delivery; the routes take `{ lectures: [{ piece, resultat }] }`; a RIB, a file read as `autre` and a lease with nothing read leave within the folder (10-12-2026)

## [1.0.0-rc.5] - 2026-12-10

### Changed

- `sendAll` sends the whole record each time: its data are put even when GED Messenger holds the same ones and the asset is processed, so GP1 receives every value in ONE delivery on every call, never nothing because GP1 already had them (`whole` of `deliverThroughGedMessenger`); the POC's Parcours PPT module no longer skips a folder sent with the same readings (10-12-2026)

## [1.0.0-rc.4] - 2026-12-10

### Added

- `sendAll(pk, inputs)`: every input of one record at once, what the declarations read from them joined per namespace and method (a key read from a later input prevails, files put together), handed to GED Messenger in ONE delivery to GP1 instead of one per input; one `Gp1SendAnswer` per namespace and method, its `declaration` naming every declaration joined; `Gp1Read` exported; the POC's Parcours PPT module sends a folder whose reading is over through it (`POST /gp1-ged-messenger/dossier/:numero`, nothing sent again for the same readings), its examples moved to that route, a whole folder proven in one delivery (example 16) (10-12-2026)

## [1.0.0-rc.3] - 2026-12-10

### Fixed

- The POC's plateforme-mail service no longer reads GED Messenger's base address and key from `process.env`: its module keeps them from the .env and injects them into the service, which hands them to the library when it instantiates it, as Parcours PPT's does; every service of the POC and the NestJS guide name `apiBase` and `apiKey` at the instantiation (10-12-2026)

## [1.0.0-rc.2] - 2026-12-10

### Changed

- The library goes through GP1 GED Messenger only, RabbitMQ and `amqplib` are gone: `Gp1GedMessengerPublisher`, instantiated once by the application's service with GED Messenger's base address and key (`apiBase`, `apiKey`), its declarations, the asset of a record by its pk and its logger, hands each input to GED Messenger (asset found or created, a file left under another category removed, a file already held not deposited again, one deposit per category, the values that changed put in its data, joined to those still unsent, then processed), one record at a time, and answers what it did (`sent`, `reason`, `keys`, `rejected`, `assetId`, `status`, `deposited`, `already`, `removed`, `processed`) without ever throwing for GED Messenger; a declaration is a template that carries keys only, files only or both, `keys` and `files` optional, each key with an optional check, a RegExp or a function (`checks`, formerly `regex`); README, NestJS and Express guides rewritten; the POC proves Parcours PPT's `gp1-ged-messenger` module (keys) and plateforme-mail's (files) against a GED Messenger stand-in, 15 examples then 2 after its restart (10-12-2026)

## [1.0.0-rc.1] - 2026-12-10

### Added

- The publish workflow takes a prerelease tag (`1.0.0-rc.1`): it goes out as `next` while a stable version is `latest`, as `latest` otherwise, and the npm identity of the package (`repository.url` in its `git+https` form) (10-12-2026)
- The library: `Gp1BusPublisher`, instantiated once by the application's service, the bridge between the library and the application (`Gp1BusService`), with the queue that receives everything it publishes and its broker, read from the application's .env and kept by its module, which injects them into the service, and its dependencies (`new Gp1BusPublisher({ queue, protocol?, host, port?, user, password, vhost?, declarations, gedMessenger?, logger? })`, the broker given field by field); a declaration per business document (`defineGp1Declaration`, the list with `defineGp1Declarations`): the input it matches, what it reads from it, the GP1 namespace, fixed or read from the input, the method, the GP1 keys with their values, an optional regex per key and optional files; the library picks the declaration of each input, publishes its values on the queue, leaving out unread values and values their regex refuses, and hands a declaration with files to GED Messenger, which keeps them and delivers values and files to GP1 in one message (asset found or created, a file already held not deposited again, one deposit per category, then processed); with its README, NestJS and Express guides and a POC that proves it (`poc/prove.sh`): a NestJS application (Nest CLI, `poc/nestjs-app`) holding Parcours PPT's `gp1-bus` module and plateforme-mail's, module, service and declarations, sends 15 examples through RabbitMQ and a GED Messenger stand-in to a stand-in for GP1's bus, every key and every file received is checked, each file downloaded from its link, then again after a broker restart (10-12-2026)
- The context of the request behind the library, in French: declare a business document, its GP1 namespace, its GP1 keys with their values and an optional regex per value, then publish on GP1's RabbitMQ bus (`docs/context/request.md`) (10-12-2026)

## [0.0.0] - 2026-04-23

- First commit
