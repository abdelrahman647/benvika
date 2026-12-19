import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Allow static rendering before the deployment has credentials.
export const supabase = url && key ? createClient(url, key) : null;
