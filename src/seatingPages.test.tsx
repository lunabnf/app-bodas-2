import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Ajustes from "./admin/Ajustes";
import MesasAdmin from "./admin/Mesas";
import type { GuestSeatingView } from "./application/guestSeatingService";
import * as seating from "./application/guestSeatingService";
import Mesas from "./pages/Mesas";
import { defaultWeddingSettings, getWeddingSettings, saveWeddingSettings } from "./services/weddingSettingsService";

let root: Root;
let container: HTMLDivElement;

async function render(element: React.ReactNode) {
  const router = createMemoryRouter([{ path: "/w/:slug/*", element }], { initialEntries: ["/w/demo"] });
  await act(async () => { root.render(<RouterProvider router={router} />); });
}
async function click(text: string) {
  const found = [...container.querySelectorAll("button")].find((item) => item.textContent?.trim().startsWith(text));
  if (!found) throw new Error(`No existe el botón ${text}`);
  await act(async () => { found.click(); });
}
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const dateInput = () => container.querySelector<HTMLInputElement>('input[type="datetime-local"]')!;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubEnv("TZ", "Europe/Madrid");
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("publicación programada", () => {
  it.each([
    ["Mesas", <MesasAdmin />, "Guardar publicación"],
    ["Ajustes", <Ajustes />, "Guardar"],
  ])("%s guarda el instante y vuelve a mostrar la hora elegida", async (_name, element, saveLabel) => {
    saveWeddingSettings({
      ...defaultWeddingSettings,
      mesasVisibilityMode: "scheduled",
      mesasPublishAt: "2027-01-15T17:00:00.000Z",
    });
    await render(element);
    if (!dateInput()) await click("Publicación");
    expect(dateInput().value).toBe("2027-01-15T18:00");
    expect(container.textContent).toContain("Hora de tu dispositivo (Europe/Madrid)");

    await type(dateInput(), "2027-07-01T18:00");
    await click(saveLabel);
    expect(getWeddingSettings().mesasPublishAt).toBe("2027-07-01T16:00:00.000Z");
    expect(dateInput().value).toBe("2027-07-01T18:00");
  });

  it("Mesas indica que están ocultas si se ocultaron desde Ajustes", async () => {
    saveWeddingSettings({ ...defaultWeddingSettings, mostrarMesas: false });
    await render(<MesasAdmin />);
    expect(container.textContent).toContain("Mesas ocultas");
  });
});

describe("mesas del invitado", () => {
  async function show(view: GuestSeatingView) {
    vi.spyOn(seating, "getGuestSeatingView").mockResolvedValue(view);
    await render(<Mesas />);
    return container.textContent ?? "";
  }
  const own = { id: "1", nombre: "Olivo", guests: [{ token: "a", nombre: "Ana" }], captainToken: "a", isOwn: true };
  const other = { id: "2", nombre: "Azahar", guests: [], captainToken: null, isOwn: false };

  it("no dice que una mesa está vacía cuando los nombres están limitados", async () => {
    const text = await show({ status: "ready", namesAreLimited: true, hasOwnTable: true, tables: [own, other] });
    expect(text).toContain("Tu mesa");
    expect(text).toContain("Capitán");
    expect(text).toContain("Los nombres de esta mesa no se muestran.");
    expect(text).not.toContain("No hay invitados asignados");
  });

  it("avisa si todavía no tiene mesa", async () => {
    const text = await show({ status: "ready", namesAreLimited: true, hasOwnTable: false, tables: [other] });
    expect(text).toContain("Todavía no tienes una mesa asignada");
  });

  it("indica las mesas vacías cuando se conoce la distribución completa", async () => {
    const text = await show({ status: "ready", namesAreLimited: false, hasOwnTable: false, tables: [own, other] });
    expect(text).toContain("No hay invitados asignados.");
  });

  it("enlaza a la confirmación si falta responder", async () => {
    await show({ status: "needs_confirmation" });
    expect(container.querySelector("a")?.textContent).toBe("Confirmar asistencia");
  });
});
