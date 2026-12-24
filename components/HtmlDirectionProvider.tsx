"use client";

import { useEffect, useState } from 'react';
import { useLanguage } from '@/lib/publicLanguage';

export default function HtmlDirectionProvider({ children }: { children: React.ReactNode }) {
  const lang = useLanguage();
  const [direction, setDirection] = useState<'ltr' | 'rtl'>('ltr');
  const [language, setLanguage] = useState<'en' | 'ar'>('en');

  useEffect(() => {
    const newDir = lang === 'ar' ? 'rtl' : 'ltr';
    const root = document.documentElement;

    setDirection(newDir);
    setLanguage(lang);

    root.lang = lang;
    root.dir = newDir;
  }, [lang]);

  return (
    <html lang={language} dir={direction}>
      <head />
      <body>{children}</body>
    </html>
  );
}