import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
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
    <AuthShell
      intro
      title="เข้าสู่ระบบ"
      description="ใช้อีเมลและรหัสผ่านที่ Project manager สร้างให้"
      notice={
        error === "link" ? (
          <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            ลิงก์ตั้งรหัสผ่านไม่ถูกต้องหรือหมดอายุแล้ว กรุณากด “ลืมรหัสผ่าน” เพื่อขอลิงก์ใหม่
            แล้วเปิดลิงก์ด้วยเบราว์เซอร์เดียวกับที่ใช้ขอ
          </p>
        ) : null
      }
    >
      <LoginForm next={safeNext} />
    </AuthShell>
  );
}
