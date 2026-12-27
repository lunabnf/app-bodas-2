import { beforeEach, describe, expect, it } from "vitest";
import type { TransportRequest, TransportTrip } from "../domain/transport";
import { groupTransportDemand, transportProfileId } from "../domain/transportRequests";
import {
  buildTripFromDraft,
  deriveCarpoolOffers,
  deriveTransportDashboardStats,
  deriveTransportIncidents,
  getGuestTransportStatus,
  getTripRemainingSeats,
} from "../features/transporte/utils";
import { getBudgetDynamicContext } from "./guestBudgetService";
import { scopedStorageKey } from "./eventScopeService";
import {
  borrarSolicitudTransporte,
  borrarTransporte,
  guardarSolicitudTransporte,
  guardarTransporte,
  guardarTransportes,
  obtenerSolicitudesTransporte,
  obtenerSolicitudesTransportePorInvitado,
  obtenerTransportes,
  reservarTransporte,
} from "./transporteService";

const trip = (id: string, extra: Partial<TransportTrip> = {}): TransportTrip => ({
  id, titulo: id, nombre: id, origen: "A", destino: "B", fecha: "2027-05-01", horaSalida: "17:00",
  horaLlegadaEstimada: "", hora: "17:00", tipoTransporte: "bus", plazasDisponibles: 5, plazasOcupadas: 0,
  capacidad: 5, requiereReserva: true, puntoEncuentro: "", responsable: "", contacto: "",
  observaciones: "", notas: "", estado: "activo", ...extra,
});

const profile = (token: string, extra: Partial<TransportRequest> = {}): TransportRequest => ({
  id: transportProfileId(token), guestToken: token, guestName: token, transportId: "", seats: 2,
  peopleCount: 2, needsTransport: true, direction: "ambas", origin: "Hotel", reducedMobility: true,
  childSeat: false, comments: "Junto a la puerta", status: "pendiente", hasCarOffer: false,
  offeredSeats: 0, createdAt: 1, updatedAt: 1, ...extra,
});

const occupied = async () =>
  Object.fromEntries((await obtenerTransportes()).map((item) => [item.id, item.plazasOcupadas]));

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem(scopedStorageKey("wedding.transportes.requests"), "[]");
  await guardarTransportes([trip("ida"), trip("vuelta")]);
});

describe("reservas y perfil", () => {
  it("conserva el perfil y las dos reservas al pedir ida y vuelta", async () => {
    await guardarSolicitudTransporte(profile("ana"));
    await reservarTransporte("ida", profile("ana"));
    await reservarTransporte("vuelta", profile("ana"));

    const own = await obtenerSolicitudesTransportePorInvitado("ana");
    expect(own.map((item) => item.transportId).sort()).toEqual(["", "ida", "vuelta"]);
    expect(own.find((item) => item.transportId === "")).toMatchObject({
      origin: "Hotel", direction: "ambas", reducedMobility: true, comments: "Junto a la puerta", peopleCount: 2,
    });
  });

  it("guarda el perfil aunque el invitado reserve sin haberlo guardado antes", async () => {
    await reservarTransporte("ida", profile("ana"));
    await borrarSolicitudTransporte("ana", "ida");
    const own = await obtenerSolicitudesTransportePorInvitado("ana");
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ id: transportProfileId("ana"), origin: "Hotel" });
  });

  it("cancela solo el trayecto indicado y no toca a otros invitados", async () => {
    await reservarTransporte("ida", profile("ana"));
    await reservarTransporte("vuelta", profile("ana"));
    await reservarTransporte("ida", profile("luis", { peopleCount: 1 }));
    await borrarSolicitudTransporte("ana", "ida");
    expect(await occupied()).toEqual({ ida: 1, vuelta: 2 });
  });

  it("cambiar el estado de una reserva no altera las demás", async () => {
    await reservarTransporte("ida", profile("ana"));
    await reservarTransporte("vuelta", profile("ana"));
    const ida = (await obtenerSolicitudesTransporte()).find((item) => item.transportId === "ida")!;
    await guardarSolicitudTransporte({ ...ida, status: "asignado" });
    const states = (await obtenerSolicitudesTransporte()).map((item) => [item.transportId, item.status]);
    expect(states).toEqual([["", "pendiente"], ["ida", "asignado"], ["vuelta", "solicitado"]]);
  });

  it("no duplica una reserva ni un perfil guardados con otro identificador", async () => {
    await guardarSolicitudTransporte(profile("ana", { id: "antigua", transportId: "ida" }));
    await guardarSolicitudTransporte(profile("ana", { id: "ana-ida", transportId: "ida", seats: 3 }));
    const own = await obtenerSolicitudesTransporte();
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ id: "antigua", seats: 3 });
    await expect(reservarTransporte("ida", profile("ana"))).rejects.toThrow(/Ya tienes/);
  });
});

describe("plazas ocupadas", () => {
  it("se calculan desde las solicitudes, ignorando el valor guardado", async () => {
    await guardarTransportes([trip("ida", { plazasOcupadas: 4 }), trip("vuelta")]);
    expect(await occupied()).toEqual({ ida: 0, vuelta: 0 });
    await reservarTransporte("ida", profile("ana"));
    expect(await occupied()).toEqual({ ida: 2, vuelta: 0 });
  });

  it("libera las plazas de una solicitud sin solución", async () => {
    await reservarTransporte("ida", profile("ana"));
    const ida = (await obtenerSolicitudesTransporte()).find((item) => item.transportId === "ida")!;
    await guardarSolicitudTransporte({ ...ida, status: "sin_solucion" });
    expect((await occupied())["ida"]).toBe(0);
  });

  it("rechaza grupos que no caben y trayectos no activos sin guardar nada", async () => {
    await reservarTransporte("ida", profile("ana", { peopleCount: 4 }));
    await expect(reservarTransporte("ida", profile("luis"))).rejects.toThrow(/Solo quedan 1/);
    await guardarTransporte(trip("vuelta", { estado: "cancelado" }));
    await expect(reservarTransporte("vuelta", profile("luis"))).rejects.toThrow(/no admite/);
    expect(await obtenerSolicitudesTransportePorInvitado("luis")).toEqual([]);
  });

  it("un trayecto marcado como completo no ofrece plazas", () => {
    expect(getTripRemainingSeats(trip("x", { estado: "completo" }))).toBe(0);
    expect(getTripRemainingSeats(trip("x", { plazasOcupadas: 9 }))).toBe(0);
  });
});

describe("edición y eliminación de trayectos", () => {
  it("edita sin duplicar, conserva las reservas y los campos que el editor no muestra", async () => {
    await guardarTransporte(trip("ida", { nombre: "Interno", observaciones: "Pública", notas: "Privada" }));
    await reservarTransporte("ida", profile("ana"));
    const original = (await obtenerTransportes())[0]!;
    await guardarTransporte(buildTripFromDraft(
      { ...original, titulo: "Bus 1", horaSalida: "18:30", plazasDisponibles: 8, observaciones: "Nueva" }, original
    ));
    const trips = await obtenerTransportes();
    expect(trips.map((item) => item.id)).toEqual(["ida", "vuelta"]);
    expect(trips[0]).toMatchObject({
      titulo: "Bus 1", nombre: "Interno", hora: "18:30", capacidad: 8, plazasOcupadas: 2,
      observaciones: "Nueva", notas: "Privada",
    });
  });

  it("elimina el trayecto y sus reservas, y conserva perfiles y otros trayectos", async () => {
    await reservarTransporte("ida", profile("ana"));
    await reservarTransporte("vuelta", profile("ana"));
    // Registro antiguo: la reserva es lo único que hay del invitado.
    await guardarSolicitudTransporte(profile("eva", { id: "antigua", transportId: "ida", status: "asignado" }));
    await borrarTransporte("ida");
    expect(await occupied()).toEqual({ vuelta: 2 });
    const rows = await obtenerSolicitudesTransporte();
    expect(rows.map((item) => [item.id, item.transportId])).toEqual([
      [transportProfileId("ana"), ""], ["ana-vuelta", "vuelta"], [transportProfileId("eva"), ""],
    ]);
    expect(rows[2]).toMatchObject({ status: "pendiente", origin: "Hotel" });
  });

  it("borrar el último trayecto no restaura los de la demo", async () => {
    await borrarTransporte("ida");
    await borrarTransporte("vuelta");
    expect(await obtenerTransportes()).toEqual([]);
  });
});

describe("totales con perfil y varias reservas", () => {
  it("cuenta invitados una vez y plazas por trayecto", async () => {
    await reservarTransporte("ida", profile("ana", { hasCarOffer: true, offeredSeats: 3 }));
    await reservarTransporte("vuelta", profile("ana", { hasCarOffer: true, offeredSeats: 3 }));
    const requests = await obtenerSolicitudesTransporte();
    const trips = await obtenerTransportes();

    expect(deriveTransportDashboardStats(trips, requests)).toMatchObject({
      guestsNeedTransport: 1, guestsUnresolved: 1, carpoolDrivers: 1, totalSeats: 10, occupiedSeats: 4,
    });
    expect(deriveCarpoolOffers(requests)).toHaveLength(1);
    expect(deriveTransportIncidents(trips, requests)[0]).toMatch(/^1 invitado/);
    expect((await getBudgetDynamicContext()).requestedTransportSeats).toBe(4);
  });

  it("un invitado queda resuelto cuando lo están todas sus reservas", () => {
    const reservations = [
      profile("ana", { id: "1", transportId: "ida", status: "asignado" }),
      profile("ana", { id: "2", transportId: "vuelta", status: "solicitado" }),
    ];
    const rows = [profile("ana"), ...reservations];
    expect(groupTransportDemand(rows)[0]?.state).toBe("pendiente");
    expect(getGuestTransportStatus(rows[0]!, reservations)).toBe("he_solicitado");
    reservations[1]!.status = "resuelto";
    expect(groupTransportDemand(rows)[0]?.state).toBe("resuelto");
    expect(getGuestTransportStatus(rows[0]!, reservations)).toBe("tengo_plaza_asignada");
  });
});
