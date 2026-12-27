import { beforeEach, describe, expect, it } from "vitest";
import { obtenerAlojamientos } from "../services/alojamientosService";
import { createEmptyLodgingDraft, saveLodgingOption } from "./adminCatalogService";

beforeEach(() => localStorage.clear());

describe("saveLodgingOption", () => {
  it("actualiza un alojamiento en su sitio, sin duplicarlo", async () => {
    const first = await saveLodgingOption({ ...createEmptyLodgingDraft(), nombre: "Hotel A" });
    const second = await saveLodgingOption({ ...createEmptyLodgingDraft(), nombre: "Hotel B" });

    await saveLodgingOption({ ...first!, nombre: "Hotel A reformado", municipio: "Sevilla" });

    const saved = await obtenerAlojamientos();
    expect(saved.map((item) => [item.id, item.nombre])).toEqual([
      [first!.id, "Hotel A reformado"],
      [second!.id, "Hotel B"],
    ]);
    expect(saved[0]?.municipio).toBe("Sevilla");
  });

  it("no guarda un alojamiento sin nombre", async () => {
    expect(await saveLodgingOption(createEmptyLodgingDraft())).toBeNull();
    expect(await obtenerAlojamientos()).toEqual([]);
  });
});
