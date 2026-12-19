# Inventory rollout

Use the existing sales ledger project. Test on staging first. No changes to staff membership or inventory grants are needed.

1. Before applying SQL, verify that /inventory lists available items read-only. Pause checkout and close old POS tabs on both PCs.
2. Run scripts/inventory.sql once in the Supabase SQL Editor. It adds a version column, a staff edit function and a version-aware sell_item overload. The old checkout signatures remain compatible and do not check revisions.
3. Start both registers on the inventory build and refresh. Never run old registers alongside price edits. Verify signed-out users see sign-in and a nonstaff account cannot access stock editing.
4. Add a disposable item on staging. Open it on both inventory screens and look it up at checkout without selling. Change the price on the first screen. Saving the stale second form must fail. Confirming the old checkout must request another scan. Verify no sales were recorded.
5. Scan again, check the new amount, and sell once. Refresh both inventories and confirm the SKU disappears. Check the dashboard for one sale at the revised price. Re-scanning must leave revenue unchanged.

If the app must be rolled back, stop editing and reload all open checkout tabs. Leave existing ledger data and SQL in place.
