-- =============================================================================
-- GCB Plantation ขั้นที่ 20: ตัดหญ้าหลายแปลงในกิจกรรมเดียว + ค่าตัด บาท/ตัน
--   1) กิจกรรม 1 รายการเลือกได้หลายแปลง ใส่ตันของแต่ละแปลง (activities.group_id, tons)
--   2) % ความคืบหน้าคิดจากจำนวนไร่ (plan_rai / actual_rai ÷ พื้นที่แปลง)
--      และ % รวมของ Plant ถ่วงน้ำหนักด้วยไร่
--   3) เครื่องจักรที่นับเป็น "รถตัด" (fuel_machines.is_cutter) ใช้คิดค่าตัด บาท/ตัน
--      + ปลายทางน้ำมันใหม่ "ใส่แกลลอน" และ "อื่นๆ"
--   4) ค่าหญ้าเลือกผู้ตัด: กลุ่มวิสาหกิจ (อัตราเดิม) หรือ SCG (plants.grass_cost_scg_per_ton)
--      สร่างโศก: วิสาหกิจ 380 · SCG 200 บาท/ตัน
-- ต้องรัน SQL ขั้นที่ 16 (ค่าหญ้า) และ 19 (ค่าน้ำมัน) มาก่อน · รันซ้ำได้ ไม่ลบข้อมูลเดิม
-- =============================================================================

-- 1) ช่องใหม่ของกิจกรรม -------------------------------------------------------
alter table public.activities add column if not exists group_id   uuid;
alter table public.activities add column if not exists tons       numeric(12, 3);
alter table public.activities add column if not exists plan_rai   numeric(12, 2);
alter table public.activities add column if not exists actual_rai numeric(12, 2);

alter table public.activities drop constraint if exists activities_tons_check;
alter table public.activities add constraint activities_tons_check check (tons is null or tons >= 0);
alter table public.activities drop constraint if exists activities_rai_check;
alter table public.activities add constraint activities_rai_check
  check ((plan_rai is null or plan_rai >= 0) and (actual_rai is null or actual_rai >= 0));

create index if not exists activities_group_idx on public.activities (group_id) where group_id is not null;
create index if not exists activities_actual_date_idx on public.activities (actual_date) where tons is not null;

-- % = ไร่ ÷ พื้นที่แปลง (ถ้ากรอกไร่ และแปลงมีพื้นที่)
create or replace function public.activities_rai_percent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_area numeric;
begin
  select area_rai into v_area from public.sub_plots where id = new.sub_plot_id;
  if coalesce(v_area, 0) > 0 then
    if new.plan_rai is not null then
      new.plan_percent := least(100, round(new.plan_rai / v_area * 100, 2));
    end if;
    if new.actual_rai is not null then
      new.actual_percent := least(100, round(new.actual_rai / v_area * 100, 2));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists activities_rai_percent on public.activities;
create trigger activities_rai_percent
  before insert or update on public.activities
  for each row execute function public.activities_rai_percent();

-- มุมมองต่อกิจกรรมต้องสร้างใหม่ให้เห็นช่องใหม่ (a.*)
drop view if exists public.v_activity_variance;
create view public.v_activity_variance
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
revoke all on public.v_activity_variance from anon;
grant select on public.v_activity_variance to authenticated;

-- % รวมของ Plant ถ่วงน้ำหนักด้วยไร่ (แปลงใหญ่มีผลมากกว่า) · แปลงที่ไม่มีไร่ใช้ค่าเฉลี่ยธรรมดา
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
    case when sum(area_rai) > 0
         then round(sum(overall_actual_percent * area_rai) / sum(area_rai), 2)
         else round(avg(overall_actual_percent), 2) end as avg_actual_percent,
    case when sum(area_rai) > 0
         then round(sum(overall_plan_percent * area_rai) / sum(area_rai), 2)
         else round(avg(overall_plan_percent), 2) end   as avg_plan_percent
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

-- 2) บันทึกกิจกรรมหลายแปลงในครั้งเดียว ------------------------------------------
-- p_header: {plant_id, stage_index, task_name, plan_date, actual_date, plan_percent, status, photo_url}
-- p_plots : [{sub_plot_id, tons, plan_rai, actual_rai, actual_percent}]
-- p_group : group_id เดิม (แก้ไข) · p_legacy_id : กิจกรรมเดิมที่ยังไม่มี group_id
create or replace function public.save_activity_group(
  p_group uuid,
  p_legacy_id uuid,
  p_header jsonb,
  p_plots jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_plant uuid := (p_header ->> 'plant_id')::uuid;
  v_group uuid := coalesce(p_group, gen_random_uuid());
  v_creator uuid;
  v_plot jsonb;
  v_sub uuid;
  v_existing uuid;
  v_ids uuid[] := '{}';
  v_old uuid[];
begin
  if v_uid is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if v_plant is null or not public.can_write_plant(v_plant) then
    raise exception 'คุณบันทึกกิจกรรมได้เฉพาะ Plant ที่ได้รับมอบหมายเท่านั้น';
  end if;
  if jsonb_typeof(p_plots) <> 'array' or jsonb_array_length(p_plots) = 0 then
    raise exception 'กรุณาเลือกแปลงย่อยอย่างน้อย 1 แปลง';
  end if;
  if coalesce(btrim(p_header ->> 'task_name'), '') = '' then
    raise exception 'กรุณากรอกชื่อกิจกรรม';
  end if;

  -- แถวเดิมของกิจกรรมนี้
  v_old := array(
    select a.id from public.activities a
    where (p_group is not null and a.group_id = p_group) or (p_legacy_id is not null and a.id = p_legacy_id)
  );
  if (p_group is not null or p_legacy_id is not null) and cardinality(v_old) = 0 then
    raise exception 'ไม่พบกิจกรรมเดิม อาจถูกลบไปแล้ว';
  end if;
  if exists (
    select 1 from public.activities a
    where a.id = any (v_old)
      and (not public.can_write_plant(a.plant_id)
           or (not public.is_admin_or_owner() and a.created_by is distinct from v_uid))
  ) then
    raise exception 'ไม่มีสิทธิ์แก้ไขกิจกรรมนี้';
  end if;
  select a.created_by into v_creator from public.activities a where a.id = any (v_old) order by a.created_at limit 1;
  v_creator := coalesce(v_creator, v_uid);

  for v_plot in select * from jsonb_array_elements(p_plots) loop
    v_sub := (v_plot ->> 'sub_plot_id')::uuid;
    if v_sub = any (v_ids) then
      raise exception 'เลือกแปลงซ้ำกัน';
    end if;
    v_ids := v_ids || v_sub;
    if not exists (select 1 from public.sub_plots s where s.id = v_sub and s.plant_id = v_plant) then
      raise exception 'แปลงย่อยที่เลือกไม่อยู่ใน Plant นี้';
    end if;

    select a.id into v_existing from public.activities a where a.id = any (v_old) and a.sub_plot_id = v_sub limit 1;
    if v_existing is not null then
      update public.activities set
        group_id       = v_group,
        plant_id       = v_plant,
        stage_index    = (p_header ->> 'stage_index')::smallint,
        task_name      = btrim(p_header ->> 'task_name'),
        plan_date      = nullif(p_header ->> 'plan_date', '')::date,
        actual_date    = nullif(p_header ->> 'actual_date', '')::date,
        plan_percent   = coalesce((v_plot ->> 'plan_percent')::numeric, (p_header ->> 'plan_percent')::numeric, 0),
        actual_percent = coalesce((v_plot ->> 'actual_percent')::numeric, 0),
        plan_rai       = (v_plot ->> 'plan_rai')::numeric,
        actual_rai     = (v_plot ->> 'actual_rai')::numeric,
        tons           = (v_plot ->> 'tons')::numeric,
        status         = p_header ->> 'status',
        photo_url      = nullif(p_header ->> 'photo_url', '')
      where id = v_existing;
    else
      insert into public.activities
        (group_id, plant_id, sub_plot_id, stage_index, stage_name, task_name, plan_date, actual_date,
         plan_percent, actual_percent, plan_rai, actual_rai, tons, status, photo_url, created_by)
      values
        (v_group, v_plant, v_sub, (p_header ->> 'stage_index')::smallint, '', btrim(p_header ->> 'task_name'),
         nullif(p_header ->> 'plan_date', '')::date, nullif(p_header ->> 'actual_date', '')::date,
         coalesce((v_plot ->> 'plan_percent')::numeric, (p_header ->> 'plan_percent')::numeric, 0),
         coalesce((v_plot ->> 'actual_percent')::numeric, 0),
         (v_plot ->> 'plan_rai')::numeric, (v_plot ->> 'actual_rai')::numeric, (v_plot ->> 'tons')::numeric,
         p_header ->> 'status', nullif(p_header ->> 'photo_url', ''), v_creator);
    end if;
    v_existing := null;
  end loop;

  -- แปลงที่เอาออกจากกิจกรรม
  delete from public.activities a
  where a.id = any (v_old) and not (a.sub_plot_id = any (v_ids));

  return v_group;
end;
$$;
revoke all on function public.save_activity_group(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_activity_group(uuid, uuid, jsonb, jsonb) to authenticated;

-- 3) รถตัด + ปลายทางน้ำมันใหม่ -------------------------------------------------
alter table public.fuel_machines add column if not exists is_cutter boolean not null default false;
update public.fuel_machines set is_cutter = true where name = 'รถตัด' and not is_cutter;
insert into public.fuel_machines (name, sort_order) values
  ('ใส่แกลลอน', 5),
  ('อื่นๆ', 6)
on conflict (name) do nothing;

-- 4) ค่าหญ้า: ตัดโดยกลุ่มวิสาหกิจ หรือ SCG ------------------------------------------
alter table public.plants add column if not exists grass_cost_scg_per_ton numeric(12, 2)
  check (grass_cost_scg_per_ton is null or grass_cost_scg_per_ton >= 0);
update public.plants set grass_cost_scg_per_ton = 200
  where source = 'สร่างโศก' and grass_cost_scg_per_ton is null;

alter table public.deliveries add column if not exists cut_by text;
alter table public.deliveries drop constraint if exists deliveries_cut_by_check;
alter table public.deliveries add constraint deliveries_cut_by_check
  check (cut_by is null or cut_by in ('วิสาหกิจ', 'SCG'));
-- ขายที่ผ่านมาของ Plant ที่มีทางเลือก SCG ถือว่าตัดโดยกลุ่มวิสาหกิจ (อัตราเดิม)
update public.deliveries d set cut_by = 'วิสาหกิจ'
  from public.plants p
  where p.id = d.plant_id and p.grass_cost_scg_per_ton is not null and d.cut_by is null;

create or replace function public.sync_grass_cost(p_delivery uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_rate numeric;
  v_scg numeric;
  v_amount numeric;
  v_by text := '';
begin
  perform set_config('app.grass_sync', '1', true);

  select dl.id, dl.dn_number, dl.delivery_date, dl.plant_id, dl.sub_plot_id, dl.net_weight_tons, dl.cut_by
    into d from public.deliveries dl where dl.id = p_delivery;

  if not found then
    delete from public.expenses where delivery_id = p_delivery;
  else
    select grass_cost_per_ton, grass_cost_scg_per_ton into v_rate, v_scg from public.plants where id = d.plant_id;
    if d.cut_by = 'SCG' and v_scg is not null then
      v_rate := v_scg;
      v_by := ' · ตัดโดย SCG';
    elsif d.cut_by = 'วิสาหกิจ' then
      v_by := ' · ตัดโดยกลุ่มวิสาหกิจ';
    end if;
    v_amount := round(d.net_weight_tons * coalesce(v_rate, 0), 2);

    if v_amount <= 0 then
      delete from public.expenses where delivery_id = d.id;
    else
      insert into public.expenses
        (delivery_id, expense_date, plant_id, sub_plot_id, stage_name, category, description, amount,
         verified, locked, verified_at, created_by)
      values
        (d.id, d.delivery_date, d.plant_id, d.sub_plot_id, 'ขนส่งส่งมอบ', 'ค่าหญ้า',
         format('ค่าหญ้า %s · %s ตัน × ฿%s/ตัน%s (อัตโนมัติ)', d.dn_number,
                trim(to_char(d.net_weight_tons, 'FM999G990D000')), trim(to_char(v_rate, 'FM999G990D00')), v_by),
         v_amount, true, true, now(), null)
      on conflict (delivery_id) where delivery_id is not null do update set
        expense_date = excluded.expense_date,
        plant_id     = excluded.plant_id,
        sub_plot_id  = excluded.sub_plot_id,
        description  = excluded.description,
        amount       = excluded.amount;
    end if;
  end if;

  perform set_config('app.grass_sync', '', true);
end;
$$;
revoke all on function public.sync_grass_cost(uuid) from public, anon, authenticated;

drop trigger if exists deliveries_grass_cost on public.deliveries;
create trigger deliveries_grass_cost
  after insert or update of net_weight_tons, plant_id, sub_plot_id, delivery_date, dn_number, cut_by on public.deliveries
  for each row execute function public.deliveries_grass_cost();

-- คำนวณค่าหญ้าใหม่ให้ขายที่ผ่านมา (คำอธิบายจะมีผู้ตัดต่อท้าย ยอดเงินไม่เปลี่ยน)
do $$
declare r record;
begin
  for r in select d.id from public.deliveries d join public.plants p on p.id = d.plant_id
           where p.grass_cost_scg_per_ton is not null
             and exists (select 1 from public.expenses e where e.delivery_id = d.id) loop
    perform public.sync_grass_cost(r.id);
  end loop;
end;
$$;

-- ตรวจผล
select 'Plant' as "ส่วน", code || ' · ' || coalesce(source, '') as "ชื่อ",
       'วิสาหกิจ ฿' || grass_cost_per_ton || '/ตัน' ||
       coalesce(' · SCG ฿' || grass_cost_scg_per_ton || '/ตัน', '') as "ค่า"
from public.plants
union all
select 'เครื่องจักร', name, case when is_cutter then 'นับเป็นรถตัด (ใช้คิดค่าตัด)' else '' end
from public.fuel_machines
order by 1, 2;
