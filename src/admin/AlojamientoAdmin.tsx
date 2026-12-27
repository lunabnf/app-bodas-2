import AdminDisclosure from "../components/AdminDisclosure";
import FormField from "../components/FormField";
import { persistentAction } from "../services/eventPersistenceService";
import { useEffect, useMemo, useState } from "react";
import type { LodgingOption, LodgingRequest } from "../domain/lodging";
import {
  createEmptyLodgingDraft,
  createLodgingDraftFromUrl,
  loadAdminCatalogData,
  removeLodgingOption as removeLodgingOptionUnpersisted,
  saveLodgingOption as saveLodgingOptionUnpersisted,
} from "../application/adminCatalogService";
const saveLodgingOption = persistentAction(saveLodgingOptionUnpersisted);
const removeLodgingOption = persistentAction(removeLodgingOptionUnpersisted);


type Notice = {
  type: "success" | "error";
  text: string;
} | null;

const typeLabels: Record<LodgingOption["tipo"], string> = {
  hotel: "Hotel",
  hostal: "Hostal",
  apartamento: "Apartamento",
  casa_rural: "Casa rural",
  otro: "Otro",
};

function normalizeNumber(value: string): number | undefined {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function applyOptionalNumber<K extends "distanciaKm" | "precioDesde">(
  current: LodgingOption,
  key: K,
  value: string
): LodgingOption {
  const parsed = normalizeNumber(value);
  if (parsed === undefined) {
    const next = { ...current };
    delete next[key];
    return next;
  }
  return {
    ...current,
    [key]: parsed,
  };
}

export default function AlojamientoAdmin() {
  const [alojamientos, setAlojamientos] = useState<LodgingOption[]>([]);
  const [solicitudes, setSolicitudes] = useState<LodgingRequest[]>([]);
  const [draft, setDraft] = useState<LodgingOption>(createEmptyLodgingDraft());
  const [editorOpen, setEditorOpen] = useState(false);
  const [sourceUrl, setSourceUrl] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [query, setQuery] = useState("");
  const [filterType, setFilterType] = useState<"todos" | LodgingOption["tipo"]>("todos");
  const [onlyDemand, setOnlyDemand] = useState(false);

  useEffect(() => {
    void (async () => {
      const data = await loadAdminCatalogData();
      setAlojamientos(data.alojamientos);
      setSolicitudes(data.solicitudesAlojamiento);
    })();
  }, []);

  const demandByAccommodation = useMemo(() => {
    return alojamientos.map((item) => {
      const interests = solicitudes.filter(
        (request) => request.interested && (request.accommodationId ?? request.lodgingId) === item.id
      );
      const estimatedPersons = interests.reduce((sum, entry) => sum + (entry.persons ?? 1), 0);

      return {
        lodging: item,
        interests,
        groups: interests.length,
        estimatedPersons,
      };
    }).sort((a, b) => b.estimatedPersons - a.estimatedPersons || b.groups - a.groups);
  }, [alojamientos, solicitudes]);

  const totalDemandGroups = useMemo(
    () => solicitudes.filter((item) => item.interested).length,
    [solicitudes]
  );

  const totalDemandPersons = useMemo(
    () => solicitudes.filter((item) => item.interested).reduce((sum, item) => sum + (item.persons ?? 1), 0),
    [solicitudes]
  );

  const filteredDemand = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return demandByAccommodation.filter(({ lodging, groups }) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        lodging.nombre.toLowerCase().includes(normalizedQuery) ||
        lodging.municipio.toLowerCase().includes(normalizedQuery);
      if (!matchesQuery) return false;
      if (filterType !== "todos" && lodging.tipo !== filterType) return false;
      if (onlyDemand && groups === 0) return false;
      return true;
    });
  }, [demandByAccommodation, filterType, onlyDemand, query]);

  const editing = alojamientos.find((item) => item.id === draft.id);

  const topDemand = filteredDemand.slice(0, 3);

  async function handleSave() {
    const lodging = await saveLodgingOption(draft);
    if (!lodging) {
      setNotice({ type: "error", text: "Indica al menos el nombre del alojamiento." });
      return;
    }

    setAlojamientos((current) =>
      current.some((item) => item.id === lodging.id)
        ? current.map((item) => (item.id === lodging.id ? lodging : item))
        : [...current, lodging]
    );
    setDraft(createEmptyLodgingDraft());
    setSourceUrl("");
    setNotice({ type: "success", text: "Alojamiento guardado correctamente." });
  }

  async function handleDelete(id: string) {
    await removeLodgingOption(alojamientos, id);
    setAlojamientos((current) => current.filter((item) => item.id !== id));
    if (draft.id === id) setDraft(createEmptyLodgingDraft());
    setNotice({ type: "success", text: "Alojamiento eliminado." });
  }

  function handleUrlDraft() {
    if (!sourceUrl.trim()) {
      setNotice({ type: "error", text: "Pega primero una URL para generar un borrador." });
      return;
    }

    setEditorOpen(true);
    setDraft(createLodgingDraftFromUrl(sourceUrl));
    setNotice({ type: "success", text: "Borrador autocompletado desde enlace. Revisa y completa los campos." });
  }

  return (
    <section className="space-y-3 text-[var(--app-ink)]">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">Catálogo recomendado para invitados</h1>

        <div className="mt-3 grid grid-cols-3 gap-3">
          <article className="app-surface-soft admin-overview-stat px-3 py-2">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">Alojamientos</p>
            <p className="mt-2 text-2xl font-semibold">{alojamientos.length}</p>
          </article>
          <article className="app-surface-soft admin-overview-stat px-3 py-2">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">Grupos interesados</p>
            <p className="mt-2 text-2xl font-semibold">{totalDemandGroups}</p>
          </article>
          <article className="app-surface-soft admin-overview-stat px-3 py-2">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">Personas potenciales</p>
            <p className="mt-2 text-2xl font-semibold">{totalDemandPersons}</p>
          </article>
        </div>
      </div>

      {notice ? (
        <div className={`app-panel p-4 text-sm ${notice.type === "error" ? "border-red-300/60 text-red-700" : "border-emerald-300/60 text-emerald-700"}`}>
          {notice.text}
        </div>
      ) : null}

      <AdminDisclosure title="Crear alojamiento desde un enlace" >
<section className="app-panel space-y-4 p-4">
        <div>
          <h2 className="app-section-heading">Crear desde enlace</h2>
          <p className="mt-1 text-sm text-[var(--app-muted)]">
            Pega una URL para generar un borrador editable. Si faltan datos, los completáis manualmente.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <input
            className="w-full rounded-xl border border-[var(--app-line)] bg-[rgba(255,255,255,0.86)] px-3 py-2"
            aria-label="Enlace del alojamiento"
            placeholder="https://hotel-ejemplo.com/ficha"
            value={sourceUrl}
            onChange={(event) => setSourceUrl(event.target.value)}
          />
          <button type="button" onClick={handleUrlDraft} className="app-button-secondary">
            Generar borrador
          </button>
        </div>
      </section>
</AdminDisclosure>

      <AdminDisclosure title="Añadir o editar alojamiento" open={editorOpen} onOpenChange={setEditorOpen}>
<section className="app-panel space-y-4 p-4">
        <div>
          <h2 className="app-section-heading">{editing ? `Editando ${editing.nombre}` : "Nuevo alojamiento"}</h2>
          <p className="mt-1 text-sm text-[var(--app-muted)]">
            Catálogo visible para invitados. Un mismo alojamiento sirve como fuente única para catálogo e intereses.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <FormField label="Nombre">
            <input className="w-full p-3" placeholder="Nombre" value={draft.nombre} onChange={(e) => setDraft({ ...draft, nombre: e.target.value })} />
          </FormField>
          <FormField label="Tipo de alojamiento">
            <select className="w-full p-3" value={draft.tipo} onChange={(e) => setDraft({ ...draft, tipo: e.target.value as LodgingOption["tipo"] })}>
              {Object.entries(typeLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Descripción" className="lg:col-span-2">
            <textarea className="w-full p-3" rows={3} placeholder="Descripción" value={draft.descripcion} onChange={(e) => setDraft({ ...draft, descripcion: e.target.value })} />
          </FormField>
          <FormField label="Dirección">
            <input className="w-full p-3" placeholder="Dirección" value={draft.direccion} onChange={(e) => setDraft({ ...draft, direccion: e.target.value })} />
          </FormField>
          <FormField label="Municipio">
            <input className="w-full p-3" placeholder="Municipio" value={draft.municipio} onChange={(e) => setDraft({ ...draft, municipio: e.target.value })} />
          </FormField>
          <FormField label="Distancia a la boda (km)">
            <input className="w-full p-3" placeholder="Distancia a la boda (km)" value={draft.distanciaKm ?? ""} onChange={(e) => setDraft((current) => applyOptionalNumber(current, "distanciaKm", e.target.value))} />
          </FormField>
          <FormField label="Precio orientativo desde (EUR)">
            <input className="w-full p-3" placeholder="Precio orientativo desde" value={draft.precioDesde ?? ""} onChange={(e) => setDraft((current) => applyOptionalNumber(current, "precioDesde", e.target.value))} />
          </FormField>
          <FormField label="Teléfono">
            <input className="w-full p-3" placeholder="Teléfono" value={draft.telefono} onChange={(e) => setDraft({ ...draft, telefono: e.target.value })} />
          </FormField>
          <FormField label="Email">
            <input className="w-full p-3" placeholder="Email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
          </FormField>
          <FormField label="Web">
            <input className="w-full p-3" placeholder="Web" value={draft.webUrl} onChange={(e) => setDraft({ ...draft, webUrl: e.target.value })} />
          </FormField>
          <FormField label="Enlace de reserva">
            <input className="w-full p-3" placeholder="Enlace de reserva" value={draft.bookingUrl} onChange={(e) => setDraft({ ...draft, bookingUrl: e.target.value })} />
          </FormField>
          <FormField label="Imágenes (URLs separadas por comas)" className="lg:col-span-2">
            <input className="w-full p-3" placeholder="URLs de imagen separadas por comas" value={draft.images.join(", ")} onChange={(e) => setDraft({ ...draft, images: e.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} />
          </FormField>
          <FormField label="Notas para invitados">
            <textarea className="w-full p-3" rows={3} placeholder="Notas para invitados" value={draft.notas ?? ""} onChange={(e) => setDraft({ ...draft, notas: e.target.value })} />
          </FormField>
          <FormField label="Notas privadas para novios">
            <textarea className="w-full p-3" rows={3} placeholder="Notas privadas para novios" value={draft.notasPrivadas ?? ""} onChange={(e) => setDraft({ ...draft, notasPrivadas: e.target.value })} />
          </FormField>
        </div>

        <div className="flex flex-wrap gap-4">
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.visible} onChange={(e) => setDraft({ ...draft, visible: e.target.checked })} />
            Visible para invitados
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.destacado} onChange={(e) => setDraft({ ...draft, destacado: e.target.checked })} />
            Destacado
          </label>
        </div>

        <button className="app-button-primary" onClick={() => void handleSave()}>
          Guardar alojamiento
        </button>
        {editing ? (
          <button type="button" className="app-button-secondary ml-2" onClick={() => setDraft(createEmptyLodgingDraft())}>
            Cancelar edición
          </button>
        ) : null}
      </section>
</AdminDisclosure>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="mr-auto">
          <p className="app-kicker">Demanda</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em]">Ranking de interés</h2>
          </div>
          <input
            aria-label="Buscar por nombre o municipio"
            className="w-full sm:w-80 rounded-xl border border-[var(--app-line)] bg-[rgba(255,255,255,0.86)] px-3 py-2"
            placeholder="Nombre o municipio"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label="Filtrar por tipo de alojamiento"
            className="rounded-xl border border-[var(--app-line)] bg-[rgba(255,255,255,0.86)] px-3 py-2"
            value={filterType}
            onChange={(event) => setFilterType(event.target.value as "todos" | LodgingOption["tipo"])}
          >
            <option value="todos">Todos los tipos</option>
            {Object.entries(typeLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--app-line)] bg-[rgba(255,255,255,0.72)] px-4 py-3 text-sm">
            <input type="checkbox" checked={onlyDemand} onChange={(event) => setOnlyDemand(event.target.checked)} />
            Solo con demanda
          </label>
        </div>

        {topDemand.length > 0 ? (
          <div className="grid gap-4 lg:grid-cols-3">
            {topDemand.map(({ lodging, groups, estimatedPersons }, index) => (
              <article key={`top-${lodging.id}`} className="app-surface p-5">
                <p className="text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">
                  Top {index + 1}
                </p>
                <h3 className="mt-2 text-lg font-semibold">{lodging.nombre}</h3>
                <p className="mt-1 text-sm text-[var(--app-muted)]">{typeLabels[lodging.tipo]}</p>
                <p className="mt-4 text-3xl font-semibold tracking-[-0.05em]">{estimatedPersons}</p>
                <p className="mt-1 text-sm text-[var(--app-muted)]">
                  personas potenciales · {groups} grupo(s)
                </p>
              </article>
            ))}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <article className="app-surface-soft admin-overview-stat px-3 py-2">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">Promedio por alojamiento</p>
            <p className="mt-2 text-2xl font-semibold">
              {filteredDemand.length > 0 ? (filteredDemand.reduce((sum, item) => sum + item.estimatedPersons, 0) / filteredDemand.length).toFixed(1) : "0.0"}
            </p>
          </article>
          <article className="app-surface-soft admin-overview-stat px-3 py-2">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">Alojamientos con interés</p>
            <p className="mt-2 text-2xl font-semibold">
              {filteredDemand.filter((item) => item.groups > 0).length}
            </p>
          </article>
          <article className="app-surface-soft admin-overview-stat px-3 py-2">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">Comentarios recibidos</p>
            <p className="mt-2 text-2xl font-semibold">
              {filteredDemand.reduce(
                (sum, item) => sum + item.interests.filter((entry) => Boolean(entry.comment || entry.notes)).length,
                0
              )}
            </p>
          </article>
        </div>

        {filteredDemand.map(({ lodging, interests, groups, estimatedPersons }) => (
          <article key={lodging.id} className="app-panel p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-semibold">{lodging.nombre}</h3>
                <p className="mt-1 text-sm text-[var(--app-muted)]">
                  {typeLabels[lodging.tipo]} · {lodging.municipio || lodging.direccion || "Sin ubicación"}
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">
                  {typeof lodging.precioDesde === "number" ? (
                    <span className="rounded-full border border-[var(--app-line)] px-3 py-2">
                      Desde {lodging.precioDesde} EUR
                    </span>
                  ) : null}
                  {typeof lodging.distanciaKm === "number" ? (
                    <span className="rounded-full border border-[var(--app-line)] px-3 py-2">
                      {lodging.distanciaKm} km
                    </span>
                  ) : null}
                  {lodging.destacado ? (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                      Destacado
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="text-right text-sm text-[var(--app-muted)]">
                <p><strong className="text-[var(--app-ink)]">{groups}</strong> grupo(s)</p>
                <p><strong className="text-[var(--app-ink)]">{estimatedPersons}</strong> persona(s) potenciales</p>
              </div>
            </div>

            <AdminDisclosure title="Interesados y acciones" >
<div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem_auto]">
              <div className="space-y-2">
                {interests.length === 0 ? (
                  <p className="text-sm text-[var(--app-muted)]">Todavía no hay invitados interesados.</p>
                ) : (
                  interests.map((entry) => (
                    <div key={entry.id} className="rounded-[16px] border border-[var(--app-line)] bg-[rgba(255,255,255,0.62)] px-4 py-3">
                      <p className="font-semibold">{entry.guestName}</p>
                      <p className="mt-1 text-sm text-[var(--app-muted)]">
                        {entry.persons ?? 1} persona(s)
                      </p>
                      {entry.comment || entry.notes ? (
                        <p className="mt-1 text-sm text-[var(--app-muted)]">{entry.comment ?? entry.notes}</p>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
              <div className="rounded-[18px] border border-[var(--app-line)] bg-[rgba(255,255,255,0.58)] p-4">
                <p className="text-xs uppercase tracking-[0.14em] text-[var(--app-muted)]">Lectura rápida</p>
                <ul className="mt-3 space-y-2 text-sm text-[var(--app-muted)]">
                  <li>Grupos interesados: <strong className="text-[var(--app-ink)]">{groups}</strong></li>
                  <li>Personas estimadas: <strong className="text-[var(--app-ink)]">{estimatedPersons}</strong></li>
                  <li>Comentarios: <strong className="text-[var(--app-ink)]">{interests.filter((entry) => Boolean(entry.comment || entry.notes)).length}</strong></li>
                  <li>Estado sugerido: <strong className="text-[var(--app-ink)]">{estimatedPersons >= 8 ? "Negociar precio grupo" : estimatedPersons >= 4 ? "Monitorizar demanda" : "Demanda inicial"}</strong></li>
                </ul>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="app-button-secondary" onClick={() => { setDraft(lodging); setEditorOpen(true); }}>
                  Editar
                </button>
                <button type="button" className="app-button-secondary" onClick={() => void handleDelete(lodging.id)}>
                  Eliminar
                </button>
              </div>
            </div>
</AdminDisclosure>
          </article>
        ))}
      </section>
    </section>
  );
}
