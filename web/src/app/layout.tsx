import type { Metadata, Viewport } from "next";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/space-mono/400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dhun · Voice health companion",
  description: "A personal voice check-in for the days between clinic visits.",
  manifest: "/manifest.json",
  icons: { icon: "/dhun-mark.svg", apple: "/icon-192.png" },
};
export const viewport: Viewport = {
  themeColor: "#f8f8f1",
  width: "device-width",
  initialScale: 1,
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
