# WekalaOS Android APK — Build Guide

This wraps the static staff app (same code that deploys to Cloudflare) in a native Android
shell via **Capacitor**, so it installs on a phone like a normal app. The U²-Net cutout model
and the ONNX runtime ship *inside* the APK, so background removal works offline; Supabase
sign-in and inventory still need internet.

The Android project is already scaffolded in `android/`. You just need a machine with:
- Android Studio (or Android SDK) + **JDK 21**
- Node 18+

## 1. Build the web bundle into the APK's webDir
```bash
npm ci
npm run apk:web
```
This builds Next.js static export → `apk-web/` (includes `cutout/u2netp.onnx` + ORT runtime + PWA icons).

## 2. Sync web assets into the Android project
```bash
npx cap sync android
```

## 3a. Debug APK (fast, test on your own phone)
```bash
cd android
./gradlew assembleDebug        # Windows: gradlew.bat assembleDebug
```
Output: `android/app/build/outputs/apk/debug/app-debug.apk`

Install on a plugged-in phone (USB debugging on):
```bash
adb install android/app/build/outputs/apk/debug/app-debug.apk
```

## 3b. Signed release APK (for distribution)
Create a keystore once:
```bash
keytool -genkeypair -alias wekalaos -keyalg RSA -keysize 2048 -validity 10000 \
  -keystore wekalaos-release.jks
```
Edit `android/app/build.gradle` to add a `signingConfigs` block pointing at that keystore,
attach it to the `release` build type, then:
```bash
cd android && ./gradlew assembleRelease
```
Output: `android/app/build/outputs/apk/release/app-release-unsigned.apk`
(If you add the keystore signing config, it becomes `app-release.apk` — installable directly.)

## Notes
- **Camera:** the intake screen uses `<input type=file accept=image/* capture>`; on Android the
  Capacitor WebView opens the native camera/gallery automatically. No extra plugin required.
- **Internet:** sign-in and inventory/sales call your Supabase project (`sgrczblikkftyjipnyic`).
  Without internet the app opens but shows "connection failed."
- The `android/` folder and `apk-web/` are build artifacts; only the config + scripts + `apk-web`
  source inputs are needed to reproduce. Commit `capacitor.config.ts`, `android/`, and the
  `apk:*` scripts so the build is reproducible.
