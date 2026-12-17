import { supabaseConfig } from "./supabaseConfig";
import { validateOwnerEventAdminAccess } from "./ownerEventsService";

/**
 * Autenticación de la app.
 *
 * - Modo "supabase": hay VITE_SUPABASE_URL + clave pública. Login real con
 *   Supabase Auth y roles leídos de la base de datos (profiles + wedding_members).
 * - Modo "demo": no hay claves. Se usan credenciales de demostración solo en
 *   local, para poder seguir desarrollando sin base de datos.
 */

export type AuthMode = "supabase" | "demo";
export type PlatformRole = "user" | "backoffice";
export type WeddingMemberRole = "owner" | "admin";

export type WeddingMembership = {
  weddingId: string;
  slug: string;
  coupleLabel: string;
  role: WeddingMemberRole;
};

export type AuthIdentity = {
  userId: string;
  email: string;
  platformRole: PlatformRole;
  memberships: WeddingMembership[];
};

export class AuthError extends Error {}

export const authMode: AuthMode = supabaseConfig.enabled ? "supabase" : "demo";

// Credenciales de demostración: solo existen en modo demo (sin Supabase).
const DEMO_BACKOFFICE = { email: "backoffice@demo.com", password: "backoffice" };
export const DEMO_HINTS =
  authMode === "demo"
    ? {
        backoffice: DEMO_BACKOFFICE,
        weddingAdmin: { slug: "demo", email: "demo@demo.com", password: "demo" },
      }
    : null;

type MembershipRow = {
  role: WeddingMemberRole;
  weddings: { id: string; slug: string; couple_label: string | null; event_name: string } | null;
};

async function loadIdentity(userId: string, email: string): Promise<AuthIdentity> {
  const client = supabaseConfig.client;
  if (!client) throw new AuthError("Supabase no está configurado");

  const [profileResult, membershipsResult] = await Promise.all([
    client
      .from("profiles")
      .select("platform_role")
      .eq("id", userId)
      .maybeSingle<{ platform_role: PlatformRole }>(),
    client
      .from("wedding_members")
      .select("role, weddings(id, slug, couple_label, event_name)")
      .eq("user_id", userId)
      .returns<MembershipRow[]>(),
  ]);

  if (profileResult.error) throw profileResult.error;
  if (membershipsResult.error) throw membershipsResult.error;

  return {
    userId,
    email,
    platformRole: profileResult.data?.platform_role === "backoffice" ? "backoffice" : "user",
    memberships: (membershipsResult.data ?? [])
      .filter((row) => row.weddings)
      .map((row) => ({
        weddingId: row.weddings!.id,
        slug: row.weddings!.slug,
        coupleLabel: row.weddings!.couple_label ?? row.weddings!.event_name,
        role: row.role,
      })),
  };
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

/** Inicia sesión y devuelve la identidad con sus roles. */
export async function signIn(email: string, password: string): Promise<AuthIdentity> {
  const normalizedEmail = normalizeEmail(email);

  if (authMode === "supabase") {
    const client = supabaseConfig.client!;
    const { data, error } = await client.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (error || !data.user) throw new AuthError("Credenciales no válidas");
    return loadIdentity(data.user.id, data.user.email ?? normalizedEmail);
  }

  // Modo demo
  if (normalizedEmail === DEMO_BACKOFFICE.email && password === DEMO_BACKOFFICE.password) {
    return {
      userId: "demo-backoffice",
      email: normalizedEmail,
      platformRole: "backoffice",
      memberships: [],
    };
  }
  throw new AuthError("Credenciales no válidas");
}

/** Login de novios para una boda concreta. */
export async function signInWeddingAdmin(
  slug: string,
  email: string,
  password: string
): Promise<{ identity: AuthIdentity; membership: WeddingMembership }> {
  const normalizedSlug = slug.trim().toLowerCase();

  if (authMode === "supabase") {
    const identity = await signIn(email, password);
    const membership = identity.memberships.find((m) => m.slug === normalizedSlug);
    if (!membership && identity.platformRole !== "backoffice") {
      await signOut();
      throw new AuthError("Esta cuenta no administra esta boda");
    }
    return {
      identity,
      membership: membership ?? {
        weddingId: "",
        slug: normalizedSlug,
        coupleLabel: normalizedSlug,
        role: "admin",
      },
    };
  }

  // Modo demo: valida contra las bodas guardadas en este navegador.
  const event = validateOwnerEventAdminAccess({ slug: normalizedSlug, email, password });
  if (!event) throw new AuthError("Credenciales no válidas");
  const membership: WeddingMembership = {
    weddingId: event.id,
    slug: event.slug,
    coupleLabel: event.coupleLabel,
    role: "owner",
  };
  return {
    identity: {
      userId: `demo-${event.id}`,
      email: normalizeEmail(email),
      platformRole: "user",
      memberships: [membership],
    },
    membership,
  };
}

/** Recupera la sesión guardada por Supabase (al recargar la página). */
export async function restoreIdentity(): Promise<AuthIdentity | null> {
  if (authMode !== "supabase") return null;
  const { data } = await supabaseConfig.client!.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  try {
    return await loadIdentity(user.id, user.email ?? "");
  } catch {
    return null;
  }
}

export async function signOut(): Promise<void> {
  if (authMode !== "supabase") return;
  await supabaseConfig.client!.auth.signOut();
}

export function onSignedOut(callback: () => void): () => void {
  if (authMode !== "supabase") return () => {};
  const { data } = supabaseConfig.client!.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") callback();
  });
  return () => data.subscription.unsubscribe();
}
