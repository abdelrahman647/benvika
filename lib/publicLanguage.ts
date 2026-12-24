"use client";

import { useEffect, useState } from "react";

const key = "wekala.web.language";

// Simple translation function that falls back to English
export function translate(text: string): string {
  if (typeof window === "undefined") return text;

  const lang = getLanguage();
  if (lang === "en") return text;

  try {
    const translations = require("./publicTranslations.json") as Record<string, string>;
    return translations[text] ?? text;
  } catch {
    return text;
  }
}

export function getLanguage(): "en" | "ar" {
  if (typeof window === "undefined") return "en";

  // Check stored preference
  try {
    const stored = localStorage.getItem(key);
    if (stored === "ar" || stored === "en") return stored;
  } catch {
    // localStorage not available
  }

  // Check URL parameter
  if (typeof window !== "undefined") {
    const urlParams = new URLSearchParams(window.location.search);
    const langParam = urlParams.get("lang");
    if (langParam === "ar" || langParam === "en") return langParam;
  }

  // Default to English
  return "en";
}

export function useLanguage(): "en" | "ar" {
  const [lang, setLang] = useState<"en" | "ar">("en");

  useEffect(() => {
    setLang(getLanguage());

    const handleStorageChange = () => {
      setLang(getLanguage());
    };

    if (typeof window !== "undefined") {
      window.addEventListener("storage", handleStorageChange);
      window.addEventListener(key, handleStorageChange);
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", handleStorageChange);
        window.removeEventListener(key, handleStorageChange);
      }
    };
  }, []);

  return lang;
}

export function setLanguage(lang: "en" | "ar"): void {
  if (typeof window === "undefined") return;

  try {
    localStorage.setItem(key, lang);
  } catch {
    // localStorage not available
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(key));
  }
}