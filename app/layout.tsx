import type { Metadata, Viewport } from "next";
import { Vazirmatn } from "next/font/google";
import "./globals.css";
import { TRPCProvider } from "./_trpc/Provider";

const vazir = Vazirmatn({ subsets: ["arabic"], variable: "--font-vazir" });

export const metadata: Metadata = {
  title: {
    default: "رستوران آرام",
    template: "%s | رستوران آرام",
  },
  description:
    "سفارش آنلاین و رزرو تخت رستوران آرام — منوی زنده، تحویل سریع، رزرو ساحلی.",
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
