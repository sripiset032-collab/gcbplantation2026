export default function MapLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="กำลังโหลดแผนที่">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-[60dvh] min-h-[420px] animate-pulse rounded-2xl bg-slate-200/70" />
    </div>
  );
}
