import type { Metadata, Viewport } from "next";
import { Vazirmatn } from "next/font/google";
import "./globals.css";
import { TRPCProvider } from "./_trpc/Provider";

const vazir = Vazirmatn({ subsets: ["arabic"], variable: "--font-vazir" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "رستوران آرام",
    template: "%s | رستوران آرام",
  },
  description:
    "سفارش آنلاین و رزرو تخت رستوران آرام — منوی زنده، تحویل سریع، رزرو ساحلی.",
  keywords: ["رستوران سنتی", "رستوران شبانکاره", "رزرو آلاچیق", "سفارش آنلاین غذا", "تخت ساحلی"],
  openGraph: {
    type: "website",
    locale: "fa_IR",
    siteName: "رستوران آرام",
    title: "رستوران سنتی آرام — شبانکاره",
    description: "منوی زنده، رزرو آلاچیق و تخت ساحلی، سفارش آنلاین با ردیابی لحظه‌ای.",
    images: [{ url: "/hero/dish-1.jpg", width: 1200, height: 630, alt: "رستوران سنتی آرام" }],
  },
  robots: { index: true, follow: true },
};

// themeColor lives in the viewport export since Next 14 — metadata rejects it now.
export const viewport: Viewport = {
  themeColor: "#0ea5e9",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" className={vazir.variable} suppressHydrationWarning>
      <body className="font-[family-name:var(--font-vazir)]">
        {/* Pre-hydration theme restore — applies the stored theme BEFORE
            first paint so a saved choice never flashes the default. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('shop_theme');if(t==='bagh'){document.documentElement.dataset.theme='bagh'}}catch(e){}`,
          }}
        />
        <TRPCProvider>{children}</TRPCProvider>
      </body>
    </html>
  );
}
