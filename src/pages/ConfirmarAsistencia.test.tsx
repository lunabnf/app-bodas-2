import { resolvePublicGuestSession } from "../services/devAccessService";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import ConfirmarAsistencia from "./ConfirmarAsistencia";

it("al elegir Sí en una invitación nueva incluye al titular por defecto", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <MemoryRouter initialEntries={["/w/demo/rsvp"]}>
        <Routes><Route path="/w/:slug/rsvp" element={<ConfirmarAsistencia />} /></Routes>
      </MemoryRouter>
    ));
    const yes = container.querySelector<HTMLInputElement>('input[name="attending"][value="si"]');
    expect(yes).not.toBeNull();
    await act(async () => yes!.click());
    expect(container.querySelector<HTMLInputElement>("#rsvp-adults")?.value).toBe("1");
    const holder = resolvePublicGuestSession(null, "demo");
    expect(holder?.nombre).toBeTruthy();
    expect(container.querySelector<HTMLInputElement>("#adult-name-0")?.value).toBe(holder?.nombre);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("conserva el acompañante entre envíos consecutivos y permite sustituirlo expresamente", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const holder = resolvePublicGuestSession(null, "demo")!;
  const { obtenerRSVP } = await import("../services/rsvpService");
  async function type(selector: string, value: string) {
    const input = container.querySelector<HTMLInputElement>(selector)!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  async function send() {
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
  }
  try {
    await act(async () => root.render(
      <MemoryRouter initialEntries={["/w/demo/rsvp"]}>
        <Routes><Route path="/w/:slug/rsvp" element={<ConfirmarAsistencia />} /></Routes>
      </MemoryRouter>
    ));
    await act(async () => container.querySelector<HTMLInputElement>('input[name="attending"][value="si"]')!.click());
    await type("#rsvp-adults", "2");
    await type("#adult-name-1", "Luis Perez");
    await send();
    const token = (await obtenerRSVP(holder.token))?.detalles[1]?.guestToken;
    expect(token).toBeTruthy();
    await type("#adult-name-1", "Luis Pérez");
    await send();
    expect((await obtenerRSVP(holder.token))?.detalles[1]).toMatchObject({ nombre: "Luis Pérez", guestToken: token });
    const replace = [...container.querySelectorAll("button")].find((button) => button.textContent === "Sustituir por otra persona");
    expect(replace).toBeTruthy();
    await act(async () => replace!.click());
    expect(container.querySelector<HTMLInputElement>("#adult-name-1")?.value).toBe("");
    await type("#adult-name-1", "Otra persona");
    await send();
    expect((await obtenerRSVP(holder.token))?.detalles[1]?.guestToken).not.toBe(token);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
