#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_JAR:?Set ANDROID_JAR to platform 35 android.jar}"
: "${BUILD_TOOLS:?Set BUILD_TOOLS to the Android 35 build-tools directory}"
: "${KEYSTORE:?Set KEYSTORE to a private signing keystore outside the project}"
: "${SIGN_PASS:?Set SIGN_PASS in the environment}"
web=${1:?Pass the out directory printed by npm run build:mobile}
test -f "$web/mobile/index.html" && test -f "$web/cutout/u2netp.onnx" || exit 1
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
mkdir -p "$out/res/drawable" "$out/classes" "$out/dex" build
node --input-type=module - "$out/Endpoint.java" <<'NODE'
import env from "@next/env";
import {writeFileSync} from "node:fs";
env.loadEnvConfig(process.cwd());
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))
  throw new Error("A Supabase URL and publishable key are required");
writeFileSync(process.argv[2], `package com.benvika.wekalaos;
final class Endpoint {
  static final String URL = "${url}/rest/v1/rpc/mobile_release_origin";
  static final String KEY = "${key}";
}`);
NODE
cp public/mobile/192.png "$out/res/drawable/icon.png"
"$BUILD_TOOLS/aapt2" compile --dir "$out/res" -o "$out/res.zip"
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest android-live/AndroidManifest.xml -o "$out/base.apk" "$out/res.zip"
if [[ -n "${ECJ:-}" ]]; then
  java -jar "$ECJ" -1.8 -proc:none -bootclasspath "$ANDROID_JAR" -d "$out/classes" android-live/src/*.java "$out/Endpoint.java"
else
  javac -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d "$out/classes" android-live/src/*.java "$out/Endpoint.java"
fi
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out/classes/com/benvika/wekalaos/"*.class
python3 - "$out" "$web" <<'PY'
import sys, zipfile, pathlib
work, web = map(pathlib.Path, sys.argv[1:])
with zipfile.ZipFile(work/'base.apk','a',compression=zipfile.ZIP_DEFLATED) as apk:
    apk.write(work/'dex/classes.dex', 'classes.dex')
    for file in sorted(web.rglob('*')):
        if file.is_file() and file.name != '_headers' and file.suffix != '.apk':
            apk.write(file,'assets/web/'+file.relative_to(web).as_posix())
PY
"$BUILD_TOOLS/zipalign" -f 4 "$out/base.apk" "$out/aligned.apk"
"$BUILD_TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-key-alias wekala --ks-pass env:SIGN_PASS --out build/WekalaOS-Live.apk "$out/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs build/WekalaOS-Live.apk
"$BUILD_TOOLS/aapt" dump badging build/WekalaOS-Live.apk | head -n 12 || true
