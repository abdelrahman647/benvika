"use client";

import { useText } from "../mobile/language";
import Link from "next/link";
import { usePathname } from "next/navigation";

const paths = {
  Home: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
  Stock: "M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
  Add: "M12 5v14M5 12h14",
  Checkout: "M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M7 9v6m3-6v6m4-6v6m3-6v6",
  Sales: "M4 20V10h3v10zm7 0V4h3v16zm7 0v-7h3v7z",
  Labels: "M3 3h9l10 10-9 9L3 12ZM8 8h.1",
  Status: "M2 12h5l3-8 4 16 3-8h5",
  Refresh: "M20 10a8 8 0 1 0-1 7M20 4v6h-6",
  Next: "m9 6 6 6-6 6",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg className={name === "Next" ? "rtl:-scale-x-100" : ""} width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

const tabs = [["Home","/mobile"],["Stock","/inventory"],["Add","/intake"],
  ["Checkout","/pos"],["Sales","/dashboard"]] as const;

export default function Navigation({shop}:{shop:boolean}) {
  const t = useText();
  const path = usePathname().replace(/\/$/, "");
  return <nav aria-label={t("Mobile staff")} style={{gridTemplateColumns:shop?"repeat(3,1fr)":undefined}} className="staff-tabs fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-white md:hidden print:hidden">
    {(shop ? tabs.slice(0,3) : tabs).map(([name, href]) => <Link key={name} href={href} aria-current={path === href ? "page" : undefined}
      className="flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold text-stone-500 aria-[current=page]:bg-teal-50 aria-[current=page]:text-teal-900">
      <span className={name === "Add" ? "rounded-xl bg-lime-300 px-3 text-teal-950" : ""}><Icon name={name} /></span>
      {t(name)}
    </Link>)}
  </nav>;
}
