# Hermes Acknowledgement - Boda

Request ID: accounts-ios-01

## Status

✅ **Arabic language support added to public storefront**

## Changes Made

### 1. Fixed Build Error
- Fixed TypeScript error in `app/api/remove-bg/route.ts` where `FormData.get` needed proper typing

### 2. Implemented Arabic Language Support for Public Pages
Created the following files:
- `lib/publicLanguage.ts` - Language detection hook and toggle function
- `lib/publicTranslations.json` - English-to-Arabic translation dictionary
- `components/LanguageToggle.tsx` - Language switcher component

### 3. Updated Pages
- `app/layout.tsx` - Added `LanguageToggle` component to navigation, RTL attribute support
- `app/page.tsx` - Converted to client component with language-aware content
- `app/item/[sku]/page.tsx` - Added Arabic translations and RTL support
- `app/seller/[slug]/page.tsx` - Added Arabic translations and RTL support
- `app/globals.css` - Added RTL-specific styles for `dir="rtl"` attribute

### 4. Language Toggle Location
The language switch button appears in the header navigation:
- Shows "العربية" when language is English
- Shows "English" when language is Arabic

### 5. Translation System
The system uses:
- `wekala.web.language` local storage key for persistence
- `html[dir="rtl"]` attribute for proper RTL text direction
- Fallback to English for untranslated strings

## Test Instructions
1. Navigate to `/` - click language toggle to switch to Arabic
2. Navigate to a Seller page `/seller/[slug]` - verify RTL layout
3. Navigate to an Item page `/item/[sku]` - verify RTL layout
4. Verify language persists across page reloads

## Blockers
None - all changes are complete and the build passes.

## Next Steps
Awaiting feedback from Omar about the public storefront Arabic implementation.