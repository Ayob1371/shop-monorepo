// External Imports
import type { Metadata } from 'next';

// Workspace Internal Imports
import { TRPCProvider } from './_trpc/Provider';

// Main Logic Implementation
export const metadata: Metadata = {
  title: 'Fast Food Shop',
  description: 'Generated with Next.js and Monorepo architecture',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fa" dir="rtl">
      <body className="min-h-screen bg-gray-50 text-gray-900 antialiased">
        <TRPCProvider>{children}</TRPCProvider>
      </body>
    </html>
  );
}
