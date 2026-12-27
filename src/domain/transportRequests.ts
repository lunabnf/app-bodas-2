import type { GuestTransportRequest, TransportTrip } from "./transport";

/**
 * Cada invitado puede tener un perfil (su situación general, sin trayecto) y una
 * reserva por cada trayecto solicitado. Todos comparten la misma colección.
 */
export function transportProfileId(guestToken: string) {
  return `transport-profile-${guestToken}`;
}

export function transportReservationId(guestToken: string, tripId: string) {
  return `${guestToken}-${tripId}`;
}

export function isTransportProfile(request: GuestTransportRequest) {
  return request.id === transportProfileId(request.guestToken) || !request.transportId;
}

/** El trayecto asignado por los novios prevalece sobre el solicitado. */
export function getRequestTripId(request: GuestTransportRequest) {
  return request.assignedTripId || request.transportId;
}

/** Una solicitud retiene plazas desde que se envía hasta que se cancela o queda sin solución. */
export function countOccupiedSeats(tripId: string, requests: GuestTransportRequest[]) {
  return requests
    .filter(
      (request) =>
        request.needsTransport &&
        request.status !== "sin_solucion" &&
        getRequestTripId(request) === tripId
    )
    .reduce((sum, request) => sum + request.seats, 0);
}

export function withOccupiedSeats(
  trips: TransportTrip[],
  requests: GuestTransportRequest[]
): TransportTrip[] {
  return trips.map((trip) => ({ ...trip, plazasOcupadas: countOccupiedSeats(trip.id, requests) }));
}

export interface GuestTransportDemand {
  guestToken: string;
  /** Perfil del invitado o, en datos antiguos que no lo tienen, su última solicitud. */
  base: GuestTransportRequest;
  reservations: GuestTransportRequest[];
  /** Solicitudes que hay que atender: las reservas y, si no hay ninguna, el perfil. */
  needs: GuestTransportRequest[];
  /** Plazas solicitadas. Reservar ida y vuelta cuenta una plaza en cada trayecto. */
  seats: number;
  state: "no_necesita" | "pendiente" | "sin_solucion" | "resuelto";
}

/** Agrupa por invitado para que un perfil y sus reservas no se cuenten como personas distintas. */
export function groupTransportDemand(requests: GuestTransportRequest[]): GuestTransportDemand[] {
  const byGuest = new Map<string, GuestTransportRequest[]>();
  for (const request of requests) {
    byGuest.set(request.guestToken, [...(byGuest.get(request.guestToken) ?? []), request]);
  }

  return [...byGuest].flatMap(([guestToken, own]) => {
    const base = own.find(isTransportProfile) ?? [...own].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!base) return [];
    const reservations = own.filter((request) => !isTransportProfile(request));
    const activeReservations = reservations.filter((request) => request.needsTransport);
    const needs =
      activeReservations.length > 0 ? activeReservations : base.needsTransport ? [base] : [];

    let state: GuestTransportDemand["state"] = "resuelto";
    if (needs.length === 0) state = "no_necesita";
    else if (needs.some((item) => item.status === "pendiente" || item.status === "solicitado")) state = "pendiente";
    else if (needs.some((item) => item.status === "sin_solucion")) state = "sin_solucion";

    return [{
      guestToken,
      base,
      reservations,
      needs,
      seats: needs.reduce((sum, item) => sum + item.seats, 0),
      state,
    }];
  });
}

export function countRequestedTransportSeats(requests: GuestTransportRequest[]) {
  return groupTransportDemand(requests).reduce((sum, guest) => sum + guest.seats, 0);
}
