# WekalaOS mobile staff app

Use the same trusted HTTPS origin for both registers. Open /mobile in Safari or Chrome. Use Share or the browser menu, then Add to Home Screen. Sign in with an approved staff account. Home-screen sessions may require a fresh sign-in. This web app requires an internet connection. Do not expose the Next.js development server to the internet.

Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local. Use the project’s sb_publishable_ key. No background-removal key or account is needed. The staff intake screen runs U²-Net small locally in a web worker and uses about 16 MB of model and runtime downloads on first use. It uploads only the chosen photo when you save. Published photos are public. Avoid personal information in photos.

## Publish the standalone staff app

Use Node 22 or 24 and run npm ci followed by npm run build:mobile. The last line shows the generated out folder. Upload just its contents to an HTTPS static host with directory indexes. For Cloudflare Pages, choose Workers & Pages → Create application → Pages → Drag and drop your files. Upload the out folder or a zip with index.html at its root. Deploy and share the assigned pages.dev URL. The home screen offers install instructions before sign-in. Staff should use the same origin for future updates.

The static package exposes only the public Supabase configuration. Staff permissions depend on Supabase Auth and database policies. It has no Node server, API keys for photo services, public storefront routes, or offline sales. The separate Next.js build continues to serve the storefront and legacy provider API. Use the static export on a dedicated origin. Do not publish the repository or .env.local.

## Phone checks

1. Open Inventory, choose Barcode and verify the current price, SKU and Code 128 preview. Follow scripts/label-testing.md. Changing the search should clear the old preview. Print label must check availability and current details again.
2. In Checkout, tap Scan barcode and allow camera access. Aim at a second screen or a physical label. Confirm the item and price, then cancel checkout. A scan alone must never sell. Check manual entry with camera permission denied.
3. In Add, try both Take photo and Choose photo. Use an evenly lit, contrasting background with space between garments. Tap Remove background & count pieces. Confirm the cleaned image before saving. If local processing fails, explicitly select Use original photo or choose another photo.
4. On staging, try two separate garments. Choose a preview, fill in the details and save. Use Add next piece before navigating away. Unsaved previews are in memory. Confirm separate SKUs, public images and inventory rows. The storefront may take a refresh after its cache expires.
5. Repeat with touching garments. The estimate counts connected foreground shapes above 0.5% of the image, up to eight. Overlap, shadows, loose parts or missed foreground can change the count. Retake the photo when uncertain. Each save creates one item.
