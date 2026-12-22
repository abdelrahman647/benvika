# WekalaOS Live
For the accounts release, follow [ACCOUNTS.md](./ACCOUNTS.md) first. Use the full staged Pages folder including the worker. Older static packages lack the account endpoint.

## Activate once on the owner's Windows PC

1. Extract WekalaOS-Publish.zip. Use Node 22 or 24 and double-click Publish.cmd. Type YES and sign in to the Cloudflare account that will own this site. The publisher uses Wrangler to create a new dedicated Pages project, leaving any existing site alone. It uploads only the public staff build and the signed installer. Keep the extracted folder including pages-project.txt. To retry after project creation use the same folder.
2. Once the version and APK checksum are verified, run the generated Activate-WekalaOS.sql in this app's Supabase SQL Editor. Only use a permanent production domain you control. The SQL provides a read-only public function containing that URL. Never expose the service role or your Cloudflare token. To disable remote loading, drop public.mobile_release_origin() before retiring the site. Keep ownership of the domain while clients use it.
3. Install WekalaOS-Live.apk once. It updates the signed com.benvika.wekalaos demo. Omar's com.wekala.staff package remains separate. Open Live and sign in. A fallback toast means the packaged app opened instead. Check the SQL function and connectivity, then close and reopen. Sessions are separate per origin.

## Publish future web changes

Set these in the private GitHub repository under Settings → Secrets and variables → Actions. Use the Variables tab for CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_PAGES_PROJECT (the name in pages-project.txt), NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (the sb_publishable_ key). Use Secrets for CLOUDFLARE_API_TOKEN with Pages Edit for the target account. Protect mobile-release and limit who can publish to it.

Push reviewed changes containing the mobile release workflow to mobile-release. GitHub Actions tests and builds, verifies the installer from the existing production site, then publishes to the same Pages project. Broken builds or unexpected APK hashes stop publication. To publish locally from the repository, use npm ci, set CLOUDFLARE_PAGES_PROJECT, run node scripts/mobile/stage.mjs with the public configuration in .env.local and use npx wrangler pages deploy build/pages --project-name YOUR_PROJECT --branch mobile-release after wrangler login. Never redeploy the old setup folder over a newer release. Roll back with Cloudflare Pages deployment history.

The APK starts from the administrator's HTTPS site or the bundled fallback on connection failure. Staff Home checks the release on mount, return to foreground, reconnection and every two minutes. Intake and checkout never trigger automatic reloads. The app needs internet for sign-in and sales.

## Native changes

Android permissions, native bridges and fallback upgrades require a new signed APK. The Live shell is in android-live, separate from Capacitor. Build with npm run build:mobile and pass its output path to android-live/build.sh with ANDROID_JAR (API 35), BUILD_TOOLS, KEYSTORE and SIGN_PASS configured privately. Increment versionCode, use the original signing key and update the installer checksum in scripts/mobile/stage.mjs after signature verification. Preserve the private key outside source control.
