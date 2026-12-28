import type {
  CarpoolOffer,
  GuestTransportRequest,
  GuestTransportStatus,
  TransportDashboardStats,
  TransportNotice,
  TransportTrip,
} from "./types";
import type { TripDirection } from "../../domain/transport";
import { groupTransportDemand } from "../../domain/transportRequests";

export const tripDirectionLabels: Record<TripDirection, string> = {
  ida: "Ida",
  vuelta: "Vuelta",
  ambas: "Ida y vuelta",
};

export function getTripRemainingSeats(trip: TransportTrip) {
  if (trip.estado === "completo") return 0;
  return Math.max(0, trip.plazasDisponibles - trip.plazasOcupadas);
}

/** Prepara el trayecto para guardar sin perder los campos que el editor no muestra. */
export function buildTripFromDraft(draft: TransportTrip, original?: TransportTrip): TransportTrip {
  const titulo = draft.titulo.trim() || draft.nombre.trim() || "Trayecto";
  return {
    ...draft,
    titulo,
    nombre: original && original.nombre !== original.titulo ? original.nombre : titulo,
    hora: draft.horaSalida,
    capacidad: draft.plazasDisponibles,
    notas: original && original.notas !== original.observaciones ? original.notas : draft.observaciones,
  };
}

export function deriveTransportDashboardStats(
  trips: TransportTrip[],
  requests: GuestTransportRequest[]
): TransportDashboardStats {
  const demand = groupTransportDemand(requests);
  const needTransport = demand.filter((guest) => guest.needs.length > 0);
  const resolved = needTransport.filter((guest) => guest.state === "resuelto");

  return {
    guestsNeedTransport: needTransport.length,
    guestsResolved: resolved.length,
    guestsUnresolved: needTransport.length - resolved.length,
    carpoolDrivers: deriveCarpoolOffers(requests).length,
    activeTrips: trips.filter((trip) => trip.estado === "activo").length,
    totalSeats: trips.reduce((sum, trip) => sum + trip.plazasDisponibles, 0),
    occupiedSeats: trips.reduce((sum, trip) => sum + trip.plazasOcupadas, 0),
  };
}

export function deriveCarpoolOffers(requests: GuestTransportRequest[]): CarpoolOffer[] {
  return groupTransportDemand(requests)
    .map((guest) => guest.base)
    .filter((request) => request.hasCarOffer && request.offeredSeats > 0)
    .map((request) => ({
      id: `carpool-${request.id}`,
      driverName: request.guestName,
      origin: request.origin,
      direction: request.direction,
      offeredSeats: request.offeredSeats,
      occupiedSeats: 0,
      freeSeats: request.offeredSeats,
      ...(request.approximateSchedule ? { approximateSchedule: request.approximateSchedule } : {}),
      ...(request.comments ? { comments: request.comments } : {}),
      guestToken: request.guestToken,
    }));
}

export function deriveTransportIncidents(trips: TransportTrip[], requests: GuestTransportRequest[]) {
  const issues: string[] = [];
  const demand = groupTransportDemand(requests).filter((guest) => guest.needs.length > 0);

  const unresolvedGuests = demand.filter((guest) => guest.state !== "resuelto");
  if (unresolvedGuests.length > 0) {
    issues.push(`${unresolvedGuests.length} invitado(s) necesitan transporte y siguen sin resolver.`);
  }

  const fullTrips = trips.filter((trip) => getTripRemainingSeats(trip) === 0);
  if (fullTrips.length > 0) {
    issues.push(`${fullTrips.length} trayecto(s) están completos o sin plazas libres.`);
  }

  const overbookedTrips = trips.filter((trip) => trip.plazasOcupadas > trip.plazasDisponibles);
  if (overbookedTrips.length > 0) {
    issues.push(`${overbookedTrips.length} trayecto(s) tienen más plazas solicitadas que disponibles.`);
  }

  const specialNeeds = demand.filter((guest) =>
    guest.needs.some((request) => request.status !== "resuelto") &&
    [guest.base, ...guest.needs].some((request) => request.reducedMobility || request.childSeat)
  );
  if (specialNeeds.length > 0) {
    issues.push(`${specialNeeds.length} solicitud(es) con movilidad reducida o silla infantil siguen pendientes.`);
  }

  return issues;
}

export function getGuestTransportStatus(
  request: GuestTransportRequest | null,
  reservations: GuestTransportRequest[] = []
): GuestTransportStatus {
  if (!request) return "no_respondido";
  if (request.hasCarOffer && request.offeredSeats > 0) return "ofrezco_plazas";
  const needs = reservations.length > 0 ? reservations : request.needsTransport ? [request] : [];
  if (needs.length === 0) return "no_necesito";
  if (needs.every((item) => item.status === "asignado" || item.status === "resuelto")) return "tengo_plaza_asignada";
  return "he_solicitado";
}

export function sortTripsForGuests(trips: TransportTrip[]) {
  return [...trips].sort((a, b) => {
    const dateCompare = a.fecha.localeCompare(b.fecha);
    if (dateCompare !== 0) return dateCompare;
    return a.horaSalida.localeCompare(b.horaSalida);
  });
}

export function sortNotices(notices: TransportNotice[]) {
  return [...notices].sort((a, b) => b.fechaHora.localeCompare(a.fechaHora));
}
