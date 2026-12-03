export default function DeliveriesLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="กำลังโหลดการส่งมอบ">
      <div className="h-8 w-72 animate-pulse rounded-lg bg-slate-200" />
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200/70" />
        ))}
      </div>
      <div className="h-[28rem] animate-pulse rounded-2xl bg-slate-200/70" />
    </div>
  );
}
