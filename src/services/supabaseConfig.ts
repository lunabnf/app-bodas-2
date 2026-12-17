import { createClient } from "@supabase/supabase-js";

const url = import.meta.env["VITE_SUPABASE_URL"];
// Supabase ofrece la clave pública como "anon key" (proyectos antiguos) o
// "publishable key" (proyectos nuevos). Cualquiera de las dos sirve aquí.
const anonKey =
  import.meta.env["VITE_SUPABASE_ANON_KEY"] || import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

export const supabaseConfig = {
  enabled: Boolean(url && anonKey),
  url: url ?? "",
  key: anonKey ?? "",
  client:
    url && anonKey
      ? createClient(url, anonKey, {
          auth: { persistSession: true, autoRefreshToken: true },
        })
      : null,
};
