import { create } from "zustand";
import { z } from "zod";
import { guestSessionSchema } from "../domain/schemas";
import type { GuestSession } from "../domain/guest";
import { clearOwnerEventContext } from "../services/ownerEventContextService";
import { clearAccessEventContext } from "../services/accessEventContextService";
import {
  readAdminAccess,
  requireAuthClient,
  type AdminAccess,
} from "../services/adminAuthService";
import { supabaseConfig } from "../services/supabaseConfig";

const AUTH_KEY = "wedding.auth";
const USER_KEY = "wedding.user";
const BLOCKED_KEY = "wedding.adminSignedOut";
type EventContext = { eventId: string; slug: string; coupleLabel: string };
const emptyAuth = {
  adminUserId: null as string | null,
  invitado: null as GuestSession | null,
  esAdmin: false,
  esSuperAdmin: false,
  esOwner: false,
  role: null as "guest" | "event_admin" | "super_admin" | null,
  currentEventId: null as string | null,
  currentEventSlug: null as string | null,
  currentEventLabel: null as string | null,
};
type AuthSnapshot = typeof emptyAuth;

// Only the guest context is restored. Legacy administrator flags are discarded.
function readGuest(): AuthSnapshot {
  try {
    const parsed = z
      .object({
        role: z.literal("guest"),
        invitado: guestSessionSchema,
        currentEventId: z.string(),
        currentEventSlug: z.string(),
        currentEventLabel: z.string(),
      })
      .safeParse(JSON.parse(localStorage.getItem(AUTH_KEY) ?? "null"));
    if (parsed.success)
      return {
        ...emptyAuth,
        ...parsed.data,
        invitado: parsed.data.invitado as GuestSession,
      };
    localStorage.removeItem(AUTH_KEY);
    localStorage.removeItem(USER_KEY);
    clearOwnerEventContext();
    clearAccessEventContext();
  } catch {
    /* Missing/unavailable browser storage never grants privileges. */
  }
  return { ...emptyAuth };
}

function persist(snapshot: AuthSnapshot) {
  try {
    // Compatibility context for local data services, never an authorization source.
    localStorage.setItem(AUTH_KEY, JSON.stringify({ ...snapshot, adminUserId: undefined }));
    localStorage.setItem(
      USER_KEY,
      JSON.stringify(
        snapshot.invitado ?? {
          nombre: snapshot.esSuperAdmin
            ? "Administrador de plataforma"
            : "Administrador",
          role: snapshot.role,
        },
      ),
    );
  } catch {
    /* Auth remains valid in memory when storage is unavailable. */
  }
}

function clearContext() {
  try {
    localStorage.removeItem(AUTH_KEY);
    localStorage.removeItem(USER_KEY);
    clearOwnerEventContext();
    clearAccessEventContext();
  } catch {
    /* Fail closed even if storage is unavailable. */
  }
}

function isBlocked() {
  try {
    return sessionStorage.getItem(BLOCKED_KEY) === "true";
  } catch {
    return false;
  }
}
let adminBlocked = isBlocked();
function blockAdmin(blocked: boolean) {
  adminBlocked = blocked;
  try {
    if (blocked) sessionStorage.setItem(BLOCKED_KEY, "true");
    else sessionStorage.removeItem(BLOCKED_KEY);
  } catch {
    /* The in-memory block still applies. */
  }
}
let requestVersion = 0;
let loginVersion = 0;
let signingOut: Promise<unknown> = Promise.resolve();

interface AuthState extends AuthSnapshot {
  authRevision: number;
  authorizeAdmin: (slug?: string) => Promise<void>;
  loginEventAdmin: (
    email: string,
    password: string,
    slug: string,
  ) => Promise<void>;
  loginBackoffice: (email: string, password: string) => Promise<void>;
  loginAsGuestForEvent: (guest: GuestSession, event: EventContext) => void;
  clearGuestContext: () => void;
  logout: () => void;
}

function snapshotFor(access: AdminAccess): AuthSnapshot {
  return {
    ...emptyAuth,
    adminUserId: access.userId,
    esAdmin: access.role === "event_admin",
    esSuperAdmin: access.role === "super_admin",
    role: access.role,
    currentEventId: access.event?.eventId ?? null,
    currentEventSlug: access.event?.slug ?? null,
    currentEventLabel: access.event?.coupleLabel ?? null,
  };
}

export const useAuth = create<AuthState>((set, get) => {
  async function authorizeAdmin(slug?: string) {
    const version = ++requestVersion;
    set({ ...emptyAuth });
    if (adminBlocked) throw new Error("Inicia sesión para continuar.");
    const access = await readAdminAccess(slug);
    if (version !== requestVersion || adminBlocked)
      throw new Error("La sesión ha cambiado. Vuelve a intentarlo.");
    const snapshot = snapshotFor(access);
    clearContext();
    persist(snapshot);
    set(snapshot);
  }

  async function signIn(email: string, password: string, slug?: string) {
    const attempt = ++loginVersion;
    await signingOut;
    if (attempt !== loginVersion)
      throw new Error("El inicio de sesión se ha cancelado.");
    const client = requireAuthClient();
    ++requestVersion;
    set({ ...emptyAuth });
    clearContext();
    const { error } = await client.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (attempt !== loginVersion) {
      // A late sign-in response must not undo an explicit logout.
      if (adminBlocked)
        signingOut = client.auth
          .signOut({ scope: "local" })
          .catch(() => undefined);
      throw new Error("El inicio de sesión se ha cancelado.");
    }
    if (error)
      throw new Error("No se pudo iniciar sesión. Revisa tus credenciales.");
    blockAdmin(false);
    try {
      await authorizeAdmin(slug);
    } catch (error) {
      get().logout();
      throw error;
    }
  }

  return {
    ...readGuest(),
    authRevision: 0,
    authorizeAdmin,
    loginEventAdmin: (email, password, slug) => signIn(email, password, slug),
    loginBackoffice: (email, password) => signIn(email, password),
    clearGuestContext: () => { if (get().role === "guest") { ++requestVersion; clearContext(); set({ ...emptyAuth }); } },
    loginAsGuestForEvent: (invitado, event) => {
      ++requestVersion;
      clearContext();
      const snapshot: AuthSnapshot = {
        ...emptyAuth,
        invitado,
        role: "guest",
        currentEventId: event.eventId,
        currentEventSlug: event.slug,
        currentEventLabel: event.coupleLabel,
      };
      persist(snapshot);
      set(snapshot);
    },
    logout: () => {
      ++loginVersion;
      ++requestVersion;
      blockAdmin(true);
      clearContext();
      set({ ...emptyAuth, authRevision: get().authRevision + 1 });
      // Block restoration even if remote sign-out fails (e.g. offline).
      signingOut =
        supabaseConfig.client?.auth
          .signOut({ scope: "local" })
          .catch(() => undefined) ?? Promise.resolve();
    },
  };
});

// Revalidate in place. A later navigation, logout or guest selection takes precedence.
export async function revalidateAdminSession() {
  const state = useAuth.getState();
  if (!state.adminUserId || adminBlocked) return;
  const version = requestVersion;
  const access = await readAdminAccess(state.currentEventSlug ?? undefined).catch(() => null);
  if (version !== requestVersion) return;
  if (access && access.userId === state.adminUserId && access.role === state.role &&
      (access.event?.eventId ?? null) === state.currentEventId) return;
  ++requestVersion;
  clearContext();
  useAuth.setState({ ...emptyAuth, authRevision: state.authRevision + 1 });
}

export function watchAdminSession() {
  const onFocus = () => { void revalidateAdminSession(); };
  window.addEventListener?.("focus", onFocus);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const subscription = supabaseConfig.client?.auth.onAuthStateChange(
    (event, session) => {
      if (event === "INITIAL_SESSION") return;
      const id = useAuth.getState().adminUserId;
      if (id && session?.user.id === id && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) {
        // Supabase releases its Auth lock after this callback returns.
        clearTimeout(timer);
        timer = setTimeout(onFocus, 0);
        return;
      }
      ++requestVersion;
      const state = useAuth.getState();
      // Signing out an admin must not erase a guest context selected meanwhile.
      if (state.role !== "guest") clearContext();
      useAuth.setState({
        ...(state.role === "guest" ? {} : emptyAuth),
        authRevision: state.authRevision + 1,
      });
    },
  ).data.subscription;
  return () => {
    clearTimeout(timer);
    window.removeEventListener?.("focus", onFocus);
    subscription?.unsubscribe();
  };
}
