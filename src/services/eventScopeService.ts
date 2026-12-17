import { supabaseConfig } from "./supabaseConfig";

export type EventScope = { eventId: string; slug: string; coupleLabel: string; admin: boolean; plan?: "free" | "pro" | "premium"; token: string | null };
let activeScope: EventScope | null = null;

export function routeEventSlug(): string | null {
  if (typeof window === "undefined") return null;
  const base = import.meta.env.BASE_URL || "/";
  const path = window.location.pathname;
  const pathname = path.startsWith(base) ? path.slice(base.length - 1) : path;
  const match = pathname.match(/^\/(?:w|evento)\/([^/]+)/);
  if (match?.[1]) return decodeURIComponent(match[1]).trim().toLowerCase();
  const legacy = pathname.match(/^\/rsvp\/([^/]+)\/[^/]+$/);
  return legacy?.[1] ? decodeURIComponent(legacy[1]).toLowerCase() : null;
}

export function activateEventScope(scope: EventScope) { activeScope = Object.freeze({ ...scope }); }
export function clearEventScope() { activeScope = null; }
export function getEventScope(): EventScope {
  const slug = routeEventSlug();
  if (activeScope && slug === activeScope.slug) return activeScope;
  // The demo is the only implicit local namespace. Unknown real slugs fail closed.
  if (!supabaseConfig.enabled && slug === "demo") {
    return { eventId: "evt-demo", slug, coupleLabel: "Boda Demo", admin: false, token: null };
  }
  throw new Error("La boda no está cargada o ha cambiado. Vuelve a abrirla.");
}
export function getActiveEventId(): string { return getEventScope().eventId; }
export function scopedStorageKey(baseKey: string): string { return `${baseKey}::${getActiveEventId()}`; }
export function clearEventScopedStorage(eventId: string) {
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
  for (const key of keys) if (key?.endsWith(`::${eventId}`)) localStorage.removeItem(key);
}
