import { isAssignableGuest } from "../application/adminSeatingService";
import type { Guest } from "../domain/guest";
import type { Table } from "../domain/table";

export function TableOptions({
  invitados,
  mesas,
  currentTableId,
}: {
  invitados: Guest[];
  mesas: Table[];
  currentTableId?: string | undefined;
}) {
  return (
    <>
      <option value="">Sin asignar</option>
      {mesas.map((mesa) => {
        const occupied = invitados.filter((guest) => guest.mesa === mesa.id).length;
        return (
          <option
            key={mesa.id}
            value={mesa.id}
            disabled={occupied >= mesa.capacidad && mesa.id !== currentTableId}
          >
            {mesa.nombre} ({occupied}/{mesa.capacidad})
          </option>
        );
      })}
    </>
  );
}

/** Mesa y capitanía de un invitado dentro de la lista de Invitados. */
export default function GuestTableControl({
  guest,
  invitados,
  mesas,
  onAssign,
  onCaptain,
}: {
  guest: Guest;
  invitados: Guest[];
  mesas: Table[];
  onAssign: (tableId: string | null) => void;
  onCaptain: (tableId: string, guestToken: string | null) => void;
}) {
  // Antes se guardaba texto libre: si no corresponde a una mesa, no hay asignación.
  const table = mesas.find((mesa) => mesa.id === guest.mesa);
  if (!isAssignableGuest(guest) || mesas.length === 0) return <>{table?.nombre ?? "Sin asignar"}</>;

  return (
    <div className="space-y-1">
      <select
        aria-label={`Mesa de ${guest.nombre}`}
        className="w-full min-w-32 px-2 py-1 text-sm"
        value={table?.id ?? ""}
        onChange={(event) => onAssign(event.target.value || null)}
      >
        <TableOptions invitados={invitados} mesas={mesas} currentTableId={table?.id} />
      </select>
      {table && guest.tipo === "Adulto" ? (
        <label className="flex min-h-8 items-center gap-2 text-xs">
          <input
            type="checkbox"
            aria-label={`${guest.nombre}, capitán de ${table.nombre}`}
            checked={table.captainToken === guest.token}
            onChange={(event) => onCaptain(table.id, event.target.checked ? guest.token : null)}
          />
          Capitán
        </label>
      ) : null}
    </div>
  );
}
