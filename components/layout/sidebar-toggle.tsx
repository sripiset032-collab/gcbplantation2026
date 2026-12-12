"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useEffect, useState } from "react";

const KEY = "gcb-sidebar";

/** สคริปต์สั้นที่รันก่อนแสดงผล เพื่อไม่ให้เมนูกระพริบเมื่อเคยย่อไว้ */
export const SIDEBAR_INIT_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}`;

/** ปุ่มย่อ/ขยายเมนูด้านซ้าย (step 28) — จำค่าไว้ในเครื่อง */
export function SidebarToggle() {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(document.documentElement.dataset.sidebar === "collapsed");
  }, []);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    if (next) document.documentElement.dataset.sidebar = "collapsed";
    else delete document.documentElement.dataset.sidebar;
    try {
      localStorage.setItem(KEY, next ? "collapsed" : "open");
    } catch {
      /* private mode */
    }
  }

  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={collapsed ? "ขยายเมนู" : "ย่อเมนู"}
      title={collapsed ? "ขยายเมนู" : "ย่อเมนู"}
      aria-expanded={!collapsed}
      className="grid size-7 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-[#007F5F]/40 hover:bg-[#E8F5EE] hover:text-[#007F5F]"
    >
      <Icon className="size-3.5" aria-hidden />
    </button>
  );
}
