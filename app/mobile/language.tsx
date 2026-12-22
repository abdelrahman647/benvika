"use client";

import { useEffect, useSyncExternalStore } from "react";
import { translate } from "./arabic";
export { decimal } from "./arabic";

const key = "wekala.language";
let preference = "ar";
function read() {
  try { return localStorage.getItem(key) === "en" ? "en" : "ar"; }
  catch { return preference; }
}
function subscribe(listener: () => void) {
  window.addEventListener(key, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(key, listener);
    window.removeEventListener("storage", listener);
  };
}
export function useLanguage() {
  return useSyncExternalStore(subscribe, read, () => "ar");
}
export function useText() {
  return useLanguage() === "ar" ? translate : (value:string) => value;
}
export function LanguageSwitch() {
  const lang = useLanguage();
  useEffect(() => {
    const root = document.documentElement;
    const before = [root.lang, root.dir];
    root.lang = lang;
    root.dir = lang === "ar" ? "rtl" : "ltr";
    return () => { [root.lang, root.dir] = before; };
  }, [lang]);
  const next = lang === "ar" ? "en" : "ar";
  return <button type="button" lang={next} className="rounded-lg border px-3 py-2 text-sm font-semibold print:hidden"
    onClick={() => {
      preference = next;
      try { localStorage.setItem(key, next); } catch {}
      window.dispatchEvent(new Event(key));
    }}>{next === "en" ? "English" : "العربية"}</button>;
}
