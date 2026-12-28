import AdminDisclosure from "../../../components/AdminDisclosure";
import FormField from "../../../components/FormField";
import { DecimalInput } from "../../../components/ParsedInput";
import { persistentAction } from "../../../services/eventPersistenceService";
import { useEffect, useMemo, useState } from "react";
import type { GuestTransportRequest, TransportNotice, TransportTrip } from "../types";
import { getRequestTripId, isTransportProfile } from "../../../domain/transportRequests";
import { confirmDialog } from "../../../lib/browser";
import { createId } from "../../../lib/id";
import {
  borrarTransporte as borrarTransporteUnpersisted,
  guardarAvisoTransporte as guardarAvisoTransporteUnpersisted,
  guardarSolicitudTransporte as guardarSolicitudTransporteUnpersisted,
  guardarTransporte as guardarTransporteUnpersisted,
  obtenerAvisosTransporte,
  obtenerSolicitudesTransporte,
  obtenerTransportes,
} from "../../../services/transporteService";
import { buildTripFromDraft, deriveCarpoolOffers, deriveTransportDashboardStats, deriveTransportIncidents, getTripRemainingSeats, sortNotices, tripDirectionLabels } from "../utils";
import { TransportKpiCard } from "../components/TransportKpiCard";
import { TransportStatusBadge } from "../components/TransportStatusBadge";
const borrarTransporte = persistentAction(borrarTransporteUnpersisted);
const guardarAvisoTransporte = persistentAction(guardarAvisoTransporteUnpersisted);
const guardarSolicitudTransporte = persistentAction(guardarSolicitudTransporteUnpersisted);
const guardarTransporte = persistentAction(guardarTransporteUnpersisted);


function createEmptyTrip(): TransportTrip {
  return {
    id: createId(),
    titulo: "",
    nombre: "",
    origen: "",
    destino: "",
    fecha: "",
    horaSalida: "",
    horaLlegadaEstimada: "",
    hora: "",
    tipoTransporte: "bus",
    plazasDisponibles: 0,
    plazasOcupadas: 0,
    capacidad: 0,
    requiereReserva: true,
    puntoEncuentro: "",
    responsable: "",
    contacto: "",
    observaciones: "",
    notas: "",
    estado: "borrador",
  };
}

function createEmptyNotice(): TransportNotice {
  return {
    id: createId(),
    titulo: "",
    mensaje: "",
    tipo: "info",
    fechaHora: new Date().toISOString().slice(0, 16),
  };
}

function updateTripOptionalNumber(
  current: TransportTrip,
  value: number | undefined
): TransportTrip {
  if (value === undefined) {
    const next = { ...current };
    delete next.precioOpcional;
    return next;
  }
  return {
    ...current,
    precioOpcional: value,
  };
}

function updateNoticeRelatedTrip(
  current: TransportNotice,
  value: string
): TransportNotice {
  if (!value) {
    const next = { ...current };
    delete next.trayectoRelacionado;
    return next;
  }
  return {
    ...current,
    trayectoRelacionado: value,
  };
}

export default function AdminTransportPage() {
  const [trips, setTrips] = useState<TransportTrip[]>([]);
  const [requests, setRequests] = useState<GuestTransportRequest[]>([]);
  const [notices, setNotices] = useState<TransportNotice[]>([]);
  const [tripEditorOpen, setTripEditorOpen] = useState(false);
  const [tripDraft, setTripDraft] = useState<TransportTrip>(createEmptyTrip());
  const [noticeDraft, setNoticeDraft] = useState<TransportNotice>(createEmptyNotice());
  const [query, setQuery] = useState("");

  useEffect(() => {
    void (async () => {
      const [loadedTrips, loadedRequests, loadedNotices] = await Promise.all([
        obtenerTransportes(),
        obtenerSolicitudesTransporte(),
        obtenerAvisosTransporte(),
      ]);
      setTrips(loadedTrips);
      setRequests(loadedRequests);
      setNotices(loadedNotices);
    })();
  }, []);

  const editingTrip = trips.find((trip) => trip.id === tripDraft.id);
  const tripTitles = useMemo(() => new Map(trips.map((trip) => [trip.id, trip.titulo])), [trips]);

  const stats = useMemo(() => deriveTransportDashboardStats(trips, requests), [trips, requests]);
  const incidents = useMemo(() => deriveTransportIncidents(trips, requests), [trips, requests]);
  const carpoolOffers = useMemo(() => deriveCarpoolOffers(requests), [requests]);
  const filteredRequests = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return requests.filter((request) =>
      normalized.length === 0 ||
      request.guestName.toLowerCase().includes(normalized) ||
      request.origin.toLowerCase().includes(normalized)
    );
  }, [requests, query]);

  async function handleSaveTrip() {
    await guardarTransporte(buildTripFromDraft(tripDraft, editingTrip));
    const loadedTrips = await obtenerTransportes();
    setTrips(loadedTrips);
    setTripDraft(createEmptyTrip());
  }

  async function handleDeleteTrip(trip: TransportTrip) {
    const seats = trip.plazasOcupadas;
    const confirmed = confirmDialog(
      seats > 0
        ? `¿Eliminar "${trip.titulo}"? También se cancelarán ${seats} plaza(s) solicitadas.`
        : `¿Eliminar "${trip.titulo}"?`
    );
    if (!confirmed) return;
    await borrarTransporte(trip.id);
    const [loadedTrips, loadedRequests] = await Promise.all([obtenerTransportes(), obtenerSolicitudesTransporte()]);
    setTrips(loadedTrips);
    setRequests(loadedRequests);
    setTripDraft((current) => (current.id === trip.id ? createEmptyTrip() : current));
  }

  async function handleSaveNotice() {
    await guardarAvisoTransporte(noticeDraft);
    setNotices(await obtenerAvisosTransporte());
    setNoticeDraft(createEmptyNotice());
  }

  async function handleRequestStatus(request: GuestTransportRequest, status: GuestTransportRequest["status"]) {
    await guardarSolicitudTransporte({
      ...request,
      status,
      updatedAt: Date.now(),
    });
    const [loadedTrips, loadedRequests] = await Promise.all([obtenerTransportes(), obtenerSolicitudesTransporte()]);
    setTrips(loadedTrips);
    setRequests(loadedRequests);
  }

  return (
    <section className="space-y-3 text-[var(--app-ink)]">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">Centro de coordinación del transporte</h1>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        <TransportKpiCard label="Invitados que necesitan transporte" value={stats.guestsNeedTransport} />
        <TransportKpiCard label="Transporte resuelto" value={stats.guestsResolved} />
        <TransportKpiCard label="Sin resolver" value={stats.guestsUnresolved} />
        <TransportKpiCard label="Ofrecen coche" value={stats.carpoolDrivers} />
        <TransportKpiCard label="Trayectos activos" value={stats.activeTrips} />
        <TransportKpiCard label="Plazas totales / ocupadas" value={`${stats.totalSeats} / ${stats.occupiedSeats}`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <section className="app-panel space-y-4 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="app-section-heading">Trayectos oficiales</h2>
              <p className="mt-1 text-sm text-[var(--app-muted)]">Crea rutas públicas listas para reservar.</p>
            </div>
            <button type="button" onClick={() => { setTripDraft(createEmptyTrip()); setTripEditorOpen(true); }} className="app-button-secondary">
              Crear trayecto
            </button>
          </div>

          <AdminDisclosure title="Añadir o editar trayecto" open={tripEditorOpen} onOpenChange={setTripEditorOpen}>
{editingTrip ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold">Editando {editingTrip.titulo}</p>
              <button type="button" className="app-button-secondary" onClick={() => setTripDraft(createEmptyTrip())}>
                Cancelar edición
              </button>
            </div>
          ) : null}
<div className="grid gap-3 md:grid-cols-2">
            <FormField label="Título">
              <input className="w-full p-3" placeholder="Título" value={tripDraft.titulo} onChange={(e) => setTripDraft({ ...tripDraft, titulo: e.target.value })} />
            </FormField>
            <FormField label="Tipo de transporte">
              <select className="w-full p-3" value={tripDraft.tipoTransporte} onChange={(e) => setTripDraft({ ...tripDraft, tipoTransporte: e.target.value as TransportTrip["tipoTransporte"] })}>
                <option value="bus">Bus</option>
                <option value="microbus">Microbús</option>
                <option value="transfer">Transfer</option>
                <option value="coche_compartido">Coche compartido</option>
                <option value="otro">Otro</option>
              </select>
            </FormField>
            <FormField label="Origen">
              <input className="w-full p-3" placeholder="Origen" value={tripDraft.origen} onChange={(e) => setTripDraft({ ...tripDraft, origen: e.target.value })} />
            </FormField>
            <FormField label="Destino">
              <input className="w-full p-3" placeholder="Destino" value={tripDraft.destino} onChange={(e) => setTripDraft({ ...tripDraft, destino: e.target.value })} />
            </FormField>
            <FormField label="Fecha">
              <input className="w-full p-3" type="date" value={tripDraft.fecha} onChange={(e) => setTripDraft({ ...tripDraft, fecha: e.target.value })} />
            </FormField>
            <FormField label="Hora de salida">
              <input className="w-full p-3" type="time" value={tripDraft.horaSalida} onChange={(e) => setTripDraft({ ...tripDraft, horaSalida: e.target.value })} />
            </FormField>
            <FormField label="Hora de llegada estimada">
              <input className="w-full p-3" type="time" value={tripDraft.horaLlegadaEstimada} onChange={(e) => setTripDraft({ ...tripDraft, horaLlegadaEstimada: e.target.value })} />
            </FormField>
            <FormField label="Plazas">
              <input className="w-full p-3" type="number" min="0" placeholder="Plazas" value={tripDraft.plazasDisponibles || ""} onChange={(e) => setTripDraft({ ...tripDraft, plazasDisponibles: Number(e.target.value || 0) })} />
            </FormField>
            <FormField label="Punto de encuentro">
              <input className="w-full p-3" placeholder="Punto de encuentro" value={tripDraft.puntoEncuentro} onChange={(e) => setTripDraft({ ...tripDraft, puntoEncuentro: e.target.value })} />
            </FormField>
            <FormField label="Responsable">
              <input className="w-full p-3" placeholder="Responsable" value={tripDraft.responsable} onChange={(e) => setTripDraft({ ...tripDraft, responsable: e.target.value })} />
            </FormField>
            <FormField label="Contacto">
              <input className="w-full p-3" placeholder="Contacto" value={tripDraft.contacto} onChange={(e) => setTripDraft({ ...tripDraft, contacto: e.target.value })} />
            </FormField>
            <FormField label="Precio (opcional)">
              <DecimalInput className="w-full p-3" placeholder="Precio opcional" value={tripDraft.precioOpcional} onValueChange={(value) => setTripDraft((current) => updateTripOptionalNumber(current, value))} />
            </FormField>
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={tripDraft.requiereReserva} onChange={(e) => setTripDraft({ ...tripDraft, requiereReserva: e.target.checked })} />
              Requiere reserva
            </label>
            <FormField label="Estado del trayecto">
              <select className="w-full p-3" value={tripDraft.estado} onChange={(e) => setTripDraft({ ...tripDraft, estado: e.target.value as TransportTrip["estado"] })}>
                <option value="borrador">Borrador</option>
                <option value="activo">Activo</option>
                <option value="completo">Completo</option>
                <option value="cancelado">Cancelado</option>
              </select>
            </FormField>
            <FormField label="Observaciones" className="md:col-span-2">
              <textarea className="w-full p-3" rows={3} placeholder="Observaciones" value={tripDraft.observaciones} onChange={(e) => setTripDraft({ ...tripDraft, observaciones: e.target.value })} />
            </FormField>
            <button type="button" onClick={() => void handleSaveTrip()} className="app-button-primary md:col-span-2">
              Guardar trayecto
            </button>
          </div>
</AdminDisclosure>

          <div className="space-y-3">
            {trips.map((trip) => (
              <article key={trip.id} className="app-surface-soft admin-overview-stat px-3 py-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">{trip.titulo}</h3>
                    <p className="mt-1 text-sm text-[var(--app-muted)]">{trip.origen} {"->"} {trip.destino}</p>
                    <p className="mt-1 text-sm text-[var(--app-muted)]">{trip.fecha} · {trip.horaSalida} · {trip.plazasOcupadas} de {trip.plazasDisponibles} plazas ocupadas · {getTripRemainingSeats(trip)} plazas libres</p>
                  </div>
                  <TransportStatusBadge tone={trip.estado} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="app-button-secondary" onClick={() => { setTripDraft(trip); setTripEditorOpen(true); }}>
                    Editar
                  </button>
                  <button type="button" className="app-button-secondary" onClick={() => void handleDeleteTrip(trip)}>
                    Eliminar
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <section className="app-panel space-y-4 p-4">
            <div>
              <h2 className="app-section-heading">Avisos</h2>
              <p className="mt-1 text-sm text-[var(--app-muted)]">Mensajes visibles para invitados.</p>
            </div>
<AdminDisclosure title="Publicar un aviso">
            <FormField label="Título">
              <input className="w-full p-3" placeholder="Título" value={noticeDraft.titulo} onChange={(e) => setNoticeDraft({ ...noticeDraft, titulo: e.target.value })} />
            </FormField>
            <FormField label="Mensaje">
              <textarea className="w-full p-3" rows={3} placeholder="Mensaje" value={noticeDraft.mensaje} onChange={(e) => setNoticeDraft({ ...noticeDraft, mensaje: e.target.value })} />
            </FormField>
            <div className="grid gap-3 md:grid-cols-2">
              <FormField label="Tipo de aviso">
                <select className="w-full p-3" value={noticeDraft.tipo} onChange={(e) => setNoticeDraft({ ...noticeDraft, tipo: e.target.value as TransportNotice["tipo"] })}>
                  <option value="info">Info</option>
                  <option value="importante">Importante</option>
                  <option value="urgente">Urgente</option>
                </select>
              </FormField>
              <FormField label="Fecha y hora">
                <input className="w-full p-3" type="datetime-local" value={noticeDraft.fechaHora} onChange={(e) => setNoticeDraft({ ...noticeDraft, fechaHora: e.target.value })} />
              </FormField>
            </div>
            <FormField label="Trayecto relacionado">
              <select className="w-full p-3" value={noticeDraft.trayectoRelacionado ?? ""} onChange={(e) => setNoticeDraft((current) => updateNoticeRelatedTrip(current, e.target.value))}>
                <option value="">Sin trayecto relacionado</option>
                {trips.map((trip) => <option key={trip.id} value={trip.id}>{trip.titulo}</option>)}
              </select>
            </FormField>
            <button type="button" onClick={() => void handleSaveNotice()} className="app-button-primary">Guardar aviso</button>

</AdminDisclosure>
<div className="space-y-3">
              {sortNotices(notices).map((notice) => (
                <article key={notice.id} className="app-surface-soft admin-overview-stat px-3 py-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold">{notice.titulo}</h3>
                      <p className="mt-1 text-sm text-[var(--app-muted)]">{notice.mensaje}</p>
                    </div>
                    <TransportStatusBadge tone={notice.tipo} />
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="app-panel p-4">
            <h2 className="app-section-heading">Incidencias</h2>
            <div className="mt-4 space-y-3">
              {incidents.length === 0 ? (
                <p className="text-sm text-[var(--app-muted)]">No hay incidencias abiertas.</p>
              ) : (
                incidents.map((incident) => (
                  <div key={incident} className="rounded-[18px] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    {incident}
                  </div>
                ))
              )}
            </div>
          </section>
        </section>
      </div>

      <section className="app-panel space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h2 className="app-section-heading">Solicitudes de invitados</h2>
            <p className="mt-1 text-sm text-[var(--app-muted)]">Estado por invitado y necesidades especiales.</p>
          </div>
          <input
            className="rounded-xl border border-[var(--app-line)] bg-[rgba(255,255,255,0.86)] px-3 py-2"
            aria-label="Buscar invitado u origen"
            placeholder="Buscar invitado u origen"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {filteredRequests.map((request) => (
            <article key={request.id} className="app-surface-soft admin-overview-stat px-3 py-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">{request.guestName}</h3>
                  <p className="mt-1 text-sm text-[var(--app-muted)]">
                    {request.needsTransport ? "Necesita transporte" : "No necesita transporte"} · {tripDirectionLabels[request.direction]}
                  </p>
                  <p className="mt-1 text-sm text-[var(--app-muted)]">
                    {request.origin || "Origen no indicado"} · {request.peopleCount} persona(s)
                  </p>
                  <p className="mt-1 text-sm text-[var(--app-muted)]">
                    {isTransportProfile(request)
                      ? "Situación general"
                      : `Reserva: ${tripTitles.get(getRequestTripId(request)) ?? "trayecto no disponible"} · ${request.seats} plaza(s)`}
                  </p>
                </div>
                <TransportStatusBadge tone={request.status} />
              </div>

              <div className="mt-3 flex flex-wrap gap-2 text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">
                {request.reducedMobility ? <span className="rounded-full border border-[var(--app-line)] px-3 py-2">Movilidad reducida</span> : null}
                {request.childSeat ? <span className="rounded-full border border-[var(--app-line)] px-3 py-2">Silla infantil</span> : null}
                {request.hasCarOffer ? <span className="rounded-full border border-[var(--app-line)] px-3 py-2">Ofrece {request.offeredSeats} plazas</span> : null}
              </div>

              {request.comments || request.notes ? (
                <p className="mt-3 text-sm text-[var(--app-muted)]">{request.comments ?? request.notes}</p>
              ) : null}

              <div className="mt-4">
                <select
                  className="w-full rounded-xl border border-[var(--app-line)] bg-[rgba(255,255,255,0.86)] px-3 py-2"
                  aria-label={`Estado de la solicitud de ${request.guestName}`}
                  value={request.status}
                  onChange={(event) => void handleRequestStatus(request, event.target.value as GuestTransportRequest["status"])}
                >
                  <option value="pendiente">Pendiente</option>
                  <option value="solicitado">Solicitado</option>
                  <option value="asignado">Asignado</option>
                  <option value="resuelto">Resuelto</option>
                  <option value="sin_solucion">Sin solución</option>
                </select>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="app-panel space-y-4 p-4">
        <h2 className="app-section-heading">Coches compartidos</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          {carpoolOffers.map((offer) => (
            <article key={offer.id} className="app-surface-soft admin-overview-stat px-3 py-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">{offer.driverName}</h3>
                  <p className="mt-1 text-sm text-[var(--app-muted)]">{offer.origin} · {tripDirectionLabels[offer.direction]}</p>
                  <p className="mt-1 text-sm text-[var(--app-muted)]">{offer.freeSeats} plaza(s) libres</p>
                </div>
                <TransportStatusBadge tone="ofrezco_plazas" />
              </div>
              {offer.approximateSchedule ? <p className="mt-3 text-sm text-[var(--app-muted)]">{offer.approximateSchedule}</p> : null}
              {offer.comments ? <p className="mt-1 text-sm text-[var(--app-muted)]">{offer.comments}</p> : null}
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
