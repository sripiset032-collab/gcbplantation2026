import type { MetadataRoute } from "next";

/** Served at /manifest.webmanifest. Relative URLs only, so it works on any domain. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "GCB Plantation",
    short_name: "GCB",
    description: "ระบบบริหารแปลงพืชพลังงาน ต้นทุน การส่งมอบ และใบสั่งซื้อ (PO)",
    lang: "th",
    dir: "ltr",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    theme_color: "#047857",
    background_color: "#ffffff",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png?v=2", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "บันทึกการส่งมอบ", short_name: "ส่งมอบ", url: "/deliveries", icons: [{ src: "/icons/icon-192.png?v=2", sizes: "192x192" }] },
      { name: "บันทึกค่าใช้จ่าย", short_name: "ค่าใช้จ่าย", url: "/expenses", icons: [{ src: "/icons/icon-192.png?v=2", sizes: "192x192" }] },
      { name: "บันทึกกิจกรรม", short_name: "กิจกรรม", url: "/activities", icons: [{ src: "/icons/icon-192.png?v=2", sizes: "192x192" }] },
    ],
  };
}
