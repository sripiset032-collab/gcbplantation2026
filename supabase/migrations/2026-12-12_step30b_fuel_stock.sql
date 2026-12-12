-- =============================================================================
-- GCB Plantation ขั้นที่ 30b: น้ำมันในแกลลอน / สต็อก
--   ซื้อน้ำมันเก็บเข้าแกลลอน = แบ่งยอดให้ "เครื่อง" ประเภท แกลลอน/สต็อก (ยังไม่นับว่าใช้)
--   เบิกจากแกลลอนไปเติมรถ = ตาราง fuel_draws (ลิตร + ต้นทุนเฉลี่ย → นับเป็นน้ำมันของรถคันนั้น)
-- ต้องรันหลัง step 30 (ไฟล์ step30-30b-fuel.sql รวมทั้งสองขั้นไว้แล้ว) · รันซ้ำได้
-- =============================================================================

-- 1) ประเภท แกลลอน/สต็อก
alter table public.fuel_machines drop constraint if exists fuel_machines_vehicle_type_check;
alter table public.fuel_machines add constraint fuel_machines_vehicle_type_check
  check (vehicle_type is null or vehicle_type in ('รถตัด', 'แทรคเตอร์', 'รถบรรทุก/ขนส่ง', 'ปั๊มน้ำ', 'เครื่องตัดหญ้า', 'อื่นๆ', 'แกลลอน/สต็อก'));

-- "อื่นๆ" ในค่าน้ำมัน = เก็บไว้ในแกลลอน (tid 2026-12-12)
update public.fuel_machines set vehicle_type = 'แกลลอน/สต็อก'
where (vehicle_type is null or vehicle_type = 'อื่นๆ')
  and (name ~* '(แกลลอน|สต็อก|สต๊อก|gallon)' or btrim(name) = 'อื่นๆ');

insert into public.fuel_machines (name, sort_order, vehicle_type)
select 'แกลลอน (สต็อก)', coalesce((select max(sort_order) from public.fuel_machines), 0) + 1, 'แกลลอน/สต็อก'
where not exists (select 1 from public.fuel_machines where vehicle_type = 'แกลลอน/สต็อก');

-- 2) รายการเบิกน้ำมันจากแกลลอน
create table if not exists public.fuel_draws (
  id           uuid primary key default gen_random_uuid(),
  draw_date    date not null,
  plant_id     uuid not null references public.plants (id) on delete restrict,
  sub_plot_id  uuid references public.sub_plots (id) on delete set null,
  machine      text not null check (char_length(btrim(machine)) between 1 and 60),
  purpose      text,
  liters       numeric(10, 2) not null check (liters > 0),
  baht         numeric(12, 2) not null check (baht >= 0),
  note         text check (note is null or char_length(note) <= 200),
  created_by   uuid not null default auth.uid() references auth.users (id) on delete restrict,
  created_at   timestamptz not null default now()
);
create index if not exists fuel_draws_date_idx on public.fuel_draws (plant_id, draw_date desc);

alter table public.fuel_draws enable row level security;
revoke all on public.fuel_draws from anon;
grant select, insert, update, delete on public.fuel_draws to authenticated;

drop policy if exists "fuel_draws: read" on public.fuel_draws;
create policy "fuel_draws: read" on public.fuel_draws for select to authenticated using (true);
drop policy if exists "fuel_draws: insert" on public.fuel_draws;
create policy "fuel_draws: insert" on public.fuel_draws for insert to authenticated
  with check (public.can_write_plant(plant_id) and created_by = (select auth.uid()));
drop policy if exists "fuel_draws: update" on public.fuel_draws;
create policy "fuel_draws: update" on public.fuel_draws for update to authenticated
  using (public.is_admin_or_owner() or created_by = (select auth.uid()))
  with check (public.can_write_plant(plant_id));
drop policy if exists "fuel_draws: delete" on public.fuel_draws;
create policy "fuel_draws: delete" on public.fuel_draws for delete to authenticated
  using (public.is_admin_or_owner() or created_by = (select auth.uid()));

notify pgrst, 'reload schema';

-- ตรวจผล
select name as "เครื่องจักร", vehicle_type as "ประเภท" from public.fuel_machines order by sort_order, name;
