import { supabaseConfig } from "./supabaseConfig";

export const publicationLabels = {
  draft: "Borrador. El equipo debe publicar la boda antes de enviar invitaciones.",
  paused: "Publicación en pausa. Las invitaciones están desactivadas.",
  active: "Boda publicada. Ya puedes compartir las invitaciones.",
  demo: "Demostración. Los QR son de prueba.",
  checking: "Comprobando publicación…",
  unavailable: "No se pudo comprobar la publicación. Recarga antes de enviar invitaciones.",
};
export type Publication = keyof typeof publicationLabels;

export async function readPublication(slug?: string): Promise<Publication> {
  const name = slug?.trim().toLowerCase();
  if (!name) return "unavailable";
  if (!supabaseConfig.enabled) return name === "demo" ? "demo" : "unavailable";
  if (!supabaseConfig.client) return "unavailable";
  try {
    const { data, error } = await supabaseConfig.client
      .from("weddings").select("status").eq("slug", name).single();
    if (error) return "unavailable";
    const status = data?.status;
    return status === "active" || status === "draft" || status === "paused"
      ? status : "unavailable";
  } catch {
    return "unavailable";
  }
}
