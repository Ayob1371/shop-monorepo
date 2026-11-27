import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // هویت سرور فاش نشود — X-Powered-By حذف می‌شود
  poweredByHeader: false,
  // نسخهٔ دسکتاپ (لینوکس/ویندوز): استخراج سرور مستقل — فقط با DESKTOP_BUILD=1
  output: process.env.DESKTOP_BUILD === "1" ? "standalone" : undefined,
  // فشرده‌سازی خاموش — لبهٔ Cloudflare فشرده می‌کند؛ CPU سرور برای ترافیک سنگین آزاد می‌ماند
  compress: false,
  // اجازه دسترسی از طریق تونل SSH ترماکس (مرورگر گوشی با 127.0.0.1 وصل می‌شود)
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // هدرهای امنیتی پایه روی همهٔ مسیرها
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
