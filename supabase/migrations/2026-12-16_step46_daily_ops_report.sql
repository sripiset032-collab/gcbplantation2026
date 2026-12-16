-- =====================================================================
-- Step 46: อีเมลรายงานการดำเนินงานประจำวัน (ส่งอัตโนมัติ 19:00 น.)
-- รันใน Supabase → SQL Editor ทั้งไฟล์ (รันซ้ำได้)
-- =====================================================================

-- 1) ตั้งค่า (แถวเดียว id = 1) — แก้ได้เฉพาะ Project manager ผ่านแอป (service key)
create table if not exists public.daily_report_settings (
  id                smallint primary key default 1 check (id = 1),
  enabled           boolean not null default true,
  skip_empty        boolean not null default true,      -- วันที่ไม่มีงาน/ขาย/ค่าใช้จ่ายเลย ไม่ต้องส่ง
  include_roles     text[]  not null default array['owner', 'executive', 'staff', 'admin'],
  exclude_user_ids  uuid[]  not null default '{}',      -- คนที่ไม่ต้องการรับ
  extra_emails      text    not null default '',        -- อีเมลภายนอก คั่นด้วย ,
  extra_with_money  boolean not null default false,     -- อีเมลภายนอกเห็นตัวเลขเงินไหม
  updated_by        uuid references auth.users (id) on delete set null,
  updated_at        timestamptz not null default now()
);
insert into public.daily_report_settings (id) values (1) on conflict (id) do nothing;

-- 2) บันทึกการส่งแต่ละวัน (กันส่งซ้ำ + ดูย้อนหลัง)
create table if not exists public.daily_report_sends (
  report_date  date primary key,
  sent_at      timestamptz,
  sent         integer not null default 0,
  failed       jsonb   not null default '[]'::jsonb,
  recipients   jsonb   not null default '[]'::jsonb,     -- [{email, money}]
  map_urls     jsonb   not null default '{}'::jsonb,     -- {plant_id: url}
  note         text    not null default '',
  sent_by      uuid references auth.users (id) on delete set null,
  updated_at   timestamptz not null default now()
);

alter table public.daily_report_settings enable row level security;
alter table public.daily_report_sends enable row level security;

drop policy if exists daily_report_settings_read on public.daily_report_settings;
create policy daily_report_settings_read on public.daily_report_settings
  for select to authenticated using (public.is_owner() or public.app_role() = 'executive');

drop policy if exists daily_report_sends_read on public.daily_report_sends;
create policy daily_report_sends_read on public.daily_report_sends
  for select to authenticated using (public.is_owner() or public.app_role() = 'executive');
-- ไม่มี policy เขียน: แอปเขียนด้วย service key หลังเช็กว่าเป็น Project manager

select 'step46 OK' as status, (select count(*) from public.daily_report_settings) as settings_rows;
