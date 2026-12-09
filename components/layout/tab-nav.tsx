"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import clsx from "clsx";
import {
  Building2,
  CalendarCheck,
  ClipboardList,
  LayoutDashboard,
  Map as MapIcon,
  Receipt,
  Settings,
  Truck,
  UsersRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/types";

interface Tab {
  href: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  roles: Role[];
  /** Tabs delivered in later build steps are shown but not yet navigable */
  available: boolean;
}

const TABS: Tab[] = [
  {
    href: "/dashboard",
    label: "ภาพรวม & ต้นทุน",
    shortLabel: "ภาพรวม",
    icon: LayoutDashboard,
    roles: ["owner", "admin", "staff"],
    available: true,
  },
  {
    href: "/activities",
    label: "ความคืบหน้าแปลง & กิจกรรม",
    shortLabel: "กิจกรรม",
    icon: ClipboardList,
    roles: ["owner", "admin", "staff"],
    available: true,
  },
  {
    href: "/tasks",
    label: "ปฏิทินงานแปลง",
    shortLabel: "ปฏิทินงาน",
    icon: CalendarCheck,
    roles: ["owner", "admin", "staff"],
    available: true,
  },
  {
    href: "/map",
    label: "แผนที่แปลง",
    shortLabel: "แผนที่",
    icon: MapIcon,
    roles: ["owner", "admin", "staff"],
    available: true,
  },
  {
    href: "/expenses",
    label: "บันทึกค่าใช้จ่าย",
    shortLabel: "ค่าใช้จ่าย",
    icon: Receipt,
    roles: ["owner", "admin", "staff"],
    available: true,
  },
  {
    href: "/deliveries",
    label: "ส่งมอบลูกค้า & ใบสั่งซื้อ PO",
    shortLabel: "ส่งมอบ & PO",
    icon: Truck,
    roles: ["owner", "admin", "staff"],
    available: true,
  },
  {
    href: "/customers",
    label: "จัดการลูกค้า",
    shortLabel: "ลูกค้า",
    icon: UsersRound,
    roles: ["owner", "admin"],
    available: true,
  },
  {
    href: "/plants",
    label: "จัดการ Plant & แปลงย่อย",
    shortLabel: "Plant",
    icon: Building2,
    roles: ["owner", "admin"],
    available: true,
  },
  {
    href: "/users",
    label: "จัดการผู้ใช้",
    shortLabel: "ผู้ใช้",
    icon: Users,
    roles: ["owner"],
    available: true,
  },
  {
    href: "/settings",
    label: "ตั้งค่า & ทดสอบอีเมล",
    shortLabel: "ตั้งค่า",
    icon: Settings,
    roles: ["owner", "admin"],
    available: true,
  },
];

export function TabNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const plant = searchParams.get("plant");
  const query = plant ? `?plant=${encodeURIComponent(plant)}` : "";

  return (
    <nav aria-label="เมนูหลัก" className="mx-auto w-full max-w-7xl px-2 sm:px-4 lg:px-6">
      <ul className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
        {TABS.filter((tab) => tab.roles.includes(role)).map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const content = (
            <>
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="hidden md:inline">{tab.label}</span>
              <span className="md:hidden">{tab.shortLabel}</span>
            </>
          );

          return (
            <li key={tab.href} className="shrink-0">
              {tab.available ? (
                <Link
                  href={`${tab.href}${query}`}
                  aria-current={active ? "page" : undefined}
                  className={clsx(
                    "flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap transition",
                    active
                      ? "border-emerald-600 text-emerald-800"
                      : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
                  )}
                >
                  {content}
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  title="เปิดใช้งานในขั้นถัดไป"
                  className="flex cursor-not-allowed items-center gap-2 border-b-2 border-transparent px-3 py-3 text-sm font-medium whitespace-nowrap text-slate-300"
                >
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
