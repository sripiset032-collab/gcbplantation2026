"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, KeyRound, Pencil, RefreshCw, Trash2, UserPlus } from "lucide-react";
import { createUser, deleteUser, resetUserPassword, updateUserProfile } from "@/app/(app)/users/actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, Field, FormActions, FormError, inputClass } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { RoleBadge } from "@/components/ui/role-badge";
import { ROLE_HINTS, ROLE_LABELS } from "@/lib/constants";
import { formatThaiShortDate } from "@/lib/format";
import type { Role } from "@/lib/types";

export interface ManagedUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  assignedPlantId: string | null;
  lastSignInAt: string | null;
  createdAt: string;
}

type PlantOption = { id: string; name: string };

type Dialog =
  | { kind: "create" }
  | { kind: "edit"; user: ManagedUser }
  | { kind: "password"; user: ManagedUser }
  | { kind: "delete"; user: ManagedUser }
  | { kind: "credentials"; email: string; password: string; title: string }
  | null;

const ROLE_ORDER: Role[] = ["owner", "executive", "staff", "admin", "accounting"];
const HAS_PLANT = (r: Role) => r === "staff" || r === "admin";

function generatePassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(10);
  crypto.getRandomValues(bytes);
  const body = Array.from(bytes, (b) => chars[b % chars.length]).join("");
  return `${body.slice(0, 5)}-${body.slice(5)}`;
}

function RoleAndPlantFields({
  role,
  plantId,
  plants,
  onRole,
  onPlant,
  idPrefix,
  lockRole,
}: {
  role: Role;
  plantId: string | null;
  plants: PlantOption[];
  onRole: (r: Role) => void;
  onPlant: (id: string | null) => void;
  idPrefix: string;
  lockRole?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="บทบาท" htmlFor={`${idPrefix}-role`} required hint={lockRole ? "เปลี่ยนบทบาทของตัวเองไม่ได้" : ROLE_HINTS[role]}>
        <select id={`${idPrefix}-role`} value={role} disabled={lockRole} onChange={(e) => onRole(e.target.value as Role)} className={inputClass}>
          {ROLE_ORDER.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Plant ที่รับผิดชอบ"
        htmlFor={`${idPrefix}-plant`}
        hint={HAS_PLANT(role) ? "บันทึกข้อมูลได้เฉพาะ Plant นี้ (ว่าง = ทุก Plant)" : "บทบาทนี้ไม่ต้องเลือก Plant"}
      >
        <select
          id={`${idPrefix}-plant`}
          value={HAS_PLANT(role) ? (plantId ?? "") : ""}
          disabled={!HAS_PLANT(role)}
          onChange={(e) => onPlant(e.target.value || null)}
          className={inputClass}
        >
          <option value="">ทุก Plant</option>
          {plants.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

function PasswordField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  return (
    <Field label="รหัสผ่านชั่วคราว" htmlFor={id} required hint="อย่างน้อย 8 ตัวอักษร ผู้ใช้เปลี่ยนเองได้ภายหลังจากเมนูผู้ใช้">
      <div className="flex gap-2">
        <input id={id} required minLength={8} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} font-mono`} />
        <Button type="button" variant="secondary" onClick={() => onChange(generatePassword())} aria-label="สุ่มรหัสผ่านใหม่">
          <RefreshCw className="size-4" aria-hidden />
        </Button>
      </div>
    </Field>
  );
}

function CreateUserForm({ plants, onCreated, onCancel }: { plants: PlantOption[]; onCreated: (email: string, password: string) => void; onCancel: () => void }) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState(generatePassword);
  const [role, setRole] = useState<Role>("staff");
  const [plantId, setPlantId] = useState<string | null>(plants.length === 1 ? plants[0].id : null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createUser({ email, full_name: fullName, password, role, assigned_plant_id: plantId });
      if (result.ok) onCreated(email.trim().toLowerCase(), password);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ชื่อ-นามสกุล" htmlFor="new-name" required>
          <input id="new-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
        </Field>
        <Field label="อีเมล (ใช้เข้าสู่ระบบ)" htmlFor="new-email" required>
          <input id="new-email" type="email" required inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        </Field>
      </div>
      <PasswordField id="new-password-temp" value={password} onChange={setPassword} />
      <RoleAndPlantFields role={role} plantId={plantId} plants={plants} onRole={setRole} onPlant={setPlantId} idPrefix="new" />
      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending}>
          <UserPlus className="size-4" aria-hidden /> สร้างบัญชี
        </Button>
      </FormActions>
    </form>
  );
}

function EditUserForm({ user, plants, isSelf, onDone, onCancel }: { user: ManagedUser; plants: PlantOption[]; isSelf: boolean; onDone: () => void; onCancel: () => void }) {
  const [fullName, setFullName] = useState(user.fullName);
  const [role, setRole] = useState<Role>(user.role);
  const [plantId, setPlantId] = useState<string | null>(user.assignedPlantId);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await updateUserProfile({ id: user.id, full_name: fullName, role, assigned_plant_id: plantId });
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-slate-500">{user.email}</p>
      <Field label="ชื่อ-นามสกุล" htmlFor="edit-name" required>
        <input id="edit-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
      </Field>
      <RoleAndPlantFields role={role} plantId={plantId} plants={plants} onRole={setRole} onPlant={setPlantId} idPrefix="edit" lockRole={isSelf} />
      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending}>
          บันทึก
        </Button>
      </FormActions>
    </form>
  );
}

function ResetPasswordForm({ user, onDone, onCancel }: { user: ManagedUser; onDone: (password: string) => void; onCancel: () => void }) {
  const [password, setPassword] = useState(generatePassword);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await resetUserPassword(user.id, password);
      if (result.ok) onDone(password);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-slate-600">
        ตั้งรหัสผ่านใหม่ให้ <strong>{user.fullName || user.email}</strong> รหัสเดิมจะใช้ไม่ได้ทันที
      </p>
      <PasswordField id="reset-temp" value={password} onChange={setPassword} />
      <FormError message={error} />
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel}>
          ยกเลิก
        </Button>
        <Button type="submit" pending={pending}>
          <KeyRound className="size-4" aria-hidden /> ตั้งรหัสผ่านใหม่
        </Button>
      </FormActions>
    </form>
  );
}

function Credentials({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const loginUrl = typeof window !== "undefined" ? `${window.location.origin}/login` : "/login";
  const text = `เข้าใช้งาน GCB Plantation\nลิงก์: ${loginUrl}\nอีเมล: ${email}\nรหัสผ่านชั่วคราว: ${password}\n(เข้าแล้วเปลี่ยนรหัสผ่านได้ที่เมนูผู้ใช้ มุมขวาบน)`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">ส่งข้อความนี้ให้ผู้ใช้ทาง LINE หรืออีเมล (ระบบจะไม่แสดงรหัสผ่านนี้อีก)</p>
      <pre className="rounded-xl bg-slate-900 p-4 text-sm leading-relaxed whitespace-pre-wrap text-emerald-100">{text}</pre>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onClose}>
          ปิด
        </Button>
        <Button type="button" onClick={copy}>
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "คัดลอกแล้ว" : "คัดลอกข้อความ"}
        </Button>
      </div>
    </div>
  );
}

export function UserManager({
  users,
  plants,
  currentUserId,
  readOnly = false,
}: {
  users: ManagedUser[];
  plants: PlantOption[];
  currentUserId: string;
  /** step 43: ผู้บริหารดูรายชื่อได้ แต่แก้ไม่ได้ */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const plantName = (id: string | null) => (id ? (plants.find((p) => p.id === id)?.name ?? "–") : "ทุก Plant");

  return (
    <div className="space-y-5">
      {!readOnly && (
      <Button type="button" onClick={() => setDialog({ kind: "create" })}>
        <UserPlus className="size-4" aria-hidden /> เพิ่มผู้ใช้
      </Button>
      )}
      <RoleGuide />

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <ul className="divide-y divide-slate-100">
          {users.map((u) => {
            const isSelf = u.id === currentUserId;
            return (
              <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-100 font-semibold text-emerald-800">
                  {(u.fullName || u.email).charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">
                    {u.fullName || "(ยังไม่ตั้งชื่อ)"} {isSelf && <span className="text-xs font-normal text-slate-400">(คุณ)</span>}
                  </p>
                  <p className="truncate text-sm text-slate-500">{u.email}</p>
                  <p className="text-xs text-slate-400">
                    {u.lastSignInAt ? `เข้าใช้ล่าสุด ${formatThaiShortDate(u.lastSignInAt)}` : "ยังไม่เคยเข้าสู่ระบบ"} · สร้างเมื่อ{" "}
                    {formatThaiShortDate(u.createdAt)}
                  </p>
                </div>
                <div className="flex flex-col items-start gap-1 sm:items-end">
                  <RoleBadge role={u.role} />
                  <span className="text-xs text-slate-500">{HAS_PLANT(u.role) ? plantName(u.assignedPlantId) : "ทุก Plant"}</span>
                </div>
                {!readOnly && <div className="flex gap-1">
                  <button type="button" onClick={() => setDialog({ kind: "edit", user: u })} className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label={`แก้ไข ${u.email}`}>
                    <Pencil className="size-4" />
                  </button>
                  <button type="button" onClick={() => setDialog({ kind: "password", user: u })} className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label={`ตั้งรหัสผ่านใหม่ ${u.email}`}>
                    <KeyRound className="size-4" />
                  </button>
                  {!isSelf && (
                    <button type="button" onClick={() => setDialog({ kind: "delete", user: u })} className="grid size-9 place-items-center rounded-lg text-rose-600 hover:bg-rose-50" aria-label={`ลบ ${u.email}`}>
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>}
              </li>
            );
          })}
        </ul>
      </section>

      <Modal open={dialog?.kind === "create"} onClose={close} title="เพิ่มผู้ใช้" description="บัญชีพร้อมใช้ทันที ไม่ต้องยืนยันอีเมล" size="lg">
        {dialog?.kind === "create" && (
          <CreateUserForm
            plants={plants}
            onCancel={close}
            onCreated={(email, password) => {
              setDialog({ kind: "credentials", email, password, title: "สร้างบัญชีเรียบร้อย" });
              router.refresh();
            }}
          />
        )}
      </Modal>

      <Modal open={dialog?.kind === "edit"} onClose={close} title="แก้ไขผู้ใช้" size="lg">
        {dialog?.kind === "edit" && (
          <EditUserForm
            user={dialog.user}
            plants={plants}
            isSelf={dialog.user.id === currentUserId}
            onCancel={close}
            onDone={() => {
              close();
              router.refresh();
            }}
          />
        )}
      </Modal>

      <Modal open={dialog?.kind === "password"} onClose={close} title="ตั้งรหัสผ่านใหม่">
        {dialog?.kind === "password" && (
          <ResetPasswordForm
            user={dialog.user}
            onCancel={close}
            onDone={(password) => setDialog({ kind: "credentials", email: dialog.user.email, password, title: "ตั้งรหัสผ่านใหม่เรียบร้อย" })}
          />
        )}
      </Modal>

      <Modal open={dialog?.kind === "credentials"} onClose={close} title={dialog?.kind === "credentials" ? dialog.title : ""}>
        {dialog?.kind === "credentials" && <Credentials email={dialog.email} password={dialog.password} onClose={close} />}
      </Modal>

      <ConfirmDialog
        open={dialog?.kind === "delete"}
        onClose={close}
        title="ลบผู้ใช้"
        message={
          dialog?.kind === "delete" && (
            <>
              ต้องการลบบัญชี <strong>{dialog.user.email}</strong> ใช่หรือไม่? ผู้ใช้นี้จะเข้าระบบไม่ได้อีก ข้อมูลที่เคยบันทึกไว้ยังอยู่ครบ
            </>
          )
        }
        onConfirm={() => deleteUser(dialog?.kind === "delete" ? dialog.user.id : "")}
        onDone={() => router.refresh()}
      />
    </div>
  );
}

/** Step 43: สรุปสิทธิ์แต่ละบทบาท */
function RoleGuide() {
  return (
    <details className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm shadow-sm">
      <summary className="cursor-pointer font-medium text-slate-800">สิทธิ์ของแต่ละบทบาท</summary>
      <ul className="mt-3 space-y-2">
        {ROLE_ORDER.map((r) => (
          <li key={r} className="flex flex-wrap items-start gap-2">
            <RoleBadge role={r} />
            <span className="text-slate-600">{ROLE_HINTS[r]}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
