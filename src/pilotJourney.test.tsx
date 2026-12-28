import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Ajustes from "./admin/Ajustes";
import AlojamientoAdmin from "./admin/AlojamientoAdmin";
import Archivos from "./admin/Archivos";
import ChatAdmin from "./admin/ChatAdmin";
import Mesas from "./admin/Mesas";
import Presupuesto from "./admin/Presupuesto";
import { createEmptyLodgingDraft } from "./application/adminCatalogService";
import { loadGuestsAdminData } from "./application/adminGuestsService";
import { getGuestSummary } from "./application/guestSummaryService";
import type { Guest } from "./domain/guest";
import Alojamientos from "./pages/Alojamientos";
import Chat from "./pages/Chat";
import Desplazamientos from "./pages/Desplazamientos";
import MiResumen from "./pages/MiResumen";
import Musica from "./pages/Musica";
import { guardarAlojamiento } from "./services/alojamientosService";
import { guardarInvitados, obtenerInvitados } from "./services/invitadosService";
import {
  createBaseInvitationForHolderGuest,
  processInvitationRsvp,
  updateCompanionPersonalData,
} from "./services/invitationWorkflowService";
import { obtenerMesas } from "./services/mesasService";
import { useAuth } from "./store/useAuth";

let root: Root;
let container: HTMLDivElement;
const session = { token: "holder-1", nombre: "Ana", tipo: "Adulto" as const, grupoTipo: "otros" as const };

async function render(element: React.ReactNode) {
  const router = createMemoryRouter([{ path: "/w/:slug", element }], { initialEntries: ["/w/demo"] });
  await act(async () => root.render(<RouterProvider router={router} />));
}
async function click(text: string) {
  const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
  if (!button) throw new Error(`No existe el botón ${text}`);
  await act(async () => button.click());
}
async function type(selector: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(selector)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function confirmWithCompanion() {
  const holder: Guest = {
    id: "1",
    token: session.token,
    nombre: "Ana",
    tipo: "Adulto",
    grupo: "",
    grupoTipo: "otros",
    estado: "pendiente",
    esAdulto: true,
    invitationToken: session.token,
    invitationRole: "titular",
  };
  await guardarInvitados([holder]);
  await createBaseInvitationForHolderGuest(holder);
  const adult = (fullName: string) => ({ fullName, hasAllergy: false, allergies: [] });
  await processInvitationRsvp({
    holderToken: session.token,
    holderName: "Ana",
    attending: "si",
    adults: [adult("Ana"), adult("Bea")],
    children: [],
  });
  useAuth.setState({ invitado: session });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  useAuth.setState({ invitado: null });
  vi.unstubAllGlobals();
});

it.each([
  ["Ajustes", Ajustes],
  ["Archivos", Archivos],
  ["Salas de chat", ChatAdmin],
  ["Mesas", Mesas],
  ["Presupuesto", Presupuesto],
  ["Música", Musica],
  ["Chat", Chat],
])("todos los campos de %s tienen nombre accesible", async (_name, Page) => {
  await confirmWithCompanion();
  await render(<Page />);
  const fields = [...container.querySelectorAll<HTMLInputElement>("input:not(.hidden), select, textarea")];
  expect(fields.length).toBeGreaterThan(0);
  const unnamed = fields.filter(
    (field) =>
      !field.getAttribute("aria-label") && ![...(field.labels ?? [])].some((label) => label.textContent?.trim())
  );
  expect(unnamed.map((field) => field.outerHTML)).toEqual([]);
});

it("precios y distancias se leen con coma decimal en la web y en el panel", async () => {
  await guardarAlojamiento({
    ...createEmptyLodgingDraft(),
    nombre: "Hostal Prueba",
    municipio: "Toledo",
    distanciaKm: 2.5,
    precioDesde: 89.9,
  });
  for (const Page of [Alojamientos, AlojamientoAdmin]) {
    await render(<Page />);
    expect(container.textContent).toContain("2,5 km");
    expect(container.textContent).toContain("Desde 89,9 EUR");
  }
});

it("el resumen usa el nombre que el acompañante corrigió en su ficha", async () => {
  await confirmWithCompanion();
  const token = (await obtenerInvitados()).find((guest) => guest.nombre === "Bea")!.token;
  await updateCompanionPersonalData({ guestToken: token, nombre: "Beatriz", alergias: [] });
  const summary = await getGuestSummary(session, "demo");
  expect(JSON.stringify(summary)).toContain("Beatriz");
  await render(<MiResumen />);
  expect(container.textContent).toContain("Ana, Beatriz");
});

it("guardar el transporte lo anuncia y el resumen muestra el sentido del viaje", async () => {
  await confirmWithCompanion();
  await render(<Desplazamientos />);
  const direction = [...container.querySelectorAll("select")].find((select) =>
    [...select.options].some((option) => option.value === "ambas")
  )!;
  await act(async () => {
    direction.value = "ambas";
    direction.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click("Guardar mi situación");
  expect([...container.querySelectorAll('[role="status"]')].map((item) => item.textContent)).toContain(
    "Cambios guardados."
  );
  await render(<MiResumen />);
  expect(container.textContent).toContain("Ida y vuelta · 1 persona(s)");
});

it("las plazas de una mesa se pueden vaciar y teclear de nuevo", async () => {
  await render(<Mesas />);
  const field = () => container.querySelector<HTMLInputElement>('[aria-label="Plazas de la mesa"]')!;
  await type('[aria-label="Plazas de la mesa"]', "");
  expect(field().value).toBe("");
  await type('[aria-label="Plazas de la mesa"]', "8");
  await click("Crear mesa");
  expect((await obtenerMesas()).slice(-1)[0]?.capacidad).toBe(8);
});

it("abrir el panel de la demo después de confirmar conserva la respuesta y los datos de ejemplo", async () => {
  await confirmWithCompanion();
  const { invitados, mesas } = await loadGuestsAdminData();
  expect(invitados.map((guest) => guest.nombre)).toEqual(["Ana", "Bea", "Ana Luna", "Carlos Ruiz", "María Pérez"]);
  expect(new Set(invitados.map((guest) => guest.id)).size).toBe(5);
  expect(mesas).toHaveLength(3);
  expect((await loadGuestsAdminData()).invitados).toHaveLength(5);
});

it("el chat no dice que faltan salas mientras se cargan", async () => {
  const seen: string[] = [];
  const observer = new MutationObserver(() => seen.push(container.textContent ?? ""));
  observer.observe(container, { childList: true, subtree: true, characterData: true });
  await render(<Chat />);
  observer.disconnect();
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.join()).not.toContain("No tienes salas");
  expect(container.textContent).toContain("General");
});
