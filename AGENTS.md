# WekalaOS
Online store for thrift shops. Every item is 1-of-1, so a sold item must never be sellable twice.

## Stack
Next.js (App Router) + TypeScript + Tailwind + Supabase (Postgres, Storage).

## Rules
- Supabase client lives in /lib/supabase.ts. Import it, never create another.
- Item type: { id, sku, seller_id, name, color, size, price, image_url, status: 'available' | 'sold', created_at }
- Selling an item only happens through the SQL function `sell_item(p_sku)`. Never update status from client code.
- Currency is EGP.

## Ownership
- Friend: /supabase, /lib/supabase.ts, /app/page.tsx, /app/seller, /app/item, /components, /app/layout.tsx
- Boda: /app/intake, /app/pos, /lib/sku.ts, /lib/intake.ts, /app/api
- Don't edit files owned by the other person.

## Workflow
After changes, run `npm run build` and fix errors before finishing.
