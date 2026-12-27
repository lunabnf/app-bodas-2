import type { LodgingOption, LodgingRequest } from "../domain/lodging";
import type { TransportOption, TransportRequest } from "../domain/transport";
import { createId } from "../lib/id";
import {
  borrarAlojamiento,
  guardarAlojamiento,
  hydrateLodgingDraftFromUrl,
  obtenerAlojamientos,
  obtenerSolicitudesAlojamiento,
} from "../services/alojamientosService";
import { addLog } from "../services/logsService";
import {
  borrarTransporte,
  guardarTransportes,
  obtenerSolicitudesTransporte,
  obtenerTransportes,
} from "../services/transporteService";
import { getUsuarioActual } from "../services/userService";

export type TransportDraft = {
  nombre: string;
  origen: string;
  destino: string;
  hora: string;
  capacidad: string;
  notas: string;
};

export function createEmptyLodgingDraft(): LodgingOption {
  return {
    id: createId(),
    nombre: "",
    tipo: "hotel",
    descripcion: "",
    direccion: "",
    municipio: "",
    telefono: "",
    email: "",
    webUrl: "",
    bookingUrl: "",
    images: [],
    visible: true,
    destacado: false,
    notas: "",
    notasPrivadas: "",
  };
}

export function createLodgingDraftFromUrl(url: string): LodgingOption {
  return {
    ...createEmptyLodgingDraft(),
    ...hydrateLodgingDraftFromUrl(url),
  };
}

export function createEmptyTransportDraft(): TransportDraft {
  return {
    nombre: "",
    origen: "",
    destino: "",
    hora: "",
    capacidad: "",
    notas: "",
  };
}

function createTransportId() {
  return createId();
}

export async function loadAdminCatalogData(): Promise<{
  alojamientos: LodgingOption[];
  solicitudesAlojamiento: LodgingRequest[];
  transportes: TransportOption[];
  solicitudesTransporte: TransportRequest[];
}> {
  const [alojamientos, solicitudesAlojamiento, transportes, solicitudesTransporte] =
    await Promise.all([
      obtenerAlojamientos(),
      obtenerSolicitudesAlojamiento(),
      obtenerTransportes(),
      obtenerSolicitudesTransporte(),
    ]);

  return {
    alojamientos,
    solicitudesAlojamiento,
    transportes,
    solicitudesTransporte,
  };
}

/** Crea el alojamiento o, si su identificador ya existe, lo actualiza en su sitio. */
export async function saveLodgingOption(
  draft: LodgingOption
): Promise<LodgingOption | null> {
  if (!draft.nombre.trim()) return null;

  const lodging: LodgingOption = {
    id: draft.id || createId(),
    nombre: draft.nombre.trim(),
    tipo: draft.tipo,
    descripcion: draft.descripcion.trim(),
    direccion: draft.direccion.trim(),
    municipio: draft.municipio.trim(),
    telefono: draft.telefono.trim(),
    email: draft.email.trim(),
    webUrl: draft.webUrl.trim(),
    bookingUrl: draft.bookingUrl.trim(),
    images: draft.images,
    visible: draft.visible,
    destacado: draft.destacado,
    ...(typeof draft.distanciaKm === "number" ? { distanciaKm: draft.distanciaKm } : {}),
    ...(typeof draft.precioDesde === "number" ? { precioDesde: draft.precioDesde } : {}),
    ...(draft.sourceUrl?.trim() ? { sourceUrl: draft.sourceUrl.trim() } : {}),
    ...(draft.notas?.trim() ? { notas: draft.notas.trim() } : {}),
    ...(draft.notasPrivadas?.trim() ? { notasPrivadas: draft.notasPrivadas.trim() } : {}),
    ...(draft.bookingUrl?.trim() ? { link: draft.bookingUrl.trim() } : {}),
  };

  const isUpdate = (await obtenerAlojamientos()).some((item) => item.id === lodging.id);
  await guardarAlojamiento(lodging);

  const usuario = getUsuarioActual();
  if (usuario) {
    await addLog(usuario.nombre, `${isUpdate ? "Editó" : "Creó"} alojamiento: ${lodging.nombre}`);
  }

  return lodging;
}

export async function removeLodgingOption(
  alojamientos: LodgingOption[],
  id: string
): Promise<LodgingOption | null> {
  const lodging = alojamientos.find((item) => item.id === id) ?? null;
  await borrarAlojamiento(id);

  const usuario = getUsuarioActual();
  if (usuario && lodging) {
    await addLog(usuario.nombre, `Borró alojamiento: ${lodging.nombre}`);
  }

  return lodging;
}

export async function createTransportOption(
  transportes: TransportOption[],
  draft: TransportDraft
): Promise<TransportOption | null> {
  if (!draft.nombre.trim()) return null;

  const entry: TransportOption = {
    id: createTransportId(),
    titulo: draft.nombre.trim(),
    nombre: draft.nombre.trim(),
    origen: draft.origen.trim(),
    destino: draft.destino.trim(),
    fecha: "",
    horaSalida: draft.hora.trim(),
    horaLlegadaEstimada: "",
    hora: draft.hora.trim(),
    tipoTransporte: "otro",
    plazasDisponibles: Number(draft.capacidad) || 0,
    plazasOcupadas: 0,
    capacidad: Number(draft.capacidad) || 0,
    requiereReserva: true,
    puntoEncuentro: "",
    responsable: "",
    contacto: "",
    observaciones: draft.notas.trim(),
    notas: draft.notas.trim(),
    estado: "activo",
  };

  await guardarTransportes([...transportes, entry]);

  const usuario = getUsuarioActual();
  if (usuario) {
    await addLog(usuario.nombre, `Creó transporte: ${entry.nombre}`);
  }

  return entry;
}

export async function removeTransportOption(
  transportes: TransportOption[],
  id: string
): Promise<TransportOption | null> {
  const transporte = transportes.find((item) => item.id === id) ?? null;
  await borrarTransporte(id);

  const usuario = getUsuarioActual();
  if (usuario && transporte) {
    await addLog(usuario.nombre, `Borró transporte: ${transporte.nombre}`);
  }

  return transporte;
}
