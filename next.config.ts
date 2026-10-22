import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // اجازه دسترسی از طریق تونل SSH ترماکس (مرورگر گوشی با 127.0.0.1 وصل می‌شود)
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
