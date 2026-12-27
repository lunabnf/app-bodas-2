// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import { getAnalyticsSnapshot, trackRouteView } from "./backofficeAnalyticsService";

const key = "backoffice.analytics.v1";
beforeEach(() => localStorage.removeItem(key));

it("agrupa invitaciones sin persistir identificadores ni parámetros", () => {
  trackRouteView("/w/privado/rsvp/privado?email=privado#privado");
  trackRouteView("/evento/privado/rsvp/otro");
  trackRouteView("/w/privado/admin/invitados/privado");
  trackRouteView("/privado");
  expect(localStorage.getItem(key)).not.toContain("privado");
  expect(getAnalyticsSnapshot().sessions[0]?.actions.map(a => a.path))
    .toEqual(["/w/:slug/rsvp", "/w/:slug/admin/invitados", "/otra"]);
});

it("limpia visitas antiguas sin borrar el historial ni otras claves", () => {
  trackRouteView("/demo");
  localStorage.setItem("other", "ok");
  localStorage.setItem(key, localStorage.getItem(key)!.replace("/demo", "/w/privado/rsvp/privado"));
  expect(getAnalyticsSnapshot().totalActions).toBe(1);
  expect(localStorage.getItem(key)).not.toContain("privado");
  expect(localStorage.getItem("other")).toBe("ok");
});
