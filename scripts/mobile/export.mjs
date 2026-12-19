// Build only the staff client. No Next.js server, paid APIs or private env files go to the host.
import "./runtime.mjs";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url?.startsWith("https://") || !key?.startsWith("sb_publishable_")) {
  throw new Error("Static export requires the Supabase HTTPS URL and a publishable key.");
}

mkdirSync(".staff-export", { recursive: true });
const dir = mkdtempSync(".staff-export/build-");
for (const file of ["app/globals.css","app/mobile","app/intake","app/inventory","app/labels","app/pos",
  "app/dashboard","app/status","lib","public","tsconfig.json","postcss.config.js","tailwind.config.ts"]) {
  cpSync(file, resolve(dir, file), { recursive: true, filter: source => !source.endsWith(".test.ts") });
}
function write(file, data) { writeFileSync(resolve(dir, file), data); }
write("next.config.js", 'module.exports = { output: "export", trailingSlash: true, images: { unoptimized: true } };');
write("app/layout.tsx", `import "./globals.css";
export { metadata, viewport } from "./mobile/layout";
export default function StaffLayout({children}: {children: React.ReactNode}) {
  return <html lang="en"><body><main className="mx-auto max-w-7xl">{children}</main></body></html>;
}`);
write("app/page.tsx", 'import Mobile from "./mobile/page"; export default function Start() { return <Mobile />; }');
execFileSync(process.execPath, [resolve("node_modules/next/dist/bin/next"), "build"], { cwd: dir, stdio: "inherit" });
write("out/_headers", `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(self), microphone=()
  X-Frame-Options: DENY
/cutout/*.wasm
  Content-Type: application/wasm
/cutout/*.mjs
  Content-Type: text/javascript
/mobile/app.webmanifest
  Content-Type: application/manifest+json
`);
console.log("Upload the contents of", resolve(dir, "out"));
