import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dateTimeLocalToInstant, instantToDateTimeLocal } from "./dateTimeLocal";

describe("fecha y hora del dispositivo", () => {
  beforeEach(() => vi.stubEnv("TZ", "Europe/Madrid"));
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["verano", "2027-07-01T18:00", "2027-07-01T16:00:00.000Z"],
    ["invierno", "2027-01-15T18:00", "2027-01-15T17:00:00.000Z"],
    ["cambio de día", "2027-07-01T00:30", "2027-06-30T22:30:00.000Z"],
  ])("guarda el instante real en %s y muestra la misma hora al volver", (_name, local, instant) => {
    expect(dateTimeLocalToInstant(local)).toBe(instant);
    expect(instantToDateTimeLocal(instant)).toBe(local);
  });

  it("muestra el mismo instante en la hora de cada dispositivo", () => {
    vi.stubEnv("TZ", "America/Mexico_City");
    expect(instantToDateTimeLocal("2027-07-01T16:00:00.000Z")).toBe("2027-07-01T10:00");
  });

  it("conserva los valores con zona y los guardados antes sin ella", () => {
    expect(dateTimeLocalToInstant("2027-07-01T18:00:00+02:00")).toBe("2027-07-01T18:00:00+02:00");
    expect(instantToDateTimeLocal("2027-07-01T18:00")).toBe("2027-07-01T18:00");
    expect(instantToDateTimeLocal(null)).toBe("");
    expect(dateTimeLocalToInstant("no es una fecha")).toBeNull();
  });
});
