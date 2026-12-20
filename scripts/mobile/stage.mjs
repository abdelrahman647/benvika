// Keep the same signed installer across web-only releases.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, mkdirSync, cpSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const expected = "70384fd97ee7d2f2989d7cb3fd2a033f1793ab7c0773c8d3b9468d124f285231";
const local = "build/WekalaOS-Live.apk";
let apk;
if (existsSync(local)) {
  apk = readFileSync(local);
} else {
  const project = process.env.CLOUDFLARE_PAGES_PROJECT;
  if (!project || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(project)) throw Error("Set CLOUDFLARE_PAGES_PROJECT to your production Pages project name.");
  const response = await fetch(`https://${project}.pages.dev/download/WekalaOS.apk`, {redirect:"error", signal:AbortSignal.timeout(60000)});
  if (!response.ok) throw Error("Previous APK unavailable. Restore the verified installer before publication.");
  apk = Buffer.from(await response.arrayBuffer());
}
if (createHash("sha256").update(apk).digest("hex") !== expected) throw Error("Unexpected installer. Verify the Android signature and release checksum first.");
const {out} = process.argv[2] ? {out:resolve(process.argv[2])} : await import("./export.mjs");
if (!existsSync(resolve(out,"mobile/release.json"))) throw Error("Missing mobile release metadata.");
rmSync("build/pages",{recursive:true,force:true});
cpSync(out,"build/pages",{recursive:true});
mkdirSync("build/pages/download",{recursive:true});
writeFileSync("build/pages/download/WekalaOS.apk",apk);
console.log("Pages upload ready in build/pages");
