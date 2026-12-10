-- =============================================================================
-- GCB Plantation ขั้นที่ 24b: บันทึกการส่งมอบ = บันทึกการตัด/เก็บเกี่ยวอัตโนมัติ
--   - ทุกใบส่งมอบสร้างกิจกรรมขั้น "เก็บเกี่ยว" ให้เอง (ทุกแปลงของใบนั้น: ตัน + ไร่ที่ตัด)
--     จึงไม่ต้องกรอกซ้ำในหน้ากิจกรรม · แก้/ลบใบส่งมอบ กิจกรรมจะแก้/ลบตามอัตโนมัติ
--   - อัปเดตวันที่ตัดล่าสุดของแปลง (ปฏิทินงานนับรอบใหม่) เมื่อวันที่ส่งหลังวันเพาะปลูก
-- ต้องรัน SQL ขั้นที่ 20, 20b และ 24 มาก่อน (ไม่จำเป็นต้องรัน 17b) · รันซ้ำได้ ไม่ลบข้อมูลที่กรอกเอง
-- =============================================================================

-- 0) วันที่ตัดล่าสุดของแปลง (มาจาก SQL ขั้นที่ 17b · เพิ่มให้ถ้ายังไม่มี)
alter table public.sub_plots add column if not exists last_cut_date date;

-- 1) ผูกกิจกรรมกับใบส่งมอบ ---------------------------------------------------
alter table public.activities
  add column if not exists delivery_id uuid references public.deliveries (id) on delete cascade;
create index if not exists activities_delivery_idx on public.activities (delivery_id) where delivery_id is not null;

-- มุมมองต้องสร้างใหม่ให้เห็นช่อง delivery_id (a.*)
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

-- 2) สร้าง/อัปเดตกิจกรรมเก็บเกี่ยวของใบส่งมอบ 1 ใบ ------------------------------
create or replace function public.sync_delivery_harvest(p_delivery uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  pl record;
  v_split boolean;
begin
  delete from public.activities where delivery_id = p_delivery;

  select dl.id, dl.dn_number, dl.delivery_date, dl.plant_id, dl.sub_plot_id, dl.net_weight_tons,
         dl.cut_rai, dl.customer_name, dl.created_by
    into d from public.deliveries dl where dl.id = p_delivery;
  if not found then
    return;
  end if;

  v_split := exists (select 1 from public.delivery_plots where delivery_id = d.id);

  for pl in
    select x.sub_plot_id, x.tons, x.rai from public.delivery_plots x where v_split and x.delivery_id = d.id
    union all
    select d.sub_plot_id, d.net_weight_tons, d.cut_rai where not v_split
  loop
    insert into public.activities
      (group_id, delivery_id, plant_id, sub_plot_id, stage_index, stage_name, task_name,
       plan_date, actual_date, plan_percent, actual_percent, actual_rai, tons, status, created_by)
    values
      (d.id, d.id, d.plant_id, pl.sub_plot_id, 3, '',
       format('ตัดหญ้าส่งลูกค้า %s (%s)', d.dn_number, d.customer_name),
       null, d.delivery_date, 0, 0, pl.rai, pl.tons, 'เสร็จสิ้น', d.created_by);

    -- วันที่ตัดล่าสุดของแปลง (เฉพาะแปลงที่มีวันเพาะปลูก และวันส่งหลังวันเพาะปลูก · ไม่ถอยหลัง)
    update public.sub_plots s
      set last_cut_date = d.delivery_date
      where s.id = pl.sub_plot_id
        and s.planting_date is not null
        and d.delivery_date > s.planting_date
        and (s.last_cut_date is null or s.last_cut_date < d.delivery_date)
        and d.delivery_date <= (now() at time zone 'Asia/Bangkok')::date;
  end loop;
end;
$$;
revoke all on function public.sync_delivery_harvest(uuid) from public, anon, authenticated;

-- 3) เรียกอัตโนมัติเมื่อบันทึก/แก้ใบส่งมอบ -----------------------------------------
create or replace function public.deliveries_harvest_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_delivery_harvest(new.id);
  return null;
end;
$$;

drop trigger if exists deliveries_harvest_sync on public.deliveries;
create trigger deliveries_harvest_sync
  after insert or update of delivery_date, plant_id, sub_plot_id, net_weight_tons, cut_rai, dn_number, customer_name
  on public.deliveries
  for each row execute function public.deliveries_harvest_sync();

-- การแบ่งหลายแปลง (step 20b/24): set_delivery_plots เรียก sync ทั้งค่าหญ้าและกิจกรรม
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
  perform public.sync_delivery_harvest(d.id);
end;
$$;
revoke all on function public.set_delivery_plots(uuid, jsonb) from public, anon;
grant execute on function public.set_delivery_plots(uuid, jsonb) to authenticated;

-- 4) ใบส่งมอบที่บันทึกไว้แล้ว: สร้างกิจกรรมเก็บเกี่ยวย้อนหลังให้ทุกใบ -------------------
do $$
declare r record;
begin
  for r in select id from public.deliveries order by delivery_date, created_at loop
    perform public.sync_delivery_harvest(r.id);
  end loop;
end;
$$;

select format('พร้อมใช้งาน: กิจกรรมเก็บเกี่ยวอัตโนมัติจากการส่งมอบ %s รายการ', count(*)) as "ผลลัพธ์"
from public.activities where delivery_id is not null;
