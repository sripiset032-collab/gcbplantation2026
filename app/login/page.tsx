import type { Metadata } from "next";
import { Leaf, Scale, Truck } from "lucide-react";
import { Brand } from "@/components/ui/brand";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-gradient-to-br from-emerald-800 via-emerald-700 to-slate-900 p-12 text-emerald-50 lg:flex">
        <div className="flex items-center gap-2 text-lg font-semibold text-white">
          <Leaf className="size-6" aria-hidden /> GCB Plantation
        </div>
        <div className="space-y-6">
          <h1 className="font-thai text-4xl font-semibold leading-tight text-white">
            บริหารแปลงพืชพลังงาน
            <br />
            ตั้งแต่เตรียมดินจนถึงส่งมอบลูกค้า
          </h1>
          <ul className="space-y-3 text-emerald-100">
            <li className="flex items-center gap-3">
              <Leaf className="size-5 shrink-0" aria-hidden /> ติดตามความคืบหน้าแผน vs ผลจริง 5 ขั้นตอน
            </li>
            <li className="flex items-center gap-3">
              <Scale className="size-5 shrink-0" aria-hidden /> บันทึกต้นทุนแยกแปลงย่อยและส่วนกลาง Plant
            </li>
            <li className="flex items-center gap-3">
              <Truck className="size-5 shrink-0" aria-hidden /> ส่งมอบ ใบชั่งน้ำหนัก และติดตามใบสั่งซื้อ PO
            </li>
          </ul>
        </div>
        <p className="text-sm text-emerald-200/80">หญ้าเนเปียร์ · ข้าวฟ่างยักษ์ · พืชพลังงานชีวมวล</p>
      </section>

      <section className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm space-y-8">
          <Brand />
          <div className="space-y-1">
            <h2 className="text-2xl font-semibold text-slate-900">เข้าสู่ระบบ</h2>
            <p className="text-sm text-slate-500">ใช้อีเมลและรหัสผ่านที่ผู้บริหารสร้างให้</p>
          </div>
          {error === "link" && (
            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              ลิงก์ตั้งรหัสผ่านไม่ถูกต้องหรือหมดอายุแล้ว กรุณากด “ลืมรหัสผ่าน” เพื่อขอลิงก์ใหม่
              แล้วเปิดลิงก์ด้วยเบราว์เซอร์เดียวกับที่ใช้ขอ
            </p>
          )}
          <LoginForm next={safeNext} />
        </div>
      </section>
    </main>
  );
}
