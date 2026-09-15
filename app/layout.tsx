import type { Metadata } from "next";
import { Vazirmatn } from "next/font/google";
import "./globals.css";
import { TRPCProvider } from "./_trpc/Provider";

const vazir = Vazirmatn({ subsets: ["arabic"], variable: "--font-vazir" });

export const metadata: Metadata = {
  title: "رستوران | سفارش آنلاین",
  description: "سامانه سفارش و رزرو رستوران",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" className={vazir.variable}>
      <body className="font-[family-name:var(--font-vazir)]">
        <TRPCProvider>{children}</TRPCProvider>
      </body>
    </html>
  );
}
