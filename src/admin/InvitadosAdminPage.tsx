import AdminDisclosure from "../components/AdminDisclosure";
import { persistentAction } from "../services/eventPersistenceService";
import { useEffect, useMemo, useState, useRef } from "react";
import { readPublication, publicationLabels, type Publication } from "../services/publicationService";
import { QRCodeCanvas } from "qrcode.react";
import { Link, useParams } from "react-router-dom";
import GuestTableControl, { TableOptions } from "../components/GuestTableControl";
import { confirmDialog, getBrowserLocation } from "../lib/browser";
import type { Guest, GuestStatus, GuestType } from "../domain/guest";
import type { Table } from "../domain/table";
import {
  createEmptyGuestDraft,
  mapInvitationSummaryByGuest,
  type GuestDraft,
  loadGuestsAdminData,
  removeGuest as removeGuestUnpersisted,
  reopenGuestInvitation as reopenGuestInvitationUnpersisted,
} from "../application/adminGuestsService";
import {
  assignGuestToTable as assignGuestToTableUnpersisted,
  createGuestAtTable as createGuestAtTableUnpersisted,
  isAssignableGuest,
  setTableCaptain as setTableCaptainUnpersisted,
} from "../application/adminSeatingService";
import { getAttendeesWithNeeds, getDietaryNeeds } from "../application/dietaryNeeds";
import { canReopenInvitation } from "../services/invitationWorkflowService";

const assignGuestToTable = persistentAction(assignGuestToTableUnpersisted);
const createGuestAtTable = persistentAction(createGuestAtTableUnpersisted);
const setTableCaptain = persistentAction(setTableCaptainUnpersisted);
const removeGuest = persistentAction(removeGuestUnpersisted);
const reopenGuestInvitation = persistentAction(reopenGuestInvitationUnpersisted);

/** Titular que confirma a sus niños pero no asiste: conserva el acceso sin contar como asistente. */
const isManagingOnly = (guest: Guest) => guest.estado === "confirmado" && guest.personaEstado === "cancelada";
const guestStatusLabel = (guest: Guest) => (isManagingOnly(guest) ? "no asiste, gestiona" : guest.estado);

export default function Invitados() {
  const { slug } = useParams();
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [invitados, setInvitados] = useState<Guest[]>([]);
  const [mesas, setMesas] = useState<Table[]>([]);
  const [seatingError, setSeatingError] = useState("");
  const [mostrarModal, setMostrarModal] = useState(false);
  const [nuevoInvitado, setNuevoInvitado] = useState<GuestDraft>(createEmptyGuestDraft());

  const [publication, setPublication] = useState<Publication>("checking");
  const checks = useRef({ id: 0 }).current;
  const shareable = publication === "active" || publication === "demo";

  useEffect(() => {
    const refresh = () => {
      const id = ++checks.id;
      setPublication("checking");
      setMostrarQR(false);
      void readPublication(slug).then(status => {
        if (id === checks.id) setPublication(status);
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      ++checks.id;
      window.removeEventListener("focus", refresh);
    };
  }, [slug, checks]);

  async function showInvitation(guest: Guest) {
    const id = ++checks.id;
    setPublication("checking");
    const status = await readPublication(slug);
    if (id !== checks.id) return;
    setPublication(status);
    if (status !== "active" && status !== "demo") return;
    setInvitadoQR(guest);
    setMostrarQR(true);
  }

  const [mostrarQR, setMostrarQR] = useState(false);
  const [invitadoQR, setInvitadoQR] = useState<Guest | null>(null);
  const [invitationSummaryByGuest, setInvitationSummaryByGuest] = useState<
    Record<string, { invitationStatus: string; activeAttendees: number; responseCount: number }>
  >({});

  useEffect(() => {
    void loadGuestsAdminData().then(({ invitados: loadedInvitados, mesas: loadedMesas }) => {
      setMesas(loadedMesas);
      setInvitados(loadedInvitados);
      setInvitationSummaryByGuest(mapInvitationSummaryByGuest(loadedInvitados));
    });
  }, []);

  const rsvpBaseUrl = useMemo(() => {
    const origin = getBrowserLocation()?.origin ?? "";
    const resolvedSlug = slug ?? "demo";
    return `${origin}${import.meta.env.BASE_URL}w/${resolvedSlug}/rsvp`;
  }, [slug]);

  const invitadosFiltrados = invitados.filter(
    (i) =>
      (filtro === "todos" || i.estado === filtro) &&
      i.nombre.toLowerCase().includes(busqueda.toLowerCase())
  );

  const resumenGrupos = invitados.reduce((acc, inv) => {
    acc[inv.grupoTipo] = (acc[inv.grupoTipo] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  const confirmedCount = invitados.filter((guest) => guest.estado === "confirmado" && !isManagingOnly(guest)).length;
  const pendingCount = invitados.filter((guest) => guest.estado === "pendiente").length;
  const rejectedCount = invitados.filter((guest) => guest.estado === "rechazado").length;
  const responseRate =
    invitados.length === 0 ? 0 : Math.round(((invitados.length - pendingCount) / invitados.length) * 100);

  const attendeesWithNeeds = getAttendeesWithNeeds(invitados);
  const needsText = (guest: Guest) => {
    const needs = getDietaryNeeds(guest);
    return needs.length > 0 ? (
      <p className="mt-1 text-sm font-medium text-amber-800">Alergias y dietas: {needs.join(", ")}</p>
    ) : null;
  };

  const abrirModal = () => {
    setSeatingError("");
    setNuevoInvitado(createEmptyGuestDraft());
    setMostrarModal(true);
  };

  const applySeating = async (action: () => Promise<{ invitados: Guest[]; mesas: Table[] } | null>) => {
    setSeatingError("");
    try {
      const result = await action();
      if (result) {
        setInvitados(result.invitados);
        setMesas(result.mesas);
      }
      return result;
    } catch (error) {
      setSeatingError(error instanceof Error ? error.message : "No se pudo guardar la mesa.");
      return null;
    }
  };

  const tableControl = (guest: Guest) => (
    <GuestTableControl
      guest={guest}
      invitados={invitados}
      mesas={mesas}
      onAssign={(tableId) => void applySeating(() => assignGuestToTable(invitados, mesas, guest.token, tableId))}
      onCaptain={(tableId, token) => void applySeating(() => setTableCaptain(invitados, mesas, tableId, token))}
    />
  );

  const guardarInvitado = async () => {
    const saved = await applySeating(() => createGuestAtTable(invitados, mesas, nuevoInvitado));
    if (!saved) return;
    setInvitationSummaryByGuest(mapInvitationSummaryByGuest(saved.invitados));
    setMostrarModal(false);
    setNuevoInvitado(createEmptyGuestDraft());
  };

  const recargarInvitados = async () => {
    const { invitados: loadedInvitados, mesas: loadedMesas } = await loadGuestsAdminData();
    setMesas(loadedMesas);
    setInvitados(loadedInvitados);
    setInvitationSummaryByGuest(mapInvitationSummaryByGuest(loadedInvitados));
  };

  const quitarInvitado = async (guest: Guest) => {
    const message =
      guest.invitationRole !== "acompanante"
        ? `¿Cancelar la invitación de ${guest.nombre}? Su grupo perderá el acceso y las mesas asignadas. Podrás reabrirla después.`
        : `¿Eliminar a ${guest.nombre}? Esta acción no se puede deshacer.`;
    if (!confirmDialog(message)) return;
    await removeGuest(guest.token, guest.nombre);
    await recargarInvitados();
  };

  const reabrirInvitacion = async (guest: Guest) => {
    await reopenGuestInvitation(guest.token, guest.nombre);
    await recargarInvitados();
  };

  return (
    <div className="space-y-3 text-[var(--app-ink)]">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Invitados</h1>
        <button onClick={abrirModal} className="app-button-primary !min-h-10 !px-3 !py-2 text-sm">
          Añadir invitado
        </button>
      </header>
      <p role="status" className="text-sm">{publicationLabels[publication]}</p>

      {seatingError && !mostrarModal ? <p role="alert" className="text-sm text-red-700">{seatingError}</p> : null}

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "Invitados", value: invitados.length, detail: "personas en la lista" },
          { label: "Confirmados", value: confirmedCount, detail: "asistirán a la boda" },
          { label: "Pendientes", value: pendingCount, detail: "respuestas por recibir" },
          { label: "RSVP recibido", value: `${responseRate}%`, detail: `${rejectedCount} no asistirán` },
        ].map((item) => (
          <article key={item.label} className="app-surface-soft px-3 py-2">
            <p className="text-xs text-[var(--app-muted)]">{item.label}</p>
            <p className="mt-1 text-2xl font-semibold tracking-[-0.05em]">{item.value}</p>
            <p className="text-xs text-[var(--app-muted)]">{item.detail}</p>
          </article>
        ))}
      </section>

      {attendeesWithNeeds.length > 0 ? (
        <AdminDisclosure
          title="Alergias y dietas"
          hint={`${attendeesWithNeeds.length} ${attendeesWithNeeds.length === 1 ? "persona" : "personas"} de las que asistirán`}
        >
          <ul className="space-y-2 text-sm">
            {attendeesWithNeeds.map((guest) => (
              <li key={guest.token}>
                <strong>{guest.nombre}</strong>
                {`: ${getDietaryNeeds(guest).join(", ")} · ${mesas.find((mesa) => mesa.id === guest.mesa)?.nombre ?? "Sin mesa"}`}
              </li>
            ))}
          </ul>
        </AdminDisclosure>
      ) : null}

      <section className="app-surface-soft overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--app-line)] p-2">
          <span className="text-sm text-[var(--app-muted)]">{invitadosFiltrados.length} personas</span>
          <div className="ml-auto grid w-full gap-2 sm:w-auto sm:grid-cols-[minmax(10rem,1fr)_10rem]">
            <input
              type="search"
              placeholder="Buscar por nombre"
              aria-label="Buscar invitado"
              className="w-full px-3 py-2 text-sm"
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
            />
            <select
              className="w-full px-3 py-2 text-sm"
              aria-label="Filtrar por estado"
              value={filtro}
              onChange={(event) => setFiltro(event.target.value)}
            >
              <option value="todos">Todos los estados</option>
              <option value="confirmado">Confirmados</option>
              <option value="pendiente">Pendientes</option>
              <option value="rechazado">No asistirán</option>
            </select>
          </div>
        </div>

        {invitadosFiltrados.length === 0 ? (
          <div className="p-4">
            <div className="mx-auto max-w-xl rounded-[24px] border border-dashed border-[var(--app-line-strong)] bg-white/55 p-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--app-line)] bg-white text-lg">
                +
              </div>
              <h3 className="mt-5 text-xl font-semibold">
                {invitados.length === 0 ? "Aún no hay invitados" : "No hay resultados para este filtro"}
              </h3>
              <p className="mt-2 text-sm leading-6 text-[var(--app-muted)]">
                {invitados.length === 0
                  ? "Empieza creando la primera invitación. Podrás generar su QR y seguir el estado del RSVP."
                  : "Prueba con otro nombre o muestra todos los estados."}
              </p>
              {invitados.length === 0 ? (
                <button onClick={abrirModal} className="app-button-primary mt-6">
                  Añadir primer invitado
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-2 p-2 md:hidden">
              {invitadosFiltrados.map((inv) => (
                <article key={inv.id} className="rounded-xl border border-[var(--app-line)] bg-white/72 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{inv.nombre}</p>
                      <p className="mt-1 text-sm text-[var(--app-muted)]">{inv.grupo || inv.grupoTipo.replace(/_/g, " ")}</p>
                      {needsText(inv)}
                    </div>
                    <span className="rounded-full border border-[var(--app-line)] px-3 py-1 text-xs capitalize text-[var(--app-muted)]">
                      {guestStatusLabel(inv)}
                    </span>
                  </div>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-[var(--app-muted)]">Detalles y acciones</summary>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-[var(--app-muted)]">Invitación</p>
                      <p className="mt-1 capitalize">{invitationSummaryByGuest[inv.token]?.invitationStatus ?? "pendiente"}</p>
                    </div>
                    <div>
                      <p className="text-[var(--app-muted)]">Mesa</p>
                      <div className="mt-1">{tableControl(inv)}</div>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!shareable || inv.estado === "rechazado" || inv.accessState === "bloqueado" || inv.accessState === "no_permitido"}
                      onClick={() => void showInvitation(inv)}
                      className="app-button-secondary"
                    >
                      Ver QR
                    </button>
                    {canReopenInvitation(inv) ? (
                      <button type="button" onClick={() => void reabrirInvitacion(inv)} className="app-button-secondary">
                        Reabrir invitación
                      </button>
                    ) : (
                      <button type="button" onClick={() => void quitarInvitado(inv)} className="app-button-secondary">
                        {inv.invitationRole !== "acompanante" ? "Cancelar" : "Eliminar"}
                      </button>
                    )}
                  </div>
                  </details>
                </article>
              ))}
            </div>

            <div className="app-table-wrap hidden rounded-none border-x-0 border-b-0 shadow-none md:block">
              <table className="app-table admin-guests-table min-w-[640px]">
                <thead>
                  <tr>
                    <th>Invitado</th>
                    <th>Grupo</th>
                    <th>Estado</th>
                    <th>Invitación</th>
                    <th>Asistentes</th>
                    <th>Mesa</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {invitadosFiltrados.map((inv) => (
                    <tr key={inv.id}>
                      <td>
                        <p className="font-semibold">{inv.nombre}</p>
                        <p className="mt-1 text-xs text-[var(--app-muted)]">{inv.tipo}</p>
                        {needsText(inv)}
                      </td>
                      <td>{inv.grupo || inv.grupoTipo.replace(/_/g, " ")}</td>
                      <td>
                        <span className="rounded-full border border-[var(--app-line)] bg-white/70 px-3 py-1 text-xs capitalize">
                          {guestStatusLabel(inv)}
                        </span>
                      </td>
                      <td className="capitalize">
                        {invitationSummaryByGuest[inv.token]?.invitationStatus ?? "pendiente"}
                      </td>
                      <td>
                        {invitationSummaryByGuest[inv.token]?.activeAttendees ??
                          (inv.estado === "confirmado" ? 1 : 0)}
                      </td>
                      <td>{tableControl(inv)}</td>
                      <td>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={!shareable || inv.estado === "rechazado" || inv.accessState === "bloqueado" || inv.accessState === "no_permitido"}
                            onClick={() => void showInvitation(inv)}
                            className="app-button-secondary !min-h-9 !px-2 !py-1 text-sm"
                          >
                            Ver QR
                          </button>
                          {canReopenInvitation(inv) ? (
                            <button type="button" onClick={() => void reabrirInvitacion(inv)} className="app-button-secondary !min-h-9 !px-2 !py-1 text-sm">
                              Reabrir invitación
                            </button>
                          ) : (
                            <button type="button" onClick={() => void quitarInvitado(inv)} className="app-button-secondary !min-h-9 !px-2 !py-1 text-sm">
                              {inv.invitationRole !== "acompanante" ? "Cancelar" : "Eliminar"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {Object.keys(resumenGrupos).length > 0 ? (
        <AdminDisclosure title="Distribución por grupos" >
<section className="app-surface-soft p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="app-kicker">Grupos</p>
              <h2 className="mt-3 text-xl font-semibold tracking-[-0.03em]">Distribución de la lista</h2>
            </div>
            <p className="text-sm text-[var(--app-muted)]">{Object.keys(resumenGrupos).length} grupos activos</p>
          </div>
          <div className="mt-5 flex gap-3 overflow-x-auto pb-1">
            {Object.entries(resumenGrupos).map(([grupo, cantidad]) => (
              <div key={grupo} className="min-w-40 rounded-[18px] border border-[var(--app-line)] bg-white/70 p-4">
                <p className="text-sm capitalize text-[var(--app-muted)]">{grupo.replace(/_/g, " ")}</p>
                <p className="mt-2 text-2xl font-semibold tracking-[-0.04em]">{cantidad}</p>
              </div>
            ))}
          </div>
        </section>
</AdminDisclosure>
      ) : null}

      {mostrarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(24,24,23,0.28)] p-4 backdrop-blur-sm">
          <div className="app-surface max-h-[90vh] w-full max-w-xl overflow-y-auto p-4">
            <p className="app-kicker">Nueva invitación</p>
            <h2 className="mt-3 text-2xl font-semibold tracking-[-0.04em]">Añadir invitado</h2>
            <p className="mt-2 text-sm text-[var(--app-muted)]">
              Completa los datos básicos. Después podrás compartir su enlace o QR personal.
            </p>
            <form
              className="mt-6"
              onSubmit={(e) => {
                e.preventDefault();
                void guardarInvitado();
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm font-medium text-[var(--app-muted)]">Nombre</span>
                <input
                  type="text"
                    className="w-full p-3"
                  value={nuevoInvitado.nombre}
                  onChange={(e) => setNuevoInvitado({ ...nuevoInvitado, nombre: e.target.value })}
                  required
                />
                </label>
                <label className="space-y-2">
                  <span className="text-sm font-medium text-[var(--app-muted)]">Tipo</span>
                    <select
                    className="w-full p-3"
                      value={nuevoInvitado.tipo}
                      onChange={(e) =>
                        setNuevoInvitado({
                          ...nuevoInvitado,
                          tipo: e.target.value as GuestType,
                        })
                      }
                    >
                  <option value="Adulto">Adulto</option>
                  <option value="Niño">Niño</option>
                </select>
                </label>
                <label className="space-y-2">
                  <span className="text-sm font-medium text-[var(--app-muted)]">Grupo</span>
                <input
                  type="text"
                    className="w-full p-3"
                  value={nuevoInvitado.grupo}
                  onChange={(e) => setNuevoInvitado({ ...nuevoInvitado, grupo: e.target.value })}
                  required
                />
                </label>
                <label className="space-y-2">
                  <span className="text-sm font-medium text-[var(--app-muted)]">Tipo de grupo</span>
                <select
                    className="w-full p-3"
                  value={nuevoInvitado.grupoTipo}
                  onChange={(e) =>
                    setNuevoInvitado({
                      ...nuevoInvitado,
                      grupoTipo: e.target.value as Guest["grupoTipo"],
                    })
                  }
                >
                  <option value="familia_novia">Familia de la novia</option>
                  <option value="familia_novio">Familia del novio</option>
                  <option value="amigos_novia">Amigos de la novia</option>
                  <option value="amigos_novio">Amigos del novio</option>
                  <option value="amigos_comunes">Amigos comunes</option>
                  <option value="amigos_trabajo">Amigos del trabajo</option>
                  <option value="amigos_pueblo">Amigos del pueblo</option>
                  <option value="proveedores">Proveedores</option>
                  <option value="otros">Otros</option>
                </select>
                </label>
                <label className="space-y-2">
                  <span className="text-sm font-medium text-[var(--app-muted)]">Estado</span>
                <select
                    className="w-full p-3"
                  value={nuevoInvitado.estado}
                  onChange={(e) =>
                    setNuevoInvitado({
                      ...nuevoInvitado,
                      estado: e.target.value as GuestStatus,
                    })
                  }
                >
                  <option value="confirmado">Confirmado</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="rechazado">Rechazado</option>
                </select>
                </label>
                <label className="space-y-2">
                  <span className="text-sm font-medium text-[var(--app-muted)]">Mesa (opcional)</span>
                <select
                  className="w-full p-3"
                  disabled={!isAssignableGuest(nuevoInvitado) || mesas.length === 0}
                  value={isAssignableGuest(nuevoInvitado) ? nuevoInvitado.mesa : ""}
                  onChange={(e) => setNuevoInvitado({ ...nuevoInvitado, mesa: e.target.value })}
                >
                  <TableOptions invitados={invitados} mesas={mesas} />
                </select>
                {mesas.length === 0 ? (
                  <span className="block text-xs text-[var(--app-muted)]">
                    Aún no hay mesas. <Link className="underline" to={`/w/${slug ?? "demo"}/admin/mesas`}>Crear mesas</Link>
                  </span>
                ) : !isAssignableGuest(nuevoInvitado) ? (
                  <span className="block text-xs text-[var(--app-muted)]">Solo para invitados confirmados.</span>
                ) : null}
                </label>
                <label className="space-y-2">
                  <span className="text-sm font-medium text-[var(--app-muted)]">Edad (opcional)</span>
                <input
                  type="number"
                  min="0"
                    className="w-full p-3"
                  value={nuevoInvitado.edad ?? ""}
                  onChange={(e) =>
                    setNuevoInvitado((current) =>
                      e.target.value
                        ? { ...current, edad: Number(e.target.value) }
                        : (() => {
                            const rest = { ...current };
                            delete rest.edad;
                            return rest;
                          })()
                    )
                  }
                />
                </label>
              </div>
              {seatingError ? <p role="alert" className="mt-4 text-sm text-red-700">{seatingError}</p> : null}
              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setMostrarModal(false)}
                  className="app-button-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="app-button-primary"
                >
                  Guardar invitado
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {shareable && mostrarQR && invitadoQR && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(24,24,23,0.28)] p-4 backdrop-blur-sm">
          <div className="app-surface w-full max-w-sm p-6 text-center sm:p-8">
            <p className="app-kicker">Invitación personal</p>
            <h2 className="mt-3 text-2xl font-semibold tracking-[-0.04em]">{invitadoQR.nombre}</h2>
            <div className="mx-auto mt-6 w-fit rounded-[22px] border border-[var(--app-line)] bg-white p-3">
              <QRCodeCanvas
                value={`${rsvpBaseUrl}/${encodeURIComponent(invitadoQR.token)}`}
                size={200}
                bgColor="#ffffff"
                fgColor="#181817"
                includeMargin={true}
              />
            </div>
            <p className="mt-4 break-all text-sm leading-6 text-[var(--app-muted)]">
              {rsvpBaseUrl}/{invitadoQR.token}
            </p>
            <button
              onClick={() => setMostrarQR(false)}
              className="app-button-primary mt-6 w-full"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
