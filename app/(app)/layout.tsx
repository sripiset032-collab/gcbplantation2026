import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { getPlants } from "@/lib/plants";
import { AppHeader } from "@/components/layout/app-header";
import { BackButton } from "@/components/layout/back-button";
import { SideNav, TabNav } from "@/components/layout/tab-nav";
import { SIDEBAR_INIT_SCRIPT, SidebarToggle } from "@/components/layout/sidebar-toggle";
import { Brand } from "@/components/ui/brand";
import { Sprout } from "lucide-react";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [session, plants] = await Promise.all([requireSession(), getPlants()]);

  return (
    <div className="min-h-dvh transition-[padding] lg:pl-64 lg:sb-collapsed:pl-[76px] print:!pl-0">
      <script dangerouslySetInnerHTML={{ __html: SIDEBAR_INIT_SCRIPT }} />
      {/* เมนูด้านซ้าย (คอม) — step 28: ย่อเหลือแต่ไอคอนได้ */}
      <aside className="print:!hidden fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-slate-200 bg-white transition-[width] lg:flex sb-collapsed:w-[76px]">
        <div className="border-b border-slate-100 px-5 py-4 sb-collapsed:px-0">
          <div className="sb-collapsed:hidden">
            <Brand />
          </div>
          <span className="mx-auto hidden size-9 place-items-center rounded-xl bg-emerald-700 text-white shadow-sm sb-collapsed:grid" aria-hidden>
            <Sprout className="size-5" />
          </span>
        </div>
        <div className="absolute top-6 -right-3.5 z-10">
          <SidebarToggle />
        </div>
        <Suspense fallback={<div className="flex-1" />}>
          <SideNav role={session.profile.role} />
        </Suspense>
        {/* step 25c: ภาพประกอบท้ายเมนู */}
        <div
          className="pointer-events-none mt-auto h-40 shrink-0 bg-cover bg-bottom opacity-90 sb-collapsed:h-20 sb-collapsed:opacity-60"
          style={{ backgroundImage: "url(/dashboard/sidebar-art.webp)" }}
          aria-hidden
        />
      </aside>

      <div className="flex min-h-dvh flex-col">
        <div className="sticky top-0 z-30 border-b print:hidden border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
          <AppHeader session={session} plants={plants} />
          <Suspense fallback={<div className="h-12 lg:hidden" />}>
            <TabNav role={session.profile.role} />
          </Suspense>
        </div>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Suspense fallback={null}>
            <BackButton />
          </Suspense>
          {children}
        </main>
        <footer className="print:hidden border-t border-slate-200 py-4 text-center text-xs text-slate-400">
          GCB Plantation · ระบบบริหารแปลงพืชพลังงาน
        </footer>
      </div>
    </div>
  );
}
