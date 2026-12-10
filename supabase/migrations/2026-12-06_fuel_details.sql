-- =============================================================================
-- GCB Plantation ขั้นที่ 19: รายละเอียดค่าน้ำมัน
--   - ชนิดน้ำมัน (ดีเซล / เบนซิน 95) และราคาต่อลิตร
--   - แบ่งยอดเงินค่าน้ำมันให้เครื่องจักรแต่ละคัน (รวมกันต้องไม่เกินยอดค่าน้ำมัน)
--   - รายชื่อเครื่องจักร แก้/เพิ่มได้ในหน้าตั้งค่า
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม
-- =============================================================================

-- 1) รายชื่อเครื่องจักรที่เติมน้ำมัน
create table if not exists public.fuel_machines (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(btrim(name)) between 1 and 60),
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

insert into public.fuel_machines (name, sort_order) values
  ('แทรคเตอร์พี่จ๋า', 1),
  ('เครื่องตัดหญ้า', 2),
  ('ปั๊มน้ำห้วยแร่', 3),
  ('รถตัด', 4)
on conflict (name) do nothing;

alter table public.fuel_machines enable row level security;
revoke all on public.fuel_machines from anon;
grant select, insert, update, delete on public.fuel_machines to authenticated;

drop policy if exists "fuel_machines: read" on public.fuel_machines;
create policy "fuel_machines: read" on public.fuel_machines
  for select to authenticated using (true);
drop policy if exists "fuel_machines: owner/admin insert" on public.fuel_machines;
create policy "fuel_machines: owner/admin insert" on public.fuel_machines
  for insert to authenticated with check (public.is_admin_or_owner());
drop policy if exists "fuel_machines: owner/admin update" on public.fuel_machines;
create policy "fuel_machines: owner/admin update" on public.fuel_machines
  for update to authenticated using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());
drop policy if exists "fuel_machines: owner/admin delete" on public.fuel_machines;
create policy "fuel_machines: owner/admin delete" on public.fuel_machines
  for delete to authenticated using (public.is_admin_or_owner());

-- 2) ช่องใหม่ในตารางค่าใช้จ่าย
alter table public.expenses add column if not exists fuel_type text;
alter table public.expenses add column if not exists fuel_price_per_liter numeric(10, 2);
-- [{"machine": "รถตัด", "amount": 1500}, ...]
alter table public.expenses add column if not exists fuel_allocation jsonb;

-- ยอดรวมที่แบ่งให้เครื่องจักร (ใช้ตรวจว่าไม่เกินยอดค่าน้ำมัน)
create or replace function public.fuel_allocation_total(p jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(sum((x ->> 'amount')::numeric), 0)
  from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x;
$$;

create or replace function public.fuel_allocation_valid(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or (
    jsonb_typeof(p) = 'array'
    and not exists (
      select 1 from jsonb_array_elements(p) x
      where jsonb_typeof(x) <> 'object'
         or coalesce(btrim(x ->> 'machine'), '') = ''
         or jsonb_typeof(x -> 'amount') <> 'number'
         or (x ->> 'amount')::numeric < 0
    )
  );
$$;

alter table public.expenses drop constraint if exists expenses_fuel_type_check;
alter table public.expenses add constraint expenses_fuel_type_check
  check (fuel_type is null or fuel_type in ('ดีเซล', 'เบนซิน 95'));

alter table public.expenses drop constraint if exists expenses_fuel_price_check;
alter table public.expenses add constraint expenses_fuel_price_check
  check (fuel_price_per_liter is null or fuel_price_per_liter > 0);

alter table public.expenses drop constraint if exists expenses_fuel_allocation_check;
alter table public.expenses add constraint expenses_fuel_allocation_check
  check (
    public.fuel_allocation_valid(fuel_allocation)
    and public.fuel_allocation_total(fuel_allocation) <= amount
  );

-- ตรวจผล
select sort_order as "ลำดับ", name as "เครื่องจักร", active as "ใช้งาน"
from public.fuel_machines order by sort_order, name;
