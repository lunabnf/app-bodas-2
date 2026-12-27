// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import MarketingCreateEvent from "./pages/MarketingCreateEvent";
import { createOwnerEvent } from "./services/ownerEventsService";

vi.mock("./services/supabaseConfig", () => ({ supabaseConfig: { enabled: true } }));
vi.mock("./services/ownerEventsService", () => ({
  createOwnerEvent: vi.fn(),
  findOwnerEventBySlug: () => null,
}));

it("evita altas simultáneas y conserva los datos para reintentar tras un error", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  const root = createRoot(el);
  let fail!: (error: Error) => void;
  vi.mocked(createOwnerEvent).mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
  try {
    await act(async () => root.render(<MemoryRouter><MarketingCreateEvent /></MemoryRouter>));
    const fields = el.querySelectorAll("input");
    await act(async () => {
      fields.forEach((field, i) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          field, ["Ana y Luis", "ana-luis", "ana@example.test"][i]);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    });
    await act(async () => {
      for (let i = 0; i < 2; i++) {
        el.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      }
    });
    expect(createOwnerEvent).toHaveBeenCalledTimes(1);
    expect(el.querySelector("button")?.disabled).toBe(true);
    await act(async () => fail(new Error("Sin conexión")));
    expect(el.querySelector("button")?.disabled).toBe(false);
    expect(el.querySelector('[role="alert"]')?.textContent).toBe("Sin conexión");
    expect(fields[0]?.value).toBe("Ana y Luis");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
