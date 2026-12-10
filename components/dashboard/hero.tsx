import { CalendarDays, Leaf } from "lucide-react";

/** Step 25c — header banner with a field photo (from tid's reference design). */
export function DashboardHero({ title, scope, dateText }: { title: string; scope: string; dateText: string }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm">
      <div
        className="absolute inset-y-0 right-0 w-full bg-cover bg-right sm:w-3/4"
        style={{ backgroundImage: "url(/dashboard/banner-field.webp)" }}
        aria-hidden
      />
      <div className="absolute inset-0 bg-gradient-to-r from-white via-white/90 to-white/0 sm:via-white/70" aria-hidden />
      <div className="relative flex min-h-32 flex-wrap items-center justify-between gap-3 px-5 py-6 sm:min-h-36 sm:px-7">
        <div className="flex items-center gap-4">
          <span className="h-14 w-1.5 rounded-full bg-gradient-to-b from-emerald-400 to-[#1f5a2e]" aria-hidden />
          <div>
            <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight text-slate-900">
              <Leaf className="size-7 text-emerald-600" aria-hidden /> {title}
            </h1>
            <p className="mt-1 text-sm text-slate-600">{scope}</p>
          </div>
        </div>
        <p className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1.5 text-sm text-slate-700 shadow-sm backdrop-blur">
          <CalendarDays className="size-4 text-emerald-700" aria-hidden />
          ข้อมูล ณ {dateText}
        </p>
      </div>
    </section>
  );
}
