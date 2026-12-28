import AdminDisclosure from "../components/AdminDisclosure";
import FileActions from "../components/FileActions";
import { saveErrorMessage } from "../lib/saveErrorMessage";
import { confirmDialog } from "../lib/browser";
import { persistentAction } from "../services/eventPersistenceService";
import { useEffect, useRef, useState } from "react";
import type { GuestPhoto } from "../domain/photo";
import { borrarFotoInvitado as borrarFotoInvitadoUnpersisted, obtenerFotosInvitados } from "../services/fotosService";
const borrarFotoInvitado = persistentAction(borrarFotoInvitadoUnpersisted);


import { obtenerArchivos, guardarArchivo, eliminarArchivo, type Archivo } from "../services/archivosService";
const saveFile = persistentAction(guardarArchivo);
const deleteFile = persistentAction(eliminarArchivo);

const GUEST_PHOTOS_FOLDER = "Fotos invitados";

const CARPETAS_BASE = [
  "General",
  "Ceremonia",
  "Proveedores",
  "Facturas",
  "Decoración",
  "Documentos legales",
  "Música",
  GUEST_PHOTOS_FOLDER,
  "Otros",
] as const;

function formatPhotoDate(timestamp: number) {
  return new Date(timestamp).toLocaleString("es-ES", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export default function Archivos() {
  const [archivos, setArchivos] = useState<Archivo[]>([]);
  const [guestPhotos, setGuestPhotos] = useState<GuestPhoto[]>([]);
  const [carpetaActiva, setCarpetaActiva] = useState<(typeof CARPETAS_BASE)[number]>("General");
  const [notice, setNotice] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const onError = (error: unknown) => {
      if (!cancelled) setNotice(error instanceof Error ? error.message : "No se pudieron cargar los archivos.");
    };
    void obtenerFotosInvitados().then((loaded) => { if (!cancelled) setGuestPhotos(loaded); }).catch(onError);
    void obtenerArchivos().then((loaded) => { if (!cancelled) setArchivos(loaded); }).catch(onError);
    return () => { cancelled = true; };
  }, []);

  const handleInput = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try { await saveFile(file, carpetaActiva); setArchivos(await obtenerArchivos()); setNotice("Archivo guardado."); }
    catch (error) { setNotice(saveErrorMessage(error, "No se pudo guardar.")); }
    // Permite volver a elegir el mismo archivo.
    finally { input.value = ""; }
  };

  const borrarArchivo = async ({ id, nombre }: Archivo) => {
    if (!confirmDialog(`¿Eliminar el archivo «${nombre}»? No se puede deshacer.`)) return;
    try { await deleteFile(id); setArchivos(await obtenerArchivos()); setNotice("Archivo eliminado."); }
    catch (error) { setNotice(error instanceof Error ? error.message : "No se pudo eliminar."); }
  };

  async function handleDeleteGuestPhoto({ id, name, uploadedByName }: GuestPhoto) {
    if (!confirmDialog(`¿Eliminar la foto «${name}» de ${uploadedByName}? No se puede deshacer.`)) return;
    try {
      await borrarFotoInvitado(id);
      setGuestPhotos((current) => current.filter((photo) => photo.id !== id));
      setNotice("Foto de invitado eliminada.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo eliminar la foto.");
    }
  }

  const internalFiles = archivos.filter((archivo) => archivo.carpeta === carpetaActiva);
  const isGuestPhotoFolder = carpetaActiva === GUEST_PHOTOS_FOLDER;

  return (
    <div className="space-y-3 px-0 py-0 text-[var(--app-ink)] sm:px-0">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">Gestión de archivos</h1>
      </div>

      <div className="app-surface-soft admin-overview-stat px-3 py-2">
        <div>
          <label className="mb-2 block text-sm font-medium text-[var(--app-muted)]">
            Carpeta activa
          </label>
          <select
            value={carpetaActiva}
            onChange={(event) => setCarpetaActiva(event.target.value as (typeof CARPETAS_BASE)[number])}
            className="w-full p-3"
          >
            {CARPETAS_BASE.map((carpeta) => (
              <option key={carpeta} value={carpeta}>
                {carpeta}
              </option>
            ))}
          </select>
        </div>


      </div>

      <div className="app-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{carpetaActiva}</p>
            <p className="mt-1 text-sm text-[var(--app-muted)]">
              {isGuestPhotoFolder
                ? "Misma galería que alimentan los invitados al subir fotos."
                : "Archivos internos de gestión del evento."}
            </p>
          </div>
          {!isGuestPhotoFolder ? (
            <>
              <button onClick={() => inputRef.current?.click()} className="app-button-primary">
                + Subir archivo
              </button>
              <input
                ref={inputRef}
                type="file"
                aria-label="Archivo para subir"
                className="hidden"
                onChange={handleInput}
              />
            </>
          ) : (
            <div className="rounded-full border border-[var(--app-line)] bg-[rgba(255,255,255,0.72)] px-4 py-3 text-sm text-[var(--app-muted)]">
              {guestPhotos.length} foto(s) compartidas por invitados
            </div>
          )}
        </div>
        {notice ? (
          <div role="status" className="mt-4 rounded-[18px] border border-[rgba(24,24,23,0.08)] bg-[rgba(255,255,255,0.72)] px-4 py-3 text-sm text-[var(--app-muted)]">
            {notice}
          </div>
        ) : null}
      </div>

      {isGuestPhotoFolder ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {guestPhotos.map((photo) => (
            <article key={photo.id} className="app-panel overflow-hidden">
              <img src={photo.dataUrl} alt={photo.name} className="h-32 w-full object-cover" />
              <div className="space-y-3 p-4">
                <div>
                  <p className="font-semibold break-words">{photo.name}</p>
                  <p className="mt-1 text-sm text-[var(--app-muted)]">
                    {photo.uploadedByName} · {formatPhotoDate(photo.createdAt)}
                  </p>
                </div>
                <p className="text-sm text-[var(--app-muted)]">
                  Tamaño: {(photo.size / 1024).toFixed(1)} KB
                </p>
                <div className="flex flex-wrap gap-2">
                  <FileActions dataUrl={photo.dataUrl} name={photo.name} className="app-button-secondary inline-flex text-sm" />
                  <button
                    type="button"
                    onClick={() => void handleDeleteGuestPhoto(photo)}
                    className="app-button-secondary inline-flex text-sm"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            </article>
          ))}

          {guestPhotos.length === 0 ? (
            <p className="text-lg text-[var(--app-muted)]">Todavía no hay fotos subidas por invitados.</p>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {internalFiles.map((archivo) => (
            <div key={archivo.id} className="app-panel flex flex-col gap-3 p-4">
              <div className="break-words text-lg font-semibold">{archivo.nombre}</div>
<AdminDisclosure title="Detalles y acciones">
              <div className="text-sm text-[var(--app-muted)]">Tipo: {archivo.tipo || "Desconocido"}</div>
              <div className="text-sm text-[var(--app-muted)]">Tamaño: {(archivo.tamaño / 1024).toFixed(1)} KB</div>
              <div className="text-sm text-[var(--app-muted)]">Fecha: {archivo.fecha}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <FileActions dataUrl={archivo.url} name={archivo.nombre} className="app-button-secondary inline-flex text-sm" />
                <button onClick={() => void borrarArchivo(archivo)} className="app-button-secondary text-sm">
                  Borrar
                </button>
              </div>

</AdminDisclosure>
            </div>
          ))}

          {internalFiles.length === 0 ? (
            <p className="text-lg text-[var(--app-muted)]">No hay archivos en esta carpeta.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
