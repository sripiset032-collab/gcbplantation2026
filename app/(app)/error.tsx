"use client";

import { TriangleAlert } from "lucide-react";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
      <TriangleAlert className="mx-auto size-10 text-rose-600" aria-hidden />
      <h1 className="mt-4 text-lg font-semibold text-slate-900">เกิดข้อผิดพลาดในการโหลดข้อมูล</h1>
      <p className="mt-2 text-sm break-words text-slate-500">{error.message}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
      >
        ลองใหม่อีกครั้ง
      </button>
    </div>
  );
}
