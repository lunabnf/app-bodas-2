import { persistentAction } from "../services/eventPersistenceService";
import { useEffect, useMemo, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { useParams } from "react-router-dom";
import type { Guest, GuestStatus, GuestType } from "../domain/guest";
import {
  createEmptyGuestDraft,
  createGuest as createGuestUnpersisted,
  mapInvitationSummaryByGuest,
  type GuestDraft,
  loadGuestsAdminData,
  removeGuest as removeGuestUnpersisted,
} from "../application/adminGuestsService";
const createGuest = persistentAction(createGuestUnpersisted);
const removeGuest = persistentAction(removeGuestUnpersisted);


export default function Invitados() {
  const { slug } = useParams();
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [invitados, setInvitados] = useState<Guest[]>([]);
  const [mostrarModal, setMostrarModal] = useState(false);
  const [nuevoInvitado, setNuevoInvitado] = useState<GuestDraft>(createEmptyGuestDraft());

  const [mostrarQR, setMostrarQR] = useState(false);
  const [invitadoQR, setInvitadoQR] = useState<Guest | null>(null);
  const [invitationSummaryByGuest, setInvitationSummaryByGuest] = useState<
    Record<string, { invitationStatus: string; activeAttendees: number; responseCount: number }>
  >({});

  useEffect(() => {
    void loadGuestsAdminData().then(({ invitados: loadedInvitados }) => {
      setInvitados(loadedInvitados);
      setInvitationSummaryByGuest(mapInvitationSummaryByGuest(loadedInvitados));
    });
  }, []);

  const rsvpBaseUrl = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const resolvedSlug = slug ?? "demo";
    return `${origin}/w/${resolvedSlug}/rsvp`;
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

  const abrirModal = () => {
    setNuevoInvitado(createEmptyGuestDraft());
    setMostrarModal(true);
  };

  const guardarInvitado = async () => {
    const invitadoAGuardar = await createGuest(invitados, nuevoInvitado);
    if (!invitadoAGuardar) {
      return;
    }
    const updated = [...invitados, invitadoAGuardar];
    setInvitados(updated);
    setInvitationSummaryByGuest(mapInvitationSummaryByGuest(updated));
    setMostrarModal(false);
    setNuevoInvitado(createEmptyGuestDraft());
  };

  return (
    <div className="bg-black/40 px-4 py-4 text-white backdrop-blur-md sm:px-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold text-pink-400 sm:text-3xl">Gestión de invitados</h1>
        <button onClick={abrirModal} className="bg-pink-500 hover:bg-pink-400 text-white px-4 py-2 rounded-md transition">
          + Añadir invitado
        </button>
      </div>

      {/* Resumen */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <div className="bg-white/10 p-4 rounded-lg border border-white/10 text-center">
          <p className="text-lg font-semibold text-green-400">Confirmados</p>
          <p className="text-2xl font-bold">{invitados.filter(i => i.estado === "confirmado").length}</p>
        </div>
        <div className="bg-white/10 p-4 rounded-lg border border-white/10 text-center">
          <p className="text-lg font-semibold text-yellow-400">Pendientes</p>
          <p className="text-2xl font-bold">{invitados.filter(i => i.estado === "pendiente").length}</p>
        </div>
        <div className="bg-white/10 p-4 rounded-lg border border-white/10 text-center">
          <p className="text-lg font-semibold text-red-400">Rechazados</p>
          <p className="text-2xl font-bold">{invitados.filter(i => i.estado === "rechazado").length}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mb-8">
        {Object.entries(resumenGrupos).map(([grupo, cantidad]) => (
          <div key={grupo} className="bg-white/10 p-3 rounded-lg border border-white/10 text-center">
            <p className="capitalize text-sm text-white/70">{grupo.replace("_", " ")}</p>
            <p className="text-2xl font-bold text-pink-400">{cantidad}</p>
          </div>
        ))}
      </div>

      {/* Filtros */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        <input
          type="text"
          placeholder="Buscar por nombre..."
          className="w-full sm:w-1/3 bg-white/10 border border-white/20 rounded-md p-2 text-white placeholder-white/50 focus:ring-2 focus:ring-pink-400"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <select
          className="w-full bg-white/10 border border-white/20 rounded-md p-2 text-white focus:ring-2 focus:ring-pink-400 sm:w-auto"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
        >
          <option value="todos">Todos</option>
          <option value="confirmado">Confirmados</option>
          <option value="pendiente">Pendientes</option>
          <option value="rechazado">Rechazados</option>
        </select>
      </div>

      {/* Tabla de invitados */}
      <div className="overflow-x-auto">
        <table className="min-w-[760px] w-full text-left border-collapse">
          <thead>
            <tr className="bg-white/10">
              <th className="p-3 border-b border-white/10">Nombre</th>
              <th className="p-3 border-b border-white/10">Tipo</th>
              <th className="p-3 border-b border-white/10">Grupo</th>
              <th className="p-3 border-b border-white/10">Estado</th>
              <th className="p-3 border-b border-white/10">Invitación</th>
              <th className="p-3 border-b border-white/10">Asistentes</th>
              <th className="p-3 border-b border-white/10">Mesa</th>
              <th className="p-3 border-b border-white/10">QR</th>
              <th className="p-3 border-b border-white/10">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {invitadosFiltrados.map((inv) => (
              <tr key={inv.id} className="hover:bg-white/5 transition">
                <td className="p-3 border-b border-white/10">{inv.nombre}</td>
                <td className="p-3 border-b border-white/10">{inv.tipo}</td>
                <td className="p-3 border-b border-white/10">{inv.grupo}</td>
                <td className="p-3 border-b border-white/10 capitalize">{inv.estado}</td>
                <td className="p-3 border-b border-white/10 capitalize">
                  {invitationSummaryByGuest[inv.token]?.invitationStatus ?? "pendiente"}
                </td>
                <td className="p-3 border-b border-white/10">
                  {invitationSummaryByGuest[inv.token]?.activeAttendees ??
                    (inv.estado === "confirmado" ? 1 : 0)}
                </td>
                <td className="p-3 border-b border-white/10">{inv.mesa || "-"}</td>
                <td className="p-3 border-b border-white/10">
                  <button
                    onClick={() => {
                      setInvitadoQR(inv);
                      setMostrarQR(true);
                    }}
                    className="bg-pink-400 text-black px-2 py-1 rounded text-sm hover:bg-pink-300 transition"
                  >
                    Ver QR
                  </button>
                </td>
                <td className="p-3 border-b border-white/10">
                  <button className="bg-blue-500 hover:bg-blue-400 text-white px-2 py-1 rounded text-sm mr-2">
                    Editar
                  </button>
                  <button
                    onClick={async () => {
                      await removeGuest(inv.token, inv.nombre);
                      const { invitados: loadedInvitados } = await loadGuestsAdminData();
                      setInvitados(loadedInvitados);
                      setInvitationSummaryByGuest(mapInvitationSummaryByGuest(loadedInvitados));
                    }}
                    className="bg-red-500 hover:bg-red-400 text-white px-2 py-1 rounded text-sm"
                  >
                    {inv.invitationRole !== "acompanante" ? "Cancelar" : "Eliminar"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Acciones en lote */}
      <div className="mt-8 flex flex-wrap gap-4">
        <button className="bg-green-500 hover:bg-green-400 text-white px-4 py-2 rounded-md transition">
          Exportar lista (CSV)
        </button>
        <button className="bg-pink-500 hover:bg-pink-400 text-white px-4 py-2 rounded-md transition">
          Generar QRs
        </button>
        <button className="bg-yellow-500 hover:bg-yellow-400 text-black px-4 py-2 rounded-md transition">
          Enviar recordatorios
        </button>
      </div>

      {/* Modal */}
      {mostrarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg bg-white bg-opacity-90 p-6 text-black backdrop-blur-md">
            <h2 className="text-2xl font-bold mb-4">Añadir nuevo invitado</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                guardarInvitado();
              }}
            >
              <div className="mb-4">
                <label className="block mb-1 font-semibold">Nombre</label>
                <input
                  type="text"
                  className="w-full border border-gray-300 rounded px-3 py-2"
                  value={nuevoInvitado.nombre}
                  onChange={(e) => setNuevoInvitado({ ...nuevoInvitado, nombre: e.target.value })}
                  required
                />
              </div>
                  <div className="mb-4">
                    <label className="block mb-1 font-semibold">Tipo</label>
                    <select
                      className="w-full border border-gray-300 rounded px-3 py-2"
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
              </div>
              <div className="mb-4">
                <label className="block mb-1 font-semibold">Grupo</label>
                <input
                  type="text"
                  className="w-full border border-gray-300 rounded px-3 py-2"
                  value={nuevoInvitado.grupo}
                  onChange={(e) => setNuevoInvitado({ ...nuevoInvitado, grupo: e.target.value })}
                  required
                />
              </div>
              <div className="mb-4">
                <label className="block mb-1 font-semibold">Tipo de grupo</label>
                <select
                  className="w-full border border-gray-300 rounded px-3 py-2"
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
              </div>
              <div className="mb-4">
                <label className="block mb-1 font-semibold">Estado</label>
                <select
                  className="w-full border border-gray-300 rounded px-3 py-2"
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
              </div>
              <div className="mb-4">
                <label className="block mb-1 font-semibold">Mesa (opcional)</label>
                <input
                  type="text"
                  className="w-full border border-gray-300 rounded px-3 py-2"
                  value={nuevoInvitado.mesa || ""}
                  onChange={(e) => setNuevoInvitado({ ...nuevoInvitado, mesa: e.target.value })}
                />
              </div>
              <div className="mb-4">
                <label className="block mb-1 font-semibold">Edad (opcional)</label>
                <input
                  type="number"
                  min="0"
                  className="w-full border border-gray-300 rounded px-3 py-2"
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
              </div>
              <div className="flex justify-end gap-4">
                <button
                  type="button"
                  onClick={() => setMostrarModal(false)}
                  className="px-4 py-2 rounded bg-gray-300 hover:bg-gray-400"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-pink-500 hover:bg-pink-400 text-white"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {mostrarQR && invitadoQR && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-60 p-4">
          <div className="w-full max-w-[320px] rounded-lg bg-white bg-opacity-90 p-6 text-center text-black shadow-xl backdrop-blur-md">
            <h2 className="text-xl font-bold mb-3">QR de {invitadoQR.nombre}</h2>
            <QRCodeCanvas
              value={`${rsvpBaseUrl}/${encodeURIComponent(invitadoQR.token)}`}
              size={200}
              bgColor="#ffffff"
              fgColor="#000000"
              includeMargin={true}
            />
            <p className="text-sm text-gray-700 mt-3 break-all">
              {rsvpBaseUrl}/{invitadoQR.token}
            </p>
            <button
              onClick={() => setMostrarQR(false)}
              className="mt-4 px-4 py-2 bg-pink-500 text-white rounded hover:bg-pink-400"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
