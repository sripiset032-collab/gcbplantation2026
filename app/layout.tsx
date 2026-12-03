import type { Metadata, Viewport } from "next";
import { Inter, Sarabun } from "next/font/google";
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

export const metadata: Metadata = {
  title: {
    default: "GCB Plantation",
    template: "%s · GCB Plantation",
  },
  description: "ระบบบริหารแปลงพืชพลังงาน ต้นทุน การส่งมอบ และใบสั่งซื้อ (PO)",
};

export const viewport: Viewport = {
  themeColor: "#047857",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={`${inter.variable} ${sarabun.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
