import type { Metadata, Viewport } from "next";
import { AutoSync } from "@/components/auto-sync";
import { SiteNav } from "@/components/site-nav";
import { themeInitScript } from "@/lib/theme-init";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ryda",
  description: "Ride analysis that actually tells you something.",
};

export const viewport: Viewport = { themeColor: "#0b0b0b" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          // Stamps the stored theme before first paint. Without this a light-theme
          // page renders dark and then snaps — a visible flash.
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
      </head>
      <body>
        <AutoSync />
        <div className="shell">
          <SiteNav />
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}
