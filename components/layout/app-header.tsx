import { Suspense } from "react";
import { Brand } from "@/components/ui/brand";
import { RoleBadge } from "@/components/ui/role-badge";
import { PlantSwitcher } from "@/components/layout/plant-switcher";
import { UserMenu } from "@/components/layout/user-menu";
import { MobileMenu } from "@/components/layout/mobile-menu";
import type { Session } from "@/lib/auth";
import type { Plant } from "@/lib/types";

export function AppHeader({ session, plants }: { session: Session; plants: Plant[] }) {
  const { profile, email } = session;

  return (
    <header className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6 lg:px-8">
      {/* step 42: ปุ่ม ☰ เปิดเมนูซ้ายบนมือถือ */}
      <div className="mr-auto flex items-center gap-2.5 lg:hidden">
        <MobileMenu role={profile.role} />
        <Brand />
      </div>
      <div className="mr-auto hidden lg:block" />

      <div className="order-last w-full sm:order-none sm:w-auto">
        <Suspense
          fallback={<div className="h-10 w-full rounded-lg bg-slate-100 sm:w-64" aria-hidden />}
        >
          <PlantSwitcher plants={plants} />
        </Suspense>
      </div>

      <div className="flex items-center gap-2">
        <RoleBadge role={profile.role} className="hidden md:inline-flex" />
        <UserMenu name={profile.full_name || email} email={email} role={profile.role} />
      </div>
    </header>
  );
}
