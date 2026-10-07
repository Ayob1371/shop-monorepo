import type { Metadata } from 'next';
import { PrintGallery } from '@/app/_modules/print';

export const metadata: Metadata = {
  title: 'چاپ منوها',
};

export default function PrintTablesPage() {
  return <PrintGallery />;
}
