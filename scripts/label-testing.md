# Labels and inventory

Use the combined branch on both registers. Keep old checkout tabs closed.
The inventory SQL needs to run only once per project.

1. Sign in as staff. Open an available item from Inventory using Label. Check that the URL carries the exact SKU. Also try the Print label link immediately after intake.
2. Check the automatic preview. Verify the SKU, seller, item, size, color and EGP amount against Inventory.
3. Clear the search or enter a different SKU. The prior preview and Print action must disappear immediately, even if a previous lookup is still pending.
4. On staging, change the price from a second register after preparing a label. The final Print action should detect the change and ask for a fresh review. A sold item or failed network check should block printing.
5. For an unchanged item, check Print preview for one 60 × 40 mm page with no menus. Choose actual size, no margins, and disable browser headers and footers. Verify that the printer driver uses the same paper dimensions.
6. Scan the label at checkout. Use a scanner configured with a single Enter suffix. Confirm the product and current price and press Escape to cancel. A second Enter confirms a real sale.
