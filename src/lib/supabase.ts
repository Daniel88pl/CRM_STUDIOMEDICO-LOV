// Client Supabase condiviso.
// Le due variabili arrivano da .env (Vite le espone come import.meta.env.VITE_*).
// In Lovable, collegando Supabase, vengono impostate automaticamente.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !anonKey) {
  throw new Error(
    "Variabili Supabase mancanti: imposta VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nel file .env",
  );
}

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
