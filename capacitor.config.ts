import type { CapacitorConfig } from "@capacitor/cli";

// Wraps the static staff app (built into ./apk-web) in a native Android shell.
// The app still talks to Supabase over HTTPS; the cutout model ships inside the APK.
const config: CapacitorConfig = {
  appId: "com.wekala.staff",
  appName: "WekalaOS",
  webDir: "apk-web",
  backgroundColor: "#f6f7f4",
  android: {
    allowMixedContent: false,
  },
};

export default config;
