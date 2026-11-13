import type { MetadataRoute } from 'next';

// صفحات کارکنان و API از ایندکس موتورهای جستجو خارج می‌مانند.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/pos', '/kitchen', '/inventory', '/shifts', '/staff', '/api', '/print', '/receipt'],
      },
    ],
  };
}
