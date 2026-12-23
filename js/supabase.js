import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const configured =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("PASTE_") &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes("PASTE_");

if (!configured) {
  console.warn("Supabase is not configured. Edit js/config.js with your project URL and publishable/anon key.");
}

export const supabase = configured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

export function ensureSupabase() {
  if (!supabase) {
    throw new Error("Supabase is not configured. Add your Project URL and publishable/anon key in js/config.js.");
  }
  return supabase;
}
