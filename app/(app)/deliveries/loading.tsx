import { KpiCardSkeleton } from "@/components/deliveries/kpi-card";

export default function DeliveriesLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="กำลังโหลดการส่งมอบ">
      <div className="flex items-center gap-4">
        <div className="size-14 animate-pulse rounded-2xl bg-emerald-100" />
        <div className="space-y-2">
          <div className="h-7 w-72 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-4 w-44 animate-pulse rounded bg-slate-100" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>
      <div className="h-32 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
      <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
        <div className="h-11 bg-emerald-700/80" />
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex gap-4 border-b border-slate-100 px-5 py-4">
            <div className="h-4 w-28 animate-pulse rounded bg-slate-100" />
            <div className="h-4 flex-1 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-24 animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
