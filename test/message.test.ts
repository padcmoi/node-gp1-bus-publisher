import { describe, expect, it } from "vitest";
import { buildGp1Message, defineGp1Declaration, readGp1Declaration } from "../src/index.js";

type Deed = { address: string | null; zipCode: string | null; area: number | null; lots: string[] };
type Reading = { kind: string; deed?: Deed | null };

const deed = defineGp1Declaration({
  name: "titre de propriété",
  namespace: "folder",
  method: "PATCH",
  match: (reading: Reading) => reading.kind === "deed",
  read: (reading) => reading.deed,
  keys: (source) => ({
    address: source.address,
    zip_code: source.zipCode,
    area: source.area,
    numero_lots_copropriete: source.lots,
  }),
  regex: { zip_code: /^\d{5}$/, numero_lots_copropriete: /^\d+$/ },
});

function reading(source: Deed) {
  return { kind: "deed", deed: source } satisfies Reading;
}

describe("buildGp1Message", () => {
  it("builds the message GP1's rabbit_bus reads, from what the declaration reads", () => {
    const built = buildGp1Message(
      deed,
      4121,
      reading({ address: "1 rue du Test", zipCode: "13001", area: 40, lots: ["78", "216"] }),
      "c-1"
    );

    expect(built?.message).toEqual({
      namespace: "folder:PATCH",
      correlationId: "c-1",
      args: {
        pk: 4121,
        data: { address: "1 rue du Test", zip_code: "13001", area: 40, numero_lots_copropriete: ["78", "216"] },
        files: [],
      },
    });
    expect(built?.keys).toEqual(["address", "zip_code", "area", "numero_lots_copropriete"]);
    expect(built?.rejected).toEqual([]);
  });

  it("builds nothing when the declaration reads nothing", () => {
    expect(buildGp1Message(deed, 7, { kind: "deed", deed: null })).toBeNull();
  });

  it("leaves out a key with nothing read: an update never empties a GP1 field", () => {
    const built = buildGp1Message(deed, 7, reading({ address: "", zipCode: null, area: 0, lots: [] }));

    expect(built?.message.args.data).toEqual({ area: 0 });
    expect(built?.keys).toEqual(["area"]);
  });

  it("holds back a value its regex refuses, naming the key and the regex, never the value", () => {
    const built = buildGp1Message(deed, 7, reading({ address: "1 rue du Test", zipCode: "1300", area: null, lots: ["78", "B"] }));

    expect(built?.message.args.data).toEqual({ address: "1 rue du Test" });
    expect(built?.rejected).toEqual([
      { key: "zip_code", regex: "/^\\d{5}$/" },
      { key: "numero_lots_copropriete", regex: "/^\\d+$/" },
    ]);
  });

  it("tests a global regex from its start every time", () => {
    const global = defineGp1Declaration({
      name: "siret",
      namespace: "folder",
      method: "PATCH",
      read: (siret: string) => siret,
      keys: (siret) => ({ siret }),
      regex: { siret: /^\d{14}$/g },
    });

    expect(buildGp1Message(global, 1, "12345678901234")?.keys).toEqual(["siret"]);
    expect(buildGp1Message(global, 1, "12345678901234")?.keys).toEqual(["siret"]);
  });

  it("reads the files, the asset and a namespace read from the input", () => {
    const rib = { filename: "rib.pdf", mimeType: "application/pdf", category: "RIB", bytes: new Uint8Array([1, 2, 3]) };
    const mail = defineGp1Declaration({
      name: "pièces du mail",
      namespace: (lot) => lot.namespace,
      method: "PATCH",
      read: (lot: { namespace: string; subject: string; pieces: (typeof rib)[] }) => lot,
      keys: () => ({}),
      files: (lot) => lot.pieces,
      asset: (lot) => ({ description: lot.subject, actorId: "agent@example.test", autoPurge: true }),
    });

    expect(readGp1Declaration(mail, { namespace: "owner", subject: "RIB", pieces: [rib] })).toEqual({
      namespace: "owner",
      data: {},
      keys: [],
      rejected: [],
      files: [rib],
      asset: { description: "RIB", actorId: "agent@example.test", autoPurge: true },
    });
  });
});
