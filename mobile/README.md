# WekalaOS Mobile (`/mobile`)

Expo (SDK 58, TypeScript, `expo-router`) staff app that runs in **Expo Go** on iPhone.

## Screens

1. **Sign in** — Email/password using the same Supabase accounts as the website. Verifies access via `supabase.rpc("is_wekala_staff")`; non-staff accounts are signed out and shown `"Not an approved staff account"`.
2. **Intake** — Single-item intake with camera/library photo (`expo-image-picker`), seller picker loaded from `sellers`, name, color, size (`S`, `M`, `L`, `XL`, `XXL`), price in EGP, SKU generation (`lib/sku.ts`), upload to `item-images` at `${sku}.jpg` (`upsert: false`, real content type), insert into `items` with up to 3 SKU collision retries, and large SKU confirmation.
3. **POS** — Code128 and QR scanning via `expo-camera` (or manual SKU entry), item card from `items`, payment selector (`cash`, `card`, `instapay`, `other`), and Sell button calling `supabase.rpc("sell_item", { p_sku, p_payment_method })`.

## Windows Setup (PowerShell)

```powershell
cd mobile
copy .env.example .env
```

Edit `.env` with your Supabase project URL and anon key (never commit `.env`):

```env
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

Install dependencies (if not already installed) and start Expo:

```powershell
npm install
npx expo start
```

### Open in Expo Go on iPhone

1. Install **Expo Go** from the App Store on your iPhone.
2. Make sure your PC and iPhone are on the same Wi-Fi network (or run `npx expo start --tunnel` if on different networks).
3. Scan the QR code shown in the PowerShell terminal with the iPhone Camera app to open the app in Expo Go.

## Tests

```powershell
npm test
```

Runs Vitest tests for `lib/sku.ts`.
