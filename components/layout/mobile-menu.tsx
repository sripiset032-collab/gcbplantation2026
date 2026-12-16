"use client";

import { Suspense, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Brand } from "@/components/ui/brand";
import { SideNav } from "@/components/layout/tab-nav";
import type { Role } from "@/lib/types";

/**
 * ปุ่ม ☰ + เมนูด้านซ้ายแบบเลื่อนออกมา สำหรับมือถือ/แท็บเล็ต (จอเล็กกว่า lg) — step 42
 * แสดงเมนูทั้งหมดเหมือนเมนูซ้ายบนคอม ส่วนแถบบนเหลือเฉพาะหัวข้อหลัก
 */
export function MobileMenu({ role }: { role: Role }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();

  useEffect(() => setMounted(true), []);

  // ปิดเมนูเมื่อเปลี่ยนหน้า
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="เปิดเมนูทั้งหมด"
        aria-expanded={open}
        className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-emerald-50 hover:text-emerald-800 lg:hidden"
      >
        <Menu className="size-5" aria-hidden />
      </button>

      {mounted &&
        createPortal(
          <div className={open ? "fixed inset-0 z-[60] lg:hidden" : "pointer-events-none fixed inset-0 z-[60] lg:hidden"} aria-hidden={!open}>
            <div
              className={`absolute inset-0 bg-slate-900/45 transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0"}`}
              onClick={() => setOpen(false)}
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="เมนูทั้งหมด"
              className={`absolute inset-y-0 left-0 flex w-[82%] max-w-72 flex-col bg-gradient-to-b from-[#0B6B4A] via-[#085A40] to-[#0B5E45] text-white shadow-2xl transition-transform duration-200 ${open ? "translate-x-0" : "-translate-x-full"}`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
                <Brand tone="dark" />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="ปิดเมนู"
                  className="grid size-9 place-items-center rounded-lg text-white/85 hover:bg-white/10 hover:text-white"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>
              <Suspense fallback={<div className="flex-1" />}>
                <SideNav role={role} inDrawer onNavigate={() => setOpen(false)} />
              </Suspense>
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}
