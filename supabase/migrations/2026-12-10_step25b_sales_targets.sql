-- Step 25b: แผนเป้ายอดขายรายเดือน แยกตามแหล่ง (Plant) และประเภทสินค้า
-- รันได้ซ้ำโดยไม่เสียหาย

create table if not exists public.sales_targets (
  id             uuid primary key default gen_random_uuid(),
  month          date not null check (extract(day from month) = 1),   -- วันที่ 1 ของเดือน
  plant_id       uuid not null references public.plants (id) on delete cascade,
  product        text not null check (product in ('หญ้าสดสับ', 'หญ้าแห้ง', 'หญ้าหมัก')),
  target_tons    numeric(12, 3) not null default 0 check (target_tons >= 0),
  price_per_ton  numeric(12, 2) not null default 0 check (price_per_ton >= 0),
  target_amount  numeric(14, 2) not null default 0 check (target_amount >= 0),
  note           text,
  updated_at     timestamptz not null default now(),
  updated_by     uuid default auth.uid() references auth.users (id) on delete set null,
  unique (month, plant_id, product)
);

create index if not exists sales_targets_month_idx on public.sales_targets (month);

alter table public.sales_targets enable row level security;
revoke all on public.sales_targets from anon;
grant select, insert, update, delete on public.sales_targets to authenticated;

drop policy if exists "sales_targets: read" on public.sales_targets;
create policy "sales_targets: read" on public.sales_targets for select to authenticated using (true);

drop policy if exists "sales_targets: owner/admin write" on public.sales_targets;
create policy "sales_targets: owner/admin write" on public.sales_targets for all to authenticated
  using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());

-- ดัชนีช่วยให้ดึงยอดขายตามช่วงวันที่เร็วขึ้น
create index if not exists deliveries_date_idx on public.deliveries (delivery_date);

-- ใครแก้แผนเป้าได้: เฉพาะบัญชีที่อยู่ในตารางนี้ (ตั้งต้น = บัญชีของคุณศุมิตรา ศรีพิเศษ)
create table if not exists public.sales_target_editors (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.sales_target_editors enable row level security;
revoke all on public.sales_target_editors from anon;
grant select on public.sales_target_editors to authenticated;
drop policy if exists "sales_target_editors: read own" on public.sales_target_editors;
create policy "sales_target_editors: read own" on public.sales_target_editors for select to authenticated
  using (user_id = auth.uid());

insert into public.sales_target_editors (user_id)
select id from auth.users where lower(email) = 'sripiset032@gmail.com'
on conflict (user_id) do nothing;

create or replace function public.can_edit_sales_targets()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.sales_target_editors e where e.user_id = auth.uid());
$$;

-- เขียน/แก้/ลบเป้า: เฉพาะผู้มีสิทธิ์แก้แผน (แทนสิทธิ์ owner/admin เดิม)
drop policy if exists "sales_targets: owner/admin write" on public.sales_targets;
drop policy if exists "sales_targets: editor write" on public.sales_targets;
create policy "sales_targets: editor write" on public.sales_targets for all to authenticated
  using (public.can_edit_sales_targets()) with check (public.can_edit_sales_targets());
