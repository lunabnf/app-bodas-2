import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InvitadosAdminPage from "./admin/InvitadosAdminPage";
import type { Guest } from "./domain/guest";
import type { Table } from "./domain/table";
import { guardarInvitados, obtenerInvitados } from "./services/invitadosService";
import { guardarMesas, obtenerMesas } from "./services/mesasService";

let root: Root;
let container: HTMLDivElement;

const guest = (id: string, nombre: string, extra: Partial<Guest> = {}): Guest => ({
  id, token: id, nombre, tipo: "Adulto", grupo: "Amigos", grupoTipo: "otros", estado: "confirmado",
  invitationToken: id, invitationRole: "titular", ...extra,
});
const table = (id: string, nombre: string, capacidad: number, invitadosTokens: string[] = []): Table => ({
  id, nombre, capacidad, invitadosTokens, tipoMesa: "redonda", orden: Number(id),
  templateCategory: "personalizado", collapsed: false, captainToken: null,
});

async function open(guests: Guest[], tables: Table[]) {
  await guardarInvitados(guests);
  await guardarMesas(tables);
  const router = createMemoryRouter([{ path: "/w/:slug/*", element: <InvitadosAdminPage /> }], { initialEntries: ["/w/demo/admin"] });
  await act(async () => { root.render(<RouterProvider router={router} />); });
}
async function set(field: Element | null | undefined, value: string) {
  if (!field) throw new Error("No existe el campo");
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}
async function click(element: HTMLElement | null | undefined) {
  if (!element) throw new Error("No existe el elemento");
  await act(async () => { element.click(); });
}
const tableSelect = (name: string) => container.querySelector<HTMLSelectElement>(`select[aria-label="Mesa de ${name}"]`);
const captainBox = (name: string) => container.querySelector<HTMLInputElement>(`input[aria-label^="${name}, capitán"]`);
const button = (text: string) => [...container.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
const field = (label: string) =>
  [...container.querySelectorAll("form label")].find((item) => item.querySelector("span")?.textContent === label)?.querySelector("input, select");
const storedTable = async (id: string) => (await obtenerMesas()).find((item) => item.id === id)!;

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

describe("mesa y capitán desde Invitados", () => {
  it("asigna, cambia y quita la mesa en la ficha y en la mesa", async () => {
    await open([guest("a", "Ana")], [table("1", "Olivo", 2), table("2", "Azahar", 2)]);
    await set(tableSelect("Ana"), "1");
    expect((await storedTable("1")).invitadosTokens).toEqual(["a"]);
    await set(tableSelect("Ana"), "2");
    expect((await storedTable("1")).invitadosTokens).toEqual([]);
    expect((await storedTable("2")).invitadosTokens).toEqual(["a"]);
    await set(tableSelect("Ana"), "");
    expect((await obtenerInvitados())[0]!.mesa).toBeUndefined();
    expect((await storedTable("2")).invitadosTokens).toEqual([]);
  });

  it("elige un solo capitán por mesa y lo retira al cambiarlo de mesa", async () => {
    await open(
      [guest("a", "Ana", { mesa: "1" }), guest("b", "Berta", { mesa: "1" }), guest("c", "Carla", { mesa: "1", tipo: "Niño", invitationRole: "acompanante" })],
      [table("1", "Olivo", 5, ["a", "b", "c"]), table("2", "Azahar", 5)],
    );
    expect(captainBox("Carla")).toBeNull();
    await click(captainBox("Ana"));
    await click(captainBox("Berta"));
    expect((await storedTable("1")).captainToken).toBe("b");
    expect(captainBox("Ana")!.checked).toBe(false);
    await set(tableSelect("Berta"), "2");
    expect((await storedTable("1")).captainToken).toBeNull();
    expect((await storedTable("2")).captainToken).toBeNull();
  });

  it("no ofrece mesas llenas ni sienta a quien no asiste", async () => {
    await open(
      [guest("a", "Ana", { mesa: "1" }), guest("b", "Berta"), guest("p", "Pau", { estado: "pendiente" }), guest("t", "Teo", { personaEstado: "cancelada" })],
      [table("1", "Olivo", 1, ["a"])],
    );
    expect(tableSelect("Berta")!.querySelector<HTMLOptionElement>('option[value="1"]')!.disabled).toBe(true);
    expect(tableSelect("Ana")!.querySelector<HTMLOptionElement>('option[value="1"]')!.disabled).toBe(false);
    expect(tableSelect("Pau")).toBeNull();
    expect(tableSelect("Teo")).toBeNull();
  });

  it("al añadir un invitado confirmado lo sienta en la mesa elegida", async () => {
    await open([guest("a", "Ana")], [table("1", "Olivo", 2)]);
    await click(button("Añadir invitado"));
    await set(field("Nombre"), "Nora");
    await set(field("Grupo"), "Familia");
    expect(field("Mesa (opcional)")).toHaveProperty("disabled", true);
    await set(field("Estado"), "confirmado");
    await set(field("Mesa (opcional)"), "1");
    await click(button("Guardar invitado"));
    const nora = (await obtenerInvitados()).find((item) => item.nombre === "Nora")!;
    expect(nora).toMatchObject({ mesa: "1", assignmentState: "asignada" });
    expect((await storedTable("1")).invitadosTokens).toEqual([nora.token]);
  });

  it("si vuelve a pendiente antes de guardar, se crea sin mesa", async () => {
    await open([guest("a", "Ana")], [table("1", "Olivo", 2)]);
    await click(button("Añadir invitado"));
    await set(field("Nombre"), "Nora");
    await set(field("Grupo"), "Familia");
    await set(field("Estado"), "confirmado");
    await set(field("Mesa (opcional)"), "1");
    await set(field("Estado"), "pendiente");
    await click(button("Guardar invitado"));
    expect((await obtenerInvitados()).find((item) => item.nombre === "Nora")!.mesa).toBeUndefined();
    expect((await storedTable("1")).invitadosTokens).toEqual([]);
  });

  it("muestra el nombre de la mesa e ignora el texto libre antiguo", async () => {
    await open([guest("a", "Ana", { mesa: "1" }), guest("b", "Berta", { mesa: "la del fondo" })], [table("1", "Olivo", 2, ["a"])]);
    expect(tableSelect("Ana")!.selectedOptions[0]!.textContent).toBe("Olivo (1/2)");
    expect(tableSelect("Berta")!.value).toBe("");
  });
});
