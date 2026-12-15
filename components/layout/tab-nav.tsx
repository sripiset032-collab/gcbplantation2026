"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import clsx from "clsx";
import {
  Building2,
  CalendarCheck,
  ClipboardList,
  ListChecks,
  Send,
  Fuel,
  LayoutDashboard,
  Map as MapIcon,
  Receipt,
  Settings,
  Target,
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
    label: "ภาพรวม",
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
    href: "/tasks/today",
    label: "งานวันนี้",
    shortLabel: "งานวันนี้",
    icon: ListChecks,
    roles: ["owner", "admin", "staff"],
    available: true,
  },
  {
    href: "/tasks/day",
    label: "แผนรายวัน (ส่งให้ทีม)",
    shortLabel: "แผนรายวัน",
    icon: Send,
    roles: ["owner", "admin"],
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
    href: "/fuel",
    label: "น้ำมัน ÷ ตันที่ตัด",
    shortLabel: "น้ำมัน/ตัน",
    icon: Fuel,
    roles: ["owner", "admin"],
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
    href: "/targets",
    label: "แผนเป้ายอดขายรายเดือน",
    shortLabel: "เป้าขาย",
    icon: Target,
    roles: ["owner", "admin"],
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

function useNavQuery() {
  const searchParams = useSearchParams();
  const plant = searchParams.get("plant");
  return plant ? `?plant=${encodeURIComponent(plant)}` : "";
}

function isActive(pathname: string, href: string) {
  if (href === "/tasks" && (pathname === "/tasks/today" || pathname === "/tasks/day")) return false;
  if (pathname === href || pathname.startsWith(`${href}/`)) return true;
  // หน้ารายละเอียดแปลงถือว่าอยู่ในเมนู "จัดการ Plant & แปลงย่อย" ไม่ได้ แต่ใกล้ "กิจกรรม" ที่สุด
  return href === "/activities" && pathname.startsWith("/plots");
}

/** แถบเมนูแนวนอน: ใช้บนมือถือและแท็บเล็ต (จอเล็กกว่า lg) */
export function TabNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const query = useNavQuery();

  return (
    <nav aria-label="เมนูหลัก" className="mx-auto w-full max-w-7xl px-2 sm:px-4 lg:hidden">
      <ul className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
        {TABS.filter((tab) => tab.roles.includes(role) && tab.available).map((tab) => {
          const Icon = tab.icon;
          const active = isActive(pathname, tab.href);
          return (
            <li key={tab.href} className="shrink-0">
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
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** เมนูด้านซ้าย: ใช้บนคอม (จอ lg ขึ้นไป) — step 24 */
export function SideNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const query = useNavQuery();

  return (
    <nav aria-label="เมนูหลัก" className="flex-1 overflow-y-auto px-3 py-4">
      <ul className="space-y-1">
        {TABS.filter((tab) => tab.roles.includes(role) && tab.available).map((tab) => {
          const Icon = tab.icon;
          const active = isActive(pathname, tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={`${tab.href}${query}`}
                aria-current={active ? "page" : undefined}
                title={tab.label}
                className={clsx(
                  "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition sb-collapsed:justify-center sb-collapsed:px-0",
                  active
                    ? "bg-gradient-to-r from-[#D9F99D] to-[#A3E635] font-bold text-[#064E3B] shadow-[0_6px_16px_-8px_rgba(163,230,53,0.9)]"
                    : "text-white/90 hover:bg-white/10 hover:text-white",
                )}
              >
                <Icon className={clsx("size-[18px] shrink-0", active ? "text-[#064E3B]" : "text-white/85")} aria-hidden />
                <span className="leading-snug sb-collapsed:sr-only">{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
