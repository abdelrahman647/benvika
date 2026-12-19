# Staging checkout checks

Use Node 24 and an isolated Supabase test project. Keep test credentials in an ignored
`.env.race.local` file, separate from the app's `.env.local`. Set
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `TEST_STAFF_EMAIL` and
`TEST_STAFF_PASSWORD`. Use a dedicated verified test user on the private staff allowlist.
The test signs in four times, so the project must support concurrent sessions.

Before running, confirm the staging database has a seller, the staff policies and the
sales ledger migration. The dashboard expects staff read access to sales with a
seller foreign key and the following functions.

- `sell_item(p_sku text, p_payment_method text default 'cash')` returns boolean.
  The update and ledger insert must commit together, with a unique item_id.
- `sales_daily(p_from date, p_to date)` returns day, items_sold and revenue.
- `sales_by_seller(p_from date, p_to date)` returns seller_id, seller_name,
  items_sold and revenue. Both ranges include the end date in Africa/Cairo.

Run manually, replacing PROJECT with the test project reference.

```sh
node --env-file=.env.race.local scripts/race-test.mjs --staging=PROJECT.supabase.co
```

Expect one success, 19 false results, and one EGP 1 cash sale. Save the printed SKU.
The script leaves test data in place, including on failure. Review it before using
the optional commented cleanup SQL. Never run the test or cleanup on a live store.

On two staff sessions, open /dashboard, select Today and refresh. Look up that SKU
in both dashboards and compare totals. Test each payment method using separate
staging items on /pos. Check the downloaded CSV against the full selected range.
Verify signed-out and unapproved accounts cannot read sales or run checkout.
