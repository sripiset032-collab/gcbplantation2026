"use client";

import dynamic from "next/dynamic";

/** โหลด Recharts แยกไฟล์ เฉพาะตอนเปิดแท็บภาพรวม (แท็บรายการจึงเปิดเร็วเท่าเดิม) */
export const DeliveryAnalyticsLazy = dynamic(() => import("@/components/deliveries/delivery-analytics").then((m) => m.DeliveryAnalytics), {
  ssr: false,
  loading: () => (
    <div className="space-y-4" aria-busy="true" aria-label="กำลังโหลดกราฟ">
      <div className="h-72 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
      <div className="h-80 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
    </div>
  ),
});
