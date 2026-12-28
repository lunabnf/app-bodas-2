import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatAdmin from "./admin/ChatAdmin";
import InvitadosAdminPage from "./admin/InvitadosAdminPage";
import { loadActivityDashboardData } from "./application/adminActivityService";
import { getDietaryNeeds } from "./application/dietaryNeeds";
import { loadWeddingInsights } from "./application/weddingInsightsService";
import type { Guest } from "./domain/guest";
import { getChatRooms, sendChatMessage } from "./services/chatService";
import { guardarInvitados, obtenerInvitados } from "./services/invitadosService";
import { processInvitationRsvp } from "./services/invitationWorkflowService";
import { guardarMesas } from "./services/mesasService";

let root: Root;
let container: HTMLDivElement;

const guest = (id: string, nombre: string, extra: Partial<Guest> = {}): Guest => ({
  id, token: id, nombre, tipo: "Adulto", grupo: "Amigos", grupoTipo: "otros", estado: "pendiente",
  invitationToken: id, invitationRole: "titular", ...extra,
});
async function render(element: React.ReactNode) {
  const router = createMemoryRouter([{ path: "/w/:slug/*", element }], { initialEntries: ["/w/demo/admin"] });
  await act(async () => { root.render(<RouterProvider router={router} />); });
}
/** Ana confirma con Leo, celíaco y sin más datos que la casilla marcada. */
const confirmWithCompanion = () =>
  processInvitationRsvp({
    holderToken: "a", holderName: "Ana", attending: "si", children: [], note: "Llegamos tarde",
    adults: [
      { fullName: "Ana", hasAllergy: false, allergies: [] },
      { fullName: "Leo", hasAllergy: true, allergies: ["gluten", "otro"], customAllergy: "Kiwi" },
    ],
  });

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

describe("alergias y dietas en el panel", () => {
  it("usa los nombres del formulario y no repite «Otro» si está explicado", () => {
    expect(getDietaryNeeds({ alergias: ["frutos-secos", "otro"], intolerancias: " Kiwi " })).toEqual(["Frutos secos", "Kiwi"]);
    expect(getDietaryNeeds({ alergias: ["otro"] })).toEqual(["Otro"]);
    expect(getDietaryNeeds({})).toEqual([]);
  });

  it("Invitados muestra qué tiene cada acompañante y en qué mesa está", async () => {
    await guardarInvitados([guest("a", "Ana"), guest("b", "Berta", { estado: "rechazado", alergias: ["soja"] })]);
    await confirmWithCompanion();
    await guardarInvitados((await obtenerInvitados()).map((item) => (item.nombre === "Leo" ? { ...item, mesa: "1" } : item)));
    const leo = (await obtenerInvitados()).find((item) => item.nombre === "Leo")!;
    await guardarMesas([{
      id: "1", nombre: "Olivo", capacidad: 8, invitadosTokens: [leo.token], tipoMesa: "redonda", orden: 1,
      templateCategory: "personalizado", collapsed: false, captainToken: null,
    }]);
    await render(<InvitadosAdminPage />);
    const summary = [...container.querySelectorAll("details")].find((item) =>
      item.querySelector("summary")?.textContent?.includes("Alergias y dietas"))!;
    expect(summary.textContent).toContain("1 persona de las que asistirán");
    expect([...summary.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
      "Leo: Gluten / Celiaquía, Kiwi · Olivo",
    ]);
    const row = [...container.querySelectorAll("tbody tr")].find((item) => item.textContent?.includes("Leo"));
    expect(row?.textContent).toContain("Alergias y dietas: Gluten / Celiaquía, Kiwi");
  });

  it("Actividad dice de quién son y muestra la nota", async () => {
    await guardarInvitados([guest("a", "Ana")]);
    await confirmWithCompanion();
    const data = await loadActivityDashboardData();
    const detail = data.timeline.find((item) => item.id === "rsvp-a")?.detail;
    expect(detail).toContain("Leo (Gluten / Celiaquía, Kiwi)");
    expect(detail).toContain("Nota: Llegamos tarde");
    expect(data.metrics.totalConAlergias).toBe(1);
  });
});

describe("respuestas recibidas en Gestión", () => {
  it("cuenta personas, así que nunca baja cuando alguien confirma con acompañantes", async () => {
    await guardarInvitados([guest("a", "Ana"), guest("b", "Berta", { estado: "rechazado" }), guest("c", "Carlos")]);
    const before = await loadWeddingInsights();
    expect([before.rsvpRespondidos, before.totalInvitados]).toEqual([1, 3]);
    await confirmWithCompanion();
    const after = await loadWeddingInsights();
    expect([after.rsvpRespondidos, after.totalInvitados]).toEqual([3, 4]);
  });
});

describe("chat", () => {
  it("no usa text-white sobre negro: el tema lo convierte en texto negro", async () => {
    const [room] = await getChatRooms();
    await sendChatMessage({ roomId: room!.id, authorType: "admin", authorName: "Novios", body: "Hola a todos" });
    await render(<ChatAdmin />);
    const message = [...container.querySelectorAll("article")].find((item) => item.textContent?.includes("Hola a todos"))!;
    expect(message.className).toContain("text-[#f8f7f3]");
    expect(container.querySelector('[class*="text-white"]')).toBeNull();
  });
});
