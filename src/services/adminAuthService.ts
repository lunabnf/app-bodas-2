import { z } from "zod";
import { supabaseConfig } from "./supabaseConfig";

const accessSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["event_admin", "super_admin"]),
  event: z
    .object({
      eventId: z.string().uuid(),
      slug: z.string().min(1),
      coupleLabel: z.string(),
    })
    .nullable(),
});

export type AdminAccess = z.infer<typeof accessSchema>;

export function requireAuthClient() {
  if (!supabaseConfig.client) {
    throw new Error("El acceso de administración todavía no está habilitado.");
  }
  return supabaseConfig.client;
}

export async function readAdminAccess(slug?: string): Promise<AdminAccess> {
  const client = requireAuthClient();
  // Validate the identity with Auth; never authorize from getSession/localStorage.
  const { data: identity, error: identityError } = await client.auth.getUser();
  if (identityError || !identity.user)
    throw new Error("Inicia sesión para continuar.");

  const normalizedSlug = slug?.trim().toLowerCase();
  if (slug !== undefined && !normalizedSlug) throw new Error("Indica la boda.");
  const { data, error } = await client.rpc("get_admin_access", {
    p_slug: normalizedSlug ?? null,
  });
  if (error)
    throw new Error(
      "No se han podido verificar los permisos. Inténtalo de nuevo.",
    );
  const parsed = accessSchema.safeParse(data);
  if (!parsed.success || parsed.data.userId !== identity.user.id) {
    throw new Error("No tienes permiso para acceder a este panel.");
  }
  const access = parsed.data;
  if (
    normalizedSlug
      ? access.event?.slug !== normalizedSlug
      : access.role !== "super_admin"
  ) {
    throw new Error("No tienes permiso para acceder a este panel.");
  }
  return access;
}
