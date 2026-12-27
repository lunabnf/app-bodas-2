import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AlojamientoAdmin from "./admin/AlojamientoAdmin";
import Archivos from "./admin/Archivos";
import DesplazamientoAdmin from "./admin/DesplazamientoAdmin";
import DesplazamientosPage from "./pages/Desplazamientos";
import Fotos from "./pages/Fotos";
import { obtenerAlojamientos } from "./services/alojamientosService";
import { scopedStorageKey } from "./services/eventScopeService";
import { obtenerSolicitudesTransportePorInvitado, obtenerTransportes } from "./services/transporteService";
import { useAuth } from "./store/useAuth";

let root: Root;
let container: HTMLDivElement;

async function render(element: React.ReactNode) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/w/demo"]}>
        <Routes><Route path="/w/:slug" element={element} /></Routes>
      </MemoryRouter>
    );
  });
}
function button(text: string, scope: ParentNode = container) {
  const found = [...scope.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
  if (!found) throw new Error(`No existe el botón ${text}`);
  return found;
}
async function click(element: HTMLElement) {
  await act(async () => { element.click(); });
}
async function type(placeholder: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
/** Escribe carácter a carácter sobre lo que muestra el campo, como un teclado. */
async function typeKeys(placeholder: string, keys: string) {
  for (const key of keys) await type(placeholder, fieldValue(placeholder) + key);
}
function fieldValue(placeholder: string) {
  return container.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)!.value;
}
function card(title: string) {
  const heading = [...container.querySelectorAll("article h3")].find((item) => item.textContent === title);
  return heading!.closest("article")!;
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

describe("pantallas de logística", () => {
  it("edita un alojamiento sin duplicarlo", async () => {
    localStorage.setItem(scopedStorageKey("wedding.alojamientos"), JSON.stringify([{ id: "h", nombre: "Hotel" }]));
    await render(<AlojamientoAdmin />);
    await click(button("Editar"));
    expect(container.textContent).toContain("Editando Hotel");
    await type("Nombre", "Hotel nuevo");
    await click(button("Guardar alojamiento"));
    expect((await obtenerAlojamientos()).map((item) => [item.id, item.nombre])).toEqual([["h", "Hotel nuevo"]]);
    expect(container.textContent).toContain("Nuevo alojamiento");
  });

  it("guarda decimales y varias imágenes tecleados en un alojamiento", async () => {
    await render(<AlojamientoAdmin />);
    await type("Nombre", "Hotel");
    await typeKeys("Distancia a la boda (km)", "1.05");
    await typeKeys("Precio orientativo desde", "89,5x");
    await typeKeys("URLs de imagen separadas por comas", "a.jpg, b.jpg");
    await click(button("Guardar alojamiento"));
    expect(await obtenerAlojamientos()).toMatchObject([
      { distanciaKm: 1.05, precioDesde: 89.5, images: ["a.jpg", "b.jpg"] },
    ]);
    expect(fieldValue("Distancia a la boda (km)")).toBe("");
    expect(fieldValue("URLs de imagen separadas por comas")).toBe("");

    await click(button("Editar"));
    expect(fieldValue("Precio orientativo desde")).toBe("89,5");
    expect(fieldValue("URLs de imagen separadas por comas")).toBe("a.jpg, b.jpg");
    await type("Precio orientativo desde", "");
    await click(button("Guardar alojamiento"));
    expect((await obtenerAlojamientos())[0]).not.toHaveProperty("precioDesde");
  });

  it("guarda el precio con decimales de un trayecto", async () => {
    await render(<DesplazamientoAdmin />);
    await click(button("Editar", card("Bus hoteles centro -> finca")));
    await type("Precio opcional", "");
    await typeKeys("Precio opcional", "7,25");
    await click(button("Guardar trayecto"));
    const trip = (await obtenerTransportes()).find((item) => item.titulo === "Bus hoteles centro -> finca");
    expect(trip?.precioOpcional).toBe(7.25);
  });

  it("edita y elimina un trayecto desde el panel", async () => {
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    await render(<DesplazamientoAdmin />);
    const title = "Bus hoteles centro -> finca";
    expect(card(title).textContent).toContain("2 de 52 plazas ocupadas");
    await click(button("Editar", card(title)));
    await type("Título", "Bus editado");
    await click(button("Guardar trayecto"));
    expect(await obtenerTransportes()).toHaveLength(3);

    await click(button("Eliminar", card("Bus editado")));
    expect(await obtenerTransportes()).toHaveLength(3);
    await click(button("Eliminar", card("Bus editado")));
    expect((await obtenerTransportes()).map((item) => item.titulo)).not.toContain("Bus editado");
    expect(container.textContent).toContain("Carmen Mora");
  });

  it("el invitado reserva dos trayectos y conserva su perfil", async () => {
    useAuth.setState({ invitado: { token: "ana", nombre: "Ana", tipo: "Adulto", grupoTipo: "otros", esAdulto: true } });
    await render(<DesplazamientosPage />);
    await type("Salgo desde", "Hotel Ana");
    await click(button("Guardar mi situación"));
    await click(button("Solicitar plaza", card("Bus hoteles centro -> finca")));
    await click(button("Solicitar plaza", card("Transfer estación AVE -> ceremonia")));
    expect(container.querySelectorAll('[role="alert"]')).toHaveLength(0);
    expect(card("Bus hoteles centro -> finca").textContent).toContain("49 plazas restantes");
    const own = await obtenerSolicitudesTransportePorInvitado("ana");
    expect(own.map((item) => [item.transportId, item.origin])).toEqual([
      ["", "Hotel Ana"], ["trip-bus-hotel-ida", "Hotel Ana"], ["trip-transfer-estacion", "Hotel Ana"],
    ]);
  });

  it("ofrece Descargar para cualquier archivo y Ver solo si es visualizable", async () => {
    const file = (id: string, tipo: string) => ({
      id, nombre: id, tipo, tamaño: 4, url: `data:${tipo || "application/octet-stream"};base64,UEsDBA==`,
      carpeta: "General", fecha: "1/1/2027",
    });
    localStorage.setItem(scopedStorageKey("wedding.archivos"), JSON.stringify([
      file("a.docx", "application/msword"), file("b.pdf", "application/pdf"), file("c", ""),
    ]));
    await render(<Archivos />);
    const labels = [...container.querySelectorAll("button[aria-label]")].map((item) => item.getAttribute("aria-label"));
    expect(labels).toEqual(["Descargar a.docx", "Ver b.pdf", "Descargar b.pdf", "Descargar c"]);
  });

  it("la galería no enlaza a URLs data:", async () => {
    localStorage.setItem(scopedStorageKey("wedding.fotos.invitados"), JSON.stringify([
      { id: "p", name: "p.png", type: "image/png", size: 4, dataUrl: "data:image/png;base64,iVBORw==", uploadedByName: "Ana", createdAt: 1 },
    ]));
    await render(<Fotos />);
    expect(container.querySelector('a[href^="data:"]')).toBeNull();
    expect(button("Ver")).toBeTruthy();
    expect(button("Descargar")).toBeTruthy();
  });
});
