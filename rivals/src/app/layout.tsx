import type { Metadata, Viewport } from "next";
import { Chakra_Petch, Lilita_One, Roboto, Roboto_Mono } from "next/font/google";
import "./globals.css";

// Headings: Chakra Petch (squared, easy to read). Everything else: Roboto.
const display = Chakra_Petch({ variable: "--font-pixel", subsets: ["latin"], weight: ["600", "700"] });
const body = Roboto({ variable: "--font-body", subsets: ["latin"], weight: ["400", "500", "700"] });
// Big moments only (MATCH. CHAT. PLAY., names, scores): the same chunky lettering as the KOBA Rivals app.
const big = Lilita_One({ variable: "--font-big", subsets: ["latin"], weight: ["400"] });
const mono = Roboto_Mono({ variable: "--font-mono", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "KOBA Rivals · Find Rust teammates and servers",
  description: "KOBA Rivals: find teammates and servers for Rust PC and Rust Console Edition. Match. Chat. Play.",
  icons: {
    icon: [
      { url: "/favicon.ico?v=20261127", sizes: "any" },
      { url: "/favicon.png?v=20261127", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png?v=20261127",
  },
  openGraph: {
    type: "website",
    siteName: "KOBA",
    title: "KOBA Rivals · Find Rust teammates and servers",
    description: "Find teammates and servers for Rust PC and Rust Console Edition. Match. Chat. Play.",
    url: "https://koba.games/",
    images: [{ url: "https://koba.games/assets/og-koba.png?v=20261127", width: 1200, height: 630, alt: "KOBA" }],
  },
  twitter: { card: "summary_large_image", images: ["https://koba.games/assets/og-koba.png?v=20261127"] },
};

export const viewport: Viewport = {
  themeColor: "#070a18",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${big.variable} ${mono.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
