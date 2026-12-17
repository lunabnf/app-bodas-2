import { create } from "zustand";
import { z } from "zod";
import { guestSessionSchema } from "../domain/schemas";
import { readStorageWithSchema } from "../lib/storage";
import type { GuestSession } from "../domain/guest";
import { clearOwnerEventContext } from "../services/ownerEventContextService";
import { clearAccessEventContext } from "../services/accessEventContextService";
import {
  authMode,
  AuthError,
  onSignedOut,
  restoreIdentity,
  signIn,
  signInWeddingAdmin,
  signOut,
  type AuthIdentity,
  type AuthMode,
  type WeddingMembership,
} from "../services/authService";

const AUTH_STORAGE_KEY = "wedding.auth";
const USER_STORAGE_KEY = "wedding.user";
// Solo se usan como email mostrado en los atajos de modo demo; no son credenciales.
const DEMO_ADMIN_EMAIL = "demo@demo.com";
const DEMO_SUPER_ADMIN_EMAIL = "backoffice@demo.com";

type AuthRole = "guest" | "event_admin" | "super_admin" | "owner" | null;

type StoredAuth = {
  esAdmin: boolean;
  esSuperAdmin: boolean;
  esOwner: boolean;
  role: AuthRole;
  currentEventId: string | null;
  currentEventSlug: string | null;
  currentEventLabel: string | null;
  invitado: GuestSession | null;
  userId: string | null;
  memberships: WeddingMembership[];
};

const membershipSchema = z.object({
  weddingId: z.string(),
  slug: z.string(),
  coupleLabel: z.string(),
  role: z.enum(["owner", "admin"]),
});

const storedAuthSchema = z.object({
  esAdmin: z.boolean(),
  esSuperAdmin: z.boolean().optional(),
  esOwner: z.boolean().optional(),
  role: z.enum(["guest", "event_admin", "super_admin", "owner"]).nullable().optional(),
  currentEventId: z.string().nullable().optional(),
  currentEventSlug: z.string().nullable().optional(),
  currentEventLabel: z.string().nullable().optional(),
  invitado: guestSessionSchema.nullable(),
  userId: z.string().nullable().optional(),
  memberships: z.array(membershipSchema).optional(),
});

type StoredAuthInput = Omit<z.infer<typeof storedAuthSchema>, "invitado" | "memberships"> & {
  invitado: GuestSession | null;
  memberships?: WeddingMembership[];
};

interface AuthState extends StoredAuth {
  /** "supabase" cuando hay claves configuradas, "demo" en local sin claves. */
  authMode: AuthMode;
  /** false mientras se comprueba la sesión de Supabase al cargar la app. */
  authReady: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginBackoffice: (email: string, password: string) => Promise<void>;
  loginWeddingAdmin: (slug: string, email: string, password: string) => Promise<WeddingMembership>;
  restoreSession: () => Promise<void>;
  loginAsGuest: (data: GuestSession) => void;
  loginAsGuestForEvent: (
    data: GuestSession,
    event: { eventId: string; slug: string; coupleLabel: string }
  ) => void;
  // Atajos sin contraseña: solo funcionan en modo demo.
  loginAsAdmin: (nombre?: string) => void;
  loginAsEventAdmin: (event: { eventId: string; slug: string; coupleLabel: string; email: string }) => void;
  loginAsSuperAdmin: (nombre?: string) => void;
  loginAsOwner: (nombre?: string) => void;
  logout: () => void;
}

const LOGGED_OUT_STATE: StoredAuth = {
  invitado: null,
  esAdmin: false,
  esSuperAdmin: false,
  esOwner: false,
  role: null,
  currentEventId: null,
  currentEventSlug: null,
  currentEventLabel: null,
  userId: null,
  memberships: [],
};

function readStoredAuth(): StoredAuth {
  if (typeof window === "undefined") return LOGGED_OUT_STATE;

  const parsed = readStorageWithSchema<StoredAuthInput>(AUTH_STORAGE_KEY, storedAuthSchema, {
    esAdmin: false,
    invitado: null,
  });

  const derivedSuperAdmin =
    parsed.esSuperAdmin ??
    parsed.esOwner ??
    (parsed.role === "super_admin" || parsed.role === "owner");

  return {
    invitado: parsed.invitado,
    esAdmin: parsed.esAdmin,
    esSuperAdmin: Boolean(derivedSuperAdmin),
    esOwner: parsed.esOwner ?? false,
    role:
      parsed.role ??
      (derivedSuperAdmin
        ? "super_admin"
        : parsed.esAdmin
          ? "event_admin"
          : parsed.invitado
            ? "guest"
            : null),
    currentEventId: parsed.currentEventId ?? "evt-demo",
    currentEventSlug: parsed.currentEventSlug ?? "demo",
    currentEventLabel: parsed.currentEventLabel ?? "Boda Demo",
    userId: parsed.userId ?? null,
    memberships: parsed.memberships ?? [],
  };
}

/**
 * Con Supabase, los permisos guardados en localStorage no son fiables (se pueden
 * editar a mano). Se descartan y se vuelven a leer de la base de datos en
 * restoreSession(). Solo se conserva la sesión de invitado.
 */
function sanitizeForMode(stored: StoredAuth): StoredAuth {
  if (authMode === "demo") return stored;
  return {
    ...stored,
    esAdmin: false,
    esSuperAdmin: false,
    esOwner: false,
    role: stored.invitado ? "guest" : null,
    userId: null,
    memberships: [],
  };
}

function persistAuth(state: StoredAuth) {
  if (typeof window === "undefined") return;
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(state));
}

function persistCurrentUser(user: unknown) {
  if (typeof window === "undefined") return;
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

function clearCurrentUser() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(USER_STORAGE_KEY);
}

function stateFromIdentity(
  identity: AuthIdentity,
  activeMembership?: WeddingMembership | null
): StoredAuth {
  const isBackoffice = identity.platformRole === "backoffice";
  const membership = activeMembership ?? identity.memberships[0] ?? null;
  const isEventAdmin = !isBackoffice && Boolean(membership);
  return {
    invitado: null,
    esAdmin: isEventAdmin,
    esSuperAdmin: isBackoffice,
    esOwner: false,
    role: isBackoffice ? "super_admin" : isEventAdmin ? "event_admin" : null,
    currentEventId: membership?.weddingId ?? null,
    currentEventSlug: membership?.slug ?? null,
    currentEventLabel: membership?.coupleLabel ?? null,
    userId: identity.userId,
    memberships: identity.memberships,
  };
}

/** ¿Puede el usuario actual administrar la boda con este slug? */
export function canManageWedding(
  state: Pick<
    AuthState,
    "authMode" | "esAdmin" | "esSuperAdmin" | "userId" | "memberships" | "currentEventSlug"
  >,
  slug: string | undefined
): boolean {
  if (!slug) return false;
  const normalizedSlug = slug.trim().toLowerCase();
  // Con Supabase siempre hace falta una sesión real.
  if (state.authMode === "supabase" && !state.userId) return false;
  if (state.esSuperAdmin) return true;
  if (!state.esAdmin) return false;
  if (state.memberships.some((membership) => membership.slug === normalizedSlug)) return true;
  // Sesiones demo antiguas sin lista de bodas: se usa la boda activa.
  return state.authMode === "demo" && state.currentEventSlug === normalizedSlug;
}

function blockedInSupabaseMode(action: string): boolean {
  if (authMode !== "supabase") return false;
  console.warn(`[auth] ${action} solo está disponible en modo demo.`);
  return true;
}

const initialAuth = sanitizeForMode(readStoredAuth());

export const useAuth = create<AuthState>((set, get) => {
  function applyState(nextState: StoredAuth, currentUser: unknown) {
    persistAuth(nextState);
    persistCurrentUser(currentUser);
    set(nextState);
  }

  function applyIdentity(identity: AuthIdentity, activeMembership?: WeddingMembership | null) {
    const nextState = stateFromIdentity(identity, activeMembership);
    clearAccessEventContext();
    if (!nextState.esSuperAdmin) clearOwnerEventContext();
    applyState(nextState, {
      nombre: nextState.esSuperAdmin ? "Backoffice" : "Novios",
      email: identity.email,
      role: nextState.role,
      eventId: nextState.currentEventId,
      eventSlug: nextState.currentEventSlug,
    });
  }

  function demoEventAdmin(
    event: { eventId: string; slug: string; coupleLabel: string },
    email: string,
    nombre: string
  ) {
    clearAccessEventContext();
    clearOwnerEventContext();
    applyState(
      {
        ...LOGGED_OUT_STATE,
        esAdmin: true,
        role: "event_admin",
        currentEventId: event.eventId,
        currentEventSlug: event.slug,
        currentEventLabel: event.coupleLabel,
        userId: `demo-${event.eventId}`,
        memberships: [
          { weddingId: event.eventId, slug: event.slug, coupleLabel: event.coupleLabel, role: "owner" },
        ],
      },
      { nombre, email, role: "event_admin", eventId: event.eventId, eventSlug: event.slug }
    );
  }

  function demoSuperAdmin(nombre: string) {
    clearAccessEventContext();
    applyState(
      { ...LOGGED_OUT_STATE, esSuperAdmin: true, role: "super_admin", userId: "demo-backoffice" },
      { nombre, email: DEMO_SUPER_ADMIN_EMAIL, role: "super_admin" }
    );
  }

  return {
    ...initialAuth,
    authMode,
    authReady: authMode === "demo",

    login: async (email, password) => {
      try {
        applyIdentity(await signIn(email, password));
      } catch (error) {
        // En modo demo, demo@demo.com entra como novios de la boda "demo".
        if (authMode === "demo" && error instanceof AuthError) {
          const { identity, membership } = await signInWeddingAdmin("demo", email, password);
          applyIdentity(identity, membership);
          return;
        }
        throw error;
      }
    },

    loginBackoffice: async (email, password) => {
      const identity = await signIn(email, password);
      if (identity.platformRole !== "backoffice") {
        await signOut();
        throw new AuthError("Esta cuenta no tiene acceso al backoffice");
      }
      applyIdentity(identity);
    },

    loginWeddingAdmin: async (slug, email, password) => {
      const { identity, membership } = await signInWeddingAdmin(slug, email, password);
      applyIdentity(identity, membership);
      return membership;
    },

    restoreSession: async () => {
      if (authMode !== "supabase") {
        set({ authReady: true });
        return;
      }
      const identity = await restoreIdentity();
      if (identity) {
        const { currentEventSlug } = get();
        const active = identity.memberships.find((m) => m.slug === currentEventSlug) ?? null;
        applyIdentity(identity, active);
      }
      set({ authReady: true });
    },

    loginAsGuest: (data) => {
      clearAccessEventContext();
      clearOwnerEventContext();
      applyState(
        {
          ...LOGGED_OUT_STATE,
          invitado: data,
          role: "guest",
          currentEventId: "evt-demo",
          currentEventSlug: "demo",
          currentEventLabel: "Boda Demo",
        },
        data
      );
    },

    loginAsGuestForEvent: (data, event) => {
      clearOwnerEventContext();
      applyState(
        {
          ...LOGGED_OUT_STATE,
          invitado: data,
          role: "guest",
          currentEventId: event.eventId,
          currentEventSlug: event.slug,
          currentEventLabel: event.coupleLabel,
        },
        { ...data, eventId: event.eventId, eventSlug: event.slug }
      );
    },

    loginAsAdmin: (nombre = "Administrador") => {
      if (blockedInSupabaseMode("loginAsAdmin")) return;
      demoEventAdmin({ eventId: "evt-demo", slug: "demo", coupleLabel: "Boda Demo" }, DEMO_ADMIN_EMAIL, nombre);
    },

    loginAsEventAdmin: (event) => {
      if (blockedInSupabaseMode("loginAsEventAdmin")) return;
      demoEventAdmin(event, event.email, "Novios");
    },

    loginAsSuperAdmin: (nombre = "Super Admin") => {
      if (blockedInSupabaseMode("loginAsSuperAdmin")) return;
      demoSuperAdmin(nombre);
    },

    loginAsOwner: (nombre = "Super Admin") => {
      if (blockedInSupabaseMode("loginAsOwner")) return;
      demoSuperAdmin(nombre);
    },

    logout: () => {
      void signOut();
      clearAccessEventContext();
      clearOwnerEventContext();
      persistAuth(LOGGED_OUT_STATE);
      clearCurrentUser();
      set(LOGGED_OUT_STATE);
    },
  };
});

// Si la sesión de Supabase se cierra (caduca o en otra pestaña), limpiar el estado.
onSignedOut(() => {
  if (!useAuth.getState().userId) return;
  persistAuth(LOGGED_OUT_STATE);
  clearCurrentUser();
  useAuth.setState(LOGGED_OUT_STATE);
});
