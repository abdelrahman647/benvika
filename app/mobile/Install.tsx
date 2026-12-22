"use client";

import { useText } from "../mobile/language";
import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<unknown> };

export default function Install() {
  const t = useText();
  const [install, setInstall] = useState<InstallEvent>();
  const [native, setNative] = useState(false);
  useEffect(() => {
    if (navigator.userAgent.includes("WekalaAndroid/")) { setNative(true); return; }
    function ready(event: Event) {
      event.preventDefault();
      setInstall(event as InstallEvent);
    }
    function done() { setInstall(undefined); }
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  if (native) return null;
  return <div className="mx-auto max-w-xl px-4 pt-3 text-sm text-teal-900 [@media(display-mode:standalone)]:hidden print:hidden">
    {install ? <button className="w-full rounded-xl bg-lime-300 p-3 font-bold" onClick={async () => {
      setInstall(undefined);
      await install.prompt().catch(() => {});
    }}>{t("Install WekalaOS")}</button> :
      <details>
        <summary className="cursor-pointer py-3 font-bold">{t("Add WekalaOS to your home screen")}</summary>
        <p className="mb-2">{t("Open this HTTPS page directly in your browser. On iPhone, use Safari → Share → Add to Home Screen and enable Open as Web App. On Android, use Chrome → ⋮ → Add to Home screen → Install.")}</p>
        <p>{t("Internet is required for inventory and sales.")}</p>
      </details>}
    <p className="pb-2 text-center">
      <a href="/download/WekalaOS.apk" download className="font-bold underline">{t("Download Android APK")}</a>
    </p>
  </div>;
}
