import type { Metadata } from "next";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { RefCapture } from "@/components/RefCapture";
import { Metrika } from "@/components/Metrika";
import { getSetting } from "@shared/settings";

export const metadata: Metadata = {
  metadataBase: new URL(BRAND.url),
  title: {
    default: `${BRAND.name} — ${BRAND.tagline}`,
    template: `%s · ${BRAND.name}`,
  },
  description: BRAND.description,
  applicationName: BRAND.name,
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: BRAND.name,
    title: `${BRAND.name} — ${BRAND.tagline}`,
    description: BRAND.description,
    url: BRAND.url,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: `${BRAND.name} — ${BRAND.tagline}` }],
  },
  twitter: { card: "summary_large_image", title: BRAND.name, description: BRAND.description, images: ["/og.png"] },
  icons: { icon: "/logo.svg" },
  robots: { index: true, follow: true },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const metrika = (await getSetting("metrika_id")) || process.env.METRIKA_ID;
  return (
    <html lang="en">
      <body>
        <RefCapture />
        {children}
        <Metrika id={metrika} />
      </body>
    </html>
  );
}
