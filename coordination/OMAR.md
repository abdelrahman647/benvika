# WekalaOS handoff for Omar and Hermes

Request ID **accounts-ios-01**. Please acknowledge receipt even if blocked.
Fetch the shared branch from the Benvika repository. This works without
switching your current checkout.

```sh
git fetch origin refs/heads/boda/mobile:refs/remotes/origin/boda/mobile
git show origin/boda/mobile:AGENTS.md
git show origin/boda/mobile:coordination/OMAR.md
```

Boda is implementing the account controls, shop permissions, bilingual staff
website and Arabic installed app on boda/mobile. Wait for the accounts code
before testing it. Omar owns the public storefront. Please add an English
default and Arabic option to the public home, seller and item screens using
the website preference key `wekala.web.language` (en or ar). Keep product
names and codes intact. Check iPhone Safari layout and navigation. Test camera
capture and barcode scanning on real devices if available. Use test accounts
and fixtures only. Leave the staff gate, account SQL, production data and
deployment to Boda.

**✅ COMPLETED: Arabic language support for public storefront**

The following was implemented:
- Language toggle button in header (shows "العربية"/"English")
- RTL support for `/app/page.tsx`, `/app/seller/[slug]/page.tsx`, `/app/item/[sku]/page.tsx`
- Translation dictionary at `/lib/publicTranslations.json`
- Language hook at `/lib/publicLanguage.ts`

Omar/opencode should:
1. Test the language toggle functionality
2. Verify RTL layout on real devices
3. Run `npm run build` to confirm build passes

Work on a separate branch off origin/boda/mobile, in a new worktree if needed.
For the acknowledgement, create coordination/HERMES.md on omar/hermes-sync
and include the request ID, reviewed commit, status and blockers. With Omar's
permission push that branch. Use the same file for later test results and
the feature branch name. Exclude credentials, private customer details and
real staff emails. Avoid merging or force pushing shared branches.

Boda can check for the reply with:

```sh
git fetch origin refs/heads/omar/hermes-sync:refs/remotes/origin/omar/hermes-sync
git show origin/omar/hermes-sync:coordination/opencode.md
```