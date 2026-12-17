import { describe, expect, it } from "vitest";
import { buildEventSitePaths, legacyRsvpTokenTarget } from "./paths";

describe("buildEventSitePaths", () => {
  it("usa la boda demo cuando el slug está vacío", () => {
    expect(buildEventSitePaths("  ").home).toBe("/w/demo");
  });

  it("construye la ruta de acceso de invitado codificando el token", () => {
    expect(buildEventSitePaths("ana-y-luis").guestAccess("a b/c")).toBe("/w/ana-y-luis/rsvp/a%20b%2Fc");
  });
});

describe("legacyRsvpTokenTarget", () => {
  it("conserva el token de las rutas antiguas", () => {
    expect(legacyRsvpTokenTarget("abc123")).toBe("/w/demo/rsvp/abc123");
  });

  it("sin token lleva al RSVP general de la demo", () => {
    expect(legacyRsvpTokenTarget(undefined)).toBe("/w/demo/rsvp");
    expect(legacyRsvpTokenTarget("   ")).toBe("/w/demo/rsvp");
  });
});
