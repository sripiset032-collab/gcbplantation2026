/** Shown instantly while any tab without its own skeleton (Plant, ลูกค้า, ผู้ใช้) loads. */
export default function AppLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="กำลังโหลด">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-12 animate-pulse rounded-2xl bg-slate-200/70" />
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200/70" />
      ))}
    </div>
  );
}
