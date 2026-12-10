-- =============================================================================
-- GCB Plantation ขั้นที่ 20b: ใบขาย 1 ใบ แบ่งตันได้หลายแปลง
--   - ตาราง delivery_plots: ตันของแต่ละแปลงใน 1 ใบขาย (ผลรวม = น้ำหนักสุทธิ)
--   - รายได้ ตันที่ส่ง และค่าหญ้า ลงแต่ละแปลงตามสัดส่วนตัน
--   - ใบขายที่มีแปลงเดียวไม่ต้องมีแถวในตารางนี้ (ใช้ deliveries.sub_plot_id เหมือนเดิม)
--   - ใบส่งสินค้า (ลูกค้าเห็น) ไม่แสดงชื่อแปลง · อีเมลฝ่ายบัญชีแสดง
-- ต้องรัน SQL ขั้นที่ 16 และ 20 มาก่อน · รันซ้ำได้ ไม่ลบข้อมูลเดิม
-- =============================================================================

-- 1) ตันต่อแปลงของใบขาย -------------------------------------------------------
create table if not exists public.delivery_plots (
  delivery_id  uuid not null references public.deliveries (id) on delete cascade,
  sub_plot_id  uuid not null,
  plant_id     uuid not null,
  tons         numeric(12, 3) not null check (tons > 0),
  primary key (delivery_id, sub_plot_id),
  constraint delivery_plots_sub_plot_fkey foreign key (sub_plot_id, plant_id)
    references public.sub_plots (id, plant_id) on delete restrict
);
create index if not exists delivery_plots_sub_plot_idx on public.delivery_plots (sub_plot_id);

alter table public.delivery_plots enable row level security;
revoke all on public.delivery_plots from anon;
grant select on public.delivery_plots to authenticated;
drop policy if exists "delivery_plots: read" on public.delivery_plots;
create policy "delivery_plots: read" on public.delivery_plots
  for select to authenticated using (true);
-- เขียนผ่านฟังก์ชัน set_delivery_plots เท่านั้น

-- 2) ค่าหญ้า: 1 ใบขายมีได้หลายรายการ (1 รายการต่อแปลง) ---------------------------
drop index if exists public.expenses_delivery_id_key;
create unique index if not exists expenses_delivery_plot_key
  on public.expenses (delivery_id, sub_plot_id) where delivery_id is not null;

create or replace function public.sync_grass_cost(p_delivery uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  pl record;
  v_rate numeric;
  v_scg numeric;
  v_by text := '';
  v_split boolean;
  v_found boolean;
begin
  perform set_config('app.grass_sync', '1', true);

  select dl.id, dl.dn_number, dl.delivery_date, dl.plant_id, dl.sub_plot_id, dl.net_weight_tons, dl.cut_by
    into d from public.deliveries dl where dl.id = p_delivery;
  v_found := found;

  delete from public.expenses where delivery_id = p_delivery;

  if v_found then
    select grass_cost_per_ton, grass_cost_scg_per_ton into v_rate, v_scg from public.plants where id = d.plant_id;
    if d.cut_by = 'SCG' and v_scg is not null then
      v_rate := v_scg;
      v_by := ' · ตัดโดย SCG';
    elsif d.cut_by = 'วิสาหกิจ' then
      v_by := ' · ตัดโดยกลุ่มวิสาหกิจ';
    end if;
    v_split := exists (select 1 from public.delivery_plots where delivery_id = d.id);

    if coalesce(v_rate, 0) > 0 then
      for pl in
        select x.sub_plot_id, x.tons from public.delivery_plots x where v_split and x.delivery_id = d.id
        union all
        select d.sub_plot_id, d.net_weight_tons where not v_split
      loop
        insert into public.expenses
          (delivery_id, expense_date, plant_id, sub_plot_id, stage_name, category, description, amount,
           verified, locked, verified_at, created_by)
        values
          (d.id, d.delivery_date, d.plant_id, pl.sub_plot_id, 'ขนส่งส่งมอบ', 'ค่าหญ้า',
           format('ค่าหญ้า %s · %s ตัน × ฿%s/ตัน%s%s (อัตโนมัติ)', d.dn_number,
                  trim(to_char(pl.tons, 'FM999G990D000')), trim(to_char(v_rate, 'FM999G990D00')), v_by,
                  case when v_split then ' · แบ่งหลายแปลง' else '' end),
           round(pl.tons * v_rate, 2), true, true, now(), null);
      end loop;
    end if;
  end if;

  perform set_config('app.grass_sync', '', true);
end;
$$;
revoke all on function public.sync_grass_cost(uuid) from public, anon, authenticated;

-- 3) บันทึกการแบ่งแปลงของ 1 ใบขาย --------------------------------------------
-- p_plots: [{sub_plot_id, tons}] · ส่งแปลงเดียวหรือ [] = ไม่แบ่ง (ใช้ deliveries.sub_plot_id)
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
    insert into public.delivery_plots (delivery_id, sub_plot_id, plant_id, tons)
    select d.id, (x ->> 'sub_plot_id')::uuid, d.plant_id, round((x ->> 'tons')::numeric, 3)
    from jsonb_array_elements(p_plots) x;

    select sum(tons) into v_total from public.delivery_plots where delivery_id = d.id;
    if abs(v_total - d.net_weight_tons) > 0.001 then
      raise exception 'ตันของแต่ละแปลงรวมกันได้ % ตัน ไม่เท่าน้ำหนักสุทธิ % ตัน', v_total, d.net_weight_tons;
    end if;

    -- แปลงหลักของใบขาย = แปลงที่ตันมากที่สุด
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

-- 4) รายได้/ตันที่ส่งของแต่ละแปลง ใช้การแบ่งแปลง ------------------------------------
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
left join deliv on deliv.sub_plot_id = sp.id;

select 'พร้อมใช้งาน: ใบขาย 1 ใบแบ่งได้หลายแปลง' as "ผลลัพธ์";
