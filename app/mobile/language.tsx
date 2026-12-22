"use client";

import { useEffect, useSyncExternalStore } from "react";
import { translate } from "./arabic";
export { decimal } from "./arabic";

// Separate website preferences from the old shared app/browser setting.
const key = "wekala.web.language";
let preference = "en";
function installed() {
  return process.env.NEXT_PUBLIC_PACKAGED_APP === "1"
    || navigator.userAgent.includes("WekalaAndroid/")
    || location.hostname === "appassets.androidplatform.net"
    || window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
function read() {
  if (installed()) return "app";
  try { return localStorage.getItem(key) === "ar" ? "ar" : "en"; }
  catch { return preference; }
}
function subscribe(listener: () => void) {
  const mode = window.matchMedia("(display-mode: standalone)");
  mode.addEventListener("change", listener);
  window.addEventListener(key, listener);
  window.addEventListener("storage", listener);
  return () => {
    mode.removeEventListener("change", listener);
    window.removeEventListener(key, listener);
    window.removeEventListener("storage", listener);
  };
}
function useMode() {
  return useSyncExternalStore(subscribe, read, () =>
    process.env.NEXT_PUBLIC_PACKAGED_APP === "1" ? "app" : "pending");
}
export function useLanguage() {
  const mode = useMode();
  return mode === "app" || mode === "ar" ? "ar" : "en";
}
const identity = (value:string) => value;
export function useText() {
  return useLanguage() === "ar" ? translate : identity;
}
export function LanguageSwitch() {
  const mode = useMode();
  const lang = mode === "app" || mode === "ar" ? "ar" : "en";
  useEffect(() => {
    const root = document.documentElement;
    const before = [root.lang, root.dir];
    root.lang = lang;
    root.dir = lang === "ar" ? "rtl" : "ltr";
    return () => { [root.lang, root.dir] = before; };
  }, [lang]);
  if (mode === "app" || mode === "pending") return null;
  const next = lang === "ar" ? "en" : "ar";
  return <button type="button" lang={next} className="rounded-lg border px-3 py-2 text-sm font-semibold print:hidden"
    onClick={() => {
      preference = next;
      try { localStorage.setItem(key, next); } catch {}
      window.dispatchEvent(new Event(key));
    }}>{next === "en" ? "English" : "العربية"}</button>;
}
