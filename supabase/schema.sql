-- =============================================================================
-- GCB Plantation — Supabase schema, RLS, storage and reporting views
-- Run this whole file once in Supabase Dashboard → SQL Editor (it is re-runnable).
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 0. Shared helpers
-- -----------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Stage index → Thai stage name (5-stage timeline)
create or replace function public.stage_name_of(p_index integer)
returns text
language sql
immutable
as $$
  select case p_index
    when 0 then 'เตรียมดิน'
    when 1 then 'เพาะปลูก'
    when 2 then 'บำรุงรักษา'
    when 3 then 'เก็บเกี่ยว'
    when 4 then 'ขนส่งส่งมอบ'
  end;
$$;

-- -----------------------------------------------------------------------------
-- 1. Core tables
-- -----------------------------------------------------------------------------

create table if not exists public.plants (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  name          text not null,
  location      text,
  manager_name  text,
  dn_label      text,            -- name shown to customers on the delivery note, e.g. 'Plant 1'
  source        text,            -- source/origin shown on the delivery note, e.g. 'ห้วยแร่'
  created_at    timestamptz not null default now()
);

create table if not exists public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  full_name          text not null default '',
  role               text not null default 'staff'
                     check (role in ('owner', 'staff', 'admin')),
  assigned_plant_id  uuid references public.plants (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.sub_plots (
  id                   uuid primary key default gen_random_uuid(),
  plant_id             uuid not null references public.plants (id) on delete cascade,
  name                 text not null,
  crop_type            text not null default 'หญ้าเนเปียร์',
  area_rai             numeric(12, 2) not null default 0 check (area_rai >= 0),
  budget               numeric(14, 2) not null default 0 check (budget >= 0),
  target_tons          numeric(12, 3) not null default 0 check (target_tons >= 0),
  target_revenue       numeric(14, 2) not null default 0 check (target_revenue >= 0),
  planting_date        date,
  harvest_status_note  text,
  created_at           timestamptz not null default now(),
  constraint sub_plots_plant_name_key unique (plant_id, name),
  -- lets child tables guarantee sub_plot belongs to the same plant
  constraint sub_plots_id_plant_key unique (id, plant_id)
);

create table if not exists public.activities (
  id              uuid primary key default gen_random_uuid(),
  plant_id        uuid not null references public.plants (id) on delete cascade,
  sub_plot_id     uuid not null,
  stage_index     smallint not null check (stage_index between 0 and 4),
  stage_name      text not null,
  task_name       text not null,
  plan_date       date,
  actual_date     date,
  plan_percent    numeric(5, 2) not null default 0 check (plan_percent between 0 and 100),
  actual_percent  numeric(5, 2) not null default 0 check (actual_percent between 0 and 100),
  status          text not null default 'กำลังดำเนินการ'
                  check (status in ('เสร็จสิ้น', 'กำลังดำเนินการ', 'ล่าช้า')),
  photo_url       text,
  created_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint activities_sub_plot_fkey foreign key (sub_plot_id, plant_id)
    references public.sub_plots (id, plant_id) on delete cascade
);

create table if not exists public.expenses (
  id            uuid primary key default gen_random_uuid(),
  expense_date  date not null default current_date,
  plant_id      uuid not null references public.plants (id) on delete restrict,
  sub_plot_id   uuid, -- NULL = ส่วนกลาง Plant (Plant common overhead)
  stage_name    text check (stage_name is null or stage_name in
                  ('เตรียมดิน', 'เพาะปลูก', 'บำรุงรักษา', 'เก็บเกี่ยว', 'ขนส่งส่งมอบ')),
  category      text not null check (category in
                  ('ค่าน้ำมัน', 'ค่าแรงงาน', 'ค่าซ่อมเครื่องจักร', 'ค่าเช่าอุปกรณ์', 'ค่าขนส่ง', 'ค่าปุ๋ยและพันธุ์')),
  description   text not null default '',
  amount        numeric(14, 2) not null check (amount > 0),
  receipt_url   text,
  verified      boolean not null default false,
  verified_by   uuid references auth.users (id) on delete set null,
  verified_at   timestamptz,
  locked        boolean not null default false,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint expenses_sub_plot_fkey foreign key (sub_plot_id, plant_id)
    references public.sub_plots (id, plant_id) on delete restrict
);

create table if not exists public.deliveries (
  id                      uuid primary key default gen_random_uuid(),
  dn_number               text not null unique,
  delivery_date           date not null default current_date,
  plant_id                uuid not null references public.plants (id) on delete restrict,
  sub_plot_id             uuid not null,
  customer_name           text not null,
  product                 text not null default 'หญ้าสดสับ'
                          check (product in ('หญ้าสดสับ', 'หญ้าแห้ง', 'หญ้าหมัก')),
  truck_plate             text not null default '',
  net_weight_tons         numeric(12, 3) not null check (net_weight_tons > 0),
  price_per_ton           numeric(12, 2) not null default 0 check (price_per_ton >= 0),
  total_amount            numeric(16, 2) generated always as (round(net_weight_tons * price_per_ton, 2)) stored,
  weighbridge_ticket_url  text,
  po_number               text,
  po_document_url         text,
  po_status               text not null default 'รอหลักฐาน PO'
                          check (po_status in ('รอหลักฐาน PO', 'แนบ PO เรียบร้อย', 'วางบิลแล้ว')),
  admin_notified_at       timestamptz,
  created_by              uuid default auth.uid() references auth.users (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint deliveries_sub_plot_fkey foreign key (sub_plot_id, plant_id)
    references public.sub_plots (id, plant_id) on delete restrict
);

create table if not exists public.app_settings (
  id          smallint primary key default 1 check (id = 1),
  admin_email text,
  cc_email    text,
  updated_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now()
);

insert into public.app_settings (id) values (1) on conflict (id) do nothing;

-- Monthly running counter for DN numbers (DN-YYYYMM-XXX)
create table if not exists public.dn_counters (
  period      text primary key, -- 'YYYYMM'
  last_value  integer not null default 0
);

-- Indexes
create index if not exists sub_plots_plant_idx       on public.sub_plots (plant_id);
create index if not exists activities_sub_plot_idx   on public.activities (sub_plot_id, stage_index);
create index if not exists activities_plant_idx      on public.activities (plant_id);
create index if not exists expenses_plant_idx        on public.expenses (plant_id, expense_date desc);
create index if not exists expenses_sub_plot_idx     on public.expenses (sub_plot_id);
create index if not exists deliveries_plant_idx      on public.deliveries (plant_id, delivery_date desc);
create index if not exists deliveries_sub_plot_idx   on public.deliveries (sub_plot_id);
create index if not exists deliveries_po_status_idx  on public.deliveries (po_status);

-- -----------------------------------------------------------------------------
-- 2. Role helpers (SECURITY DEFINER so RLS policies can read profiles safely)
-- -----------------------------------------------------------------------------

create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.role = 'owner' from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.is_admin_or_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.role in ('owner', 'admin') from public.profiles p where p.id = auth.uid()), false);
$$;

-- Owner/Admin may write to any plant; Staff only to their assigned plant
-- (or any plant when assigned_plant_id is NULL).
create or replace function public.can_write_plant(p_plant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when p.role in ('owner', 'admin') then true
      when p.role = 'staff' then p.assigned_plant_id is null or p.assigned_plant_id = p_plant_id
      else false
    end
    from public.profiles p
    where p.id = auth.uid()
  ), false);
$$;

grant execute on function public.app_role(), public.is_owner(), public.is_admin_or_owner(),
  public.can_write_plant(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Triggers
-- -----------------------------------------------------------------------------

-- 3.1 Auto-create a profile for every new auth user (default role: staff)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    'staff'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3.2 Only an owner can change role / assigned plant (SQL editor & service role bypass)
create or replace function public.guard_profile_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_owner() then
    if new.role is distinct from old.role
       or new.assigned_plant_id is distinct from old.assigned_plant_id then
      raise exception 'เฉพาะผู้บริหาร (owner) เท่านั้นที่เปลี่ยนสิทธิ์หรือ Plant ที่รับผิดชอบได้';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.guard_profile_changes();

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 3.3 Activities: stage_name always follows stage_index
create or replace function public.activities_fill_stage()
returns trigger
language plpgsql
as $$
begin
  new.stage_name := public.stage_name_of(new.stage_index);
  return new;
end;
$$;

drop trigger if exists activities_stage on public.activities;
create trigger activities_stage
  before insert or update of stage_index, stage_name on public.activities
  for each row execute function public.activities_fill_stage();

-- 3.4 Expenses: verification / lock rules
create or replace function public.expenses_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_privileged boolean := auth.uid() is null or public.is_admin_or_owner();
begin
  if tg_op = 'INSERT' then
    if not v_privileged then
      new.verified := false;
      new.locked := false;
      new.verified_by := null;
      new.verified_at := null;
    end if;
  else
    if not v_privileged then
      if new.verified is distinct from old.verified
         or new.locked is distinct from old.locked
         or new.created_by is distinct from old.created_by then
        raise exception 'ไม่มีสิทธิ์เปลี่ยนสถานะยืนยันบิลหรือการล็อกรายการ';
      end if;
    end if;
  end if;

  if new.verified and (tg_op = 'INSERT' or not old.verified) then
    new.verified_by := coalesce(new.verified_by, auth.uid());
    new.verified_at := coalesce(new.verified_at, now());
    new.locked := true; -- verified receipts are frozen for staff
  elsif not new.verified then
    new.verified_by := null;
    new.verified_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists expenses_guard on public.expenses;
create trigger expenses_guard
  before insert or update on public.expenses
  for each row execute function public.expenses_guard();

drop trigger if exists expenses_updated_at on public.expenses;
create trigger expenses_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- 3.5 Deliveries: DN number generation (DN-YYYYMM-XXX, per delivery month)
create or replace function public.next_dn_number(p_date date)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period text := to_char(coalesce(p_date, current_date), 'YYYYMM');
  v_seq integer;
begin
  insert into public.dn_counters as c (period, last_value)
  values (v_period, 1)
  on conflict (period) do update set last_value = c.last_value + 1
  returning c.last_value into v_seq;

  return 'DN-' || v_period || '-' || lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');
end;
$$;

create or replace function public.deliveries_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.dn_number := public.next_dn_number(new.delivery_date);
    if auth.uid() is not null and not public.is_admin_or_owner() then
      new.po_status := 'รอหลักฐาน PO';
      new.admin_notified_at := null;
    end if;
  else
    new.dn_number := old.dn_number; -- DN number is immutable
  end if;

  new.po_number := nullif(btrim(new.po_number), '');
  new.po_document_url := nullif(btrim(new.po_document_url), '');

  if new.po_status = 'รอหลักฐาน PO'
     and new.po_number is not null and new.po_document_url is not null then
    new.po_status := 'แนบ PO เรียบร้อย';
  elsif new.po_status = 'แนบ PO เรียบร้อย'
     and (new.po_number is null or new.po_document_url is null) then
    new.po_status := 'รอหลักฐาน PO';
  end if;

  return new;
end;
$$;

drop trigger if exists deliveries_before_write on public.deliveries;
create trigger deliveries_before_write
  before insert or update on public.deliveries
  for each row execute function public.deliveries_before_write();

drop trigger if exists deliveries_updated_at on public.deliveries;
create trigger deliveries_updated_at
  before update on public.deliveries
  for each row execute function public.set_updated_at();

-- 3.6 app_settings audit
create or replace function public.app_settings_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

drop trigger if exists app_settings_touch on public.app_settings;
create trigger app_settings_touch
  before update on public.app_settings
  for each row execute function public.app_settings_touch();

-- -----------------------------------------------------------------------------
-- 4. Row-Level Security
-- -----------------------------------------------------------------------------

alter table public.plants       enable row level security;
alter table public.profiles     enable row level security;
alter table public.sub_plots    enable row level security;
alter table public.activities   enable row level security;
alter table public.expenses     enable row level security;
alter table public.deliveries   enable row level security;
alter table public.app_settings enable row level security;
alter table public.dn_counters  enable row level security; -- no policies: only via next_dn_number()

-- profiles
drop policy if exists "profiles: read (authenticated)" on public.profiles;
create policy "profiles: read (authenticated)" on public.profiles
  for select to authenticated using (true);

drop policy if exists "profiles: update self or owner" on public.profiles;
create policy "profiles: update self or owner" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or public.is_owner())
  with check (id = (select auth.uid()) or public.is_owner());

drop policy if exists "profiles: owner delete" on public.profiles;
create policy "profiles: owner delete" on public.profiles
  for delete to authenticated using (public.is_owner());

-- plants
drop policy if exists "plants: read" on public.plants;
create policy "plants: read" on public.plants
  for select to authenticated using (true);

drop policy if exists "plants: owner write" on public.plants;
create policy "plants: owner write" on public.plants
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- sub_plots
drop policy if exists "sub_plots: read" on public.sub_plots;
create policy "sub_plots: read" on public.sub_plots
  for select to authenticated using (true);

drop policy if exists "sub_plots: owner/admin insert" on public.sub_plots;
create policy "sub_plots: owner/admin insert" on public.sub_plots
  for insert to authenticated with check (public.is_admin_or_owner());

drop policy if exists "sub_plots: owner/admin update" on public.sub_plots;
create policy "sub_plots: owner/admin update" on public.sub_plots
  for update to authenticated
  using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());

drop policy if exists "sub_plots: owner delete" on public.sub_plots;
create policy "sub_plots: owner delete" on public.sub_plots
  for delete to authenticated using (public.is_owner());

-- activities
drop policy if exists "activities: read" on public.activities;
create policy "activities: read" on public.activities
  for select to authenticated using (true);

drop policy if exists "activities: insert" on public.activities;
create policy "activities: insert" on public.activities
  for insert to authenticated
  with check (public.can_write_plant(plant_id) and created_by = (select auth.uid()));

drop policy if exists "activities: update" on public.activities;
create policy "activities: update" on public.activities
  for update to authenticated
  using (public.is_admin_or_owner()
         or (created_by = (select auth.uid()) and public.can_write_plant(plant_id)))
  with check (public.can_write_plant(plant_id));

drop policy if exists "activities: owner delete" on public.activities;
create policy "activities: owner delete" on public.activities
  for delete to authenticated using (public.is_owner());

-- expenses (staff: own rows, unlocked, unverified, < 24 h old)
drop policy if exists "expenses: read" on public.expenses;
create policy "expenses: read" on public.expenses
  for select to authenticated using (true);

drop policy if exists "expenses: insert" on public.expenses;
create policy "expenses: insert" on public.expenses
  for insert to authenticated
  with check (public.can_write_plant(plant_id) and created_by = (select auth.uid()));

drop policy if exists "expenses: update" on public.expenses;
create policy "expenses: update" on public.expenses
  for update to authenticated
  using (
    public.is_admin_or_owner()
    or (
      created_by = (select auth.uid())
      and not locked
      and not verified
      and created_at > now() - interval '24 hours'
    )
  )
  with check (public.can_write_plant(plant_id));

drop policy if exists "expenses: delete" on public.expenses;
create policy "expenses: delete" on public.expenses
  for delete to authenticated
  using (
    public.is_owner()
    or (
      public.app_role() = 'staff'
      and created_by = (select auth.uid())
      and not locked
      and not verified
      and created_at > now() - interval '24 hours'
    )
  );

-- deliveries
drop policy if exists "deliveries: read" on public.deliveries;
create policy "deliveries: read" on public.deliveries
  for select to authenticated using (true);

drop policy if exists "deliveries: insert" on public.deliveries;
create policy "deliveries: insert" on public.deliveries
  for insert to authenticated
  with check (public.can_write_plant(plant_id) and created_by = (select auth.uid()));

drop policy if exists "deliveries: owner/admin update" on public.deliveries;
create policy "deliveries: owner/admin update" on public.deliveries
  for update to authenticated
  using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());

drop policy if exists "deliveries: owner delete" on public.deliveries;
create policy "deliveries: owner delete" on public.deliveries
  for delete to authenticated using (public.is_owner());

-- app_settings
drop policy if exists "app_settings: owner/admin read" on public.app_settings;
create policy "app_settings: owner/admin read" on public.app_settings
  for select to authenticated using (public.is_admin_or_owner());

drop policy if exists "app_settings: owner update" on public.app_settings;
create policy "app_settings: owner update" on public.app_settings
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- -----------------------------------------------------------------------------
-- 5. Storage bucket `evidences`
--    Folders: activities/ receipts/ tickets/ po-docs/
--    Public read so links in emails & Excel exports open directly
--    (file names are random UUIDs). Writes require login.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'evidences', 'evidences', true, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "evidences: read" on storage.objects;
create policy "evidences: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'evidences');

drop policy if exists "evidences: upload" on storage.objects;
create policy "evidences: upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'evidences'
    and (storage.foldername(name))[1] in ('activities', 'receipts', 'tickets', 'po-docs')
    and public.app_role() is not null
  );

drop policy if exists "evidences: update own or owner" on storage.objects;
create policy "evidences: update own or owner" on storage.objects
  for update to authenticated
  using (bucket_id = 'evidences' and (owner_id = (select auth.uid())::text or public.is_owner()))
  with check (bucket_id = 'evidences');

drop policy if exists "evidences: delete own or owner" on storage.objects;
create policy "evidences: delete own or owner" on storage.objects
  for delete to authenticated
  using (bucket_id = 'evidences' and (owner_id = (select auth.uid())::text or public.is_owner()));

-- -----------------------------------------------------------------------------
-- 6. Progress & financial aggregation (views run with the caller's RLS)
-- -----------------------------------------------------------------------------

-- Human-readable variance badge, e.g. 'เร็วกว่าแผน +5% • เร็วกว่าแผน 2 วัน'
create or replace function public.progress_variance_label(p_percent numeric, p_days integer)
returns text
language plpgsql
immutable
as $$
declare
  v_num text;
  v_pct text;
  v_day text := '';
begin
  v_num := trim(trailing '.' from trim(trailing '0' from round(abs(coalesce(p_percent, 0)), 1)::text));
  if coalesce(p_percent, 0) > 0 then
    v_pct := 'เร็วกว่าแผน +' || v_num || '%';
  elsif coalesce(p_percent, 0) < 0 then
    v_pct := 'ช้ากว่าแผน -' || v_num || '%';
  else
    v_pct := 'ตรงตามแผน';
  end if;

  if p_days is not null and p_days > 0 then
    v_day := ' • เร็วกว่าแผน ' || p_days || ' วัน';
  elsif p_days is not null and p_days < 0 then
    v_day := ' • ช้ากว่าแผน ' || abs(p_days) || ' วัน';
  end if;

  return v_pct || v_day;
end;
$$;

-- Per-activity variance (positive = ahead of plan)
create or replace view public.v_activity_variance
with (security_invoker = true) as
select
  a.*,
  (a.actual_percent - a.plan_percent)                         as variance_percent,
  case when a.plan_date is not null and a.actual_date is not null
       then a.plan_date - a.actual_date end                   as variance_days,
  public.progress_variance_label(
    a.actual_percent - a.plan_percent,
    case when a.plan_date is not null and a.actual_date is not null
         then a.plan_date - a.actual_date end
  )                                                           as variance_label
from public.activities a;

-- Stage-level progress per sub-plot (sum of task % capped at 100)
create or replace view public.v_stage_progress
with (security_invoker = true) as
select
  sp.id                                                       as sub_plot_id,
  sp.plant_id,
  s.stage_index,
  s.stage_name,
  least(100, coalesce(sum(a.actual_percent), 0))::numeric(5, 2) as actual_percent,
  least(100, coalesce(sum(a.plan_percent), 0))::numeric(5, 2)   as plan_percent,
  count(a.id)::integer                                        as activity_count,
  max(a.plan_date)                                            as last_plan_date,
  max(a.actual_date)                                          as last_actual_date
from public.sub_plots sp
cross join (values
  (0::smallint, 'เตรียมดิน'), (1::smallint, 'เพาะปลูก'), (2::smallint, 'บำรุงรักษา'),
  (3::smallint, 'เก็บเกี่ยว'), (4::smallint, 'ขนส่งส่งมอบ')
) as s (stage_index, stage_name)
left join public.activities a
  on a.sub_plot_id = sp.id and a.stage_index = s.stage_index
group by sp.id, sp.plant_id, s.stage_index, s.stage_name;

-- Full sub-plot summary: progress + cost + deliveries
create or replace view public.v_sub_plot_summary
with (security_invoker = true) as
with prog as (
  select
    sub_plot_id,
    round(avg(actual_percent), 2) as overall_actual_percent,
    round(avg(plan_percent), 2)   as overall_plan_percent
  from public.v_stage_progress
  group by sub_plot_id
),
days as (
  select sub_plot_id, round(avg(plan_date - actual_date))::integer as variance_days
  from public.activities
  where plan_date is not null and actual_date is not null
  group by sub_plot_id
),
cost as (
  select sub_plot_id, sum(amount) as total_cost, count(*)::integer as expense_count
  from public.expenses
  where sub_plot_id is not null
  group by sub_plot_id
),
deliv as (
  select
    sub_plot_id,
    sum(net_weight_tons) as delivered_tons,
    sum(total_amount)    as actual_revenue,
    count(*)::integer    as delivery_count
  from public.deliveries
  group by sub_plot_id
)
select
  sp.id                                        as sub_plot_id,
  sp.plant_id,
  p.code                                       as plant_code,
  p.name                                       as plant_name,
  sp.name,
  sp.crop_type,
  sp.area_rai,
  sp.budget,
  sp.target_tons,
  sp.target_revenue,
  sp.planting_date,
  sp.harvest_status_note,
  coalesce(prog.overall_actual_percent, 0)     as overall_actual_percent,
  coalesce(prog.overall_plan_percent, 0)       as overall_plan_percent,
  coalesce(prog.overall_actual_percent, 0) - coalesce(prog.overall_plan_percent, 0) as variance_percent,
  days.variance_days,
  public.progress_variance_label(
    coalesce(prog.overall_actual_percent, 0) - coalesce(prog.overall_plan_percent, 0),
    days.variance_days
  )                                            as variance_label,
  coalesce(cost.total_cost, 0)                 as total_cost,
  coalesce(cost.expense_count, 0)              as expense_count,
  coalesce(deliv.delivered_tons, 0)            as delivered_tons,
  coalesce(deliv.actual_revenue, 0)            as actual_revenue,
  coalesce(deliv.delivery_count, 0)            as delivery_count
from public.sub_plots sp
join public.plants p on p.id = sp.plant_id
left join prog  on prog.sub_plot_id = sp.id
left join days  on days.sub_plot_id = sp.id
left join cost  on cost.sub_plot_id = sp.id
left join deliv on deliv.sub_plot_id = sp.id;

-- Plant-level roll-up incl. common overhead (expenses with sub_plot_id IS NULL)
create or replace view public.v_plant_summary
with (security_invoker = true) as
with sp as (
  select
    plant_id,
    count(*)::integer             as sub_plot_count,
    sum(area_rai)                 as total_area_rai,
    sum(budget)                   as total_budget,
    sum(target_tons)              as target_tons,
    sum(target_revenue)           as target_revenue,
    sum(total_cost)               as sub_plot_cost,
    sum(delivered_tons)           as delivered_tons,
    sum(actual_revenue)           as actual_revenue,
    round(avg(overall_actual_percent), 2) as avg_actual_percent,
    round(avg(overall_plan_percent), 2)   as avg_plan_percent
  from public.v_sub_plot_summary
  group by plant_id
),
oh as (
  select plant_id, sum(amount) as overhead_cost
  from public.expenses
  where sub_plot_id is null
  group by plant_id
)
select
  p.id                                         as plant_id,
  p.code,
  p.name,
  p.location,
  p.manager_name,
  coalesce(sp.sub_plot_count, 0)               as sub_plot_count,
  coalesce(sp.total_area_rai, 0)               as total_area_rai,
  coalesce(sp.total_budget, 0)                 as total_budget,
  coalesce(sp.target_tons, 0)                  as target_tons,
  coalesce(sp.target_revenue, 0)               as target_revenue,
  coalesce(sp.sub_plot_cost, 0)                as sub_plot_cost,
  coalesce(oh.overhead_cost, 0)                as overhead_cost,
  coalesce(sp.sub_plot_cost, 0) + coalesce(oh.overhead_cost, 0) as total_cost,
  coalesce(sp.delivered_tons, 0)               as delivered_tons,
  coalesce(sp.actual_revenue, 0)               as actual_revenue,
  coalesce(sp.avg_actual_percent, 0)           as avg_actual_percent,
  coalesce(sp.avg_plan_percent, 0)             as avg_plan_percent
from public.plants p
left join sp on sp.plant_id = p.id
left join oh on oh.plant_id = p.id;

-- Cost by category per plant (sub-plot + overhead)
create or replace view public.v_expense_by_category
with (security_invoker = true) as
select
  e.plant_id,
  e.category,
  sum(e.amount) filter (where e.sub_plot_id is not null) as sub_plot_amount,
  sum(e.amount) filter (where e.sub_plot_id is null)     as overhead_amount,
  sum(e.amount)                                          as total_amount,
  count(*)::integer                                      as expense_count
from public.expenses e
group by e.plant_id, e.category;

revoke all on public.v_activity_variance, public.v_stage_progress, public.v_sub_plot_summary,
  public.v_plant_summary, public.v_expense_by_category from anon;
grant select on public.v_activity_variance, public.v_stage_progress, public.v_sub_plot_summary,
  public.v_plant_summary, public.v_expense_by_category to authenticated;

-- =============================================================================
-- After running: create your first user (Authentication → Users → Add user),
-- then promote them to owner:
--   update public.profiles set role = 'owner'
--   where id = (select id from auth.users where email = 'you@example.com');
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Upgrades for databases created before these columns existed (safe to re-run)
-- -----------------------------------------------------------------------------
-- 1) ชนิดสินค้าในแต่ละการส่งมอบ
alter table public.deliveries
  add column if not exists product text not null default 'หญ้าสดสับ';

alter table public.deliveries drop constraint if exists deliveries_product_check;
alter table public.deliveries
  add constraint deliveries_product_check check (product in ('หญ้าสดสับ', 'หญ้าแห้ง', 'หญ้าหมัก'));

create index if not exists deliveries_product_idx on public.deliveries (product);

-- 2) ชื่อ Plant ที่ลูกค้าเห็นในใบส่งของ (เช่น "Plant 1") และแหล่งที่มา (Source)
alter table public.plants add column if not exists dn_label text;
alter table public.plants add column if not exists source   text;

-- Step 9: document settings, customers, payment proof (same as migrations/2026-12-03_delivery_note_v2.sql)
-- 1) ข้อมูลหัวเอกสารและบัญชีรับเงิน (ทุกคนที่เข้าระบบอ่านได้ ผู้บริหารแก้ได้)
create table if not exists public.document_settings (
  id                 smallint primary key default 1 check (id = 1),
  company_name_th    text not null default '',
  company_name_en    text not null default '',
  bank_name          text not null default '',
  bank_branch        text not null default '',
  bank_account_no    text not null default '',
  bank_account_name  text not null default '',
  payment_terms_days integer not null default 1 check (payment_terms_days between 0 and 365),
  updated_by         uuid references auth.users (id) on delete set null,
  updated_at         timestamptz not null default now()
);

insert into public.document_settings
  (id, company_name_th, company_name_en, bank_name, bank_branch, bank_account_no, bank_account_name, payment_terms_days)
values
  (1, 'บริษัท เอสซีจีซิเมนต์ จำกัด', 'SCG Cement Co., Ltd.', 'ธนาคารไทยพาณิชย์ จำกัด (มหาชน)', 'บางโพ', '027-3-03409-0', 'เอสซีจี ซิเมนต์ จำกัด', 1)
on conflict (id) do nothing;

drop trigger if exists document_settings_touch on public.document_settings;
create trigger document_settings_touch
  before update on public.document_settings
  for each row execute function public.app_settings_touch();

alter table public.document_settings enable row level security;
grant select, update on public.document_settings to authenticated;

drop policy if exists "document_settings: read" on public.document_settings;
create policy "document_settings: read" on public.document_settings
  for select to authenticated using (true);

drop policy if exists "document_settings: owner update" on public.document_settings;
create policy "document_settings: owner update" on public.document_settings
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- 2) ข้อมูลเพิ่มในการส่งมอบ: เลขที่ใบชั่ง รูปส่งสินค้า กำหนดชำระ และหลักฐานการชำระเงิน
alter table public.deliveries add column if not exists ticket_no          text;
alter table public.deliveries add column if not exists delivery_photo_url text;
alter table public.deliveries add column if not exists payment_due_date   date;
alter table public.deliveries add column if not exists payment_slip_url   text;
alter table public.deliveries add column if not exists payment_paid_at    timestamptz;
alter table public.deliveries add column if not exists payment_amount     numeric(16, 2) check (payment_amount is null or payment_amount >= 0);
alter table public.deliveries add column if not exists payment_ref        text;
alter table public.deliveries add column if not exists payment_memo       text;

-- 3) ทะเบียนลูกค้า: รหัส C001, C002, ... (ระบบออกให้อัตโนมัติ แก้ได้)
create table if not exists public.customers (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  name                text not null,
  phone               text,
  address             text,
  tax_id              text,
  payment_terms_days  integer check (payment_terms_days is null or payment_terms_days between 0 and 365),
  notes               text,
  created_by          uuid default auth.uid() references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index if not exists customers_name_key on public.customers (lower(btrim(name)));

create or replace function public.customers_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next integer;
begin
  new.name := btrim(new.name);
  new.code := upper(nullif(btrim(new.code), ''));
  if new.code is null then
    perform pg_advisory_xact_lock(hashtext('customers_code'));
    select coalesce(max(substring(code from '^C(\d+)$')::integer), 0) + 1 into v_next from public.customers;
    new.code := 'C' || lpad(v_next::text, 3, '0');
  end if;
  if new.code !~ '^[A-Z0-9-]{1,12}$' then
    raise exception 'รหัสลูกค้าใช้ได้เฉพาะ A-Z 0-9 และ - (ไม่เกิน 12 ตัว)';
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end;
$$;

drop trigger if exists customers_before_write on public.customers;
create trigger customers_before_write
  before insert or update on public.customers
  for each row execute function public.customers_before_write();

alter table public.customers enable row level security;
grant select, insert, update, delete on public.customers to authenticated;

drop policy if exists "customers: read" on public.customers;
create policy "customers: read" on public.customers for select to authenticated using (true);
drop policy if exists "customers: insert" on public.customers;
create policy "customers: insert" on public.customers for insert to authenticated with check (true);
drop policy if exists "customers: owner/admin update" on public.customers;
create policy "customers: owner/admin update" on public.customers for update to authenticated
  using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());
drop policy if exists "customers: owner delete" on public.customers;
create policy "customers: owner delete" on public.customers for delete to authenticated using (public.is_owner());

alter table public.deliveries add column if not exists customer_id uuid references public.customers (id) on delete restrict;
create index if not exists deliveries_customer_idx on public.deliveries (customer_id);

-- ย้ายชื่อลูกค้าเดิมเข้าทะเบียน เรียงตามวันที่ส่งครั้งแรก (C001 = ลูกค้ารายแรก)
do $$
declare r record;
begin
  for r in
    select btrim(customer_name) as name, min(delivery_date) as first_date, min(created_at) as first_created
    from public.deliveries
    where customer_id is null and btrim(customer_name) <> ''
      and not exists (select 1 from public.customers c where lower(c.name) = lower(btrim(customer_name)))
    group by btrim(customer_name)
    order by first_date, first_created
  loop
    insert into public.customers (code, name) values (null, r.name);
  end loop;
end;
$$;

update public.deliveries d set customer_id = c.id
from public.customers c
where d.customer_id is null and lower(c.name) = lower(btrim(d.customer_name));

-- ใบเก่าที่ยังไม่มีกำหนดชำระ: ตั้งเป็นวันถัดจากวันส่ง
update public.deliveries set payment_due_date = delivery_date + 1 where payment_due_date is null;


-- =============================================================================
-- ขั้นที่ 12: หมวดค่าใช้จ่ายเพิ่ม/แก้ไขได้เอง (ดู migrations/2026-12-03_expense_categories.sql)
create table if not exists public.expense_categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(btrim(name)) between 1 and 60),
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 6 หมวดเดิม
insert into public.expense_categories (name, sort_order) values
  ('ค่าน้ำมัน', 1),
  ('ค่าแรงงาน', 2),
  ('ค่าซ่อมเครื่องจักร', 3),
  ('ค่าเช่าอุปกรณ์', 4),
  ('ค่าขนส่ง', 5),
  ('ค่าปุ๋ยและพันธุ์', 6)
on conflict (name) do nothing;

-- หมวดอื่นที่อาจมีอยู่ในรายการเดิม
insert into public.expense_categories (name, sort_order)
select distinct e.category, 100 from public.expenses e
on conflict (name) do nothing;

-- เลิกล็อกหมวดแบบตายตัว แล้วผูกกับตารางหมวดแทน
-- (เปลี่ยนชื่อหมวด → รายการค่าใช้จ่ายเดิมเปลี่ยนตามอัตโนมัติ, ลบหมวดที่มีรายการใช้อยู่ไม่ได้)
alter table public.expenses drop constraint if exists expenses_category_check;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'expenses_category_fkey') then
    alter table public.expenses
      add constraint expenses_category_fkey foreign key (category)
      references public.expense_categories (name) on update cascade on delete restrict;
  end if;
end $$;

-- สิทธิ์: ทุกคนที่ล็อกอินอ่านได้ / ผู้บริหารและฝ่ายบัญชีเพิ่ม แก้ ลบได้
alter table public.expense_categories enable row level security;
revoke all on public.expense_categories from anon;
grant select, insert, update, delete on public.expense_categories to authenticated;

drop policy if exists "expense_categories: read" on public.expense_categories;
create policy "expense_categories: read" on public.expense_categories
  for select to authenticated using (true);
drop policy if exists "expense_categories: owner/admin insert" on public.expense_categories;
create policy "expense_categories: owner/admin insert" on public.expense_categories
  for insert to authenticated with check (public.is_admin_or_owner());
drop policy if exists "expense_categories: owner/admin update" on public.expense_categories;
create policy "expense_categories: owner/admin update" on public.expense_categories
  for update to authenticated using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());
drop policy if exists "expense_categories: owner/admin delete" on public.expense_categories;
create policy "expense_categories: owner/admin delete" on public.expense_categories
  for delete to authenticated using (public.is_admin_or_owner());


-- =============================================================================
-- ขั้นที่ 13: แจ้งเตือน LINE (ดู migrations/2026-12-04_line_notify.sql)
-- กลุ่ม LINE ที่เชื่อมไว้ (มีได้กลุ่มเดียว)
-- อ่าน/เขียนผ่านเซิร์ฟเวอร์ของแอปเท่านั้น (service key) จึงเปิด RLS โดยไม่มี policy
create table if not exists public.line_settings (
  id                    smallint primary key default 1 check (id = 1),
  group_id              text,
  group_name            text,
  linked_at             timestamptz,
  link_code             text,
  link_code_expires_at  timestamptz,
  updated_at            timestamptz not null default now()
);
insert into public.line_settings (id) values (1) on conflict (id) do nothing;

alter table public.line_settings enable row level security;
revoke all on public.line_settings from anon, authenticated;

-- กันส่ง LINE ซ้ำต่อ 1 รายการส่งมอบ
alter table public.deliveries add column if not exists line_notified_at timestamptz;


-- ขั้นที่ 16: ค่าหญ้าอัตโนมัติ — ดู migrations/2026-12-04_grass_cost.sql

-- ขั้นที่ 17: ปฏิทินงานตามอายุพืช — ดู migrations/2026-12-04_crop_tasks.sql
-- ขั้นที่ 17b: งานวนหลังตัด — ดู migrations/2026-12-04_crop_tasks_cut.sql
