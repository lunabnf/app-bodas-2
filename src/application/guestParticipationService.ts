import type { GuestSession } from "../domain/guest";
import type { GuestRsvp, RsvpAttendance, RsvpPersonDetail } from "../domain/rsvp";
import { createId } from "../lib/id";
import { registrarActividad } from "../services/actividadService";
import { addLog } from "../services/logsService";
import {
  guardarCancion,
  obtenerCanciones,
  votarCancion,
  type Cancion,
} from "../services/musicaService";
import { obtenerRSVP } from "../services/rsvpService";
import { obtenerInvitadoPorTokenSync } from "../services/invitadosService";
import { getInvitationRecordByHolder, processInvitationRsvp } from "../services/invitationWorkflowService";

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
  hasAllergy: boolean;
  allergies: Allergy[];
  customAllergy?: string;
  /** Persona ya guardada a la que corresponde esta fila. Las filas nuevas no lo llevan. */
  guestToken?: string;
  /** Nombre guardado al cargar el formulario, para distinguir una corrección de una sustitución. */
  savedName?: string;
  /** Al cambiar el nombre: `false` corrige a la misma persona y `true` la sustituye por otra. */
  isNewPerson?: boolean;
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

function comparableName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Tildes, mayúsculas y espacios se corrigen sin preguntar. Cualquier otro cambio podría ser otra persona. */
export function needsIdentityChoice(person: PersonBase, holderToken: string): boolean {
  if (!person.guestToken || person.guestToken === holderToken || !person.savedName) return false;
  if (!person.fullName.trim()) return false;
  return comparableName(person.fullName) !== comparableName(person.savedName);
}

function assertIdentitiesResolved(people: PersonBase[], holderToken: string): void {
  for (const person of people) {
    if (!person.guestToken || person.guestToken === holderToken || !person.savedName) continue;
    if (!person.fullName.trim()) {
      throw new Error(`Escribe el nombre de ${person.savedName} o quita a esa persona de la lista.`);
    }
    if (needsIdentityChoice(person, holderToken) && person.isNewPerson === undefined) {
      throw new Error(
        `Indica si ${person.fullName.trim()} es la misma persona que ${person.savedName} o alguien distinto.`
      );
    }
  }
}

/** Identidad y datos vigentes de cada persona: el acompañante puede haber corregido su propia ficha. */
function resolveStoredDetails(existing: GuestRsvp): RsvpPersonDetail[] {
  const attendees = getInvitationRecordByHolder(existing.guestToken)?.attendees ?? [];
  const usedTokens = new Set(existing.detalles.flatMap((detail) => detail.guestToken ?? []));

  return existing.detalles.map((detail, index) => {
    const tipo = index < existing.adultos ? "Adulto" : "Niño";
    let guestToken = detail.guestToken;
    if (!guestToken && index === 0 && tipo === "Adulto") {
      guestToken = existing.guestToken;
    } else if (!guestToken) {
      // Respuestas antiguas sin identificador: solo se enlazan si no hay duda de quién es.
      const sameName = (name: string) => comparableName(name) === comparableName(detail.nombre);
      const matches = attendees.filter(
        (attendee) =>
          attendee.active && attendee.role === "acompanante" && attendee.tipo === tipo &&
          !usedTokens.has(attendee.token) && sameName(attendee.name)
      );
      const isUnique =
        existing.detalles.filter((other) => !other.guestToken && sameName(other.nombre)).length === 1;
      if (matches.length === 1 && isUnique) guestToken = matches[0]?.token;
    }
    if (!guestToken) return detail;

    const guest = obtenerInvitadoPorTokenSync(guestToken);
    if (!guest) return { ...detail, guestToken };
    return {
      ...detail,
      guestToken,
      nombre: guest.nombre,
      alergias: guest.alergias ?? detail.alergias,
      ...(guest.intolerancias ? { intolerancias: guest.intolerancias } : {}),
    };
  });
}

function identityFields(detail: RsvpPersonDetail): Pick<PersonBase, "guestToken" | "savedName"> {
  return detail.guestToken ? { guestToken: detail.guestToken, savedName: detail.nombre } : {};
}

function mapStoredRsvpToForm(existing: GuestRsvp): RsvpFormState {
  const details = resolveStoredDetails(existing);
  const adults = details.slice(0, existing.adultos).map((detail) =>
    cleanPersonBase({
      fullName: detail.nombre,
      ...identityFields(detail),
      hasAllergy: detail.alergias.length > 0 || Boolean(detail.intolerancias),
      allergies: detail.alergias as Allergy[],
      ...(detail.intolerancias ? { customAllergy: detail.intolerancias } : {}),
    })
  );

  const children = details.slice(existing.adultos).map((detail) =>
    cleanChildForm({
      fullName: detail.nombre,
      ...identityFields(detail),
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
}: SubmitGuestRsvpInput): Promise<{ status: "confirmed" | "rejected" }> {
  if (!attending) {
    throw new Error("Debes indicar si asistirás o no.");
  }

  if (attending === "si" && adults.length + children.length === 0) {
    throw new Error("Indica al menos una persona que asistirá.");
  }

  if (attending === "no" && !nota.trim()) {
    throw new Error("Indica el motivo de no asistencia.");
  }

  if (attending === "si") {
    assertIdentitiesResolved([...adults, ...children], invitado.token);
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

  return { status: result.status };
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
