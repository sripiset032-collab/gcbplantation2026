-- =====================================================================
-- GCB Plantation · Step 29b · รายละเอียดกิจกรรม + เป้าหมาย + เชื่อมค่าใช้จ่าย
-- เพิ่มอย่างเดียว: ไม่ลบ ไม่แก้ข้อมูลเดิม ไม่เปลี่ยน RLS ของตารางเดิม · รันซ้ำได้
-- =====================================================================

-- 1) ช่องใหม่ในกิจกรรม (ใช้ค่าเดียวกันทุกแปลงของกิจกรรมเดียวกัน) ------------------
alter table public.activities add column if not exists responsible_name text;
alter table public.activities add column if not exists contractor       text;
alter table public.activities add column if not exists plan_end_date    date;
alter table public.activities add column if not exists actual_end_date  date;
alter table public.activities add column if not exists labor_count      integer;
alter table public.activities add column if not exists labor_hours      numeric(10, 2);
alter table public.activities add column if not exists machine_name     text;
alter table public.activities add column if not exists machine_hours    numeric(10, 2);
alter table public.activities add column if not exists fuel_liters      numeric(10, 2);
alter table public.activities add column if not exists water_m3         numeric(12, 2);
alter table public.activities add column if not exists pump_hours       numeric(10, 2);
alter table public.activities add column if not exists fertilizer_type  text;
alter table public.activities add column if not exists fertilizer_kg    numeric(12, 2);
alter table public.activities add column if not exists result_note      text;
alter table public.activities add column if not exists issue_note       text;
alter table public.activities add column if not exists evidence         jsonb;
alter table public.activities add column if not exists status_hold      text;

alter table public.activities drop constraint if exists activities_details_chk;
alter table public.activities add constraint activities_details_chk check (
  (labor_count is null or labor_count >= 0)
  and (labor_hours is null or labor_hours >= 0)
  and (machine_hours is null or machine_hours >= 0)
  and (fuel_liters is null or fuel_liters >= 0)
  and (water_m3 is null or water_m3 >= 0)
  and (pump_hours is null or pump_hours >= 0)
  and (fertilizer_kg is null or fertilizer_kg >= 0)
  and (status_hold is null or status_hold in ('ระงับชั่วคราว', 'ยกเลิก'))
  and (evidence is null or (jsonb_typeof(evidence) = 'array' and jsonb_array_length(evidence) <= 20))
);

-- บันทึกรายละเอียดหลังบันทึกกิจกรรม (สิทธิ์เหมือนการแก้ไขกิจกรรม) · ห้ามกับเก็บเกี่ยวอัตโนมัติ
create or replace function public.set_activity_details(p_group uuid, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  d jsonb := coalesce(p_details, '{}'::jsonb);
  t text;
  n numeric;
begin
  if v_uid is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_group is null or jsonb_typeof(d) <> 'object' then
    raise exception 'ข้อมูลไม่ถูกต้อง';
  end if;
  if not exists (select 1 from public.activities a where a.group_id = p_group) then
    raise exception 'ไม่พบกิจกรรม';
  end if;
  if exists (select 1 from public.activities a where a.group_id = p_group and a.delivery_id is not null) then
    raise exception 'กิจกรรมนี้สร้างจากใบส่งมอบ กรุณาแก้ที่หน้าส่งมอบ';
  end if;
  if exists (
    select 1 from public.activities a
    where a.group_id = p_group
      and (not public.can_write_plant(a.plant_id)
           or (not public.is_admin_or_owner() and a.created_by is distinct from v_uid))
  ) then
    raise exception 'ไม่มีสิทธิ์แก้ไขกิจกรรมนี้';
  end if;

  update public.activities set
    responsible_name = nullif(btrim(d ->> 'responsible_name'), ''),
    contractor       = nullif(btrim(d ->> 'contractor'), ''),
    plan_end_date    = nullif(d ->> 'plan_end_date', '')::date,
    actual_end_date  = nullif(d ->> 'actual_end_date', '')::date,
    labor_count      = nullif(d ->> 'labor_count', '')::integer,
    labor_hours      = nullif(d ->> 'labor_hours', '')::numeric,
    machine_name     = nullif(btrim(d ->> 'machine_name'), ''),
    machine_hours    = nullif(d ->> 'machine_hours', '')::numeric,
    fuel_liters      = nullif(d ->> 'fuel_liters', '')::numeric,
    water_m3         = nullif(d ->> 'water_m3', '')::numeric,
    pump_hours       = nullif(d ->> 'pump_hours', '')::numeric,
    fertilizer_type  = nullif(btrim(d ->> 'fertilizer_type'), ''),
    fertilizer_kg    = nullif(d ->> 'fertilizer_kg', '')::numeric,
    result_note      = nullif(btrim(d ->> 'result_note'), ''),
    issue_note       = nullif(btrim(d ->> 'issue_note'), ''),
    evidence         = case when jsonb_typeof(d -> 'evidence') = 'array' and jsonb_array_length(d -> 'evidence') > 0 then d -> 'evidence' end,
    status_hold      = nullif(d ->> 'status_hold', '')
  where group_id = p_group;
end;
$$;
revoke all on function public.set_activity_details(uuid, jsonb) from public, anon;
grant execute on function public.set_activity_details(uuid, jsonb) to authenticated;

-- 2) เชื่อมกิจกรรม ↔ ค่าใช้จ่ายเดิม (1 บิล ผูกได้ 1 กิจกรรม → ไม่นับเงินซ้ำ) ----------
create table if not exists public.activity_expense_links (
  expense_id        uuid primary key references public.expenses (id) on delete cascade,
  activity_group_id uuid not null,
  created_by        uuid default auth.uid() references auth.users (id) on delete set null,
  created_at        timestamptz not null default now()
);
create index if not exists activity_expense_links_group_idx on public.activity_expense_links (activity_group_id);
alter table public.activity_expense_links enable row level security;

drop policy if exists "activity_expense_links: read" on public.activity_expense_links;
create policy "activity_expense_links: read" on public.activity_expense_links
  for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id)); -- เห็นเฉพาะบิลที่ตัวเองเห็น (ตาม RLS ของ expenses)
-- เขียนผ่านฟังก์ชันด้านล่างเท่านั้น (ไม่มี policy insert/update/delete)

create or replace function public.set_activity_expense_links(p_group uuid, p_expense_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_plant uuid;
begin
  if v_uid is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  select a.plant_id into v_plant from public.activities a where a.group_id = p_group limit 1;
  if v_plant is null then
    raise exception 'ไม่พบกิจกรรม';
  end if;
  if exists (
    select 1 from public.activities a
    where a.group_id = p_group
      and (not public.can_write_plant(a.plant_id)
           or (not public.is_admin_or_owner() and a.created_by is distinct from v_uid))
  ) then
    raise exception 'ไม่มีสิทธิ์แก้ไขกิจกรรมนี้';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_expense_ids, '{}')) x(id)
    left join public.expenses e on e.id = x.id
    where e.id is null or e.plant_id <> v_plant or e.delivery_id is not null
  ) then
    raise exception 'ค่าใช้จ่ายที่เลือกไม่อยู่ใน Plant นี้ หรือเป็นค่าหญ้าอัตโนมัติ';
  end if;
  if exists (
    select 1 from public.activity_expense_links l
    where l.expense_id = any (coalesce(p_expense_ids, '{}')) and l.activity_group_id <> p_group
  ) then
    raise exception 'บิลนี้ผูกกับกิจกรรมอื่นแล้ว (1 บิลผูกได้ 1 กิจกรรม เพื่อไม่นับซ้ำ)';
  end if;

  delete from public.activity_expense_links where activity_group_id = p_group;
  insert into public.activity_expense_links (expense_id, activity_group_id, created_by)
  select distinct x.id, p_group, v_uid from unnest(coalesce(p_expense_ids, '{}')) x(id);
end;
$$;
revoke all on function public.set_activity_expense_links(uuid, uuid[]) from public, anon;
grant execute on function public.set_activity_expense_links(uuid, uuid[]) to authenticated;

-- 3) ค่าเป้าหมาย/เกณฑ์ต่อ Plant (แทนตัวเลขตายตัวในโปรแกรม) ----------------------
create table if not exists public.operation_targets (
  plant_id               uuid primary key references public.plants (id) on delete cascade,
  target_yield_ton_rai   numeric(10, 2) check (target_yield_ton_rai is null or target_yield_ton_rai > 0),
  cuts_per_year          numeric(5, 2)  check (cuts_per_year is null or cuts_per_year > 0),
  irrigation_every_days  integer        check (irrigation_every_days is null or irrigation_every_days > 0),
  water_m3_per_rai       numeric(10, 2) check (water_m3_per_rai is null or water_m3_per_rai > 0),
  water_tolerance_pct    numeric(5, 2)  check (water_tolerance_pct is null or water_tolerance_pct between 0 and 500),
  target_cost_per_rai    numeric(12, 2) check (target_cost_per_rai is null or target_cost_per_rai > 0),
  target_cost_per_ton    numeric(12, 2) check (target_cost_per_ton is null or target_cost_per_ton > 0),
  updated_by             uuid references auth.users (id) on delete set null,
  updated_at             timestamptz not null default now()
);
alter table public.operation_targets enable row level security;
drop policy if exists "operation_targets: read" on public.operation_targets;
create policy "operation_targets: read" on public.operation_targets for select to authenticated using (true);
drop policy if exists "operation_targets: owner insert" on public.operation_targets;
create policy "operation_targets: owner insert" on public.operation_targets for insert to authenticated with check (public.is_owner());
drop policy if exists "operation_targets: owner update" on public.operation_targets;
create policy "operation_targets: owner update" on public.operation_targets for update to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists "operation_targets: owner delete" on public.operation_targets;
create policy "operation_targets: owner delete" on public.operation_targets for delete to authenticated using (public.is_owner());

notify pgrst, 'reload schema';
