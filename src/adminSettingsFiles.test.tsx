import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Ajustes from "./admin/Ajustes";
import Archivos from "./admin/Archivos";
import Ceremonia from "./admin/Ceremonia";
import { obtenerArchivos } from "./services/archivosService";
import { getCeremonyLayout } from "./services/ceremonyService";
import { activateEventScope, clearEventScope } from "./services/eventScopeService";
import { guardarFotoInvitado, obtenerFotosInvitados } from "./services/fotosService";
import { getWeddingSettings } from "./services/weddingSettingsService";

let root: Root;
let container: HTMLDivElement;

async function render(element: React.ReactNode) {
  const router = createMemoryRouter([{ path: "/w/:slug", element }], { initialEntries: ["/w/demo"] });
  await act(async () => { root.render(<RouterProvider router={router} />); });
}
const button = (text: string) =>
  [...container.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
async function click(text: string) {
  const element = button(text);
  if (!element) throw new Error(`No existe el botón ${text}`);
  await act(async () => { element.click(); });
}
function labelled(text: string) {
  const label = [...container.querySelectorAll("label")].find((item) => item.querySelector("span")?.textContent === text);
  const input = label?.querySelector<HTMLInputElement | HTMLSelectElement>("input, select");
  if (!input) throw new Error(`No existe el campo ${text}`);
  return input;
}
async function change(input: HTMLInputElement | HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, value);
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}
/** Simula elegir un archivo y devuelve si el campo quedó listo para elegir el mismo otra vez. */
async function choose(input: HTMLInputElement, file: File) {
  const reset = vi.fn();
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  Object.defineProperty(input, "value", { configurable: true, get: () => "C:\\fakepath\\x", set: reset });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await vi.waitFor(() => expect(reset).toHaveBeenCalledWith(""));
  await act(async () => {});
}
const fileInput = (label: string) => container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const big = (name: string, type: string) => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: 9 * 1024 * 1024 });
  return file;
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  activateEventScope({ eventId: "evt-demo", slug: "demo", coupleLabel: "Boda Demo", admin: true, token: null });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  clearEventScope();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("edición de Ajustes", () => {
  beforeEach(async () => {
    await render(<Ajustes />);
    await click("Expandir todo");
  });

  it("identifica los campos de la boda aunque ya tengan contenido", async () => {
    await change(labelled("Lugar o dirección"), "Finca de prueba");
    await change(labelled("Fecha de la boda"), "2027-06-12");
    await change(labelled("Hora de la boda"), "18:30");
    await click("Guardar cambios");
    expect(getWeddingSettings()).toMatchObject({ ubicacion: "Finca de prueba", fecha: "2027-06-12", hora: "18:30" });
  });

  it("avisa si la portada es demasiado grande o no es una imagen", async () => {
    await choose(fileInput("Archivo de portada"), big("foto.jpg", "image/jpeg"));
    expect(container.textContent).toContain("supera el máximo de 8 MB");
    await choose(fileInput("Archivo de portada"), new File(["x"], "lista.pdf", { type: "application/pdf" }));
    expect(container.textContent).toContain("Elige un archivo de imagen.");
  });

  it("avisa si falla el guardado y conserva los cambios pendientes", async () => {
    await change(labelled("Lugar o dirección"), "Finca de prueba");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("quota", "QuotaExceededError"); });
    await click("Guardar cambios");
    expect(container.textContent).toContain("No se han guardado los ajustes. No queda espacio");
    expect(container.textContent).toContain("Tienes cambios sin guardar.");
    expect(container.textContent).not.toContain("guardados correctamente");
  });

  it("no programa la apertura de mesas sin fecha", async () => {
    await change(labelled("Modo de visibilidad de mesas"), "scheduled");
    await click("Guardar cambios");
    expect(container.textContent).toContain("indica la fecha de apertura de mesas");
    expect(getWeddingSettings().mesasVisibilityMode).not.toBe("scheduled");
  });

  it("no ofrece botones que no hacen nada", () => {
    expect(button("Exportar datos")).toBeUndefined();
    expect(button("Reiniciar boda (vaciar todo)")).toBeUndefined();
  });
});

describe("edición de Archivos", () => {
  it("permite reintentar el mismo archivo y pide confirmación antes de borrar", async () => {
    await render(<Archivos />);
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    await choose(fileInput("Archivo para subir"), new File(["hola"], "contrato.txt", { type: "text/plain" }));
    await vi.waitFor(async () => expect(await obtenerArchivos()).toHaveLength(1));
    await click("Borrar");
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("contrato.txt"));
    expect(await obtenerArchivos()).toHaveLength(1);
    confirm.mockReturnValue(true);
    await click("Borrar");
    expect(await obtenerArchivos()).toHaveLength(0);
  });

  it("confirma y avisa si no se puede eliminar la foto de un invitado", async () => {
    await guardarFotoInvitado({
      id: "p", name: "brindis.png", type: "image/png", size: 4,
      dataUrl: "data:image/png;base64,iVBORw==", uploadedByName: "Ana", createdAt: 1,
    });
    await render(<Archivos />);
    await change(container.querySelector("select")!, "Fotos invitados");
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    await click("Eliminar");
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("brindis.png"));
    expect(await obtenerFotosInvitados()).toHaveLength(1);
    confirm.mockReturnValue(true);
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Sin conexión."); });
    await click("Eliminar");
    expect(container.querySelector('[role="status"]')?.textContent).toBe("Sin conexión.");
    setItem.mockRestore();
    await click("Eliminar");
    expect(await obtenerFotosInvitados()).toHaveLength(0);
  });
});

describe("filas de Ceremonia", () => {
  it("rechaza un croquis que bloquearía el navegador", async () => {
    await render(<Ceremonia />);
    await change(labelled("Filas izquierda"), "50000");
    await click("Guardar filas y asientos");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("El máximo es de 50 filas");
    expect(getCeremonyLayout().leftRows).toBe(6);
  });
});
