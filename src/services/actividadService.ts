import { z } from "zod";
import { activityEventSchema } from "../domain/schemas";
import { readStorageWithSchema, writeStorage } from "../lib/storage";
import { scopedStorageKey } from "./eventScopeService";

export interface EventoActividad {
  id: string;
  timestamp: number;
  tipo: string;
  mensaje: string;
  tokenInvitado?: string;
}

const STORAGE_KEY = "wedding_actividad";
const activitySchema = z.array(activityEventSchema);

// Obtener actividad
export async function obtenerActividad(): Promise<EventoActividad[]> {
  const scopedKey = scopedStorageKey(STORAGE_KEY);
  return readStorageWithSchema<EventoActividad[]>(scopedKey, activitySchema, []);
}

// Registrar evento
export async function registrarActividad(evento: EventoActividad): Promise<boolean> {
  const scopedKey = scopedStorageKey(STORAGE_KEY);
  const lista = await obtenerActividad();
  lista.push(evento);

  writeStorage(scopedKey, lista);
    return true;
}

// Borrar actividad completa
export async function limpiarActividad(): Promise<boolean> {
  const scopedKey = scopedStorageKey(STORAGE_KEY);
  writeStorage(scopedKey, []);
    return true;
}
