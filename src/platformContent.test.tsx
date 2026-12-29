import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BackofficePricing from "./backoffice/BackofficePricing";
import MarketingPricing from "./pages/MarketingPricing";
import { getDefaultPricingContent } from "./services/pricingContentService";
import { supabaseConfig } from "./services/supabaseConfig";

let root: Root;
let container: HTMLDivElement;
const original = { enabled: supabaseConfig.enabled, client: supabaseConfig.client };

const render = (element: React.ReactNode) =>
  act(async () => { root.render(<MemoryRouter>{element}</MemoryRouter>); });
const button = (text: string) =>
  [...container.querySelectorAll("button")].find((item) => item.textContent?.trim() === text)!;
function useServer(rpc: (name: string, args: Record<string, unknown>) => unknown) {
  supabaseConfig.enabled = true;
  supabaseConfig.client = { rpc: async (name: string, args: Record<string, unknown>) => rpc(name, args) } as never;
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
  Object.assign(supabaseConfig, original);
  vi.unstubAllGlobals();
});

it("la página de planes muestra los precios del servidor", async () => {
  const content = getDefaultPricingContent();
  content.plans[0]!.price = "123 EUR";
  useServer(() => ({ data: { revision: 4, content }, error: null }));
  await render(<MarketingPricing />);
  expect(container.textContent).toContain("123 EUR");
});

it("si falla la carga no enseña precios que podrían no ser los vigentes", async () => {
  useServer(() => ({ data: null, error: { message: "sin red" } }));
  await render(<MarketingPricing />);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("No se han podido cargar los planes");
  expect(container.textContent).not.toContain("EUR");
});

it("el editor no permite guardar los originales encima si no pudo cargar", async () => {
  const calls: string[] = [];
  useServer((name) => { calls.push(name); return { data: null, error: { message: "sin red" } }; });
  await render(<BackofficePricing />);
  expect(button("Guardar cambios")).toBeUndefined();
  await act(async () => { button("Reintentar").click(); });
  expect(calls).toEqual(["get_platform_content", "get_platform_content"]);
});

it("el editor avisa de un conflicto y conserva lo escrito", async () => {
  useServer((name) => name === "get_platform_content"
    ? { data: { revision: 2, content: null }, error: null }
    : { data: null, error: { message: "revision conflict" } });
  await render(<BackofficePricing />);
  const title = container.querySelector<HTMLInputElement>("article input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, "Mi título");
    title.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { button("Guardar cambios").click(); });
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Otra sesión ha cambiado este contenido");
  expect(title.value).toBe("Mi título");
});

it("sin Supabase guarda en el navegador y restaurar pide confirmación", async () => {
  supabaseConfig.enabled = false;
  await render(<BackofficePricing />);
  await act(async () => { button("Guardar cambios").click(); });
  expect(container.querySelector('[role="status"]')?.textContent).toContain("Guardado");
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  await act(async () => { button("Restaurar originales").click(); });
  expect(confirm).toHaveBeenCalledOnce();
});
