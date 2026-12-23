# WekalaOS

Online store for thrift shops. Every item is 1-of-1, so a sold item must never be sellable twice.

## Stack

Next.js (App Router) 14.2.35 + TypeScript + Tailwind + Supabase (Postgres, Storage).

## Rules

- **Stack**: Next.js 14.2.35 (NOT 15+). Never use `npm audit fix --force`.
- **Supabase client lives in** `/lib/supabase.ts`. Import it, never create another.
- **Item type**: `{ id, sku, seller_id, name, color, size, price, image_url, status: 'available' | 'sold', created_at }`
- **Staff access** is via approved-email allowlist using `public.is_wekala_staff()`. Check access via RPC, not client-side logic.
- **Selling an item** only happens through the SQL function `sell_item(p_sku)`. Never update `items.status` from client code.
- **The sales ledger** is written only inside `sell_item()`. No direct INSERT to `public.sales` from clients.
- **Currency** is EGP.
- **Migrations** are applied by hand in the Supabase SQL editor, staging first.
- **Race test** runs on staging only.
- **Never commit `.env*` files**.

## Ownership

- **Omar**: `/supabase`, `/ml-service`, `/app/page.tsx`, `/app/seller`, `/app/item`, `/components`, `/app/layout.tsx`
- **Boda**: `/app/intake`, `/app/pos`, `/app/dashboard`, `/app/api`, `/ml`, `/mobile`, `/lib/sku.ts`, `/lib/intake.ts`
- Don't edit files owned by the other person.

## Workflow

After changes, run `npm run build` and fix errors before finishing.