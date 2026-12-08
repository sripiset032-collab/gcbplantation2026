import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
    // Re-opening a tab within 30 s shows it instantly from the browser's cache.
    // Saving anything (Server Actions call revalidatePath) clears this cache, so data stays correct.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
