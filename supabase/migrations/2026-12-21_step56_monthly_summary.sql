-- =====================================================================
-- Step 56: อีเมลสรุปรายได้ – ค่าใช้จ่ายรายเดือน แยก Plant (ส่งอัตโนมัติวันที่ 1 ของทุกเดือน 08:00 น.)
-- รันใน Supabase → SQL Editor ทั้งไฟล์ (รันซ้ำได้)
-- =====================================================================

-- 1) ตั้งค่าผู้รับ (แถวเดียว id = 1) — แก้ได้เฉพาะ Project manager ผ่านแอป (service key)
create table if not exists public.monthly_report_settings (
  id             smallint primary key default 1 check (id = 1),
  enabled        boolean not null default true,
  include_roles  text[]  not null default array['owner', 'accounting'],
  extra_emails   text    not null default '',          -- อีเมลภายนอก (เช่น สำนักงานบัญชี) คั่นด้วย ,
  updated_by     uuid references auth.users (id) on delete set null,
  updated_at     timestamptz not null default now()
);
insert into public.monthly_report_settings (id) values (1) on conflict (id) do nothing;

-- 2) บันทึกการส่งของแต่ละเดือน (กันส่งซ้ำ + ดูย้อนหลัง)
create table if not exists public.monthly_report_sends (
  report_month  date primary key,                       -- วันที่ 1 ของเดือนที่สรุป
  sent_at       timestamptz,
  sent          integer not null default 0,
  failed        jsonb   not null default '[]'::jsonb,
  recipients    jsonb   not null default '[]'::jsonb,
  note          text    not null default '',
  sent_by       uuid references auth.users (id) on delete set null,
  updated_at    timestamptz not null default now()
);

alter table public.monthly_report_settings enable row level security;
alter table public.monthly_report_sends enable row level security;

drop policy if exists monthly_report_settings_read on public.monthly_report_settings;
create policy monthly_report_settings_read on public.monthly_report_settings
  for select to authenticated using (public.is_owner() or public.app_role() in ('executive', 'accounting'));

drop policy if exists monthly_report_sends_read on public.monthly_report_sends;
create policy monthly_report_sends_read on public.monthly_report_sends
  for select to authenticated using (public.is_owner() or public.app_role() in ('executive', 'accounting'));
-- ไม่มี policy เขียน: แอปเขียนด้วย service key หลังเช็กว่าเป็น Project manager

select 'step56 OK' as status, (select count(*) from public.monthly_report_settings) as settings_rows;
