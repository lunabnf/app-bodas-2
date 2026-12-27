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
    expect([...container.querySelectorAll("input")].some(input => input.value === "Titular de revisión")).toBe(true);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
