import { beforeEach, describe, expect, it } from "vitest";
import type { Guest } from "../domain/guest";
import { guardarInvitados, obtenerInvitados } from "./invitadosService";
import { activateEventScope, clearEventScope } from "./eventScopeService";
import { loadGuestRsvpForm, submitGuestRsvp } from "../application/guestParticipationService";
import { getGuestBudgetSnapshot } from "./guestBudgetService";
import { guardarMesas, obtenerMesas } from "./mesasService";
import {
  activateGuestAccess,
  canGuestManageInvitation,
  createBaseInvitationForHolderGuest,
  evaluateGuestPublicAccess,
  evaluateGuestPublicAccessByToken,
  getInvitationRecordByHolder,
  processInvitationRsvp,
  reopenInvitation,
  safeRemoveGuestFromInvitation,
  updateCompanionPersonalData,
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

  it("rechazar tras confirmar guarda rechazada en ambos registros", async () => {
    const holder = await seedHolder();
    const base = { holderToken: holder.token, holderName: holder.nombre, children: [] };

    await processInvitationRsvp({ ...base, attending: "si", adults: [adult("Ana García")] });
    await processInvitationRsvp({ ...base, attending: "no", adults: [] });

    expect(getInvitationRecordByHolder(holder.token)).toMatchObject({ status: "rechazada", responseCount: 2 });
    expect(await obtenerRSVP(holder.token)).toMatchObject({ attending: "no", invitationStatus: "rechazada" });
    expect(await reopenInvitation(holder.token)).toBe(true);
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

function openWedding(slug: string, eventId: string) {
  window.history.pushState({}, "", `/w/${slug}`);
  activateEventScope({ eventId, slug, coupleLabel: `Boda ${slug}`, admin: false, token: null });
}

function backToDemo() {
  clearEventScope();
  window.history.pushState({}, "", "/w/demo");
}

describe("respuestas repetidas", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("reconfirmar con los mismos acompañantes no los duplica y marca la invitación como modificada", async () => {
    const holder = await seedHolder();
    const input = {
      holderToken: holder.token,
      holderName: holder.nombre,
      attending: "si" as const,
      adults: [adult("Ana García"), adult("Pedro López")],
      children: [],
    };

    const first = await processInvitationRsvp(input);
    const second = await processInvitationRsvp(input);

    expect(second.activeGuestTokens).toEqual(first.activeGuestTokens);
    expect(await obtenerInvitados()).toHaveLength(2);
    expect(getInvitationRecordByHolder(holder.token)).toMatchObject({ status: "modificada", responseCount: 2 });
  });

  it("corrige el nombre de adultos y niños desde el formulario conservando identidad y mesa", async () => {
    const holder = await seedHolder();
    const base = { holderToken: holder.token, holderName: holder.nombre, attending: "si" as const };
    const first = await processInvitationRsvp({ ...base, adults: [adult("Ana García"), adult("Luis Perez")], children: [adult("Belen")] });
    const [, companionToken, childToken] = first.activeGuestTokens;
    await guardarInvitados((await obtenerInvitados()).map((g) => g.token === companionToken ? { ...g, mesa: "1", assignmentState: "asignada", accessState: "activado" } : g));
    await guardarMesas([{ id: "1", nombre: "Mesa 1", tipoMesa: "redonda", capacidad: 8, orden: 0, templateCategory: "personalizado", collapsed: false, invitadosTokens: [companionToken!], captainToken: companionToken! }]);
    const form = (await loadGuestRsvpForm(holder.token))!;
    expect(form.adults[1]?.guestToken).toBe(companionToken);
    expect(form.children[0]?.guestToken).toBe(childToken);
    form.adults[1]!.fullName = "Luis Pérez";
    form.children[0]!.fullName = "Belén";
    const result = await processInvitationRsvp({ ...base, adults: form.adults, children: form.children });
    expect(result.activeGuestTokens).toEqual(first.activeGuestTokens);
    expect(await obtenerInvitados()).toHaveLength(3);
    expect((await obtenerInvitados()).find((g) => g.token === companionToken)).toMatchObject({ nombre: "Luis Pérez", mesa: "1", accessState: "activado" });
    expect((await obtenerMesas())[0]).toMatchObject({ invitadosTokens: [companionToken], captainToken: companionToken });
    expect((await obtenerRSVP(holder.token))?.detalles[2]).toMatchObject({ nombre: "Belén", guestToken: childToken });
  });

  it("si el acompañante corrige su propio nombre, el titular lo ve sin crear otra ficha", async () => {
    const holder = await seedHolder();
    const base = { holderToken: holder.token, holderName: holder.nombre, attending: "si" as const, children: [] };
    const first = await processInvitationRsvp({ ...base, adults: [adult("Ana García"), adult("Luis Perez")] });
    const token = first.activeGuestTokens[1]!;
    await updateCompanionPersonalData({ guestToken: token, nombre: "Luis Pérez", alergias: [] });
    const form = (await loadGuestRsvpForm(holder.token))!;
    expect(form.adults[1]).toMatchObject({ fullName: "Luis Pérez", guestToken: token });
    await processInvitationRsvp({ ...base, adults: form.adults });
    expect(await obtenerInvitados()).toHaveLength(2);
    expect((await obtenerInvitados()).find((g) => g.token === token)?.nombre).toBe("Luis Pérez");
  });

  it("una sustitución explícita no recicla el enlace ni el asiento de la persona sustituida", async () => {
    const holder = await seedHolder();
    const base = { holderToken: holder.token, holderName: holder.nombre, attending: "si" as const, children: [] };
    const first = await processInvitationRsvp({ ...base, adults: [adult("Ana García"), adult("Luis Perez")] });
    const result = await processInvitationRsvp({ ...base, adults: [adult("Ana García"), { ...adult("Luis Perez"), newPerson: true }] });
    expect(result.activeGuestTokens[1]).not.toBe(first.activeGuestTokens[1]);
    expect(result.cancelledGuestTokens).toContain(first.activeGuestTokens[1]);
  });

  it("rechaza tokens ajenos o repetidos sin modificar la invitación", async () => {
    const holder = await seedHolder();
    const base = { holderToken: holder.token, holderName: holder.nombre, attending: "si" as const, children: [] };
    const first = await processInvitationRsvp({ ...base, adults: [adult("Ana García"), adult("Luis Perez")] });
    const token = first.activeGuestTokens[1]!;
    const before = await obtenerInvitados();
    await expect(processInvitationRsvp({ ...base, adults: [adult("Ana García"), { ...adult("Otro"), guestToken: "ajeno" }] })).rejects.toThrow();
    await expect(processInvitationRsvp({ ...base, adults: [adult("Ana García"), { ...adult("Luis Pérez"), guestToken: token }, { ...adult("Otro"), guestToken: token }] })).rejects.toThrow();
    expect(await obtenerInvitados()).toEqual(before);
  });

  it("quitar un acompañante al reconfirmar lo cancela y le bloquea el acceso", async () => {
    const holder = await seedHolder();
    const base = { holderToken: holder.token, holderName: holder.nombre, attending: "si" as const, children: [] };

    await processInvitationRsvp({ ...base, adults: [adult("Ana García"), adult("Pedro López")] });
    const pedro = (await obtenerInvitados()).find((guest) => guest.nombre === "Pedro López");
    const result = await processInvitationRsvp({ ...base, adults: [adult("Ana García")] });

    expect(result.cancelledGuestTokens).toEqual([pedro?.token]);
    const updatedPedro = (await obtenerInvitados()).find((guest) => guest.token === pedro?.token);
    expect(updatedPedro).toMatchObject({ estado: "rechazado", accessState: "bloqueado" });
    expect(evaluateGuestPublicAccessByToken(pedro?.token ?? "").allowed).toBe(false);
  });

  it("un sí sin personas conserva la invitación incluso con una nota", async () => {
    const holder = await seedHolder();
    const before = await obtenerInvitados();
    await expect(processInvitationRsvp({
      holderToken: holder.token, holderName: holder.nombre, attending: "si",
      adults: [], children: [], note: "Pendiente",
    })).rejects.toThrow(/al menos una persona/);
    expect(await obtenerInvitados()).toEqual(before);
  });

  it("volver a confirmar tras rechazar recupera el acceso del titular", async () => {
    const holder = await seedHolder();
    const base = { holderToken: holder.token, holderName: holder.nombre, children: [] };

    await processInvitationRsvp({ ...base, attending: "no", adults: [] });
    await processInvitationRsvp({ ...base, attending: "si", adults: [adult("Ana García")] });

    expect(getInvitationRecordByHolder(holder.token)?.status).toBe("modificada");
    expect(evaluateGuestPublicAccessByToken(holder.token)).toMatchObject({ allowed: true });
    expect(await obtenerRSVP(holder.token)).toMatchObject({ attending: "si", adultos: 1 });
  });
});

describe("permisos inválidos", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("un acompañante no puede gestionar la invitación y un token desconocido tampoco", async () => {
    const holder = await seedHolder();
    await processInvitationRsvp({
      holderToken: holder.token,
      holderName: holder.nombre,
      attending: "si",
      adults: [adult("Ana García"), adult("Pedro López")],
      children: [],
    });
    const pedro = (await obtenerInvitados()).find((guest) => guest.nombre === "Pedro López");

    expect(canGuestManageInvitation(holder.token)).toBe(true);
    expect(canGuestManageInvitation(pedro?.token ?? "")).toBe(false);
    expect(canGuestManageInvitation("token-inventado")).toBe(false);
  });

  it("un acompañante no puede responder la invitación como si fuera el titular", async () => {
    const holder = await seedHolder();
    await processInvitationRsvp({
      holderToken: holder.token,
      holderName: holder.nombre,
      attending: "si",
      adults: [adult("Ana García"), adult("Pedro López")],
      children: [],
    });
    const pedro = (await obtenerInvitados()).find((guest) => guest.nombre === "Pedro López");

    await expect(
      processInvitationRsvp({
        holderToken: pedro?.token ?? "",
        holderName: "Pedro López",
        attending: "si",
        adults: [adult("Pedro López"), adult("Invitado no autorizado")],
        children: [],
      })
    ).rejects.toThrow();
    expect(await obtenerInvitados()).toHaveLength(2);
  });

  it("un acompañante sin permiso de acceso no entra aunque la invitación esté confirmada", () => {
    const companion = buildHolder({ token: "comp-1", invitationRole: "acompanante", accessState: "no_permitido" });
    expect(evaluateGuestPublicAccess(companion)).toMatchObject({ allowed: false, blockedReason: "no_access" });
  });

  it("un titular con invitación rechazada no entra aunque su ficha siga pendiente", async () => {
    const holder = await seedHolder();
    await processInvitationRsvp({
      holderToken: holder.token,
      holderName: holder.nombre,
      attending: "no",
      adults: [],
      children: [],
    });

    // La ficha queda rechazada; aun forzándola a "pendiente", el registro de la invitación manda.
    expect(evaluateGuestPublicAccess({ ...holder, estado: "pendiente", accessState: "activado" })).toMatchObject({
      allowed: false,
      blockedReason: "invitation_rejected",
    });
  });

  it("activar el acceso no desbloquea a un invitado bloqueado ni a un niño", async () => {
    await guardarInvitados([
      buildHolder({ token: "bloq", accessState: "bloqueado" }),
      buildHolder({ id: "2", token: "nino", tipo: "Niño", accessState: "no_permitido" }),
    ]);

    await activateGuestAccess("bloq");
    await activateGuestAccess("nino");
    await activateGuestAccess("no-existe");

    const guests = await obtenerInvitados();
    expect(guests.find((guest) => guest.token === "bloq")?.accessState).toBe("bloqueado");
    expect(guests.find((guest) => guest.token === "nino")?.accessState).toBe("no_permitido");
    expect(guests).toHaveLength(2);
  });
});

describe("cambio de boda", () => {
  beforeEach(() => {
    localStorage.clear();
    backToDemo();
  });

  it("un invitado de una boda no existe en otra", async () => {
    const holder = await seedHolder();

    openWedding("ana-y-luis", "evt-ana-luis");
    expect(evaluateGuestPublicAccessByToken(holder.token)).toMatchObject({
      allowed: false,
      blockedReason: "guest_not_found",
    });
    expect(canGuestManageInvitation(holder.token)).toBe(false);
    await expect(
      processInvitationRsvp({
        holderToken: holder.token,
        holderName: holder.nombre,
        attending: "si",
        adults: [adult("Ana García")],
        children: [],
      })
    ).rejects.toThrow("No existe el titular");

    backToDemo();
    expect(getInvitationRecordByHolder(holder.token)?.status).toBe("pendiente");
  });

  it("responder en una boda no toca los datos de la otra", async () => {
    openWedding("ana-y-luis", "evt-ana-luis");
    const holder = await seedHolder();
    await processInvitationRsvp({
      holderToken: holder.token,
      holderName: holder.nombre,
      attending: "si",
      adults: [adult("Ana García")],
      children: [],
    });

    backToDemo();
    expect(await obtenerInvitados()).toEqual([]);
    expect(getInvitationRecordByHolder(holder.token)).toBeNull();
    expect(Object.keys(localStorage).some((key) => key.endsWith("::evt-demo") && key.includes("invit"))).toBe(false);
  });

  it("si la URL cambia a otra boda, no lee ni escribe con la boda anterior", async () => {
    openWedding("ana-y-luis", "evt-ana-luis");
    window.history.pushState({}, "", "/w/otra-boda");

    expect(() => evaluateGuestPublicAccessByToken("holder-1")).toThrow("La boda no está cargada o ha cambiado");
    await expect(guardarInvitados([buildHolder()])).rejects.toThrow();
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
