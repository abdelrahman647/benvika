import { provision } from "../../../scripts/mobile/accounts.mjs";

export function POST(request: Request) {
  return provision(request, process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, process.env.WEKALA_AUTH_SECRET);
}
