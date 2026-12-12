import type { Metadata, Viewport } from "next";
import { Charm, Inter, Sarabun } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const sarabun = Sarabun({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-sarabun",
  display: "swap",
});

// ลายมือสำหรับลายเซ็นอิเล็กทรอนิกส์ในใบส่งสินค้า (step 24) เมื่อยังไม่ได้อัปโหลดรูปลายเซ็น
const charm = Charm({
  subsets: ["thai", "latin"],
  weight: ["700"],
  variable: "--font-signature",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: {
    default: "GCB Plantation",
    template: "%s · GCB Plantation",
  },
  description: "ระบบบริหารแปลงพืชพลังงาน ต้นทุน การส่งมอบ และใบสั่งซื้อ (PO)",
  applicationName: "GCB Plantation",
  // Installed app on iPhone: full screen, with this name and icon on the home screen.
  appleWebApp: { capable: true, title: "GCB", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icon.svg?v=2", type: "image/svg+xml" }, { url: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#047857",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning className={`${inter.variable} ${sarabun.variable} ${charm.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
