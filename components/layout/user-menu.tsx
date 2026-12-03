import Link from "next/link";
import { KeyRound, LogOut, UserRound } from "lucide-react";
import { RoleBadge } from "@/components/ui/role-badge";
import type { Role } from "@/lib/types";

export function UserMenu({ name, email, role }: { name: string; email: string; role: Role }) {
  const initial = name.trim().charAt(0).toUpperCase() || "U";

  return (
    <details className="group relative">
      <summary
        className="flex cursor-pointer list-none items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1 pr-3 text-sm text-slate-700 shadow-sm transition hover:bg-slate-50 [&::-webkit-details-marker]:hidden"
        aria-label="เมนูผู้ใช้"
      >
        <span className="grid size-8 place-items-center rounded-full bg-emerald-100 font-semibold text-emerald-800">
          {initial}
        </span>
        <span className="hidden max-w-36 truncate sm:inline">{name}</span>
      </summary>

      <div className="absolute right-0 z-40 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
        <div className="flex items-start gap-3 rounded-lg p-2">
          <UserRound className="mt-0.5 size-5 shrink-0 text-slate-400" aria-hidden />
          <div className="min-w-0 space-y-1.5">
            <p className="truncate font-medium text-slate-900">{name}</p>
            <p className="truncate text-xs text-slate-500">{email}</p>
            <RoleBadge role={role} />
          </div>
        </div>
        <Link
          href="/reset-password"
          className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-slate-100 px-2 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
        >
          <KeyRound className="size-4" aria-hidden />
          เปลี่ยนรหัสผ่าน
        </Link>
        <form action="/auth/signout" method="post" className="border-t border-slate-100 pt-1">
          <button
            type="submit"
            className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-rose-700 transition hover:bg-rose-50"
          >
            <LogOut className="size-4" aria-hidden />
            ออกจากระบบ
          </button>
        </form>
      </div>
    </details>
  );
}
