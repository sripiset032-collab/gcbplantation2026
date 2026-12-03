"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button, Field, FormError, inputClass } from "@/components/ui/form";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const supabase = createClient();
    const address = email.trim();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(address, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setPending(false);
    if (resetError) {
      const m = resetError.message.toLowerCase();
      setError(
        m.includes("rate limit") || resetError.status === 429
          ? "ส่งอีเมลบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่"
          : `ส่งอีเมลไม่สำเร็จ: ${resetError.message}`,
      );
      return;
    }
    setSentTo(address);
  }

  if (sentTo) {
    return (
      <div className="space-y-6">
        <div className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <MailCheck className="size-5 shrink-0" aria-hidden />
          <p>
            ถ้ามีบัญชีของ <strong>{sentTo}</strong> ในระบบ คุณจะได้รับอีเมลพร้อมลิงก์ตั้งรหัสผ่านใหม่ภายในไม่กี่นาที
            กรุณาเปิดลิงก์ด้วยเบราว์เซอร์เดียวกับที่ใช้ขอรีเซ็ต (ตรวจโฟลเดอร์จดหมายขยะด้วย)
          </p>
        </div>
        <Link href="/login" className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> กลับไปหน้าเข้าสู่ระบบ
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="อีเมล" htmlFor="reset-email" required>
        <input
          id="reset-email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
          placeholder="name@company.com"
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" pending={pending} className="w-full">
        ส่งลิงก์ตั้งรหัสผ่านใหม่
      </Button>
      <Link href="/login" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> กลับไปหน้าเข้าสู่ระบบ
      </Link>
    </form>
  );
}
