import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AdminProvider } from "@/components/admin-context";
import { ToastProvider } from "@/components/toast";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

// Each request gets a fresh CSP nonce (src/proxy.ts), so pages must render per request:
// a page prerendered at build time would carry no nonce and its scripts would be blocked.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { template: "%s · BBHub Admin", default: "BBHub Command Center" },
  description: "BBHub Global unified operations console for staff and campus moderators.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable}`} suppressHydrationWarning>
      <body suppressHydrationWarning>
        <ToastProvider>
          <AdminProvider>{children}</AdminProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
