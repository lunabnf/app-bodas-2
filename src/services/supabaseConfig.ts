import { createClient } from "@supabase/supabase-js";

const url = import.meta.env["VITE_SUPABASE_URL"];
const anonKey = import.meta.env["VITE_SUPABASE_ANON_KEY"] || import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const dataEnabled = import.meta.env["VITE_ENABLE_SUPABASE_DATA"] === "true";
const configured = Boolean(url && anonKey);

export const supabaseConfig = {
  configured,
  enabled: configured && dataEnabled,
  url: url ?? "",
  key: anonKey ?? "",
  client: url && anonKey ? createClient(url, anonKey) : null,
};
