export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="กำลังโหลดแดชบอร์ด">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-200" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-36 animate-pulse rounded-2xl bg-slate-200/70" />
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="h-56 animate-pulse rounded-2xl bg-slate-200/70" />
        ))}
      </div>
      <div className="h-96 animate-pulse rounded-2xl bg-slate-200/70" />
    </div>
  );
}
