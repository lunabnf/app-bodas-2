import { beforeEach, describe, expect, it } from "vitest";
import type { Guest } from "../domain/guest";
import { guardarInvitados, obtenerInvitados } from "./invitadosService";
import {
  createBaseInvitationForHolderGuest,
  evaluateGuestPublicAccess,
  evaluateGuestPublicAccessByToken,
  getInvitationRecordByHolder,
  processInvitationRsvp,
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

  it("descarta valores opcionales inválidos en lugar de perder toda la lista", async () => {
    localStorage.setItem(
      "wedding.invitados::evt-demo",
      JSON.stringify([{ ...buildHolder(), accessState: "inventado" }])
    );

    const [guest] = await obtenerInvitados();
    expect(guest?.token).toBe("holder-1");
    expect(guest?.accessState).toBeUndefined();
  });
});
