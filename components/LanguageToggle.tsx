"use client";

import { useLanguage, setLanguage } from '@/lib/publicLanguage';

export default function LanguageToggle() {
  const lang = useLanguage();

  const handleLanguageToggle = () => {
    setLanguage(lang === "ar" ? "en" : "ar");
  };

  return (
    <button
      onClick={handleLanguageToggle}
      className="ml-4 rounded-lg border px-3 py-2 text-sm font-semibold hover:bg-gray-100"
      aria-label={lang === "en" ? "Switch to Arabic" : "Switch to English"}
    >
      {lang === "en" ? "العربية" : "English"}
    </button>
  );
}