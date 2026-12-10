-- =============================================================================
-- GCB Plantation ขั้นที่ 24
--   1) ลูกค้ามีได้หลายที่อยู่ (สาขา 1, 2, ...) และใบส่งสินค้าเก็บสาขา/ที่อยู่ที่เลือก
--   2) ค่าใช้จ่าย 1 บิล แบ่งได้หลายแปลง (ตาม % หรือตามน้ำหนักตันโดยประมาณ)
--   5) การส่งมอบมีช่อง "จำนวนไร่ที่ตัด" (ภายใน ไม่แสดงในใบส่งสินค้า) ใช้คิด Yield ตัน/ไร่
--   8) ลายเซ็นอิเล็กทรอนิกส์ในใบส่งสินค้า (เลือกผู้ลงนาม 2 คน)
-- ต้องรัน SQL ขั้นที่ 9, 16, 20 และ 20b มาก่อน · รันซ้ำได้ ไม่ลบข้อมูลเดิม
-- =============================================================================

-- 1) ที่อยู่ลูกค้าหลายสาขา -----------------------------------------------------
-- branches: [{"no": 1, "name": "สาขา 1", "address": "..."}, ...]
alter table public.customers add column if not exists branches jsonb not null default '[]'::jsonb;

-- ย้ายที่อยู่เดิม (ช่องเดียว) เป็น สาขา 1 ให้อัตโนมัติ
update public.customers
set branches = jsonb_build_array(jsonb_build_object('no', 1, 'name', 'สาขา 1', 'address', btrim(address)))
where coalesce(btrim(address), '') <> '' and branches = '[]'::jsonb;

-- ใบส่งสินค้าเก็บสาขา/ที่อยู่ ณ วันที่ออกเอกสาร (แก้ทะเบียนลูกค้าภายหลังไม่กระทบเอกสารเดิม)
alter table public.deliveries add column if not exists customer_branch text;
alter table public.deliveries add column if not exists customer_address text;

-- 5) จำนวนไร่ที่ตัด (ภายใน) -----------------------------------------------------
alter table public.deliveries add column if not exists cut_rai numeric(12, 2);
alter table public.delivery_plots add column if not exists rai numeric(12, 2);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'deliveries_cut_rai_check') then
    alter table public.deliveries add constraint deliveries_cut_rai_check check (cut_rai is null or cut_rai >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'delivery_plots_rai_check') then
    alter table public.delivery_plots add constraint delivery_plots_rai_check check (rai is null or rai >= 0);
  end if;
end;
$$;

-- set_delivery_plots: รับ rai ของแต่ละแปลงด้วย ({sub_plot_id, tons, rai})
create or replace function public.set_delivery_plots(p_delivery uuid, p_plots jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_total numeric;
  v_main uuid;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  select * into d from public.deliveries where id = p_delivery;
  if not found then
    raise exception 'ไม่พบรายการขาย';
  end if;
  if not public.can_write_plant(d.plant_id)
     or (not public.is_admin_or_owner() and d.created_by is distinct from auth.uid()) then
    raise exception 'ไม่มีสิทธิ์แก้แปลงของรายการขายนี้';
  end if;
  if p_plots is null or jsonb_typeof(p_plots) <> 'array' then
    p_plots := '[]'::jsonb;
  end if;

  delete from public.delivery_plots where delivery_id = d.id;

  if jsonb_array_length(p_plots) > 1 then
    insert into public.delivery_plots (delivery_id, sub_plot_id, plant_id, tons, rai)
    select d.id, (x ->> 'sub_plot_id')::uuid, d.plant_id, round((x ->> 'tons')::numeric, 3),
           round(nullif(x ->> 'rai', '')::numeric, 2)
    from jsonb_array_elements(p_plots) x;

    select sum(tons) into v_total from public.delivery_plots where delivery_id = d.id;
    if abs(v_total - d.net_weight_tons) > 0.001 then
      raise exception 'ตันของแต่ละแปลงรวมกันได้ % ตัน ไม่เท่าน้ำหนักสุทธิ % ตัน', v_total, d.net_weight_tons;
    end if;

    select sub_plot_id into v_main from public.delivery_plots
      where delivery_id = d.id order by tons desc, sub_plot_id limit 1;
    if v_main is distinct from d.sub_plot_id then
      update public.deliveries set sub_plot_id = v_main where id = d.id;
    end if;
  end if;

  perform public.sync_grass_cost(d.id);
end;
$$;
revoke all on function public.set_delivery_plots(uuid, jsonb) from public, anon;
grant execute on function public.set_delivery_plots(uuid, jsonb) to authenticated;

-- 2) ค่าใช้จ่ายแบ่งหลายแปลง ------------------------------------------------------
-- plot_split: {"mode": "percent" | "tons", "plots": [{"sub_plot_id": "...", "percent": 60, "tons": null, "share": 0.6}, ...]}
-- share = สัดส่วนของแต่ละแปลง (รวม = 1) · expenses.sub_plot_id = แปลงที่สัดส่วนมากที่สุด
alter table public.expenses add column if not exists plot_split jsonb;

create or replace function public.expense_is_split(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and jsonb_typeof(p -> 'plots') = 'array'
     and jsonb_array_length(p -> 'plots') > 1;
$$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'expenses_plot_split_check') then
    alter table public.expenses add constraint expenses_plot_split_check check (
      plot_split is null
      or (jsonb_typeof(plot_split -> 'plots') = 'array' and plot_split ->> 'mode' in ('percent', 'tons'))
    );
  end if;
end;
$$;

-- ต้นทุนรายแปลงนับค่าใช้จ่ายที่แบ่งแปลงตามสัดส่วน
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
cost_parts as (
  -- ค่าใช้จ่ายที่แบ่งหลายแปลง (step 24): ตามสัดส่วน share ของแต่ละแปลง
  select (x ->> 'sub_plot_id')::uuid as sub_plot_id,
         round(e.amount * (x ->> 'share')::numeric, 2) as amount
  from public.expenses e
  cross join lateral jsonb_array_elements(e.plot_split -> 'plots') x
  where public.expense_is_split(e.plot_split)
  union all
  -- ค่าใช้จ่ายแปลงเดียว
  select e.sub_plot_id, e.amount
  from public.expenses e
  where e.sub_plot_id is not null and not public.expense_is_split(e.plot_split)
),
cost as (
  select sub_plot_id, sum(amount) as total_cost, count(*)::integer as expense_count
  from cost_parts
  group by sub_plot_id
),
parts as (
  -- ใบขายที่แบ่งแปลง: ตามตันของแต่ละแปลง
  select x.sub_plot_id, x.tons,
         case when dl.net_weight_tons > 0 then dl.total_amount * x.tons / dl.net_weight_tons else 0 end as revenue
  from public.delivery_plots x
  join public.deliveries dl on dl.id = x.delivery_id
  union all
  -- ใบขายแปลงเดียว
  select dl.sub_plot_id, dl.net_weight_tons, dl.total_amount
  from public.deliveries dl
  where not exists (select 1 from public.delivery_plots x where x.delivery_id = dl.id)
),
deliv as (
  select
    sub_plot_id,
    sum(tons)               as delivered_tons,
    round(sum(revenue), 2)  as actual_revenue,
    count(*)::integer       as delivery_count
  from parts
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
left join deliv on deliv.sub_plot_id = sp.id;;

-- 8) ผู้ลงนามอิเล็กทรอนิกส์ในใบส่งสินค้า -------------------------------------------
create table if not exists public.dn_signers (
  id             uuid primary key default gen_random_uuid(),
  account        text not null unique,           -- ชื่อบัญชี/อีเมลที่ใช้เลือก
  name_th        text not null,                  -- ชื่อที่พิมพ์ใต้ลายเซ็น (ในวงเล็บ)
  position       text,                           -- ตำแหน่ง (ไม่บังคับ)
  signature_url  text,                           -- รูปลายเซ็น (PNG พื้นใส) ถ้าไม่มีใช้ลายมือพิมพ์แทน
  sort_order     integer not null default 0,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);
alter table public.dn_signers enable row level security;
revoke all on public.dn_signers from anon;
grant select, insert, update, delete on public.dn_signers to authenticated;
drop policy if exists "dn_signers: read" on public.dn_signers;
create policy "dn_signers: read" on public.dn_signers for select to authenticated using (true);
drop policy if exists "dn_signers: owner/admin write" on public.dn_signers;
create policy "dn_signers: owner/admin write" on public.dn_signers for all to authenticated
  using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());

insert into public.dn_signers (account, name_th, sort_order) values
  ('Phongsakorn Boonprathum', 'นาย พงศกร บุญประทุม', 1),
  ('sripiset032@gmail.com', 'ศุมิตรา ศรีพิเศษ', 2)
on conflict (account) do nothing;

alter table public.deliveries add column if not exists dn_signer_id uuid references public.dn_signers (id) on delete set null;
alter table public.deliveries add column if not exists dn_signed_at timestamptz;
alter table public.deliveries add column if not exists dn_signed_by uuid references auth.users (id) on delete set null;

-- อนุญาตอัปโหลดรูปลายเซ็นไว้ในโฟลเดอร์ signatures/ ของที่เก็บไฟล์ evidences
drop policy if exists "evidences: upload" on storage.objects;
create policy "evidences: upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'evidences'
    and (storage.foldername(name))[1] in ('activities', 'receipts', 'tickets', 'po-docs', 'signatures')
    and public.app_role() is not null
  );

select 'พร้อมใช้งาน: ขั้นที่ 24 (สาขาลูกค้า · ค่าใช้จ่ายหลายแปลง · ไร่ที่ตัด · ลายเซ็นอิเล็กทรอนิกส์)' as "ผลลัพธ์";
