// Build the static staff app into a STABLE folder (apk-web/) so Capacitor can wrap it as an APK.
// Mirrors scripts/mobile/export.mjs (Cloudflare) but writes to a fixed webDir instead of a temp dir.
import "./runtime.mjs";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url?.startsWith("https://") || !key?.startsWith("sb_publishable_")) {
  throw new Error("APK build requires the Supabase HTTPS URL and a publishable key in .env.local.");
}

process.env.NEXT_PUBLIC_PACKAGED_APP = "1";
const src = resolve("apk-web-src");
rmSync(src, { recursive: true, force: true });
mkdirSync(src, { recursive: true });
for (const file of ["app/globals.css","app/mobile","app/size-scanner","app/intake","app/inventory","app/labels","app/pos",
  "app/dashboard","app/status","lib","public","tsconfig.json","postcss.config.js","tailwind.config.ts"]) {
  cpSync(file, resolve(src, file), { recursive: true, filter: s => s !== "public/ocr" && !s.endsWith(".test.ts") });
}
function write(file, data) { writeFileSync(resolve(src, file), data); }
write("next.config.js", 'module.exports = { output: "export", trailingSlash: true, images: { unoptimized: true } };');
write("app/layout.tsx", `import "./globals.css";
export { metadata, viewport } from "./mobile/layout";
export default function StaffLayout({children}: {children: React.ReactNode}) {
  return <html lang="ar" dir="rtl"><body><main className="mx-auto max-w-7xl">{children}</main></body></html>;
}`);
write("app/page.tsx", 'import Mobile from "./mobile/page"; export default function Start() { return <Mobile />; }');
execFileSync(process.execPath, [resolve("node_modules/next/dist/bin/next"), "build"], { cwd: src, stdio: "inherit" });

// Publish the build to a stable folder Capacitor points at.
rmSync("apk-web", { recursive: true, force: true });
cpSync(resolve(src, "out"), "apk-web", { recursive: true });
console.log("Weka staff app built to apk-web/ (Capacitor webDir). Run `npx cap sync` then build the APK.");
