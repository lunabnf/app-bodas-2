import { beforeEach, describe, expect, it } from "vitest";
import type { GuestRsvp } from "../domain/rsvp";
import { borrarRSVP, guardarRSVP, obtenerRSVP, obtenerTodosLosRSVP } from "./rsvpService";

function buildRsvp(overrides: Partial<GuestRsvp> = {}): GuestRsvp {
  return {
    guestToken: "tok-1",
    guestName: "Ana",
    attending: "si",
    adultos: 2,
    ninos: 0,
    detalles: [],
    timestamp: 1_700_000_000_000,
    ...overrides,
  };
}

describe("rsvpService (modo local)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("guarda y recupera una respuesta por token", async () => {
    await guardarRSVP(buildRsvp());
    expect(await obtenerRSVP("tok-1")).toMatchObject({ guestName: "Ana", attending: "si", adultos: 2 });
    expect(await obtenerRSVP("otro")).toBeNull();
  });

  it("actualiza en lugar de duplicar si el invitado responde otra vez", async () => {
    await guardarRSVP(buildRsvp());
    await guardarRSVP(buildRsvp({ attending: "no", adultos: 0 }));

    const all = await obtenerTodosLosRSVP();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ attending: "no", adultos: 0 });
  });

  it("borra solo la respuesta indicada", async () => {
    await guardarRSVP(buildRsvp());
    await guardarRSVP(buildRsvp({ guestToken: "tok-2", guestName: "Luis" }));
    await borrarRSVP("tok-1");

    const all = await obtenerTodosLosRSVP();
    expect(all.map((item) => item.guestToken)).toEqual(["tok-2"]);
  });

  it("migra las claves antiguas wedding.rsvp.<token> a la colección", async () => {
    localStorage.setItem(
      "wedding.rsvp.legacy",
      JSON.stringify({ guestName: "Marta", attending: "si", adultos: 1, ninos: 1, detalles: [], timestamp: 1 })
    );

    expect(await obtenerRSVP("legacy")).toMatchObject({ guestName: "Marta", ninos: 1 });
    expect(localStorage.getItem("wedding.rsvp.legacy")).toBeNull();
  });

  it("descarta datos corruptos sin romper", async () => {
    localStorage.setItem("wedding.rsvps::evt-demo", "{no es json");
    expect(await obtenerTodosLosRSVP()).toEqual([]);
  });
});
