"use client";

import { useEffect } from "react";


const current = process.env.NEXT_PUBLIC_MOBILE_RELEASE;

// Only mounted on the signed-in Home screen. Other screens may contain a
// checkout, camera capture or unsaved edits and must never be auto-refreshed.
export default function AutoUpdate() {
  useEffect(() => {
    if (!current) return;
    const controller = new AbortController();
    let checking = false;
    const safe = () => !controller.signal.aborted && document.visibilityState === "visible"
      && /^\/(mobile\/?)?$/.test(location.pathname);

    async function check() {
      if (!safe() || checking || !navigator.onLine) return;
      checking = true;
      const timeout = new AbortController();
      const timer = setTimeout(() => timeout.abort(), 8000);
      try {
        if (location.hostname === "appassets.androidplatform.net") return;
        const response = await fetch("/mobile/release.json", {cache:"no-store", signal:timeout.signal, redirect:"error"});
        if (!response.ok) return;
        const release = await response.json();
        if (release.app !== "wekala-staff" || typeof release.version !== "string"
          || !/^[a-f0-9]{32}$/.test(release.version) || !safe()) return;
        const key = "wekala-reload";
        if (release.version === current) { sessionStorage.removeItem(key); return; }
        // A stale edge cache must never cause a reload loop.
        const previous = Number(sessionStorage.getItem(key));
        if (Date.now() - previous < 60000) return;
        sessionStorage.setItem(key,String(Date.now()));
        location.reload();
      } catch {
        // A failed update check leaves the active session alone.
      } finally {
        clearTimeout(timer);
        checking = false;
      }
    }
    void check();
    const interval = setInterval(check, 120000);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      clearInterval(interval);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return null;
}
