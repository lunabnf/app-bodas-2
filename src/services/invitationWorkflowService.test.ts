import { beforeEach, describe, expect, it } from "vitest";
import type { Guest } from "../domain/guest";
import { guardarInvitados, obtenerInvitados } from "./invitadosService";
import { submitGuestRsvp } from "../application/guestParticipationService";
import { getGuestBudgetSnapshot } from "./guestBudgetService";
import { guardarMesas, obtenerMesas } from "./mesasService";
import {
  createBaseInvitationForHolderGuest,
  evaluateGuestPublicAccess,
  evaluateGuestPublicAccessByToken,
  getInvitationRecordByHolder,
  processInvitationRsvp,
  reopenInvitation,
  safeRemoveGuestFromInvitation,
} from "./invitationWorkflowService";
import { obtenerRSVP } from "./rsvpService";

function buildHolder(overrides: Partial<Guest> = {}): Guest {
  return {
    id: "1",
    token: "holder-1",
    nombre: "Ana García",
    tipo: "Adulto",
    grupo: "Amigos",
    grupoTipo: "amigos_comunes",
    estado: "pendiente",
    esAdulto: true,
    invitationToken: "holder-1",
    invitationRole: "titular",
    accessState: "permitido",
    ...overrides,
  };
}

const adult = (fullName: string) => ({ fullName, hasAllergy: false, allergies: [] });

async function seedHolder(overrides: Partial<Guest> = {}) {
  const holder = buildHolder(overrides);
  await guardarInvitados([holder]);
  await createBaseInvitationForHolderGuest(holder);
  return holder;
}

describe("evaluateGuestPublicAccess", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("exige RSVP al titular que aún no ha respondido", async () => {
    const holder = await seedHolder();
    expect(evaluateGuestPublicAccess(holder)).toMatchObject({ allowed: false, requiresRsvp: true, isHolder: true });
  });

  it("nunca da acceso a niños", () => {
    expect(evaluateGuestPublicAccess(buildHolder({ tipo: "Niño" }))).toMatchObject({
      allowed: false,
      blockedReason: "children_no_access",
    });
  });

  it("bloquea a invitados bloqueados o rechazados", () => {
    expect(evaluateGuestPublicAccess(buildHolder({ accessState: "bloqueado" })).blockedReason).toBe("access_blocked");
    expect(evaluateGuestPublicAccess(buildHolder({ estado: "rechazado" })).blockedReason).toBe("access_blocked");
  });

  it("responde guest_not_found para tokens desconocidos", () => {
    expect(evaluateGuestPublicAccessByToken("no-existe")).toMatchObject({
      allowed: false,
      blockedReason: "guest_not_found",
    });
  });
});

describe("processInvitationRsvp", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("confirma la invitación, crea acompañantes y da acceso al titular", async () => {
    const holder = await seedHolder();

    const result = await processInvitationRsvp({
      holderToken: holder.token,
      holderName: holder.nombre,
      attending: "si",
      adults: [adult("Ana García"), adult("Pedro López")],
      children: [{ ...adult("Lucía"), age: 6 }],
    });

    expect(result.status).toBe("confirmed");
    expect(result.activeGuestTokens).toHaveLength(3);
    expect(getInvitationRecordByHolder(holder.token)?.status).toBe("confirmada");

    const guests = await obtenerInvitados();
    expect(guests).toHaveLength(3);
    expect(guests.find((guest) => guest.nombre === "Pedro López")).toMatchObject({
      invitationRole: "acompanante",
      estado: "confirmado",
    });
    expect(guests.find((guest) => guest.nombre === "Lucía")?.tipo).toBe("Niño");

    expect(evaluateGuestPublicAccessByToken(holder.token)).toMatchObject({ allowed: true, requiresRsvp: false });
    expect(await obtenerRSVP(holder.token)).toMatchObject({ attending: "si", adultos: 2, ninos: 1 });
  });

  it("al rechazar, marca la invitación como rechazada y bloquea el acceso", async () => {
    const holder = await seedHolder();

    const result = await processInvitationRsvp({
      holderToken: holder.token,
      holderName: holder.nombre,
      attending: "no",
      adults: [],
      children: [],
      note: "Estamos de viaje",
    });

    expect(result.status).toBe("rejected");
    expect(getInvitationRecordByHolder(holder.token)).toMatchObject({
      status: "rechazada",
      rejectionReason: "Estamos de viaje",
    });
    expect(evaluateGuestPublicAccessByToken(holder.token).allowed).toBe(false);
    expect(await obtenerRSVP(holder.token)).toMatchObject({ attending: "no", nota: "Estamos de viaje" });
  });

  it("si cambian de opinión tras rechazar, la invitación queda como modificada", async () => {
    const holder = await seedHolder();
    const base = { holderToken: holder.token, holderName: holder.nombre, children: [] };

    await processInvitationRsvp({ ...base, attending: "si", adults: [adult("Ana García")] });
    await processInvitationRsvp({ ...base, attending: "no", adults: [] });

    expect(getInvitationRecordByHolder(holder.token)?.status).toBe("modificada");
  });

  it("no crea titulares inexistentes fuera del modo demo", async () => {
    await expect(
      processInvitationRsvp({
        holderToken: "desconocido",
        holderName: "Nadie",
        attending: "si",
        adults: [adult("Nadie")],
        children: [],
      })
    ).rejects.toThrow("No existe el titular");
  });
});

describe("cambios en una invitación ya creada", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const respond = (attending: "si" | "no", adults: string[] = [], children: string[] = []) =>
    processInvitationRsvp({
      holderToken: "holder-1",
      holderName: "Ana García",
      attending,
      adults: adults.map(adult),
      children: children.map((name) => ({ ...adult(name), age: 5 })),
    });
  const guestNamed = async (name: string) => (await obtenerInvitados()).find((guest) => guest.nombre === name);

  it("un sí sin personas no se guarda como rechazo, aunque lleve nota", async () => {
    const holder = await seedHolder();
    const session = { token: holder.token, nombre: holder.nombre, tipo: holder.tipo, grupoTipo: holder.grupoTipo };

    await expect(
      submitGuestRsvp({
        invitado: session,
        attending: "si",
        numAdults: 0,
        numChildren: 0,
        adults: [],
        children: [],
        nota: "¡Allí estaremos!",
      })
    ).rejects.toThrow("al menos una persona");
    await expect(respond("si")).rejects.toThrow("al menos una persona");

    expect(await guestNamed("Ana García")).toMatchObject({ estado: "pendiente", accessState: "permitido" });
    expect(getInvitationRecordByHolder(holder.token)?.status).toBe("pendiente");
    expect(await obtenerRSVP(holder.token)).toBeNull();
  });

  it("si solo asiste un niño, el titular conserva su ficha y el acceso sin contar como asistente", async () => {
    await seedHolder();
    await respond("si", [], ["Lucía"]);

    expect(await guestNamed("Ana García")).toMatchObject({
      token: "holder-1",
      tipo: "Adulto",
      invitationRole: "titular",
      personaEstado: "cancelada",
    });
    expect(await guestNamed("Lucía")).toMatchObject({ tipo: "Niño", invitationRole: "acompanante" });
    expect(evaluateGuestPublicAccessByToken("holder-1").allowed).toBe(true);
    expect(getGuestBudgetSnapshot()).toMatchObject({ adultosConfirmados: 0, ninosConfirmados: 1 });

    await respond("si", ["Ana García"], ["Lucía"]);
    expect(await obtenerInvitados()).toHaveLength(2);
    expect(await guestNamed("Ana García")).toMatchObject({ token: "holder-1", personaEstado: "confirmada" });
  });

  it("al eliminar un acompañante, sale de la invitación, del RSVP y de su mesa", async () => {
    await seedHolder();
    await respond("si", ["Ana García", "Pedro López"]);
    const companion = (await guestNamed("Pedro López"))!;
    await guardarMesas([
      {
        id: "1",
        nombre: "Mesa 1",
        tipoMesa: "redonda",
        capacidad: 8,
        orden: 0,
        templateCategory: "personalizado",
        collapsed: false,
        invitadosTokens: ["holder-1", companion.token],
        captainToken: companion.token,
      },
    ]);

    await safeRemoveGuestFromInvitation(companion.token);

    expect(getInvitationRecordByHolder("holder-1")?.linkedGuestTokens).toEqual(["holder-1"]);
    const rsvp = await obtenerRSVP("holder-1");
    expect(rsvp).toMatchObject({ attending: "si", adultos: 1, ninos: 0 });
    expect(rsvp?.detalles.map((detail) => detail.nombre)).toEqual(["Ana García"]);
    expect((await obtenerMesas())[0]).toMatchObject({ invitadosTokens: ["holder-1"], captainToken: null });
  });

  it("reabrir una invitación rechazada permite volver a responder con los mismos enlaces", async () => {
    await seedHolder();
    await respond("si", ["Ana García", "Pedro López"]);
    const companionToken = (await guestNamed("Pedro López"))!.token;
    await respond("no");
    expect(evaluateGuestPublicAccessByToken("holder-1").allowed).toBe(false);

    expect(await reopenInvitation("holder-1")).toBe(true);
    expect(evaluateGuestPublicAccessByToken("holder-1")).toMatchObject({ allowed: false, requiresRsvp: true });
    expect(await guestNamed("Pedro López")).toMatchObject({ estado: "rechazado" });
    expect((await obtenerRSVP("holder-1"))?.attending).toBe("");

    await respond("si", ["Ana García", "Pedro López"]);
    expect(evaluateGuestPublicAccessByToken("holder-1").allowed).toBe(true);
    expect(await obtenerInvitados()).toHaveLength(2);
    expect(await guestNamed("Pedro López")).toMatchObject({ token: companionToken, estado: "confirmado" });
  });

  it("solo reabre invitaciones de titulares que estén rechazadas", async () => {
    await seedHolder();
    expect(await reopenInvitation("holder-1")).toBe(false);
    await respond("si", ["Ana García", "Pedro López"]);
    await respond("no");
    expect(await reopenInvitation((await guestNamed("Pedro López"))!.token)).toBe(false);
    expect(await reopenInvitation("desconocido")).toBe(false);
  });
});

describe("persistencia de invitados", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("conserva rol, estado de acceso y alergias al guardar y volver a leer", async () => {
    await guardarInvitados([
      buildHolder({ accessState: "bloqueado", alergias: ["gluten"], personaEstado: "confirmada" }),
      buildHolder({ id: "2", token: "comp-1", invitationRole: "acompanante", accessState: "no_permitido" }),
    ]);

    const [holder, companion] = await obtenerInvitados();
    expect(holder).toMatchObject({ accessState: "bloqueado", alergias: ["gluten"], personaEstado: "confirmada" });
    expect(companion).toMatchObject({ invitationRole: "acompanante", invitationToken: "holder-1" });
  });

  it("bloquea un permiso inválido sin perder la lista", async () => {
    localStorage.setItem(
      "wedding.invitados::evt-demo",
      JSON.stringify([{ ...buildHolder(), accessState: "inventado" }])
    );

    const [guest] = await obtenerInvitados();
    expect(guest?.token).toBe("holder-1");
    expect(guest?.accessState).toBe("bloqueado");
  });
});
