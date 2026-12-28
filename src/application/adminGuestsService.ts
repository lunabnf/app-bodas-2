import { getActiveEventId } from "../services/eventScopeService";
import type { Guest } from "../domain/guest";
import type { Table } from "../domain/table";
import { invitadosDemo, mesasDemo } from "../admin/data/mesasDemo";
import { createId } from "../lib/id";
import {
  guardarInvitado,
  guardarInvitados,
  obtenerInvitados,
} from "../services/invitadosService";
import { addLog } from "../services/logsService";
import { guardarMesas, obtenerMesas } from "../services/mesasService";
import { getUsuarioActual } from "../services/userService";
import {
  buildInvitationSummaryByGuestTokens,
  createBaseInvitationForHolderGuest,
  reconcileInvitationIntegrity,
  reopenInvitation,
  safeRemoveGuestFromInvitation,
  type InvitationAdminSummary,
} from "../services/invitationWorkflowService";

export type GuestDraft = {
  nombre: string;
  tipo: Guest["tipo"];
  grupo: string;
  grupoTipo: Guest["grupoTipo"];
  estado: Guest["estado"];
  /** Identificador de una mesa existente. La asignación la hace createGuestAtTable. */
  mesa: string;
  edad?: number;
};

export function createEmptyGuestDraft(): GuestDraft {
  return {
    nombre: "",
    tipo: "Adulto",
    grupo: "",
    grupoTipo: "otros",
    estado: "pendiente",
    mesa: "",
  };
}

function withDemoGuests(stored: Guest[]): Guest[] {
  const storedTokens = new Set(stored.map((guest) => guest.token));
  const lastId = Math.max(0, ...stored.map((guest) => Number(guest.id) || 0));
  const missing = invitadosDemo.filter((guest) => !storedTokens.has(guest.token));
  return [...stored, ...missing.map((guest, index) => ({ ...guest, id: String(lastId + index + 1) }))];
}

export async function loadGuestsAdminData(): Promise<{ invitados: Guest[]; mesas: Table[] }> {
  const [storedInvitados, storedMesas] = await Promise.all([
    obtenerInvitados(),
    obtenerMesas(),
  ]);

  const isDemo = getActiveEventId() === "evt-demo";
  // En la demo se puede confirmar antes de abrir el panel: el ejemplo se añade sin perder esa respuesta.
  const needsDemoTables = isDemo && storedMesas.length === 0;
  const needsDemoGuests = needsDemoTables || (isDemo && storedInvitados.length === 0);
  const invitados = needsDemoGuests ? withDemoGuests(storedInvitados) : storedInvitados;
  const mesas = needsDemoTables ? mesasDemo : storedMesas;

  if (needsDemoGuests || storedInvitados.length === 0) {
    await guardarInvitados(invitados);
  }

  if (storedMesas.length === 0) {
    await guardarMesas(mesas);
  }

  const reconciled = await reconcileInvitationIntegrity(invitados);
  return { invitados: reconciled.guests, mesas };
}

export async function createGuest(
  invitados: Guest[],
  draft: GuestDraft
): Promise<Guest | null> {
  if (!draft.nombre.trim() || !draft.grupo.trim()) return null;

  const nextId =
    invitados.length > 0
      ? String(
          Math.max(
            ...invitados.map((guest) => {
              const parsed = Number(guest.id);
              return Number.isFinite(parsed) ? parsed : 0;
            })
          ) + 1
        )
      : "1";

  const invitado: Guest = {
    id: nextId,
    nombre: draft.nombre.trim(),
    tipo: draft.tipo,
    grupo: draft.grupo.trim(),
    grupoTipo: draft.grupoTipo,
    estado: draft.estado,
    token: createId(),
    esAdulto: draft.tipo !== "Niño",
    invitationRole: draft.tipo === "Niño" ? "acompanante" : "titular",
    personaEstado: draft.estado === "confirmado" ? "confirmada" : "creada",
    accessState: draft.tipo === "Niño" ? "no_permitido" : "codigo_disponible",
    assignmentState: "sin_asignar",
    menuEstado: draft.tipo === "Niño" ? "infantil" : "adulto",
    ...(typeof draft.edad === "number" && Number.isFinite(draft.edad)
      ? { edad: draft.edad }
      : {}),
  };

  if (invitado.invitationRole === "titular") {
    invitado.invitationToken = invitado.token;
  }

  await guardarInvitado(invitado);
  if (invitado.invitationRole === "titular") {
    await createBaseInvitationForHolderGuest(invitado);
  }

  const usuario = getUsuarioActual();
  if (usuario) {
    await addLog(usuario.nombre, `Añadió invitado: ${invitado.nombre}`);
  }

  return invitado;
}

export async function removeGuest(token: string, nombre: string): Promise<void> {
  const result = await safeRemoveGuestFromInvitation(token);

  const usuario = getUsuarioActual();
  if (usuario) {
    await addLog(
      usuario.nombre,
      result.mode === "cancelled"
        ? `Canceló invitación vinculada a: ${nombre}`
        : `Eliminó invitado: ${nombre}`
    );
  }
}

export async function reopenGuestInvitation(token: string, nombre: string): Promise<boolean> {
  const reopened = await reopenInvitation(token);
  const usuario = getUsuarioActual();
  if (reopened && usuario) {
    await addLog(usuario.nombre, `Reabrió la invitación de: ${nombre}`);
  }
  return reopened;
}

export async function assignGuestToTable(
  invitados: Guest[],
  mesas: Table[],
  token: string,
  mesaId: string
): Promise<{ invitados: Guest[]; mesas: Table[] }> {
  const invitadosActualizados = invitados.map((guest) =>
    guest.token === token
      ? (() => {
          const updated = { ...guest };
          if (mesaId) {
            return { ...updated, mesa: mesaId };
          }
          delete updated.mesa;
          return updated;
        })()
      : guest
  );

  const mesasActualizadas = mesas.map((mesa) => ({
    ...mesa,
    invitadosTokens: invitadosActualizados
      .filter((guest) => guest.mesa === mesa.id)
      .map((guest) => guest.token),
  }));

  await Promise.all([
    guardarInvitados(invitadosActualizados),
    guardarMesas(mesasActualizadas),
  ]);

  const usuario = getUsuarioActual();
  const invitado = invitados.find((guest) => guest.token === token);
  const mesa = mesas.find((item) => item.id === mesaId);
  if (usuario && invitado && mesa) {
    await addLog(usuario.nombre, `Asignó a ${invitado.nombre} a ${mesa.nombre}`);
  }

  return {
    invitados: invitadosActualizados,
    mesas: mesasActualizadas,
  };
}

export function mapInvitationSummaryByGuest(
  invitados: Guest[]
): Record<string, InvitationAdminSummary> {
  return buildInvitationSummaryByGuestTokens(invitados);
}
