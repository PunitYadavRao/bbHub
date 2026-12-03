import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight, JetBrains_Mono, Pixelify_Sans } from "next/font/google";
import { connection } from "next/server";
import { AuthProvider } from "@/components/auth-context";
import { WebShell } from "@/components/shell";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin"],
});
const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
});
const pixelify = Pixelify_Sans({
  variable: "--font-pixelify",
  subsets: ["latin"],
  weight: ["700"],
});

export const metadata: Metadata = {
  title: "BBHub — Every campus's back bench",
  description:
    "Read free from 32,000+ campuses worldwide. Verify once with your college email to post, vote, and join the 9 PM Drop anonymously.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // proxy.ts gives every request a fresh CSP nonce, which only a per-request render can carry.
  // A prerendered page ships scripts without it, the browser blocks them, and nothing works.
  await connection();

  return (
    <html
      lang="en"
      className={`${inter.variable} ${interTight.variable} ${jetbrains.variable} ${pixelify.variable} antialiased`}
    >
      <body suppressHydrationWarning>
        <AuthProvider>
          <WebShell>{children}</WebShell>
        </AuthProvider>
      </body>
    </html>
  );
}
