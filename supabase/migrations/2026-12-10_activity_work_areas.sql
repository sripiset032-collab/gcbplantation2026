-- =============================================================================
-- GCB Plantation — Step 27: วาดวงกลมพื้นที่ที่ทำงานในแต่ละกิจกรรม
-- รันไฟล์นี้ครั้งเดียวใน Supabase → SQL Editor (รันซ้ำได้)
-- ต้องรัน SQL ของ step 20 (save_activity_group) และ step 21 (ขอบเขตแปลง) มาก่อน
-- =============================================================================

-- วงกลมของแต่ละแปลงในกิจกรรม: [{ "lng": 100.75, "lat": 14.85, "r": 35 }]  (r = รัศมีเป็นเมตร)
alter table public.activities
  add column if not exists work_areas jsonb;

alter table public.activities drop constraint if exists activities_work_areas_chk;
alter table public.activities
  add constraint activities_work_areas_chk check (
    work_areas is null
    or (jsonb_typeof(work_areas) = 'array' and jsonb_array_length(work_areas) <= 100)
  );

create index if not exists activities_work_areas_idx
  on public.activities (actual_date desc) where work_areas is not null;

-- บันทึกวงกลมหลังบันทึกกิจกรรม (สิทธิ์เหมือนการแก้ไขกิจกรรม)
-- p_areas: [{ "sub_plot_id": "...", "circles": [{lng,lat,r}, ...] }]  (circles ว่าง = ลบวงกลมของแปลงนั้น)
create or replace function public.set_activity_work_areas(p_group uuid, p_areas jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_circles jsonb;
  v_c jsonb;
begin
  if v_uid is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_group is null or jsonb_typeof(p_areas) <> 'array' then
    raise exception 'ข้อมูลพื้นที่ไม่ถูกต้อง';
  end if;
  if not exists (select 1 from public.activities a where a.group_id = p_group) then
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

  for v_item in select * from jsonb_array_elements(p_areas) loop
    v_circles := coalesce(v_item -> 'circles', '[]'::jsonb);
    if jsonb_typeof(v_circles) <> 'array' or jsonb_array_length(v_circles) > 100 then
      raise exception 'วงกลมไม่ถูกต้อง (สูงสุด 100 วงต่อแปลง)';
    end if;
    for v_c in select * from jsonb_array_elements(v_circles) loop
      if (v_c ->> 'lng')::double precision not between -180 and 180
         or (v_c ->> 'lat')::double precision not between -90 and 90
         or (v_c ->> 'r')::double precision not between 1 and 2000 then
        raise exception 'พิกัดหรือรัศมีวงกลมไม่ถูกต้อง';
      end if;
    end loop;
    update public.activities
       set work_areas = case when jsonb_array_length(v_circles) = 0 then null else v_circles end
     where group_id = p_group
       and sub_plot_id = (v_item ->> 'sub_plot_id')::uuid;
  end loop;
end;
$$;
revoke all on function public.set_activity_work_areas(uuid, jsonb) from public, anon;
grant execute on function public.set_activity_work_areas(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
