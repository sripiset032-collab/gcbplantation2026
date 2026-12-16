import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { getPlants } from "@/lib/plants";
import { AppHeader } from "@/components/layout/app-header";
import { BackButton } from "@/components/layout/back-button";
import { SideNav, TabNav } from "@/components/layout/tab-nav";
import { SIDEBAR_INIT_SCRIPT, SidebarToggle } from "@/components/layout/sidebar-toggle";
import { Brand } from "@/components/ui/brand";
import { Eye, Sprout } from "lucide-react";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [session, plants] = await Promise.all([requireSession(), getPlants()]);

  return (
    <div className="min-h-dvh transition-[padding] lg:pl-64 lg:sb-collapsed:pl-[76px] print:!pl-0">
      <script dangerouslySetInnerHTML={{ __html: SIDEBAR_INIT_SCRIPT }} />
      {/* เมนูด้านซ้าย (คอม) — step 28: ย่อเหลือแต่ไอคอนได้ */}
      {/* step 31: เมนูสีเขียวเข้มตามภาพตัวอย่างหน้าค่าใช้จ่าย */}
      <aside className="print:!hidden fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-gradient-to-b from-[#0B6B4A] via-[#085A40] to-[#0B5E45] text-white shadow-[4px_0_24px_-12px_rgba(6,78,59,0.6)] transition-[width] lg:flex sb-collapsed:w-[76px]">
        <div className="border-b border-white/10 px-5 py-4 sb-collapsed:px-0">
          <div className="sb-collapsed:hidden">
            <Brand tone="dark" />
          </div>
          <span className="mx-auto hidden size-9 place-items-center rounded-xl bg-white/15 text-white shadow-sm ring-1 ring-white/25 sb-collapsed:grid" aria-hidden>
            <Sprout className="size-5" />
          </span>
        </div>
        <div className="absolute top-6 -right-3.5 z-10">
          <SidebarToggle />
        </div>
        <Suspense fallback={<div className="flex-1" />}>
          <SideNav role={session.profile.role} />
        </Suspense>
        {/* ภาพหญ้าเนเปียร์ท้ายเมนู (step 31) */}
        <div
          className="pointer-events-none mt-auto h-44 shrink-0 bg-cover bg-top sb-collapsed:h-20 sb-collapsed:opacity-70"
          style={{ backgroundImage: "linear-gradient(180deg,#085A40 0%,rgba(8,90,64,0) 35%),url(/expenses/sidebar-grass.webp)" }}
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
        <main className="mx-auto w-full max-w-7xl flex-1 has-[[data-wide-page]]:max-w-[1720px] px-4 py-6 sm:px-6 lg:px-8">
          <Suspense fallback={null}>
            <BackButton />
          </Suspense>
          {session.profile.role === "executive" && (
            <p className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 print:hidden">
              <Eye className="size-4 shrink-0" aria-hidden />
              โหมดดูอย่างเดียว · บัญชีผู้บริหารเข้าได้ทุกหน้า แต่แก้ไข/บันทึกข้อมูลไม่ได้
            </p>
          )}
          {children}
        </main>
        <footer className="print:hidden border-t border-slate-200 py-4 text-center text-xs text-slate-400">
          GCB Plantation · ระบบบริหารแปลงพืชพลังงาน
        </footer>
      </div>
    </div>
  );
}
