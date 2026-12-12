import { supabaseConfig } from "./supabaseConfig";
import type { GuestSession } from "../domain/guest";

import { isLocalDev } from "../config/appEnv";

// Demo access never applies to real weddings, staging, or a remote data session.
export const DEV_OPEN_PUBLIC_WEDDING = isLocalDev && !supabaseConfig.enabled;

export function canOpenWeddingAdminInDev(weddingSlug?: string): boolean {
  return isLocalDev && !supabaseConfig.enabled && weddingSlug?.trim().toLowerCase() === "demo";
}

export type DevGuestRole = "holder" | "companion";

export function resolveDevGuestRole(): DevGuestRole {
  if (typeof window === "undefined") return "holder";
  const role = new URLSearchParams(window.location.search).get("dev-role");
  return role === "companion" ? "companion" : "holder";
}

export function resolvePublicGuestSession(
  invitado: GuestSession | null,
  weddingSlug?: string
): GuestSession | null {
  if (invitado) return invitado;
  if (!DEV_OPEN_PUBLIC_WEDDING || weddingSlug?.trim().toLowerCase() !== "demo") return null;

  const slug = (weddingSlug || "demo").trim().toLowerCase().replace(/[^a-z0-9-]/g, "") || "demo";
  const devRole = resolveDevGuestRole();
  const tokenSuffix = devRole === "companion" ? "companion" : "holder";

  return {
    token: `dev-open-${slug}-${tokenSuffix}`,
    nombre: devRole === "companion" ? "Acompañante de revisión" : "Titular de revisión",
    tipo: "Adulto",
    grupoTipo: "otros",
    esAdulto: true,
    edad: 30,
  };
}
