import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import Ajustes from "./admin/Ajustes";
import BackofficeSettings from "./backoffice/BackofficeSettings";
import { getDemoWeddingDate } from "./eventSite/demoWedding";
import { emailHref, phoneHref } from "./lib/contactLinks";
import CountdownPage from "./pages/Countdown";
import Home from "./pages/Home";
import Programa from "./pages/Programa";
import { createEmptyProgramItem, saveWeddingProgram } from "./services/programaService";
import { defaultWeddingSettings, getWeddingSettings, saveWeddingSettings, type WeddingSettings } from "./services/weddingSettingsService";

let root: Root;
let container: HTMLDivElement;

async function render(element: React.ReactNode, slug = "demo") {
  const router = createMemoryRouter([{ path: "/w/:slug", element }], { initialEntries: [`/w/${slug}`] });
  await act(async () => { root.render(<RouterProvider router={router} />); });
}
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function click(text: string) {
  const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
  if (!button) throw new Error(`No existe el botón ${text}`);
  await act(async () => { button.click(); });
}
const save = (settings: Partial<WeddingSettings>) => saveWeddingSettings({ ...defaultWeddingSettings, ...settings });
const hrefs = () => [...container.querySelectorAll("main a, section a")].map((link) => link.getAttribute("href"));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("scrollTo", vi.fn());
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  window.history.replaceState(null, "", "/w/demo");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("rutas de la aplicación", () => {
  // Las rutas de App se resuelven una vez al importar: se navega como lo hace el navegador.
  async function open(path: string, heading: string) {
    await act(async () => {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
      root.render(<App />);
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.querySelector("h1")?.textContent).toBe(heading);
    }, 10_000);
  }

  it("Contacto muestra los datos publicados con enlaces para llamar y escribir", async () => {
    save({ contactoNombre: "Persona ficticia", contactoTelefono: "+34 600 000 000", contactoEmail: "contacto@example.com" });
    await open("/w/demo/contacto", "¿Tienes alguna duda?");
    expect(container.textContent).toContain("Persona ficticia");
    expect(hrefs()).toEqual(expect.arrayContaining(["tel:+34600000000", "mailto:contacto@example.com"]));
  }, 15_000);

  it("Contacto explica que aún no hay datos y no inventa ninguno", async () => {
    await open("/w/demo/contacto", "¿Tienes alguna duda?");
    expect(container.textContent).toContain("Todavía no hay un contacto publicado");
    expect(hrefs().some((href) => /^(tel|mailto):/.test(href ?? ""))).toBe(false);
  }, 15_000);

  it("una página inexistente permite volver a la boda o al inicio", async () => {
    await open("/w/demo/no-existe", "No encontramos esta página");
    expect(hrefs()).toEqual(["/w/demo", "/"]);
    await open("/no-existe", "No encontramos esta página");
    expect(hrefs()).toEqual(["/buscar-boda", "/"]);
  }, 15_000);
});

describe("contacto en Ajustes", () => {
  const field = (selector: string) => container.querySelector<HTMLInputElement>(`fieldset ${selector}`)!;

  it("guarda los datos y rechaza un teléfono o un correo no válidos", async () => {
    await render(<Ajustes />);
    await click("Expandir todo");
    await type(field('[type="tel"]'), "llámame");
    await click("Guardar cambios");
    expect(container.textContent).toContain("revisa el teléfono");
    await type(field('[type="tel"]'), "600 000 000");
    await type(field('[type="email"]'), "sin-arroba");
    await click("Guardar cambios");
    expect(container.textContent).toContain("revisa el correo");
    expect(getWeddingSettings().contactoTelefono).toBe("");
    await type(field('[type="email"]'), "contacto@example.com");
    await click("Guardar cambios");
    expect(getWeddingSettings()).toMatchObject({ contactoTelefono: "600 000 000", contactoEmail: "contacto@example.com" });
  });

  it("los ajustes guardados antes de este cambio siguen siendo válidos", () => {
    const old: Partial<WeddingSettings> = { ...defaultWeddingSettings, novio: "Ana" };
    delete old.contactoNombre; delete old.contactoTelefono; delete old.contactoEmail;
    localStorage.setItem("wedding.settings::evt-demo", JSON.stringify(old));
    expect(getWeddingSettings()).toMatchObject({ novio: "Ana", contactoTelefono: "", contactoEmail: "" });
  });

  it("solo crea enlaces seguros", () => {
    expect(phoneHref("(+34) 600-000-000")).toBe("tel:+34600000000");
    expect(phoneHref("javascript:alert(1)")).toBeNull();
    expect(phoneHref("123")).toBeNull();
    expect(emailHref("a@example.com?bcc=b@example.com")).toBeNull();
    expect(emailHref(" a+boda@example.com ")).toBe("mailto:a%2Bboda@example.com");
  });
});

describe("fecha de la boda", () => {
  it("la demo usa siempre un tercer sábado de julio que no ha pasado", () => {
    expect(getDemoWeddingDate(new Date(2026, 6, 18, 23))).toBe("2026-07-18");
    expect(getDemoWeddingDate(new Date(2026, 6, 19))).toBe("2027-07-17");
    expect(getDemoWeddingDate(new Date(2026, 11, 27))).toBe("2027-07-17");
  });

  it("el inicio y la cuenta atrás de la demo anuncian la misma fecha futura", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 27, 12), toFake: ["Date"] });
    await render(<Home />);
    expect(container.textContent).toContain("17 de julio de 2027");
    expect(hrefs()).toContain("/w/demo/contacto");
    await render(<CountdownPage />);
    expect(container.textContent).toContain("17 de julio de 2027");
    expect(container.textContent).toContain("202Días");
  });

  it("una boda sin fecha no muestra una fecha inventada", async () => {
    await render(<CountdownPage />, "ana-y-luz");
    expect(container.textContent).toContain("Fecha por confirmar");
    expect(container.textContent).not.toMatch(/20\d\d/);
  });

  it("una boda con fecha y sin hora cuenta hasta ese día", async () => {
    vi.useFakeTimers({ now: new Date(2027, 4, 1), toFake: ["Date"] });
    save({ fecha: "2027-05-11" });
    await render(<CountdownPage />, "ana-y-luz");
    expect(container.textContent).toContain("11 de mayo de 2027");
    expect(container.textContent).toContain("10Días");
    expect(container.textContent).not.toContain("0:00");
  });
});

it("el programa público no muestra textos internos", async () => {
  saveWeddingProgram([{ ...createEmptyProgramItem(1), titulo: "Ceremonia", visible: true }]);
  await render(<Programa />);
  expect(container.querySelectorAll("article").length).toBe(1);
  expect(container.textContent).toContain("1 momento");
  expect(container.textContent).not.toMatch(/admin|visibles para invitados/i);
});

it("los ajustes internos muestran el entorno y enlazan a lo que se puede editar", async () => {
  await render(<BackofficeSettings />);
  expect(container.textContent).not.toMatch(/placeholder/i);
  expect(container.textContent).toContain("Solo en este navegador");
  expect(hrefs()).toEqual(["/backoffice/pricing", "/backoffice/marketing", "/backoffice/weddings"]);
});
