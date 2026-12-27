import type { Guest } from "../domain/guest";
import type { Table } from "../domain/table";
import { getEventScope } from "../services/eventScopeService";
import { obtenerInvitados } from "../services/invitadosService";
import { obtenerMesas } from "../services/mesasService";
import { supabaseConfig } from "../services/supabaseConfig";
import { getWeddingSettings, isMesasPublishedForGuests } from "../services/weddingSettingsService";

export type GuestSeatingTable = {
  id: string;
  nombre: string;
  guests: Array<Pick<Guest, "token" | "nombre">>;
  captainToken: string | null;
  isOwn: boolean;
};

export type GuestSeatingView =
  | { status: "unpublished" | "needs_invitation" | "needs_confirmation" | "empty" }
  | {
      status: "ready";
      /** El servidor solo entrega a cada invitado las personas que puede ver. */
      namesAreLimited: boolean;
      hasOwnTable: boolean;
      tables: GuestSeatingTable[];
    };

function toSeatingTable(table: Table, guests: Guest[], ownToken: string | null): GuestSeatingTable {
  const seated = guests.filter((guest) => guest.mesa === table.id);
  return {
    id: table.id,
    nombre: table.nombre,
    guests: seated.map(({ token, nombre }) => ({ token, nombre })),
    captainToken: table.captainToken ?? null,
    isOwn: seated.some((guest) => guest.token === ownToken),
  };
}

export async function getGuestSeatingView(): Promise<GuestSeatingView> {
  if (!isMesasPublishedForGuests(getWeddingSettings())) return { status: "unpublished" };

  const [guests, tables] = await Promise.all([obtenerInvitados(), obtenerMesas()]);
  const ownToken = getEventScope().token;
  const namesAreLimited = supabaseConfig.enabled;

  if (tables.length === 0 || guests.length === 0) {
    // Sin invitación o sin confirmar, el servidor no envía las mesas aunque estén publicadas.
    if (namesAreLimited && !ownToken) return { status: "needs_invitation" };
    const ownGuest = guests.find((guest) => guest.token === ownToken);
    if (namesAreLimited && ownGuest && ownGuest.estado !== "confirmado") {
      return { status: "needs_confirmation" };
    }
    return { status: "empty" };
  }

  const views = tables.map((table) => toSeatingTable(table, guests, ownToken));
  return {
    status: "ready",
    namesAreLimited,
    hasOwnTable: views.some((table) => table.isOwn),
    tables: views,
  };
}
