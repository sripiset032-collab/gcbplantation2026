-- ============================================================
-- Step 44: เช็กแปลงทุก 2 สัปดาห์ (เทียบ NDVI กับรอบก่อน + แปลงอายุใกล้กัน + คาดการณ์ตัน)
-- รันใน Supabase → SQL Editor ได้เลย รันซ้ำได้ · ต้องรัน step 22 (NDVI) มาก่อน
-- ============================================================

-- 1) เกณฑ์เตือน (แถวเดียว) — PM แก้ได้ในหน้า "เช็กแปลงรายเดือน"
create table if not exists public.plot_check_settings (
  id               smallint primary key default 1 check (id = 1),
  enabled          boolean not null default true,
  day_of_month     smallint not null default 1 check (day_of_month between 1 and 28),
  checks_per_month smallint not null default 2 check (checks_per_month in (1, 2)), -- 2 = วันที่ 1 และ 16 (tid เลือกทุก 2 สัปดาห์)
  watch_drop       numeric(4, 2) not null default 0.10,   -- NDVI ลดลงจากเดือนก่อน (เฝ้าดู)
  urgent_drop      numeric(4, 2) not null default 0.15,   -- (ด่วน)
  watch_peer       numeric(4, 2) not null default 0.10,   -- ต่ำกว่าแปลงอายุใกล้กัน (เฝ้าดู)
  urgent_peer      numeric(4, 2) not null default 0.15,   -- (ด่วน)
  watch_low_pct    numeric(5, 1) not null default 25,     -- % พื้นที่ต่ำ/โล่ง (เฝ้าดู)
  urgent_low_pct   numeric(5, 1) not null default 35,     -- (ด่วน)
  recent_cut_days  smallint not null default 21,          -- ตัดมาไม่ถึงกี่วัน = "เพิ่งตัด" ไม่เตือน
  peer_window_days smallint not null default 15,          -- อายุหลังตัดต่างกันไม่เกิน ± วัน = กลุ่มเดียวกัน
  cut_cycle_days   smallint not null default 60,          -- รอบตัดปกติ (ใช้คาดการณ์รอบหน้า)
  extra_emails     text,                                  -- ผู้รับเพิ่มเติม นอกจาก PM (คั่นด้วย ,)
  updated_by       uuid references auth.users (id) on delete set null,
  updated_at       timestamptz not null default now()
);
alter table public.plot_check_settings add column if not exists checks_per_month smallint not null default 2;
insert into public.plot_check_settings (id) values (1) on conflict (id) do nothing;

-- 2) ผลเช็กแต่ละรอบ หนึ่งแถวต่อ Plant ต่อรอบ
create table if not exists public.plot_checks (
  id              uuid primary key default gen_random_uuid(),
  check_month     date not null,                 -- วันเริ่มรอบ (เช่น 1 หรือ 16 ของเดือน)
  plant_id        uuid not null references public.plants (id) on delete cascade,
  checked_at      timestamptz not null default now(),
  scene_date      date,                          -- ภาพดาวเทียมเดือนนี้
  prev_scene_date date,                          -- ภาพที่ใช้เทียบ (รอบก่อนหน้า)
  pull_note       text,                          -- ผลการดึงภาพใหม่อัตโนมัติ
  counts          jsonb not null default '{}'::jsonb,
  rows            jsonb not null default '[]'::jsonb,
  forecast        jsonb,
  emailed_at      timestamptz,
  email_note      text,
  constraint plot_checks_month_plant_key unique (check_month, plant_id)
);
create index if not exists plot_checks_month_idx on public.plot_checks (check_month desc);

alter table public.plot_check_settings enable row level security;
alter table public.plot_checks enable row level security;
revoke all on public.plot_check_settings from anon;
revoke all on public.plot_checks from anon;
grant select on public.plot_check_settings, public.plot_checks to authenticated;

-- ทุกคนที่เข้าสู่ระบบอ่านได้ · บันทึกผ่านเซิร์ฟเวอร์ (service key) เท่านั้น หลังตรวจว่าเป็น PM / ระบบอัตโนมัติ
drop policy if exists "plot_check_settings: read" on public.plot_check_settings;
create policy "plot_check_settings: read" on public.plot_check_settings for select to authenticated using (true);
drop policy if exists "plot_checks: read" on public.plot_checks;
create policy "plot_checks: read" on public.plot_checks for select to authenticated using (true);

notify pgrst, 'reload schema';
