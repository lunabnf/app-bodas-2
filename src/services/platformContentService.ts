import type { z } from "zod";
import { readStorageWithSchema, writeStorage } from "../lib/storage";
import { supabaseConfig } from "./supabaseConfig";

export type ContentStore<T> = {
  load: () => Promise<T>;
  save: (content: T) => Promise<T>;
  /** Vuelve a los textos del código. */
  reset: () => Promise<T>;
};

/** Contenido de la plataforma: en el servidor si hay Supabase; si no, solo en este navegador. */
export function createContentStore<T>(options: {
  key: "marketing" | "pricing";
  storageKey: string;
  schema: z.ZodType<T>;
  getDefault: () => T;
}): ContentStore<T> {
  const { key, storageKey, schema, getDefault } = options;
  // Revisión que se está editando: evita pisar cambios guardados desde otro dispositivo.
  let revision: number | null = null;

  function accept(data: unknown): T {
    const { revision: current, content } = data as { revision: number; content: unknown };
    if (content === null) {
      revision = current;
      return getDefault();
    }
    const parsed = schema.safeParse(content);
    if (!parsed.success) throw new Error("El contenido guardado en el servidor no es válido.");
    revision = current;
    return parsed.data;
  }

  async function write(content: T | null): Promise<T> {
    if (revision === null) throw new Error("Carga el contenido antes de guardarlo.");
    const { data, error } = await supabaseConfig.client!.rpc("save_platform_content", {
      p_key: key,
      p_revision: revision,
      p_content: content,
    });
    if (error) {
      throw new Error(
        error.message.includes("conflict")
          ? "Otra sesión ha cambiado este contenido. Pulsa «Recargar» antes de guardar."
          : `No se ha podido guardar: ${error.message}`
      );
    }
    return accept(data);
  }

  return {
    async load() {
      if (!supabaseConfig.enabled) return readStorageWithSchema<T>(storageKey, schema, getDefault());
      const { data, error } = await supabaseConfig.client!.rpc("get_platform_content", { p_key: key });
      if (error || !data) throw new Error("No se ha podido cargar el contenido del servidor.");
      return accept(data);
    },
    async save(content) {
      const parsed = schema.safeParse(content);
      if (!parsed.success) throw new Error("Hay campos con un contenido no válido.");
      if (supabaseConfig.enabled) return write(parsed.data);
      writeStorage(storageKey, parsed.data);
      return parsed.data;
    },
    async reset() {
      if (supabaseConfig.enabled) return write(null);
      writeStorage(storageKey, getDefault());
      return getDefault();
    },
  };
}
