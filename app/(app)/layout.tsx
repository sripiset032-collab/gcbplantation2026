import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { getPlants } from "@/lib/plants";
import { AppHeader } from "@/components/layout/app-header";
import { TabNav } from "@/components/layout/tab-nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [session, plants] = await Promise.all([requireSession(), getPlants()]);

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
        <AppHeader session={session} plants={plants} />
        <Suspense fallback={<div className="h-12" />}>
          <TabNav role={session.profile.role} />
        </Suspense>
      </div>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      <footer className="border-t border-slate-200 py-4 text-center text-xs text-slate-400">
        GCB Plantation · ระบบบริหารแปลงพืชพลังงาน
      </footer>
    </div>
  );
}
