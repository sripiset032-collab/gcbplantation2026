-- =============================================================================
-- GCB Plantation ขั้นที่ 30c: งานที่ใช้น้ำมัน (แก้/เพิ่มเองได้ในหน้าตั้งค่า)
--   for_cut = นับเป็นน้ำมันงานตัด แล้วหารด้วยตันที่ตัดในวันนั้น
--   (tid 2026-12-12: แทรคเตอร์นับเฉพาะ ทอยในแปลง และ ขนส่งไปหาลูกค้า)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม
-- =============================================================================

create table if not exists public.fuel_purposes (
  name        text primary key check (char_length(btrim(name)) between 1 and 40 and name <> 'ไม่ระบุ'),
  for_cut     boolean not null default false,
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

insert into public.fuel_purposes (name, for_cut, sort_order) values
  ('ตัดหญ้า', true, 1),
  ('ทอยหญ้าขึ้นรถ', true, 2),
  ('ขนส่งไปหาลูกค้า', true, 3),
  ('ให้น้ำ', false, 4),
  ('ไถ/เตรียมดิน', false, 5),
  ('ไถผาน', false, 6),
  ('ปั้นคันดิน', false, 7),
  ('ขนอุปกรณ์', false, 8),
  ('ปลูก/ใส่ปุ๋ย/พ่นยา', false, 9),
  ('อื่นๆ', false, 10)
on conflict (name) do nothing;

alter table public.fuel_purposes enable row level security;
revoke all on public.fuel_purposes from anon;
grant select, insert, update, delete on public.fuel_purposes to authenticated;
drop policy if exists "fuel_purposes: read" on public.fuel_purposes;
create policy "fuel_purposes: read" on public.fuel_purposes for select to authenticated using (true);
drop policy if exists "fuel_purposes: owner/admin insert" on public.fuel_purposes;
create policy "fuel_purposes: owner/admin insert" on public.fuel_purposes for insert to authenticated with check (public.is_admin_or_owner());
drop policy if exists "fuel_purposes: owner/admin update" on public.fuel_purposes;
create policy "fuel_purposes: owner/admin update" on public.fuel_purposes for update to authenticated using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());
drop policy if exists "fuel_purposes: owner/admin delete" on public.fuel_purposes;
create policy "fuel_purposes: owner/admin delete" on public.fuel_purposes for delete to authenticated using (public.is_admin_or_owner());

notify pgrst, 'reload schema';

-- ตรวจผล
select sort_order as "ลำดับ", name as "งาน", for_cut as "หารตัน", active as "ใช้งาน" from public.fuel_purposes order by sort_order, name;
