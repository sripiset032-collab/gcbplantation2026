-- =============================================================================
-- GCB Plantation ขั้นที่ 48: วาดพื้นที่ตัดบนรายการเก็บเกี่ยวที่มาจากใบส่งมอบ
--   - วาดวงกลม "ตัดตรงไหนของแปลง" ได้ที่รายการเก็บเกี่ยวอัตโนมัติ โดยไม่ต้องบันทึกกิจกรรมซ้ำ
--   - ตัน / ไร่ / วันที่ ยังมาจากใบส่งมอบเหมือนเดิม (แก้ไม่ได้ที่หน้ากิจกรรม)
--   - แก้ใบส่งมอบภายหลัง วงกลมที่วาดไว้จะไม่หาย (เดิมถูกลบทิ้งตอนสร้างรายการใหม่)
--   - แนบรูปการตัด (ก่อน/ระหว่าง/หลังตัด) ที่รายการเดียวกันได้ ใช้ทำรายงาน
-- ต้องรัน SQL ขั้นที่ 24b, 27 และ 29b มาก่อน · รันซ้ำได้ ไม่ลบข้อมูล
-- =============================================================================

-- 1) บันทึกวงกลมของรายการเก็บเกี่ยวจากใบส่งมอบ 1 แปลง
--    สิทธิ์: Project manager ทุก Plant · staff/admin เฉพาะ Plant ที่รับผิดชอบ (ไม่ต้องเป็นคนออกใบส่งมอบ)
--    p_circles ว่าง [] = ลบวงกลมของแปลงนั้น
create or replace function public.set_delivery_work_areas(p_delivery uuid, p_sub_plot uuid, p_circles jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plant uuid;
  v_c jsonb;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_circles is null or jsonb_typeof(p_circles) <> 'array' or jsonb_array_length(p_circles) > 100 then
    raise exception 'วงกลมไม่ถูกต้อง (สูงสุด 100 วงต่อแปลง)';
  end if;
  select a.plant_id into v_plant
    from public.activities a
   where a.delivery_id = p_delivery and a.sub_plot_id = p_sub_plot
   limit 1;
  if not found then
    raise exception 'ไม่พบรายการเก็บเกี่ยวของใบส่งมอบนี้';
  end if;
  if not public.can_write_plant(v_plant) then
    raise exception 'ไม่มีสิทธิ์วาดพื้นที่ของ Plant นี้';
  end if;
  for v_c in select * from jsonb_array_elements(p_circles) loop
    if (v_c ->> 'lng')::double precision not between -180 and 180
       or (v_c ->> 'lat')::double precision not between -90 and 90
       or (v_c ->> 'r')::double precision not between 1 and 2000 then
      raise exception 'พิกัดหรือรัศมีวงกลมไม่ถูกต้อง';
    end if;
  end loop;
  update public.activities
     set work_areas = case when jsonb_array_length(p_circles) = 0 then null else p_circles end
   where delivery_id = p_delivery
     and sub_plot_id = p_sub_plot;
end;
$$;
revoke all on function public.set_delivery_work_areas(uuid, uuid, jsonb) from public, anon;
grant execute on function public.set_delivery_work_areas(uuid, uuid, jsonb) to authenticated;

-- 1b) รูปการตัดของใบส่งมอบ 1 ใบ (เก็บที่ทุกแปลงของใบนั้น) · [] = ลบรูปทั้งหมด
--     p_evidence: [{ "stage": "before|during|after|doc", "url": "https://..." }]  สูงสุด 20 รูป
create or replace function public.set_delivery_evidence(p_delivery uuid, p_evidence jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plant uuid;
  v_e jsonb;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_evidence is null or jsonb_typeof(p_evidence) <> 'array' or jsonb_array_length(p_evidence) > 20 then
    raise exception 'แนบรูปได้ไม่เกิน 20 รูป';
  end if;
  select a.plant_id into v_plant from public.activities a where a.delivery_id = p_delivery limit 1;
  if not found then
    raise exception 'ไม่พบรายการเก็บเกี่ยวของใบส่งมอบนี้';
  end if;
  if not public.can_write_plant(v_plant) then
    raise exception 'ไม่มีสิทธิ์แนบรูปของ Plant นี้';
  end if;
  for v_e in select * from jsonb_array_elements(p_evidence) loop
    if coalesce(v_e ->> 'stage', '') not in ('before', 'during', 'after', 'doc')
       or coalesce(v_e ->> 'url', '') not like 'https://%' then
      raise exception 'ข้อมูลรูปไม่ถูกต้อง';
    end if;
  end loop;
  update public.activities
     set evidence = case when jsonb_array_length(p_evidence) = 0 then null else p_evidence end
   where delivery_id = p_delivery;
end;
$$;
revoke all on function public.set_delivery_evidence(uuid, jsonb) from public, anon;
grant execute on function public.set_delivery_evidence(uuid, jsonb) to authenticated;

-- 2) สร้างรายการเก็บเกี่ยวใหม่ตอนแก้ใบส่งมอบ: เก็บวงกลมและรูปเดิมไว้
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
  v_areas jsonb;
  v_evidence jsonb;
begin
  select a.evidence into v_evidence
    from public.activities a
   where a.delivery_id = p_delivery and a.evidence is not null
   limit 1;

  select coalesce(jsonb_object_agg(a.sub_plot_id::text, a.work_areas), '{}'::jsonb)
    into v_areas
    from public.activities a
   where a.delivery_id = p_delivery and a.work_areas is not null and a.sub_plot_id is not null;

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
       plan_date, actual_date, plan_percent, actual_percent, actual_rai, tons, status, created_by,
       work_areas, evidence)
    values
      (d.id, d.id, d.plant_id, pl.sub_plot_id, 3, '',
       format('ตัดหญ้าส่งลูกค้า %s (%s)', d.dn_number, d.customer_name),
       null, d.delivery_date, 0, 0, pl.rai, pl.tons, 'เสร็จสิ้น', d.created_by,
       v_areas -> pl.sub_plot_id::text, v_evidence);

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

notify pgrst, 'reload schema';
