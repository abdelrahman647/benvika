# WekalaOS mobile staff app

Use the same trusted HTTPS origin for both registers. Open /mobile in Safari or Chrome. Use Share or the browser menu, then Add to Home Screen. Sign in with an approved staff account. Home-screen sessions may require a fresh sign-in. This web app requires an internet connection. Do not expose the Next.js development server to the internet.

Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY as usual. For new accounts, create a key at https://app.leonardo.ai/api-access and set LEONARDO_API_KEY. Existing remove.bg accounts can keep REMOVE_BG_API_KEY. Leonardo takes precedence when both are set. Configure keys only in the server environment or ignored .env.local. Restart after local changes, or redeploy the private HTTPS environment. Never use a NEXT_PUBLIC prefix for the remove.bg key. Photo cleanup is optional and consumes provider credits. Files go to the configured provider only on request. Published item photos are public. Avoid personal information in photos.

## Phone checks

1. Open Inventory, choose Barcode and verify the current price, SKU and Code 128 preview. Follow scripts/label-testing.md. Changing the search should clear the old preview. Print label must check availability and current details again.
2. In Checkout, tap Scan barcode and allow camera access. Aim at a second screen or a physical label. Confirm the item and price, then cancel checkout. A scan alone must never sell. Check manual entry with camera permission denied.
3. In Add, try both Take photo and Choose photo. Use an evenly lit, contrasting background with space between garments. Tap Remove background & count pieces. Confirm the cleaned image before saving. If the key is missing or processing fails, explicitly select Use original photo or choose another photo.
4. On staging, try two separate garments. Choose a preview, fill in the details and save. Use Add next piece before navigating away. Unsaved previews are in memory. Confirm separate SKUs, public images and inventory rows. The storefront may take a refresh after its cache expires.
5. Repeat with touching garments. The estimate counts connected foreground shapes above 0.5% of the image, up to eight. Overlap, shadows, loose parts or missed foreground can change the count. Retake the photo when uncertain. Each save creates one item.
