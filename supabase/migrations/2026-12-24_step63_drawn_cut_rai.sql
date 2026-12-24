-- =============================================================================
-- GCB Plantation ขั้นที่ 63: วาดพื้นที่ตัดบนรายการจากใบส่งมอบ → ไร่ที่ตัด (ทำจริง) ขึ้นให้เอง
--   - กด "บันทึกพื้นที่นี้" แล้ว ไร่ที่วาด (เฉพาะส่วนในขอบแปลง) จะไปเป็น "ไร่ที่ตัด" ของแปลงนั้นในใบส่งมอบ
--     จึงขึ้นในช่อง ทำจริง, ความคืบหน้าการตัด, หน้าแปลง และรายงาน (ตันยังมาจากใบส่งมอบ)
--   - ลบรูปที่วาดออกทั้งหมด ไร่เดิมจะไม่ถูกลบ
-- ต้องรัน SQL ขั้นที่ 24b และ 48 มาก่อน · รันซ้ำได้ ไม่ลบข้อมูล
-- =============================================================================

drop function if exists public.set_delivery_work_areas(uuid, uuid, jsonb);

create or replace function public.set_delivery_work_areas(p_delivery uuid, p_sub_plot uuid, p_circles jsonb, p_rai numeric default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plant uuid;
  v_c jsonb;
  v_rai numeric := round(p_rai, 2);
  d record;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_circles is null or jsonb_typeof(p_circles) <> 'array' or jsonb_array_length(p_circles) > 100 then
    raise exception 'รูปที่วาดไม่ถูกต้อง (สูงสุด 100 รูปต่อแปลง)';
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
      raise exception 'พิกัดหรือขนาดรูปไม่ถูกต้อง';
    end if;
  end loop;

  update public.activities
     set work_areas = case when jsonb_array_length(p_circles) = 0 then null else p_circles end
   where delivery_id = p_delivery
     and sub_plot_id = p_sub_plot;

  -- ไร่ที่วาด → ไร่ที่ตัดของแปลงนั้นในใบส่งมอบ (แล้วสร้างรายการเก็บเกี่ยวใหม่ เก็บรูป/วงไว้)
  if v_rai is not null and v_rai > 0 and jsonb_array_length(p_circles) > 0 then
    select dl.id, dl.sub_plot_id into d from public.deliveries dl where dl.id = p_delivery;
    if exists (select 1 from public.delivery_plots where delivery_id = p_delivery) then
      update public.delivery_plots set rai = v_rai where delivery_id = p_delivery and sub_plot_id = p_sub_plot;
      perform public.sync_delivery_harvest(p_delivery);
    elsif d.sub_plot_id = p_sub_plot then
      -- trigger deliveries_harvest_sync รันให้เอง
      update public.deliveries set cut_rai = v_rai where id = p_delivery;
    else
      update public.activities set actual_rai = v_rai where delivery_id = p_delivery and sub_plot_id = p_sub_plot;
    end if;
  end if;
end;
$$;
revoke all on function public.set_delivery_work_areas(uuid, uuid, jsonb, numeric) from public, anon;
grant execute on function public.set_delivery_work_areas(uuid, uuid, jsonb, numeric) to authenticated;

notify pgrst, 'reload schema';
select 'step63 OK' as result;
