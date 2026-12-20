import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { themeBootScript } from "@/core/theme";
import { ThemeProvider } from "@/features/workspace/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "TANIN", template: "%s · TANIN" },
  description: "TANIN by TANENT. Make room for what matters: studies, projects, teams and time, together.",
  applicationName: "TANIN",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F5F5" },
    { media: "(prefers-color-scheme: dark)", color: "#080808" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-theme is applied by the boot script before first paint, so React must tolerate the attribute.
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
      </head>
      <body className="min-h-dvh bg-app text-ink">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
