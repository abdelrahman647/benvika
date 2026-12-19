import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "WekalaOS Staff",
  manifest: "/mobile/app.webmanifest",
  appleWebApp: { capable: true, title: "WekalaOS" },
  icons: { apple: "/mobile/180.png", icon: "/mobile/192.png" },
};
export const viewport: Viewport = { themeColor: "#042f2e", viewportFit: "cover" };

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
