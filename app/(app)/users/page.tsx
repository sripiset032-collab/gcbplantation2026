import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { requireSeeAll } from "@/lib/auth";
import { getPlants } from "@/lib/plants";
import { createAdminClient, serviceKeyStatus } from "@/lib/supabase/admin";
import { UserManager, type ManagedUser } from "@/components/users/user-manager";
import type { Role } from "@/lib/types";
import { ROLES as ROLE_SORT } from "@/lib/roles";

export const metadata: Metadata = { title: "จัดการผู้ใช้" };

function SetupNotice({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
      <p className="flex items-center gap-2 text-base font-semibold">
        <KeyRound className="size-5" aria-hidden /> {title}
      </p>
      <p className="mt-2">{detail}</p>
      <ol className="mt-3 list-decimal space-y-1 pl-5">
        <li>Supabase → Project Settings → API Keys → คัดลอก Secret key (ขึ้นต้นด้วย sb_secret_)</li>
        <li>Vercel → โปรเจกต์ → Settings → Environment Variables → Add</li>
        <li>
          Key: <code className="rounded bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> · Value: วาง Secret key · Type: Secret
          (ห้ามขึ้นต้นชื่อด้วย NEXT_PUBLIC_)
        </li>
        <li>Save แล้วไปที่ Deployments → เลือกรายการบนสุด → ⋯ → Redeploy</li>
      </ol>
    </div>
  );
}

export default async function UsersPage() {
  const { profile, userId } = await requireSeeAll();
  if (profile.role !== "owner" && profile.role !== "executive") redirect("/dashboard");

  const header = (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">จัดการผู้ใช้</h1>
      <p className="mt-1 text-sm text-slate-500">
        สร้างบัญชีให้ทีมงาน กำหนดบทบาท และ Plant ที่รับผิดชอบ แล้วส่งอีเมลกับรหัสผ่านชั่วคราวให้เจ้าตัว
      </p>
    </div>
  );

  const status = serviceKeyStatus();
  if (status !== "ok") {
    return (
      <div className="space-y-6">
        {header}
        <SetupNotice
          title={status === "missing" ? "ต้องตั้งค่าคีย์ก่อนใช้งานหน้านี้" : "คีย์ที่ตั้งไว้เป็นคีย์สาธารณะ ใช้จัดการผู้ใช้ไม่ได้"}
          detail={
            status === "missing"
              ? "หน้านี้ต้องใช้ Secret key ของ Supabase ซึ่งเก็บไว้ฝั่งเซิร์ฟเวอร์เท่านั้น ทำตามขั้นตอนนี้ครั้งเดียว:"
              : "ค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel ตอนนี้เป็น anon / publishable key กรุณาเปลี่ยนเป็น Secret key:"
          }
        />
      </div>
    );
  }

  const admin = createAdminClient();
  const [usersRes, profilesRes, plants] = await Promise.all([
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    admin.from("profiles").select("id, full_name, role, assigned_plant_id"),
    getPlants(),
  ]);

  if (usersRes.error || profilesRes.error) {
    return (
      <div className="space-y-6">
        {header}
        <SetupNotice
          title="เชื่อมต่อ Supabase ด้วยคีย์ที่ตั้งไว้ไม่สำเร็จ"
          detail={`Supabase ตอบกลับว่า: ${(usersRes.error ?? profilesRes.error)?.message ?? ""} — กรุณาตรวจสอบว่า Secret key มาจากโปรเจกต์ Supabase เดียวกับเว็บนี้`}
        />
      </div>
    );
  }

  const profiles = new Map(
    (profilesRes.data ?? []).map((p) => [p.id as string, p as { full_name: string; role: Role; assigned_plant_id: string | null }]),
  );

  const users: ManagedUser[] = usersRes.data.users
    .map((u) => {
      const p = profiles.get(u.id);
      return {
        id: u.id,
        email: u.email ?? "",
        fullName: p?.full_name ?? "",
        role: p?.role ?? "staff",
        assignedPlantId: p?.assigned_plant_id ?? null,
        lastSignInAt: u.last_sign_in_at ?? null,
        createdAt: u.created_at,
      };
    })
    .sort((a, b) => ROLE_SORT.indexOf(a.role) - ROLE_SORT.indexOf(b.role) || a.fullName.localeCompare(b.fullName, "th"));

  return (
    <div className="space-y-6">
      {header}
      <UserManager users={users} plants={plants.map((p) => ({ id: p.id, name: p.name }))} currentUserId={userId} readOnly={profile.role !== "owner"} />
    </div>
  );
}
