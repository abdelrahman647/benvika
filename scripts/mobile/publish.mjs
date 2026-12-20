import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { setTimeout as wait } from "node:timers/promises";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const expected = hash(readFileSync("site/download/WekalaOS.apk"));
const terminal = createInterface({input:process.stdin, output:process.stdout});
const config = "pages-project.txt";
const project = existsSync(config) ? readFileSync(config,"utf8").trim() : "wekalaos-"+randomBytes(5).toString("hex");
if (!/^wekalaos-[a-f0-9]{10}$/.test(project)) throw Error("Invalid project name");
const site = "https://"+project+".pages.dev";
const release = JSON.parse(readFileSync("site/mobile/release.json","utf8"));
const yes = await terminal.question("Publish the WekalaOS staff site and APK to "+site+"? Type YES to continue. ");
terminal.close();
if (yes.trim()!=="YES") process.exit(0);
function wrangler(...args) {
  execFileSync("npx",["--yes","wrangler@4.176.0",...args],{shell:process.platform==="win32",stdio:"inherit"});
}
wrangler("login");
if (!existsSync(config)) {
  wrangler("pages","project","create",project,"--production-branch","mobile-release");
  writeFileSync(config,project);
}
wrangler("pages","deploy","site","--project-name",project,"--branch","mobile-release");
for(let i=0;i<20;i++) {
  try {
    const response=await fetch(site+"/mobile/release.json",{redirect:"error",signal:AbortSignal.timeout(5000)});
    if(response.ok && (await response.json()).version===release.version) {
      const apk=await fetch(site+"/download/WekalaOS.apk",{redirect:"error",signal:AbortSignal.timeout(30000)});
      if(apk.ok && hash(new Uint8Array(await apk.arrayBuffer()))===expected) {
        writeFileSync("Activate-WekalaOS.sql",readFileSync("activate.sql","utf8").replace("REPLACE-WITH-YOUR-PROJECT",project));
        console.log("Verified "+site+"/mobile/ and "+site+"/download/WekalaOS.apk");
        console.log("Run Activate-WekalaOS.sql once in your Supabase SQL Editor. Keep pages-project.txt.");
        process.exit(0);
      }
    }
  } catch {}
  await wait(3000);
}
throw Error("Deployment not yet verified. Check the production address in Cloudflare before activation.");
