import { supabaseConfig } from "./supabaseConfig";

export type WeddingBundle = {
  wedding: {
    id: string;
    slug: string;
    eventName: string;
    coupleLabel: string | null;
    weddingDate: string | null;
    status: "draft" | "active" | "paused";
  };
  settings: {
    fecha: string | null;
    hora: string | null;
    novio: string | null;
    novia: string | null;
    portada: string | null;
    guestHomeEnabled: boolean;
    mostrarPrograma: boolean;
    mostrarMesas: boolean;
    guestHomeTitle: string | null;
    guestHomeSubtitle: string | null;
  } | null;
  programItems: Array<{
    id: string;
    sortOrder: number;
    startsAt: string | null;
    title: string;
    description: string | null;
    location: string | null;
  }>;
};

export async function getWeddingBundleBySlug(slug: string): Promise<WeddingBundle | null> {
  if (!supabaseConfig.enabled) return null;
  const { fetchEventSnapshot } = await import("./eventPersistenceService");
  const snapshot = await fetchEventSnapshot(slug, false, null);
  return { wedding: { ...snapshot.wedding, eventName: snapshot.wedding.coupleLabel, weddingDate: null, status: "active" }, settings: null, programItems: [] };
}

export type PublicWedding = { id: string; nombre: string; slug: string; codigo: string };
export async function searchPublicWeddings(query: string): Promise<PublicWedding[]> {
  const term = query.trim().replace(/[^\p{L}\p{N} -]/gu, "");
  if (!supabaseConfig.client || term.length < 2) return [];
  const { data, error } = await supabaseConfig.client.from("weddings")
    .select("id,slug,couple_label,event_name").eq("status", "active")
    .or(`slug.ilike.%${term}%,couple_label.ilike.%${term}%`).limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []).map((w) => ({ id: w.id, slug: w.slug, nombre: w.couple_label || w.event_name, codigo: w.slug }));
}
