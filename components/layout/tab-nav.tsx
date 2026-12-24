"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import clsx from "clsx";
import {
  BellRing,
  Building2,
  CalendarCheck,
  CalendarRange,
  ClipboardList,
  Droplets,
  ListChecks,
  Mail,
  Send,
  Fuel,
  LayoutDashboard,
  Leaf,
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
  /** step 42: หัวข้อหลักที่แสดงในแถบบนของมือถือ (ที่เหลืออยู่ในเมนูซ้าย ☰) */
  main?: boolean;
}

const TABS: Tab[] = [
  {
    href: "/dashboard",
    label: "ภาพรวม",
    shortLabel: "ภาพรวม",
    icon: LayoutDashboard,
    roles: ["owner", "executive", "staff"],
    available: true,
    main: true,
  },
  {
    href: "/activities",
    label: "ความคืบหน้าแปลง & กิจกรรม",
    shortLabel: "กิจกรรม",
    icon: ClipboardList,
    roles: ["owner", "executive", "staff", "admin"],
    available: true,
    main: true,
  },
  {
    href: "/tasks/today",
    label: "งานวันนี้",
    shortLabel: "งานวันนี้",
    icon: ListChecks,
    roles: ["owner", "executive", "staff", "admin"],
    available: true,
  },
  {
    href: "/tasks/day",
    label: "แผนรายวัน (ส่งให้ทีม)",
    shortLabel: "แผนรายวัน",
    icon: Send,
    roles: ["owner", "executive"],
    available: true,
  },
  {
    href: "/tasks",
    label: "ปฏิทินงานแปลง",
    shortLabel: "ปฏิทินงาน",
    icon: CalendarCheck,
    roles: ["owner", "executive", "staff", "admin"],
    available: true,
    main: true,
  },
  {
    href: "/map",
    label: "แผนที่แปลง",
    shortLabel: "แผนที่",
    icon: MapIcon,
    roles: ["owner", "executive", "staff", "admin"],
    available: true,
  },
  {
    href: "/map/monthly",
    label: "เช็กแปลงทุก 2 สัปดาห์",
    shortLabel: "เช็กแปลง",
    icon: BellRing,
    roles: ["owner", "executive", "staff"],
    available: true,
  },
  {
    href: "/map/moisture",
    label: "ความชื้นดิน (ดาวเทียม)",
    shortLabel: "ความชื้นดิน",
    icon: Droplets,
    roles: ["owner", "executive", "staff", "admin"],
    available: true,
  },
  {
    href: "/daily-report",
    label: "อีเมลรายงานประจำวัน",
    shortLabel: "รายงานรายวัน",
    icon: Mail,
    roles: ["owner", "executive"],
    available: true,
  },
  {
    href: "/monthly-report",
    label: "สรุปรายได้–ค่าใช้จ่ายรายเดือน",
    shortLabel: "สรุปรายเดือน",
    icon: CalendarRange,
    roles: ["owner", "executive", "accounting"],
    available: true,
  },
  {
    href: "/expenses",
    label: "บันทึกค่าใช้จ่าย",
    shortLabel: "ค่าใช้จ่าย",
    icon: Receipt,
    roles: ["owner", "executive", "staff"],
    available: true,
    main: true,
  },
  {
    href: "/fuel",
    label: "น้ำมัน ÷ ตันที่ตัด",
    shortLabel: "น้ำมัน/ตัน",
    icon: Fuel,
    roles: ["owner", "executive", "staff"],
    available: true,
  },
  {
    href: "/carbon",
    label: "คาร์บอนจากกิจกรรม",
    shortLabel: "คาร์บอน",
    icon: Leaf,
    roles: ["owner", "executive", "staff"],
    available: true,
  },
  {
    href: "/deliveries",
    label: "ส่งมอบลูกค้า & ใบสั่งซื้อ PO",
    shortLabel: "ส่งมอบ & PO",
    icon: Truck,
    roles: ["owner", "executive", "staff", "accounting"],
    available: true,
    main: true,
  },
  {
    href: "/targets",
    label: "แผนเป้ายอดขายรายเดือน",
    shortLabel: "เป้าขาย",
    icon: Target,
    roles: ["owner", "executive", "staff"],
    available: true,
  },
  {
    href: "/customers",
    label: "จัดการลูกค้า",
    shortLabel: "ลูกค้า",
    icon: UsersRound,
    roles: ["owner", "executive", "staff"],
    available: true,
  },
  {
    href: "/plants",
    label: "จัดการ Plant & แปลงย่อย",
    shortLabel: "Plant",
    icon: Building2,
    roles: ["owner", "executive", "staff"],
    available: true,
  },
  {
    href: "/users",
    label: "จัดการผู้ใช้",
    shortLabel: "ผู้ใช้",
    icon: Users,
    roles: ["owner", "executive", "staff"],
    available: true,
  },
  {
    href: "/settings",
    label: "ตั้งค่า & ทดสอบอีเมล",
    shortLabel: "ตั้งค่า",
    icon: Settings,
    roles: ["owner", "executive", "staff"],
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
  if (href === "/map" && (pathname.startsWith("/map/monthly") || pathname.startsWith("/map/moisture"))) return false;
  if (pathname === href || pathname.startsWith(`${href}/`)) return true;
  // หน้ารายละเอียดแปลงถือว่าอยู่ในเมนู "จัดการ Plant & แปลงย่อย" ไม่ได้ แต่ใกล้ "กิจกรรม" ที่สุด
  return href === "/activities" && pathname.startsWith("/plots");
}

/**
 * แถบหัวข้อหลักบนมือถือ/แท็บเล็ต (จอเล็กกว่า lg) — step 42
 * แสดงเฉพาะหัวข้อหลักแบบเต็มความกว้าง ไม่ต้องเลื่อน ส่วนเมนูทั้งหมดอยู่ในเมนูซ้าย (ปุ่ม ☰)
 */
export function TabNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const query = useNavQuery();
  const tabs = TABS.filter((tab) => tab.main && tab.roles.includes(role) && tab.available);

  return (
    <nav aria-label="หัวข้อหลัก" className="mx-auto w-full max-w-7xl px-1 sm:px-4 lg:hidden">
      <ul className="-mb-px grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = isActive(pathname, tab.href);
          return (
            <li key={tab.href} className="min-w-0">
              <Link
                href={`${tab.href}${query}`}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex flex-col items-center gap-1 border-b-2 px-1 pt-2 pb-2 text-[11px] leading-tight font-medium transition sm:flex-row sm:justify-center sm:gap-2 sm:py-3 sm:text-sm",
                  active
                    ? "border-emerald-600 text-emerald-800"
                    : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
                )}
              >
                <Icon className="size-5 shrink-0 sm:size-4" aria-hidden />
                <span className="max-w-full truncate">{tab.shortLabel}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** เมนูด้านซ้าย: ใช้บนคอม (จอ lg ขึ้นไป) — step 24 */
export function SideNav({ role, inDrawer = false, onNavigate }: { role: Role; /** step 42: ใช้ในเมนูซ้ายของมือถือ (ไม่ย่อเป็นไอคอน) */ inDrawer?: boolean; onNavigate?: () => void }) {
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
                onClick={onNavigate}
                className={clsx(
                  "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                  !inDrawer && "sb-collapsed:justify-center sb-collapsed:px-0",
                  active
                    ? "bg-gradient-to-r from-[#D9F99D] to-[#A3E635] font-bold text-[#064E3B] shadow-[0_6px_16px_-8px_rgba(163,230,53,0.9)]"
                    : "text-white/90 hover:bg-white/10 hover:text-white",
                )}
              >
                <Icon className={clsx("size-[18px] shrink-0", active ? "text-[#064E3B]" : "text-white/85")} aria-hidden />
                <span className={clsx("leading-snug", !inDrawer && "sb-collapsed:sr-only")}>{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
