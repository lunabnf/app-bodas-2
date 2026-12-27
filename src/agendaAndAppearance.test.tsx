import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Agenda from "./admin/Agenda";
import AppLayout from "./layouts/AppLayout";
import { contrastRatio, getWeddingAccentStyle } from "./lib/weddingAccent";
import Home from "./pages/Home";
import { getGestionDocument } from "./services/gestionTasksService";
import { defaultWeddingSettings, saveWeddingSettings, type WeddingSettings } from "./services/weddingSettingsService";

let root: Root;
let container: HTMLDivElement;
let router: ReturnType<typeof createMemoryRouter>;

async function render(element: React.ReactNode) {
  router = createMemoryRouter(
    [{ path: "/w/:slug", element }, { path: "/otra", element: <p>Otra pantalla</p> }],
    { initialEntries: ["/w/demo"] },
  );
  await act(async () => { root.render(<RouterProvider router={router} />); });
}
function button(text: string) {
  return [...container.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
}
async function click(element: HTMLElement | undefined | null) {
  if (!element) throw new Error("No existe el elemento");
  await act(async () => { element.click(); });
}
async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const firstTask = () => container.querySelector<HTMLElement>("article:has(textarea)")!;
const titleInput = () => firstTask().querySelector<HTMLInputElement>("input:not([type])")!;
const storedTask = (id: string) => getGestionDocument().tasks.find((task) => task.id === id)!;
const saveGuestHome = (guestHome: Partial<WeddingSettings["guestHome"]>) =>
  saveWeddingSettings({ ...defaultWeddingSettings, guestHome: { ...defaultWeddingSettings.guestHome, ...guestHome } });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom no implementa los diálogos modales.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("guardado de la Agenda", () => {
  async function openAgenda() {
    await render(<Agenda />);
    const title = titleInput().value;
    return getGestionDocument().tasks.find((task) => task.title === title)!;
  }

  it("escribir no guarda nada hasta pulsar «Guardar cambios»", async () => {
    const task = await openAgenda();
    const write = vi.spyOn(Storage.prototype, "setItem");
    await type(titleInput(), "Reservar");
    await type(titleInput(), "Reservar florista");
    await type(firstTask().querySelector("textarea")!, "Pedir dos presupuestos");
    expect(write).not.toHaveBeenCalled();
    expect(storedTask(task.id).title).toBe(task.title);

    await click(button("Guardar cambios"));
    expect(storedTask(task.id)).toMatchObject({ title: "Reservar florista", notes: "Pedir dos presupuestos" });
    expect(button("Guardar cambios")).toBeUndefined();
  });

  it("las fechas esperan también al guardado", async () => {
    const task = await openAgenda();
    const before = getGestionDocument().guestOpeningDate;
    const opening = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    await type(opening, "2027-03-01");
    await type(firstTask().querySelector<HTMLInputElement>('input[type="date"]')!, "2027-02-01");
    expect(getGestionDocument().guestOpeningDate).toBe(before);
    await click(button("Guardar cambios"));
    expect(getGestionDocument().guestOpeningDate).toBe("2027-03-01");
    expect(storedTask(task.id).dueDate).toBe("2027-02-01");
  });

  it("marcar una tarea guarda al momento, salvo con textos a medias", async () => {
    const task = await openAgenda();
    const checkbox = () => firstTask().querySelector<HTMLInputElement>('input[type="checkbox"]');
    await click(checkbox());
    expect(storedTask(task.id).completed).toBe(true);

    await type(titleInput(), "A medias");
    await click(checkbox());
    expect(storedTask(task.id)).toMatchObject({ title: task.title, completed: true });
    await click(button("Guardar cambios"));
    expect(storedTask(task.id)).toMatchObject({ title: "A medias", completed: false });
  });

  it("no guarda una tarea sin título", async () => {
    const task = await openAgenda();
    await type(titleInput(), " ");
    await click(button("Guardar cambios"));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("sin título");
    expect(storedTask(task.id).title).toBe(task.title);
  });

  it("si el guardado falla, conserva lo escrito y lo explica", async () => {
    await openAgenda();
    await type(titleInput(), "No perder esto");
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Sin espacio"); });
    await click(button("Guardar cambios"));
    write.mockRestore();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Sin espacio");
    expect(titleInput().value).toBe("No perder esto");
    expect(button("Guardar cambios")).toBeDefined();
  });

  it("avisa antes de salir con cambios sin guardar", async () => {
    await openAgenda();
    await type(titleInput(), "Sin guardar");
    await act(async () => { await router.navigate("/otra"); });
    expect(router.state.location.pathname).toBe("/w/demo");
    expect(container.querySelector("dialog")?.open).toBe(true);
  });
});

describe("ajustes visuales en la web de invitados", () => {
  it("aplica el color elegido y conserva el estilo original con el blanco inicial", async () => {
    saveWeddingSettings({ ...defaultWeddingSettings, color: "#7a1f3d" });
    await render(<AppLayout />);
    const shell = () => container.querySelector<HTMLElement>(".app-shell")!;
    expect(shell().style.getPropertyValue("--wedding-accent")).toBe("#7a1f3d");

    await act(async () => root.unmount());
    root = createRoot(container);
    saveWeddingSettings(defaultWeddingSettings);
    await render(<AppLayout />);
    expect(shell().style.getPropertyValue("--wedding-accent")).toBe("");
  });

  it("elige un texto legible sobre cualquier color e ignora valores inválidos", () => {
    for (const color of ["#000000", "#7a1f3d", "#777777", "#ff0000", "#fce4ec", "#ffff00"]) {
      const style = getWeddingAccentStyle(color) as Record<string, string>;
      expect(contrastRatio(color, style["--wedding-accent-ink"]!)).toBeGreaterThan(4);
    }
    expect(getWeddingAccentStyle("red; x")).toEqual({});
  });

  it("muestra el bloque secundario solo si está activado y tiene texto propio", async () => {
    await render(<Home />);
    expect(container.textContent).not.toContain("Qué resuelve");

    const own = { bloqueSecundarioTitulo: "Regalos", bloqueSecundarioTexto: "Vuestra compañía es suficiente." };
    saveGuestHome(own);
    await render(<Home />);
    expect(container.textContent).toContain("Regalos");
    expect(container.textContent).toContain(own.bloqueSecundarioTexto);

    saveGuestHome({ ...own, mostrarBloqueSecundario: false });
    await render(<Home />);
    expect(container.textContent).not.toContain("Regalos");
  });
});
