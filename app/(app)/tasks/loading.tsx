export default function TasksLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="กำลังโหลดปฏิทินงาน">
      <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200/70" />
        ))}
      </div>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200/70" />
      ))}
    </div>
  );
}
