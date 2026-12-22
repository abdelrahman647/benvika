# WekalaOS accounts and iPhone release

Use this only for the dedicated WekalaOS Supabase project. This release closes public signup for the entire Auth project, including direct signup and social signup. Existing staff logins continue working. Existing confirmed staff are mapped once to Auth UUIDs. Future edits to the legacy staff email list do not grant or remove access.

## One-time setup for the owner

1. Verify that the owner can sign in and is a confirmed, approved staff member. In Supabase Authentication, open Sign In / Providers and turn off **Allow new users to sign up**. Leave email and password login enabled. Save.
2. Back up your database. Run supabase/verify.sql (01-Verify.sql in the Windows package) in SQL Editor and inspect the results privately. The expected installation has wekala_private.staff(email), the staff_intake policy, versioned inventory editing and staff-only sales. Do not run schema.sql.
3. In SQL Editor, run scripts/accounts.sql once with OWNER_EMAIL_HERE replaced by the owner's confirmed email. The private Windows package already sets that address in 02-Accounts.sql. Look for one owner in the results. Stop if there is any error. Do not retry the old staff or inventory migrations on top of this change.
4. Create a dedicated secret API key for this project in Supabase Project Settings → API Keys. In Cloudflare Workers & Pages → your production Pages project → Settings → Variables and Secrets, add it as an encrypted **Secret** named WEKALA_AUTH_SECRET in Production. Save before deploying. Never place this key in Git, the app, a NEXT_PUBLIC variable, chat or screenshots. The server uses it only for Auth account creation. Anyone controlling production server code can use this key, so protect deployment permissions.
5. Extract the Windows package. Run Update.cmd from the extracted folder with Node 22 or 24 and enter YES. Complete Cloudflare login if requested and wait for verification. Deploy only the site subdirectory. Do not upload this entire package. The existing Live APK gets the hosted screens on return to Home. The older bundled fallback remains unchanged.
6. Open /mobile/ and sign in as the owner. On Home, expand Admin panel. If Omar already has an approved coworker login, use **Appoint existing coworker as admin** with his confirmed email. Otherwise choose **Create second admin**. Only the owner can fill the second slot or return that admin to staff. To change the second admin, return the existing one to staff first. Demotion leaves full staff access. For a full suspension ban the user in Supabase Auth. Use separate logins. Never share the owner password.
7. For each shop choose **Add shop account**. Select the existing shop, or choose **New shop** and enter its name. Verify the email with the shop before creating the login. The account is confirmed immediately without sending email. Use a unique password of at least 12 characters and share credentials privately. Ordinary coworkers have all-shop stock, checkout and reporting access. Shop accounts can add and edit their own available items. Public listings remain public. Test with a dedicated test shop before distributing to sellers.

## iPhone

Open the production /mobile/ link in Safari. Tap Share → Add to Home Screen, enable Open as Web App if offered, and tap Add. Open the icon and sign in. Use the camera or photo library when adding items. This is an online web app. The browser is English by default with an Arabic switch. The installed app uses Arabic only. No App Store download or separate server keys are needed on phones.

## Development

Use node scripts/mobile/stage.mjs to create the complete Pages directory. The raw static export alone lacks the account worker. For local Next development set WEKALA_AUTH_SECRET only in the server environment for a test project. Never test real account creation on production. Run npm test, npx tsc --noEmit and npm run build. For an isolated SQL regression test, install @electric-sql/pglite in a temporary directory, copy scripts/mobile/test-accounts-db.mjs alongside its node_modules and run that copy with Node 22+ from the repository root. It uses a disposable in-memory database.
