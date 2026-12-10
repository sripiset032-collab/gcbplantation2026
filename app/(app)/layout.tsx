import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { getPlants } from "@/lib/plants";
import { AppHeader } from "@/components/layout/app-header";
import { BackButton } from "@/components/layout/back-button";
import { SideNav, TabNav } from "@/components/layout/tab-nav";
import { Brand } from "@/components/ui/brand";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [session, plants] = await Promise.all([requireSession(), getPlants()]);

  return (
    <div className="min-h-dvh lg:pl-64">
      {/* เมนูด้านซ้าย (คอม) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-100 px-5 py-4">
          <Brand />
        </div>
        <Suspense fallback={<div className="flex-1" />}>
          <SideNav role={session.profile.role} />
        </Suspense>
        {/* step 25c: ภาพประกอบท้ายเมนู */}
        <div
          className="pointer-events-none mt-auto h-40 shrink-0 bg-cover bg-bottom opacity-90"
          style={{ backgroundImage: "url(/dashboard/sidebar-art.webp)" }}
          aria-hidden
        />
      </aside>

      <div className="flex min-h-dvh flex-col">
        <div className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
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
        <footer className="border-t border-slate-200 py-4 text-center text-xs text-slate-400">
          GCB Plantation · ระบบบริหารแปลงพืชพลังงาน
        </footer>
      </div>
    </div>
  );
}
