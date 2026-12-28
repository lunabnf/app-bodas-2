import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "./admin/AdminLayout";
import Agenda from "./admin/Agenda";
import AlojamientoAdmin from "./admin/AlojamientoAdmin";
import Checklist from "./admin/Checklist";
import DesplazamientoAdmin from "./admin/DesplazamientoAdmin";
import ProgramaAdmin from "./admin/ProgramaAdmin";
import Navbar from "./components/Navbar";
import Alojamientos from "./pages/Alojamientos";
import Desplazamientos from "./pages/Desplazamientos";
import MarketingCreateEvent from "./pages/MarketingCreateEvent";
import { scopedStorageKey } from "./services/eventScopeService";
import { getWeddingProgram, saveWeddingProgram, createEmptyProgramItem } from "./services/programaService";

let root: Root;
let container: HTMLDivElement;

async function render(element: React.ReactNode, path = "/w/demo") {
  const router = createMemoryRouter([{ path: "/w/:slug/*", element }], { initialEntries: [path] });
  await act(async () => { root.render(<RouterProvider router={router} />); });
}
function button(text: string) {
  const found = [...container.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
  if (!found) throw new Error(`No existe el botón ${text}`);
  return found;
}
async function click(element: HTMLElement) {
  await act(async () => { element.click(); });
}
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function titleInputs() {
  return [...container.querySelectorAll("label")]
    .filter((label) => label.querySelector("span")?.textContent === "Título")
    .map((label) => label.querySelector("input")!);
}
function unlabelledFields() {
  return [...container.querySelectorAll<HTMLInputElement>("input, select, textarea")]
    .filter((field) => !field.labels?.length && !field.getAttribute("aria-label"));
}
const savedTitles = () => getWeddingProgram().map((item) => item.titulo);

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
  vi.unstubAllGlobals();
});

describe("menús en móvil", () => {
  it("el menú de invitados enlaza con Mesas, Chat y Fotos", async () => {
    await render(<Navbar />);
    const links = [...container.querySelectorAll("#guest-mobile-menu a")].map((link) => link.getAttribute("href"));
    expect(links).toEqual(expect.arrayContaining(["/w/demo/mesas", "/w/demo/chat", "/w/demo/fotos"]));
  });

  it("el menú de invitados solo marca como activa la página abierta", async () => {
    await render(<Navbar />, "/w/demo/mesas");
    const active = [...container.querySelectorAll('#guest-mobile-menu [aria-current="page"]')];
    expect(active.map((link) => link.textContent)).toEqual(["Mesas"]);
  });

  it("el menú del panel solo es alcanzable abierto y Escape devuelve el foco al botón", async () => {
    await render(<AdminLayout />);
    const menu = container.querySelector<HTMLElement>("#admin-menu")!;
    const toggle = container.querySelector<HTMLButtonElement>('[aria-controls="admin-menu"]')!;
    // jsdom no aplica Tailwind: se comprueban las clases que ocultan el menú y lo mantienen en escritorio.
    expect([...menu.classList]).toEqual(expect.arrayContaining(["invisible", "md:visible"]));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    await click(toggle);
    expect(menu.classList.contains("invisible")).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-label")).toBe("Cerrar menú del panel");

    // Los hijos directos de .app-admin-shell pierden fixed y z-index por index.css.
    expect(toggle.parentElement).toBe(menu.parentElement);
    await click(menu.parentElement!.querySelector<HTMLElement>("[data-menu-backdrop]")!);
    expect(menu.classList.contains("invisible")).toBe(true);
    await click(toggle);

    menu.querySelector("a")!.focus();
    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(menu.classList.contains("invisible")).toBe(true);
    expect(document.activeElement).toBe(toggle);
  });
});

describe("etiquetas de formularios", () => {
  it.each([
    ["Agenda", <Agenda />, 50],
    ["Check-list", <Checklist />, 3],
    ["Crear boda", <MarketingCreateEvent />, 4],
    ["Alojamientos del panel", <AlojamientoAdmin />, 20],
    ["Desplazamientos del panel", <DesplazamientoAdmin />, 22],
    ["Alojamientos de invitados", <Alojamientos />, 2],
    ["Desplazamientos de invitados", <Desplazamientos />, 10],
  ])("todos los campos de %s tienen nombre accesible", async (_name, element, minimum) => {
    localStorage.setItem(scopedStorageKey("wedding.alojamientos"), JSON.stringify([{ id: "h", nombre: "Hotel" }]));
    await render(element);
    expect(container.querySelectorAll("input, select, textarea").length).toBeGreaterThanOrEqual(minimum);
    expect(unlabelledFields()).toEqual([]);
  });
});

describe("alta de eventos del programa", () => {
  it("un evento nuevo no se guarda hasta tener título y pulsar Guardar", async () => {
    await render(<ProgramaAdmin />);
    await click(button("Añadir evento"));
    expect(titleInputs()).toHaveLength(1);
    expect(document.activeElement).toBe(titleInputs()[0]);
    expect(savedTitles()).toEqual([]);

    await click(button("Guardar programa"));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Pon un título al evento 1");
    expect(savedTitles()).toEqual([]);

    await type(titleInputs()[0]!, "Ceremonia");
    expect(savedTitles()).toEqual([]);
    await click(button("Guardar programa"));
    expect(savedTitles()).toEqual(["Ceremonia"]);
  });

  it("ordenar o eliminar con un evento a medias no lo publica", async () => {
    vi.stubGlobal("confirm", () => true);
    saveWeddingProgram([
      { ...createEmptyProgramItem(0), titulo: "Banquete", hora: "14:00" },
      { ...createEmptyProgramItem(1), titulo: "Ceremonia", hora: "12:00" },
    ]);
    await render(<ProgramaAdmin />);
    await click(button("Añadir evento"));
    await click(button("Ordenar por hora"));
    expect(titleInputs().map((input) => input.value)).toEqual(["Ceremonia", "Banquete", ""]);
    expect(savedTitles()).toEqual(["Banquete", "Ceremonia"]);

    const remove = [...container.querySelectorAll("button")].filter((item) => item.textContent?.trim() === "Eliminar");
    await click(remove[2]!);
    await click(button("Guardar programa"));
    expect(savedTitles()).toEqual(["Ceremonia", "Banquete"]);
  });

  it("sin cambios pendientes, ordenar y mover cambian el orden y se guardan al momento", async () => {
    saveWeddingProgram([
      { ...createEmptyProgramItem(0), titulo: "Banquete", hora: "14:00" },
      { ...createEmptyProgramItem(1), titulo: "Ceremonia", hora: "12:00" },
    ]);
    await render(<ProgramaAdmin />);
    await click(button("Ordenar por hora"));
    expect(savedTitles()).toEqual(["Ceremonia", "Banquete"]);
    await click(button("Bajar"));
    expect(savedTitles()).toEqual(["Banquete", "Ceremonia"]);
  });
});
