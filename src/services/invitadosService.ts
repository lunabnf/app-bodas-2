import { z } from "zod";
import { ceremonySeatAssignmentSchema, guestSchema } from "../domain/schemas";
import { createId } from "../lib/id";
import { readStorageWithSchema, writeStorage } from "../lib/storage";
import type { Guest } from "../domain/guest";
import { scopedStorageKey } from "./eventScopeService";

const STORAGE_KEY = "wedding.invitados";
const guestListSchema = z.array(guestSchema);

function normalizeGuest(raw: unknown, index: number): Guest {
  const source = (raw ?? {}) as Partial<Guest> & {
    id?: string | number;
    tipo?: string;
    grupoTipo?: string;
    estado?: string;
  };

  return {
    ...pickValidOptionalFields(source),
    id: String(source.id ?? source.token ?? index + 1),
    token: source.token ?? createId(),
    nombre: source.nombre?.trim() || `Invitado ${index + 1}`,
    tipo: source.tipo === "Niño" ? "Niño" : "Adulto",
    grupo: source.grupo?.trim() || "",
    grupoTipo:
      source.grupoTipo === "familia_novia" ||
      source.grupoTipo === "familia_novio" ||
      source.grupoTipo === "amigos_novia" ||
      source.grupoTipo === "amigos_novio" ||
      source.grupoTipo === "amigos_comunes" ||
      source.grupoTipo === "amigos_trabajo" ||
      source.grupoTipo === "amigos_pueblo" ||
      source.grupoTipo === "proveedores"
        ? source.grupoTipo
        : "otros",
    estado:
      source.estado === "pendiente" || source.estado === "rechazado"
        ? source.estado
        : "confirmado",
    esAdulto: typeof source.esAdulto === "boolean" ? source.esAdulto : source.tipo !== "Niño",
    ...(source.mesa ? { mesa: source.mesa } : {}),
    ...(typeof source.edad === "number" ? { edad: source.edad } : {}),
    ...(ceremonySeatAssignmentSchema.safeParse(source.ceremonySeat).success
      ? { ceremonySeat: source.ceremonySeat }
      : {}),
  };
}

// Campos opcionales del flujo de invitación/RSVP que deben sobrevivir a la normalización.
// Antes se descartaban al leer, y p. ej. un acompañante volvía a verse como titular
// o un invitado bloqueado perdía el bloqueo.
const PRESERVED_OPTIONAL_FIELDS = [
  "invitationToken",
  "invitationRole",
  "personaEstado",
  "accessState",
  "assignmentState",
  "menuEstado",
  "alergias",
  "intolerancias",
  "notaPrivada",
] as const satisfies readonly (keyof Guest)[];

function pickValidOptionalFields(source: Partial<Guest>): Partial<Guest> {
  const picked: Record<string, unknown> = {};
  for (const field of PRESERVED_OPTIONAL_FIELDS) {
    const value = source[field];
    if (value === undefined || (field === "accessState" && picked["accessState"] === "bloqueado")) continue;
    if (guestSchema.shape[field].safeParse(value).success) {
      picked[field] = value;
    } else if (field === "accessState" || field === "invitationRole" || field === "invitationToken") {
      // Una identidad o permiso dañado nunca debe conceder acceso.
      picked["accessState"] = "bloqueado";
    }
  }
  return picked as Partial<Guest>;
}

function readLocalGuests(): Guest[] {
  const parsed = readStorageWithSchema<unknown[]>(scopedStorageKey(STORAGE_KEY), z.array(z.unknown()), []);
  return guestListSchema.parse(parsed.map((item, index) => normalizeGuest(item, index))) as Guest[];
}

export function obtenerInvitadosSync(): Guest[] {
  if (typeof window === "undefined") return [];
  return readLocalGuests();
}

// Obtener todos los invitados
export async function obtenerInvitados(): Promise<Guest[]> {
  return readLocalGuests();
}

export async function obtenerInvitadoPorToken(token: string): Promise<Guest | null> {
  const invitados = await obtenerInvitados();
  return invitados.find((invitado) => invitado.token === token) ?? null;
}

export function obtenerInvitadoPorTokenSync(token: string): Guest | null {
  const invitados = obtenerInvitadosSync();
  return invitados.find((invitado) => invitado.token === token) ?? null;
}

// Guardar invitados
export async function guardarInvitados(lista: Guest[]): Promise<boolean> {
  const scopedKey = scopedStorageKey(STORAGE_KEY);

  writeStorage(scopedKey, lista);
    return true;
}

export async function guardarInvitado(invitado: Guest): Promise<boolean> {
  const invitados = await obtenerInvitados();
  const index = invitados.findIndex((item) => item.token === invitado.token);
  const updated = [...invitados];

  if (index === -1) {
    updated.push(invitado);
  } else {
    updated[index] = invitado;
  }

  return guardarInvitados(updated);
}

// Borrar invitado
export async function borrarInvitado(token: string): Promise<boolean> {
  const scopedKey = scopedStorageKey(STORAGE_KEY);

  const lista = await obtenerInvitados();
    const nueva = lista.filter((i) => i.token !== token);
    writeStorage(scopedKey, nueva);
    return true;
}
