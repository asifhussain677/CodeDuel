import type { Metadata } from "next";
import Script from "next/script";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/jetbrains-mono/700.css";
import { Navbar } from "@/components/Navbar";
import { ArenaBootstrap } from "@/components/ArenaBootstrap";
import "./globals.css";

export const metadata: Metadata = {
  title: "CodeDuel — 1v1 LeetCode Duels",
  description:
    "Timed 3-problem LeetCode duels with automated submission verification and Elo ratings.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className="h-full antialiased dark"
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-canvas text-primary">
        <Script src="/theme-init.js" strategy="beforeInteractive" />
        <Navbar />
        <ArenaBootstrap>
          <main className="flex-1">{children}</main>
        </ArenaBootstrap>
      </body>
    </html>
  );
}
