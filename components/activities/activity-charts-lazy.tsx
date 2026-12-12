"use client";

import dynamic from "next/dynamic";

/** Step 29: โหลด Recharts แยกไฟล์ เฉพาะตอนเปิดแท็บภาพรวม */
export const ActivityChartsLazy = dynamic(() => import("@/components/activities/activity-charts").then((m) => m.ActivityCharts), {
  ssr: false,
  loading: () => (
    <div className="grid gap-5 lg:grid-cols-5" aria-busy="true" aria-label="กำลังโหลดกราฟ">
      <div className="h-80 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200 lg:col-span-3" />
      <div className="h-80 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200 lg:col-span-2" />
    </div>
  ),
});
