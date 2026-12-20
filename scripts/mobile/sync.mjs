// Run in a Benvika checkout. Keep the developer's active branch and edits untouched.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { parseEnv } from "node:util";
import { platform } from "node:os";

function git(dir,...args) {
  return execFileSync("git",args,{cwd:dir,encoding:"utf8"}).trim();
}
const root=git(process.cwd(),"rev-parse","--show-toplevel");
const remote=git(root,"remote","get-url","origin");
if(!/^(https:\/\/github\.com\/|git@github\.com:)abdelrahman647\/benvika(\.git)?\/?$/i.test(remote))
  throw Error("Open the abdelrahman647/benvika checkout first.");
const target=join(dirname(root),"Benvika-synced");
const ref="refs/remotes/origin/boda/mobile";
git(root,"fetch","origin","refs/heads/boda/mobile:"+ref);
const local="local/mobile-sync";
if(!existsSync(target)) {
  git(root,"worktree","add","--no-track","-b",local,target,ref);
} else {
  function common(dir) { return realpathSync(resolve(dir,git(dir,"rev-parse","--git-common-dir"))); }
  if(realpathSync(target)!==realpathSync(git(target,"rev-parse","--show-toplevel")) ||
    common(target)!==common(root) || git(target,"branch","--show-current")!==local ||
    git(target,"status","--porcelain") || git(target,"rev-list","--count",ref+"..HEAD")!=="0")
    throw Error("The sync folder contains another checkout or local work. Stopped to preserve it.");
  git(target,"merge","--ff-only",ref);
}
const env=join(target,".env.local");
if(!existsSync(env) && existsSync(join(root,".env.local"))) {
  const data=parseEnv(readFileSync(join(root,".env.local"),"utf8"));
  const url=data.NEXT_PUBLIC_SUPABASE_URL;
  const key=data.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url) && /^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) {
    git(target,"check-ignore",".env.local");
    writeFileSync(env,`NEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_ANON_KEY=${key}\n`,{flag:"wx",mode:0o600});
  }
}
console.log("Synced",target,git(target,"rev-parse","--short","HEAD"));
if(!existsSync(env)) throw Error("Add the two public Supabase settings to .env.local in the sync folder then rerun.");
if(!process.argv.includes("--sync-only")){
  for(const args of [["ci"],["test"],["run","build:mobile"]])
    execFileSync("npm",args,{cwd:target,stdio:"inherit",shell:platform()==="win32"});
  console.log('To preview, open PowerShell and run\nSet-Location -LiteralPath "' + target + '"\nnpm run dev -- --port 3010');
}
