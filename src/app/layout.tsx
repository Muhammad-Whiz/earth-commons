import type { Metadata, Viewport } from "next";
import { Fraunces, Source_Sans_3, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { ThemeProvider } from "@/components/theme-provider";
import { AppProviders } from "@/components/auth/providers";
import { AnalyticsBeacon } from "@/components/earth/analytics-beacon";
import { PwaShell } from "@/components/earth/pwa-shell";
import { IdleMount } from "@/components/earth/idle-mount";

const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const body = Source_Sans_3({
  variable: "--font-sans-src",
  subsets: ["latin"],
});

const mono = JetBrains_Mono({
  variable: "--font-mono-src",
  subsets: ["latin"],
});

export const SITE_URL = "https://earth-commons-ruby.vercel.app";

export const viewport: Viewport = {
  themeColor: "#0b0f0b",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "EARTH COMMONS",
  manifest: "/manifest.webmanifest",
  title: {
    default: "EARTH COMMONS: Geography for Humanity",
    template: "%s | EARTH COMMONS",
  },
  description:
    "A free web GIS platform for students and professionals: global atlas with live satellite and rain radar, 3D globe, time machine, place intelligence, geo news, GIS lab, thesis hub, notes, testing lab, academy and community.",
  keywords: [
    "GIS",
    "web GIS",
    "geography",
    "atlas",
    "mapping",
    "remote sensing",
    "3D globe",
    "OpenStreetMap",
    "NASA satellite imagery",
    "GIS for students",
    "spatial analysis",
    "cartography",
    "QGIS alternative",
    "Google Earth alternative",
    "geospatial education",
  ],
  authors: [{ name: "MuhammadWhiz", url: "https://muhammadwhiz.vercel.app" }],
  creator: "MuhammadWhiz",
  publisher: "EARTH COMMONS",
  category: "education",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "EARTH COMMONS",
    title: "EARTH COMMONS: Geography for Humanity",
    description:
      "A free web GIS platform for students and professionals: global atlas, live satellite imagery, 3D globe, time machine, place intelligence, geo news, GIS lab, thesis hub and more.",
    locale: "en_US",
    images: [
      {
        url: "/icons/icon-512.png",
        width: 512,
        height: 512,
        alt: "EARTH COMMONS globe logo",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "EARTH COMMONS: Geography for Humanity",
    description:
      "A free web GIS platform: global atlas, live satellite, 3D globe, time machine, place intelligence, GIS lab and academy.",
    images: ["/icons/icon-512.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: ["/favicon.ico"],
    apple: "/icons/apple-touch-icon.png",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "EARTH COMMONS",
  alternateName: "Earth Commons Web GIS",
  url: SITE_URL,
  applicationCategory: "EducationalApplication",
  operatingSystem: "Web",
  description:
    "A free web GIS platform for students and professionals: global atlas with live satellite and rain radar, 3D globe, time machine, place intelligence, geo news, GIS lab, thesis hub, notes and testing lab.",
  inLanguage: "en",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  author: {
    "@type": "Person",
    name: "MuhammadWhiz",
    url: "https://muhammadwhiz.vercel.app",
  },
  featureList: [
    "Interactive world atlas with OpenStreetMap and NASA satellite layers",
    "3D terrain globe",
    "Historical imagery time machine",
    "Place intelligence briefings",
    "Geographic news search",
    "GIS algorithm laboratory",
    "Thesis and research hub",
    "Diary notes with document exports",
    "Geoscience calculators and reports",
    "Guided GIS courses",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Boot performance: the default view is the Atlas on the keyless OSM
            raster, so the first tile fetches hit the OSM tile hosts seconds
            after hydration. Warming DNS+TCP+TLS during document parse removes
            a measured ~300 ms of mobile connect time from the map's first
            tiles. Only origins the boot actually hits are hinted; key-backed
            tile hosts are deliberately NOT preconnected (they may be unused). */}
        <link rel="preconnect" href="https://a.tile.openstreetmap.org" crossOrigin="" />
        <link rel="dns-prefetch" href="https://b.tile.openstreetmap.org" />
        <link rel="dns-prefetch" href="https://c.tile.openstreetmap.org" />
        <link rel="sitemap" href="/sitemap.xml" type="application/xml" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body
        className={`${display.variable} ${body.variable} ${mono.variable} antialiased bg-background text-foreground`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <AppProviders>
            {children}
            <AnalyticsBeacon />
            <IdleMount timeoutMs={2500}><PwaShell /></IdleMount>
            <Toaster />
          </AppProviders>
        </ThemeProvider>
      </body>
    </html>
  );
}
