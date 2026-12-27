import { beforeEach, describe, expect, it } from "vitest";
import type { GuestRsvp } from "../domain/rsvp";
import { activateEventScope, clearEventScope } from "./eventScopeService";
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

  it("ignora las respuestas antiguas sin boda y las conserva para revisión", async () => {
    localStorage.setItem(
      "wedding.rsvp.legacy",
      JSON.stringify({ guestName: "Marta", attending: "si", adultos: 1, ninos: 1, detalles: [], timestamp: 1 })
    );

    expect(await obtenerRSVP("legacy")).toBeNull();
    expect(localStorage.getItem("wedding.rsvp.legacy")).not.toBeNull();
  });

  it("descarta datos corruptos sin romper", async () => {
    localStorage.setItem("wedding.rsvps::evt-demo", "{no es json");
    expect(await obtenerTodosLosRSVP()).toEqual([]);
  });
});

describe("rsvpService: respuestas repetidas", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("varias respuestas del mismo invitado dejan solo la última", async () => {
    for (let index = 1; index <= 5; index += 1) {
      await guardarRSVP(buildRsvp({ adultos: index, timestamp: index }));
    }

    const all = await obtenerTodosLosRSVP();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ adultos: 5, timestamp: 5 });
  });

  it("la respuesta de un invitado no pisa la de otro", async () => {
    await guardarRSVP(buildRsvp({ guestToken: "tok-1", attending: "si" }));
    await guardarRSVP(buildRsvp({ guestToken: "tok-2", attending: "no", adultos: 0 }));
    await guardarRSVP(buildRsvp({ guestToken: "tok-1", attending: "si", adultos: 3 }));

    expect(await obtenerRSVP("tok-1")).toMatchObject({ adultos: 3 });
    expect(await obtenerRSVP("tok-2")).toMatchObject({ attending: "no" });
  });

  it("borrar una respuesta inexistente no altera las demás", async () => {
    await guardarRSVP(buildRsvp());
    await borrarRSVP("no-existe");
    expect(await obtenerTodosLosRSVP()).toHaveLength(1);
  });

  it("descarta una colección con respuestas que no cumplen el esquema", async () => {
    localStorage.setItem(
      "wedding.rsvps::evt-demo",
      JSON.stringify([{ guestToken: "tok-1", attending: "quizas", adultos: -1 }])
    );
    expect(await obtenerTodosLosRSVP()).toEqual([]);
  });
});

describe("rsvpService: cambio de boda", () => {
  beforeEach(() => {
    localStorage.clear();
    clearEventScope();
    window.history.pushState({}, "", "/w/demo");
  });

  function openWedding(slug: string, eventId: string) {
    window.history.pushState({}, "", `/w/${slug}`);
    activateEventScope({ eventId, slug, coupleLabel: `Boda ${slug}`, admin: false, token: null });
  }

  it("las respuestas de cada boda se guardan por separado", async () => {
    await guardarRSVP(buildRsvp({ guestName: "Ana (demo)" }));

    openWedding("ana-y-luis", "evt-ana-luis");
    expect(await obtenerRSVP("tok-1")).toBeNull();
    await guardarRSVP(buildRsvp({ guestName: "Ana (real)", attending: "no", adultos: 0 }));

    clearEventScope();
    window.history.pushState({}, "", "/w/demo");
    expect(await obtenerRSVP("tok-1")).toMatchObject({ guestName: "Ana (demo)", attending: "si" });
    expect(JSON.parse(localStorage.getItem("wedding.rsvps::evt-ana-luis") ?? "[]")).toHaveLength(1);
  });

  it("borrar en una boda no borra en la otra", async () => {
    await guardarRSVP(buildRsvp());
    openWedding("ana-y-luis", "evt-ana-luis");
    await guardarRSVP(buildRsvp());
    await borrarRSVP("tok-1");

    clearEventScope();
    window.history.pushState({}, "", "/w/demo");
    expect(await obtenerRSVP("tok-1")).not.toBeNull();
  });

  it("una boda real sin cargar no permite leer ni guardar respuestas", async () => {
    window.history.pushState({}, "", "/w/boda-desconocida");

    await expect(guardarRSVP(buildRsvp())).rejects.toThrow("La boda no está cargada");
    await expect(obtenerRSVP("tok-1")).rejects.toThrow();
    expect(localStorage.length).toBe(0);
  });

  it("fuera de una ruta de boda tampoco se guarda nada", async () => {
    window.history.pushState({}, "", "/backoffice");
    await expect(guardarRSVP(buildRsvp())).rejects.toThrow();
    expect(localStorage.length).toBe(0);
  });
});
