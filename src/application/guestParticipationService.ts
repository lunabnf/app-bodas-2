import type { GuestSession } from "../domain/guest";
import type { GuestRsvp, RsvpAttendance } from "../domain/rsvp";
import { createId } from "../lib/id";
import { registrarActividad } from "../services/actividadService";
import { addLog } from "../services/logsService";
import {
  guardarCancion,
  obtenerCanciones,
  votarCancion,
  type Cancion,
} from "../services/musicaService";
import { obtenerInvitados } from "../services/invitadosService";
import { obtenerRSVP } from "../services/rsvpService";
import { processInvitationRsvp } from "../services/invitationWorkflowService";

export type Allergy =
  | "gluten"
  | "lacteos"
  | "frutos-secos"
  | "marisco"
  | "huevo"
  | "pescado"
  | "soja"
  | "diabetes"
  | "otro";

type PersonBase = {
  fullName: string;
  guestToken?: string;
  newPerson?: boolean;
  hasAllergy: boolean;
  allergies: Allergy[];
  customAllergy?: string;
};

export type AdultForm = PersonBase;
export type ChildForm = PersonBase & { age?: number };

export type RsvpFormState = {
  attending: RsvpAttendance;
  numAdults: number;
  numChildren: number;
  adults: AdultForm[];
  children: ChildForm[];
  nota: string;
};

function uuid(): string {
  return createId();
}

export function cleanPersonBase<T extends PersonBase>(item: T): T {
  const next = { ...item };
  if (!next.customAllergy) {
    delete next.customAllergy;
  }
  return next;
}

export function cleanChildForm(item: ChildForm): ChildForm {
  const next = cleanPersonBase({ ...item });
  if (typeof next.age !== "number") {
    delete next.age;
  }
  return next;
}

export function syncAdultForms(count: number, previous: AdultForm[]): AdultForm[] {
  const next = [...previous];
  if (count > next.length) {
    while (next.length < count) {
      next.push({ fullName: "", hasAllergy: false, allergies: [] });
    }
  } else if (count < next.length) {
    next.length = Math.max(count, 0);
  }
  return next;
}

export function syncChildForms(count: number, previous: ChildForm[]): ChildForm[] {
  const next = [...previous];
  if (count > next.length) {
    while (next.length < count) {
      next.push({ fullName: "", hasAllergy: false, allergies: [] });
    }
  } else if (count < next.length) {
    next.length = Math.max(count, 0);
  }
  return next;
}

async function mapStoredRsvpToForm(existing: GuestRsvp): Promise<RsvpFormState> {
  // El acompañante puede haber corregido su nombre desde su propia sesión.
  const guests = await obtenerInvitados();
  const ownGuest = (token?: string) => guests.find((guest) => token && guest.token === token &&
    (guest.token === existing.guestToken || guest.invitationToken === existing.guestToken));
  const adults = existing.detalles.slice(0, existing.adultos).map((detail) =>
    cleanPersonBase({
      fullName: ownGuest(detail.guestToken)?.nombre ?? detail.nombre,
      ...(detail.guestToken ? { guestToken: detail.guestToken } : {}),
      hasAllergy: detail.alergias.length > 0 || Boolean(detail.intolerancias),
      allergies: detail.alergias as Allergy[],
      ...(detail.intolerancias ? { customAllergy: detail.intolerancias } : {}),
    })
  );

  const children = existing.detalles.slice(existing.adultos).map((detail) =>
    cleanChildForm({
      fullName: ownGuest(detail.guestToken)?.nombre ?? detail.nombre,
      ...(detail.guestToken ? { guestToken: detail.guestToken } : {}),
      hasAllergy: detail.alergias.length > 0 || Boolean(detail.intolerancias),
      allergies: detail.alergias as Allergy[],
      ...(typeof detail.edad === "number" ? { age: detail.edad } : {}),
      ...(detail.intolerancias ? { customAllergy: detail.intolerancias } : {}),
    })
  );

  return {
    attending: existing.attending,
    numAdults: existing.adultos,
    numChildren: existing.ninos,
    adults,
    children,
    nota: existing.nota ?? "",
  };
}

export async function loadGuestRsvpForm(
  guestToken: string
): Promise<RsvpFormState | null> {
  const existing = await obtenerRSVP(guestToken);
  if (!existing) {
    return null;
  }
  return mapStoredRsvpToForm(existing);
}

type SubmitGuestRsvpInput = {
  invitado: GuestSession;
  attending: RsvpAttendance;
  numAdults: number;
  numChildren: number;
  adults: AdultForm[];
  children: ChildForm[];
  nota: string;
};

export async function submitGuestRsvp({
  invitado,
  attending,
  numAdults,
  numChildren,
  adults,
  children,
  nota,
}: SubmitGuestRsvpInput): Promise<{ status: "confirmed" | "rejected"; activeGuestTokens: string[] }> {
  if (!attending) {
    throw new Error("Debes indicar si asistirás o no.");
  }

  if (attending === "si" && adults.length + children.length === 0) {
    throw new Error("Indica al menos una persona que asistirá.");
  }

  if (attending === "no" && !nota.trim()) {
    throw new Error("Indica el motivo de no asistencia.");
  }

  const result = await processInvitationRsvp({
    holderToken: invitado.token,
    holderName: invitado.nombre,
    attending,
    adults,
    children,
    note: nota,
  });

  if (result.status === "confirmed") {
    await addLog(
      invitado.nombre,
      `Confirmó asistencia a la boda (${numAdults} adultos, ${numChildren} niños)`
    );
    await registrarActividad({
      id: uuid(),
      timestamp: Date.now(),
      tipo: "rsvp_confirmado",
      mensaje: `${invitado.nombre} completó el RSVP`,
      tokenInvitado: invitado.token,
    });
  } else {
    await addLog(invitado.nombre, "Rechazó la asistencia a la boda");
    await registrarActividad({
      id: uuid(),
      timestamp: Date.now(),
      tipo: "rsvp_rechazado",
      mensaje: `${invitado.nombre} rechazó la invitación`,
      tokenInvitado: invitado.token,
    });
  }

  return { status: result.status, activeGuestTokens: result.activeGuestTokens };
}

export async function loadSongsSorted(): Promise<Cancion[]> {
  const data = await obtenerCanciones();
  return [...data].sort((a, b) => b.votos - a.votos);
}

type ProposeSongInput = {
  invitado: GuestSession | null;
  canciones: Cancion[];
  titulo: string;
  artista: string;
};

export async function proposeSong({
  invitado,
  canciones,
  titulo,
  artista,
}: ProposeSongInput): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!invitado) {
    return { ok: false, error: "Debes identificarte." };
  }

  if (!titulo.trim() || !artista.trim()) {
    return { ok: false, error: "Rellena título y artista." };
  }

  const propuestasDeEsteInvitado = canciones.filter(
    (song) => song.propuestaPorToken === invitado.token
  ).length;
  if (propuestasDeEsteInvitado >= 2) {
    return { ok: false, error: "Solo puedes proponer 2 canciones." };
  }

  const existe = canciones.some(
    (song) =>
      song.titulo.toLowerCase() === titulo.trim().toLowerCase() &&
      song.artista.toLowerCase() === artista.trim().toLowerCase()
  );
  if (existe) {
    return { ok: false, error: "Esta canción ya está propuesta." };
  }

  await guardarCancion({
    id: createId(),
    titulo: titulo.trim(),
    artista: artista.trim(),
    propuestaPorToken: invitado.token,
    votos: 0,
  });

  await registrarActividad({
    id: createId(),
    timestamp: Date.now(),
    tipo: "musica_propuesta",
    mensaje: `${invitado.nombre} ha propuesto: ${titulo.trim()} - ${artista.trim()}`,
    tokenInvitado: invitado.token,
  });

  return { ok: true };
}

type VoteSongInput = {
  invitado: GuestSession | null;
  songId: string;
  canciones: Cancion[];
};

export async function voteSong({
  invitado,
  songId,
  canciones,
}: VoteSongInput): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!invitado) {
    return { ok: false, error: "Debes identificarte." };
  }

  const voted = await votarCancion(songId);
  if (!voted) {
    return { ok: false, error: "La canción ya no está disponible." };
  }

  const song = canciones.find((item) => item.id === songId);
  if (song) {
    await registrarActividad({
      id: createId(),
      timestamp: Date.now(),
      tipo: "musica_voto",
      mensaje: `${invitado.nombre} ha votado: ${song.titulo} - ${song.artista}`,
      tokenInvitado: invitado.token,
    });
  }

  return { ok: true };
}
