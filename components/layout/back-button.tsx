"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * ปุ่ม "ย้อนกลับ" ด้านบนของทุกหน้า (step 24)
 * กลับไปหน้าที่แล้วตามประวัติของเบราว์เซอร์ ถ้าเปิดหน้านี้ตรง ๆ (ไม่มีประวัติ) จะไปหน้าภาพรวมแทน
 */
export function BackButton() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  if (pathname === "/dashboard") return null;

  function goBack() {
    if (window.history.length > 1) {
      router.back();
      return;
    }
    const plant = searchParams.get("plant");
    router.push(plant ? `/dashboard?plant=${encodeURIComponent(plant)}` : "/dashboard");
  }

  return (
    <button
      type="button"
      onClick={goBack}
      className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
    >
      <ArrowLeft className="size-4" aria-hidden />
      ย้อนกลับ
    </button>
  );
}
