import { z } from "zod";
import type { TransportNotice, TransportOption, TransportRequest, TransportTrip, TransportType } from "../domain/transport";
import {
  isTransportProfile,
  transportProfileId,
  transportReservationId,
  withOccupiedSeats,
} from "../domain/transportRequests";
import { cacheStorage, readStorageWithSchema, writeStorage } from "../lib/storage";
import { scopedStorageKey, getActiveEventId, getEventScope } from "./eventScopeService";
import { supabaseConfig } from "./supabaseConfig";
import {
  transportNoticesMock,
  transportRequestsMock,
  transportTripsMock,
} from "../features/transporte/mockData";

const TRANSPORT_OPTIONS_KEY = "wedding.transportes";
const TRANSPORT_REQUESTS_KEY = "wedding.transportes.requests";
const TRANSPORT_NOTICES_KEY = "wedding.transportes.notices";

const transportTypes: TransportType[] = ["bus", "microbus", "transfer", "coche_compartido", "otro"];

function normalizeTransportType(value?: string): TransportType {
  return transportTypes.includes(value as TransportType) ? (value as TransportType) : "otro";
}

function normalizeTrip(raw: Partial<TransportTrip>, index: number): TransportTrip {
  const capacidad =
    typeof raw.capacidad === "number"
      ? raw.capacidad
      : typeof raw.plazasDisponibles === "number"
        ? raw.plazasDisponibles
        : 0;
  const plazasOcupadas = typeof raw.plazasOcupadas === "number" ? raw.plazasOcupadas : 0;

  return {
    id: raw.id?.trim() || `trip-${index + 1}`,
    titulo: raw.titulo?.trim() || raw.nombre?.trim() || `Trayecto ${index + 1}`,
    nombre: raw.nombre?.trim() || raw.titulo?.trim() || `Trayecto ${index + 1}`,
    origen: raw.origen?.trim() || "",
    destino: raw.destino?.trim() || "",
    fecha: raw.fecha?.trim() || "",
    horaSalida: raw.horaSalida?.trim() || raw.hora?.trim() || "",
    horaLlegadaEstimada: raw.horaLlegadaEstimada?.trim() || "",
    hora: raw.hora?.trim() || raw.horaSalida?.trim() || "",
    tipoTransporte: normalizeTransportType(raw.tipoTransporte),
    plazasDisponibles: typeof raw.plazasDisponibles === "number" ? raw.plazasDisponibles : capacidad,
    plazasOcupadas,
    capacidad,
    requiereReserva: raw.requiereReserva ?? true,
    ...(typeof raw.precioOpcional === "number" ? { precioOpcional: raw.precioOpcional } : {}),
    puntoEncuentro: raw.puntoEncuentro?.trim() || "",
    responsable: raw.responsable?.trim() || "",
    contacto: raw.contacto?.trim() || "",
    observaciones: raw.observaciones?.trim() || raw.notas?.trim() || "",
    notas: raw.notas?.trim() || raw.observaciones?.trim() || "",
    estado: raw.estado ?? "activo",
  };
}

function normalizeRequest(raw: Partial<TransportRequest>, index: number): TransportRequest {
  const seats = typeof raw.seats === "number" ? raw.seats : typeof raw.peopleCount === "number" ? raw.peopleCount : 1;
  return {
    id: raw.id?.trim() || `transport-request-${index + 1}`,
    guestToken: raw.guestToken?.trim() || "",
    guestName: raw.guestName?.trim() || "Invitado",
    transportId: raw.transportId?.trim() || raw.assignedTripId?.trim() || "",
    seats,
    ...(raw.notes?.trim() ? { notes: raw.notes.trim() } : {}),
    needsTransport: raw.needsTransport ?? Boolean(raw.transportId),
    direction: raw.direction ?? "ida",
    origin: raw.origin?.trim() || "",
    peopleCount: typeof raw.peopleCount === "number" ? raw.peopleCount : seats,
    reducedMobility: raw.reducedMobility ?? false,
    childSeat: raw.childSeat ?? false,
    ...(raw.comments?.trim() ? { comments: raw.comments.trim() } : {}),
    status: raw.status ?? (raw.transportId ? "solicitado" : "pendiente"),
    ...(raw.assignedTripId?.trim() ? { assignedTripId: raw.assignedTripId.trim() } : {}),
    hasCarOffer: raw.hasCarOffer ?? false,
    offeredSeats: typeof raw.offeredSeats === "number" ? raw.offeredSeats : 0,
    ...(raw.approximateSchedule?.trim() ? { approximateSchedule: raw.approximateSchedule.trim() } : {}),
    createdAt: raw.createdAt ?? Date.now(),
    updatedAt: raw.updatedAt ?? Date.now(),
  };
}

function normalizeNotice(raw: Partial<TransportNotice>, index: number): TransportNotice {
  return {
    id: raw.id?.trim() || `transport-notice-${index + 1}`,
    titulo: raw.titulo?.trim() || `Aviso ${index + 1}`,
    mensaje: raw.mensaje?.trim() || "",
    tipo: raw.tipo ?? "info",
    fechaHora: raw.fechaHora?.trim() || new Date().toISOString().slice(0, 16),
    ...(raw.trayectoRelacionado?.trim() ? { trayectoRelacionado: raw.trayectoRelacionado.trim() } : {}),
  };
}

function ensureSeededStore<T>(key: string, seed: T[], normalize: (entry: T, index: number) => T): T[] {
  const scopedKey = scopedStorageKey(key);
  const existing = readStorageWithSchema<unknown[] | null>(scopedKey, z.array(z.unknown()), null);
  // Una lista vacía es válida: borrar el último elemento no debe restaurar los datos de demo.
  if (existing) {
    const normalizedExisting = existing.map((entry, index) => normalize(entry as T, index));
    cacheStorage(scopedKey, normalizedExisting);
    return normalizedExisting;
  }

  const normalizedSeed = getActiveEventId() === "evt-demo" ? seed.map(normalize) : [];
  cacheStorage(scopedKey, normalizedSeed);
  return normalizedSeed;
}

export async function obtenerTransportes(): Promise<TransportOption[]> {
  const trips = ensureSeededStore(
      TRANSPORT_OPTIONS_KEY,
      transportTripsMock,
      normalizeTrip
    );
  const computed = withOccupiedSeats(trips, await obtenerSolicitudesTransporte());
  if (!supabaseConfig.enabled || getEventScope().admin) return computed;

  // En remoto el invitado solo recibe sus propias solicitudes, así que el total
  // tiene que venir del servidor; como mínimo se cuentan las plazas propias.
  return computed.map((trip, index) => ({
    ...trip,
    plazasOcupadas: Math.max(trip.plazasOcupadas, trips[index]?.plazasOcupadas ?? 0),
  }));
}

export async function guardarTransportes(lista: TransportOption[]) {
  writeStorage(scopedStorageKey(TRANSPORT_OPTIONS_KEY), lista.map(normalizeTrip));
    return true;
}

export async function guardarTransporte(item: TransportTrip) {
  const current = await obtenerTransportes();
  const index = current.findIndex((entry) => entry.id === item.id);
  const updated = [...current];
  const normalized = normalizeTrip(item, current.length);
  if (index === -1) updated.push(normalized);
  else updated[index] = normalized;
  return guardarTransportes(updated);
}

/** Borra el trayecto y sus reservas. El perfil de cada invitado se conserva. */
export async function borrarTransporte(id: string) {
  const requests = await obtenerSolicitudesTransporte();
  const lista = await obtenerTransportes();
  const guestsWithProfile = new Set(
    requests.filter(isTransportProfile).map((request) => request.guestToken)
  );
  const remaining = requests.flatMap((request) => {
    if (request.assignedTripId === id) {
      request = { ...request, status: "pendiente" };
      delete request.assignedTripId;
    }
    if (isTransportProfile(request) || request.transportId !== id) return [request];
    if (guestsWithProfile.has(request.guestToken)) return [];
    // Datos antiguos: la reserva era el único registro del invitado y contiene su perfil.
    guestsWithProfile.add(request.guestToken);
    const profile: TransportRequest = {
      ...request,
      id: transportProfileId(request.guestToken),
      transportId: "",
      status: "pendiente",
      updatedAt: Date.now(),
    };
    return [profile];
  });

  writeStorage(scopedStorageKey(TRANSPORT_REQUESTS_KEY), remaining);
  writeStorage(
    scopedStorageKey(TRANSPORT_OPTIONS_KEY),
    withOccupiedSeats(lista.filter((t) => t.id !== id), remaining)
  );
  return true;
}

export async function obtenerSolicitudesTransporte(): Promise<TransportRequest[]> {
  return ensureSeededStore(
      TRANSPORT_REQUESTS_KEY,
      transportRequestsMock,
      normalizeRequest
    ).filter((request) => request.guestToken.length > 0);
}

export async function obtenerSolicitudesTransportePorInvitado(
  guestToken: string
): Promise<TransportRequest[]> {
  const requests = await obtenerSolicitudesTransporte();
  return requests.filter((request) => request.guestToken === guestToken);
}

export async function guardarSolicitudTransporte(request: TransportRequest) {
  const requests = await obtenerSolicitudesTransporte();
  const sameId = requests.findIndex((item) => item.id === request.id);
  // Un perfil por invitado y una reserva por invitado y trayecto.
  const index = sameId !== -1 ? sameId : requests.findIndex(
    (item) =>
      item.guestToken === request.guestToken &&
      isTransportProfile(item) === isTransportProfile(request) &&
      (isTransportProfile(request) || item.transportId === request.transportId)
  );
  const updated = [...requests];
  const normalized = normalizeRequest(
    { ...request, id: requests[index]?.id ?? request.id },
    requests.length
  );

  if (index === -1) {
    updated.push(normalized);
  } else {
    updated[index] = normalized;
  }

  writeStorage(scopedStorageKey(TRANSPORT_REQUESTS_KEY), updated);
    return true;
}

/** Reserva un trayecto sin alterar las demás reservas y guarda el perfil actual del invitado. */
export async function reservarTransporte(tripId: string, profile: TransportRequest) {
  const trip = (await obtenerTransportes()).find((item) => item.id === tripId);
  if (!trip || trip.estado !== "activo") {
    throw new Error("Este trayecto ya no admite reservas.");
  }

  const requests = await obtenerSolicitudesTransportePorInvitado(profile.guestToken);
  if (requests.some((item) => !isTransportProfile(item) && item.transportId === tripId)) {
    throw new Error("Ya tienes una solicitud para este trayecto.");
  }

  const seats = Math.max(1, profile.peopleCount);
  const free = Math.max(0, trip.plazasDisponibles - trip.plazasOcupadas);
  if (seats > free) {
    throw new Error(`Solo quedan ${free} plaza(s) libres y has indicado ${seats} persona(s).`);
  }

  const now = Date.now();
  const savedProfile: TransportRequest = {
    ...profile,
    id: transportProfileId(profile.guestToken),
    transportId: "",
    updatedAt: now,
  };
  const reservation: TransportRequest = {
    ...profile,
    id: transportReservationId(profile.guestToken, tripId),
    transportId: tripId,
    seats,
    needsTransport: true,
    status: "solicitado",
    // La oferta de coche pertenece al perfil; copiarla la duplicaría.
    hasCarOffer: false,
    offeredSeats: 0,
    createdAt: now,
    updatedAt: now,
  };
  delete savedProfile.assignedTripId;
  delete reservation.assignedTripId;
  await guardarSolicitudTransporte(savedProfile);
  return guardarSolicitudTransporte(reservation);
}

export async function borrarSolicitudTransporte(guestToken: string, transportId?: string) {
  const requests = await obtenerSolicitudesTransporte();
  const updated = requests.filter((item) =>
    transportId
      ? isTransportProfile(item) || !(item.guestToken === guestToken && item.transportId === transportId)
      : item.guestToken !== guestToken
  );

  writeStorage(scopedStorageKey(TRANSPORT_REQUESTS_KEY), updated);
    return true;
}

export async function obtenerAvisosTransporte(): Promise<TransportNotice[]> {
  return ensureSeededStore(
      TRANSPORT_NOTICES_KEY,
      transportNoticesMock,
      normalizeNotice
    );
}

export async function guardarAvisosTransporte(lista: TransportNotice[]) {
  writeStorage(scopedStorageKey(TRANSPORT_NOTICES_KEY), lista.map(normalizeNotice));
    return true;
}

export async function guardarAvisoTransporte(item: TransportNotice) {
  const current = await obtenerAvisosTransporte();
  const index = current.findIndex((entry) => entry.id === item.id);
  const updated = [...current];
  const normalized = normalizeNotice(item, current.length);
  if (index === -1) updated.push(normalized);
  else updated[index] = normalized;
  return guardarAvisosTransporte(updated);
}
