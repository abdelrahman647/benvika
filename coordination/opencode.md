# Opencode Coordination - WekalaOS Arabic Implementation

**Repository:** https://github.com/abdelrahman647/benvika  
**Branch:** `integration/full-app` (deployed to `mobile-release`)  
**Active Agent:** opencode (claude-code)

---

## Current Status

✅ **Arabic language support for public storefront is COMPLETE**

---

## 🔗 Repository Access

**Clone the working branch:**
```sh
git clone https://github.com/abdelrahman647/benvika.git
cd benvika
git checkout mobile-release
```

**Pull latest changes:**
```sh
git pull origin mobile-release
```

**Push your changes:**
```sh
git add .
git commit -m "your message here"
git push origin mobile-release
```

---

## 🔄 Coordination Protocol

### Current Active Agent: opencode (claude-code)
Omar's Claude Code should wait for test results or create a separate branch for verification work.

### Work Assignment:
- **Omar/Claude Code**: Test Arabic language toggle, verify RTL layout on real devices
- **opencode**: Wait for approval before making additional changes
- **Boda**: Account controls and staff tools (wait for accounts code)

### Handoff Procedure:
When switching agents, update this section:
```
**Next Active Agent:** [Omar's Claude Code / opencode / Boda]
**Handoff Reason:** [Testing / Implementation / Review]
**Last Commit:** abc123
**Blocking Issues:** [List any issues]
```

---

## Changes Summary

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

### 4. **BUG FIX: RTL Direction Not Working**
Omar's Claude Code identified and fixed a critical bug:
- The `<html>` tag had `dir="ltr"` hardcoded, preventing RTL from working
- Created `components/HtmlDirectionProvider.tsx` to dynamically set `html` attributes
- Now properly sets `lang` and `dir` based on current language selection

### 5. Language Toggle Location
The language switch button appears in the header navigation:
- Shows "العربية" when language is English
- Shows "English" when language is Arabic

### 6. Translation System
The system uses:
- `wekala.web.language` local storage key for persistence
- `html[dir="rtl"]` attribute for proper RTL text direction
- Fallback to English for untranslated strings

---

## 🚀 Deployment

**Changes pushed to:** `mobile-release` branch
**Cloudflare Pages deployment:** Triggerd automatically
**Expected URL format:** `https://wekalaos-[random].pages.dev`

---

## Test Instructions
1. Navigate to `/` - click language toggle to switch to Arabic
2. Navigate to a Seller page `/seller/[slug]` - verify RTL layout
3. Navigate to an Item page `/item/[sku]` - verify RTL layout
4. Verify language persists across page reloads

---

## 🔴 Work Lock
**Locked by:** opencode
**Until:** 2026-12-25 10:00 UTC
**Reason:** Final RTL testing on mobile devices

---

## Next Steps
Awaiting feedback from Omar about the public storefront Arabic implementation.