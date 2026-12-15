import { workspaceLanguage } from "@/lib/workspace-language"
import { cookies } from "next/headers"
import { WorkspaceLanguageProvider } from "@/components/workspace-preferences"
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppNavigation } from "@/components/app-navigation";
import { SessionProvider } from "@/components/session-provider";
import { SiteFooter } from "@/components/site-footer";
import { ToastProvider } from "@/components/toast-provider";
import "./globals.css";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import "@/modules/dashboards/bento.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Learning Management System", template: "%s | LMS" },
  robots: { index: false, follow: false },
  description: "School learning, attendance, grades, and communication workflows",
  icons: {
    icon: "/icon.svg", apple: "/brand/lms-192.png",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const language = await workspaceLanguage()
  const size = Number((await cookies()).get("lms-size")?.value)
  const fontSize = [18,20].includes(size) ? size : 16
  return (
    <html
      lang={language} style={{fontSize}}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col pb-20 md:pb-0">
        <a className="skip-link" href="#main-content">Skip to content</a>
        <WorkspaceLanguageProvider value={language}>
        <SessionProvider>
          <AppNavigation />
          <div id="main-content" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">{children}</div>
          <SiteFooter />
          <ToastProvider />
        </SessionProvider>
        </WorkspaceLanguageProvider>
      </body>
    </html>
  );
}
