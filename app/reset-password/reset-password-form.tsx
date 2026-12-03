"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button, Field, FormError, inputClass } from "@/components/ui/form";

const MIN_LENGTH = 8;

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_LENGTH) {
      setError(`รหัสผ่านต้องมีอย่างน้อย ${MIN_LENGTH} ตัวอักษร`);
      return;
    }
    if (password !== confirm) {
      setError("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
      return;
    }
    setPending(true);
    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setPending(false);
      const m = updateError.message.toLowerCase();
      setError(
        m.includes("different from the old")
          ? "รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม"
          : m.includes("weak") || m.includes("characters")
            ? "รหัสผ่านไม่ปลอดภัยพอ กรุณาใช้ตัวอักษร ตัวเลข และสัญลักษณ์ผสมกัน"
            : `ตั้งรหัสผ่านไม่สำเร็จ: ${updateError.message}`,
      );
      return;
    }
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="รหัสผ่านใหม่" htmlFor="new-password" required hint={`อย่างน้อย ${MIN_LENGTH} ตัวอักษร`}>
        <div className="relative">
          <input
            id="new-password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={MIN_LENGTH}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${inputClass} pr-11`}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-400 hover:text-slate-600"
            aria-label={show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </Field>
      <Field label="ยืนยันรหัสผ่านใหม่" htmlFor="confirm-password" required>
        <input
          id="confirm-password"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={inputClass}
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" pending={pending} className="w-full">
        บันทึกรหัสผ่านใหม่
      </Button>
    </form>
  );
}
