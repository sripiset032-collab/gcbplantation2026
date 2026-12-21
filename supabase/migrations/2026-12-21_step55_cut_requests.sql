-- =============================================================================
-- GCB Plantation ขั้นที่ 55: บันทึกการตัดจากหน้ากิจกรรม → Project manager อนุมัติ / รวมกับใบส่งมอบ
--   - Admin / Plantation staff / PM บันทึกการตัดที่หน้ากิจกรรมได้ แต่เป็น "รออนุมัติ"
--     ยังไม่เข้าตารางกิจกรรม จึงไม่นับในพื้นที่ตัด ตัน/ไร่ หรือรายงาน
--   - PM รวมกับใบส่งมอบ (ไร่จากกิจกรรมหรือจากใบส่งมอบ · ตันจากใบส่งมอบเสมอ · วงพื้นที่+รูปรวมกัน)
--     หรืออนุมัติแยก หรือไม่อนุมัติ · เก็บประวัติว่าใครทำเมื่อไร
--   - รายการเก็บเกี่ยวที่บันทึกเองไว้ก่อนหน้านี้ รวมกับใบส่งมอบได้ด้วยฟังก์ชันเดียวกัน
-- ต้องรัน SQL ขั้นที่ 24b, 27, 29b, 43 และ 48 มาก่อน · รันซ้ำได้ ไม่ลบข้อมูล
-- =============================================================================

-- 1) คำขอบันทึกการตัด ------------------------------------------------------------
create table if not exists public.cut_requests (
  id                 uuid primary key default gen_random_uuid(),
  plant_id           uuid not null references public.plants (id) on delete cascade,
  actual_date        date,
  task_name          text not null default '',
  sub_plot_ids       uuid[] not null default '{}',
  total_rai          numeric(12, 2),
  -- ข้อมูลทั้งฟอร์ม (แปลง ไร่ วงพื้นที่ รูป รายละเอียด) ใช้สร้างกิจกรรมตอนอนุมัติ
  payload            jsonb not null,
  status             text not null default 'pending'
                     check (status in ('pending', 'approved', 'merged', 'rejected')),
  created_by         uuid default auth.uid() references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  reviewed_by        uuid references auth.users (id) on delete set null,
  reviewed_at        timestamptz,
  review_note        text,
  merged_delivery_id uuid references public.deliveries (id) on delete set null,
  rai_from           text check (rai_from is null or rai_from in ('activity', 'delivery')),
  result_group_id    uuid
);
create index if not exists cut_requests_status_idx on public.cut_requests (status, created_at desc);

alter table public.cut_requests enable row level security;
revoke all on public.cut_requests from anon;
grant select, insert, delete on public.cut_requests to authenticated;

drop policy if exists cut_requests_select on public.cut_requests;
create policy cut_requests_select on public.cut_requests
  for select to authenticated
  using (public.is_admin_or_owner() or public.app_role() = 'executive' or public.can_write_plant(plant_id));

drop policy if exists cut_requests_insert on public.cut_requests;
create policy cut_requests_insert on public.cut_requests
  for insert to authenticated
  with check (status = 'pending' and created_by = auth.uid() and public.can_write_plant(plant_id)
              and not public.is_view_only());

-- ลบได้เฉพาะคำขอที่ยังรออนุมัติ: คนบันทึกเอง หรือ PM
drop policy if exists cut_requests_delete on public.cut_requests;
create policy cut_requests_delete on public.cut_requests
  for delete to authenticated
  using (status = 'pending' and (created_by = auth.uid() or public.is_admin_or_owner()));

-- 2) ประวัติการรวมรายการเก็บเกี่ยวที่บันทึกเองไว้ก่อน (ไม่ได้มาจากคำขอ) ----------------
create table if not exists public.cut_merge_log (
  id           uuid primary key default gen_random_uuid(),
  delivery_id  uuid references public.deliveries (id) on delete set null,
  request_id   uuid references public.cut_requests (id) on delete set null,
  rai_from     text,
  snapshot     jsonb,
  merged_by    uuid default auth.uid() references auth.users (id) on delete set null,
  merged_at    timestamptz not null default now()
);
alter table public.cut_merge_log enable row level security;
revoke all on public.cut_merge_log from anon;
grant select on public.cut_merge_log to authenticated;
drop policy if exists cut_merge_log_select on public.cut_merge_log;
create policy cut_merge_log_select on public.cut_merge_log
  for select to authenticated using (public.is_admin_or_owner() or public.app_role() = 'executive');

-- 3) แกนกลางการรวม: เอาไร่/วงพื้นที่/รูป ของแต่ละแปลงไปใส่ในใบส่งมอบ -----------------
--    p_plots: [{ sub_plot_id, actual_rai, work_areas: [...] }]  · p_evidence: [{stage,url}]
--    คืนค่า = จำนวนแปลงที่รวมได้ (แปลงที่ไม่อยู่ในใบส่งมอบจะไม่ถูกแตะ)
create or replace function public.apply_cut_merge(p_delivery uuid, p_plots jsonb, p_evidence jsonb, p_rai_from text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_split boolean;
  v_plot jsonb;
  v_sub uuid;
  v_rai numeric;
  v_areas jsonb;
  v_n integer := 0;
  v_ev jsonb;
begin
  select dl.id, dl.sub_plot_id into d from public.deliveries dl where dl.id = p_delivery;
  if not found then
    raise exception 'ไม่พบใบส่งมอบ';
  end if;
  v_split := exists (select 1 from public.delivery_plots where delivery_id = d.id);

  for v_plot in select * from jsonb_array_elements(coalesce(p_plots, '[]'::jsonb)) loop
    v_sub := (v_plot ->> 'sub_plot_id')::uuid;
    if not exists (select 1 from public.activities a where a.delivery_id = d.id and a.sub_plot_id = v_sub) then
      continue;
    end if;
    v_n := v_n + 1;

    v_rai := round(nullif(v_plot ->> 'actual_rai', '')::numeric, 2);
    if p_rai_from = 'activity' and v_rai is not null then
      if v_split then
        update public.delivery_plots set rai = v_rai where delivery_id = d.id and sub_plot_id = v_sub;
      elsif d.sub_plot_id = v_sub then
        update public.deliveries set cut_rai = v_rai where id = d.id;
      end if;
    end if;

    -- วงพื้นที่: รวมของทั้งสองฝั่ง (สูงสุด 100 วง)
    v_areas := v_plot -> 'work_areas';
    if v_areas is not null and jsonb_typeof(v_areas) = 'array' and jsonb_array_length(v_areas) > 0 then
      update public.activities a
         set work_areas = (
           select jsonb_agg(x) from (
             select x from jsonb_array_elements(coalesce(a.work_areas, '[]'::jsonb) || v_areas) x limit 100
           ) s
         )
       where a.delivery_id = d.id and a.sub_plot_id = v_sub;
    end if;
  end loop;

  -- รูป: รวมกับรูปเดิมของใบส่งมอบ ไม่ซ้ำ url (สูงสุด 20 รูป)
  if v_n > 0 and p_evidence is not null and jsonb_typeof(p_evidence) = 'array' and jsonb_array_length(p_evidence) > 0 then
    select coalesce(jsonb_agg(e), '[]'::jsonb) into v_ev from (
      select distinct on (e ->> 'url') e
      from (
        select e, 0 as o, n from public.activities a,
             jsonb_array_elements(coalesce(a.evidence, '[]'::jsonb)) with ordinality as t(e, n)
         where a.delivery_id = d.id and a.evidence is not null
           and a.id = (select a2.id from public.activities a2 where a2.delivery_id = d.id and a2.evidence is not null limit 1)
        union all
        select e, 1, n from jsonb_array_elements(p_evidence) with ordinality as t(e, n)
      ) u
      where coalesce(e ->> 'url', '') like 'https://%'
      order by e ->> 'url', o, n
      limit 20
    ) s;
    update public.activities set evidence = v_ev where delivery_id = d.id;
  end if;

  -- สร้างรายการเก็บเกี่ยวของใบส่งมอบใหม่ (เก็บวงพื้นที่และรูปไว้ · ไร่ใหม่)
  if v_n > 0 then
    perform public.sync_delivery_harvest(d.id);
  end if;
  return v_n;
end;
$$;
revoke all on function public.apply_cut_merge(uuid, jsonb, jsonb, text) from public, anon, authenticated;

-- 4) PM รวมคำขอบันทึกการตัดกับใบส่งมอบ ---------------------------------------------
--    คืนค่า = sub_plot ids ของคำขอที่ไม่อยู่ในใบส่งมอบ (แอปจะถามว่าจะอนุมัติแยกไหม)
create or replace function public.merge_cut_request(p_request uuid, p_delivery uuid, p_rai_from text)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_n integer;
  v_left uuid[];
begin
  if not public.is_admin_or_owner() then
    raise exception 'เฉพาะ Project manager เท่านั้นที่อนุมัติการตัดได้';
  end if;
  if p_rai_from not in ('activity', 'delivery') then
    raise exception 'เลือกว่าจะใช้ไร่จากฝั่งไหน';
  end if;
  select * into r from public.cut_requests where id = p_request for update;
  if not found or r.status <> 'pending' then
    raise exception 'ไม่พบคำขอ หรือคำขอนี้ถูกอนุมัติ/ไม่อนุมัติไปแล้ว';
  end if;
  if not exists (select 1 from public.deliveries where id = p_delivery and plant_id = r.plant_id) then
    raise exception 'ใบส่งมอบไม่อยู่ใน Plant เดียวกับการตัดนี้';
  end if;

  v_n := public.apply_cut_merge(
    p_delivery,
    r.payload -> 'plots',
    coalesce(r.payload -> 'details' -> 'evidence', '[]'::jsonb)
      || case when coalesce(r.payload ->> 'photo_url', '') like 'https://%'
              then jsonb_build_array(jsonb_build_object('stage', 'after', 'url', r.payload ->> 'photo_url'))
              else '[]'::jsonb end,
    p_rai_from
  );
  if v_n = 0 then
    raise exception 'แปลงของการตัดนี้ไม่อยู่ในใบส่งมอบที่เลือก';
  end if;

  v_left := array(
    select (x ->> 'sub_plot_id')::uuid from jsonb_array_elements(r.payload -> 'plots') x
    where not exists (select 1 from public.activities a
                      where a.delivery_id = p_delivery and a.sub_plot_id = (x ->> 'sub_plot_id')::uuid)
  );

  update public.cut_requests
     set status = 'merged', reviewed_by = auth.uid(), reviewed_at = now(),
         merged_delivery_id = p_delivery, rai_from = p_rai_from
   where id = r.id;
  insert into public.cut_merge_log (delivery_id, request_id, rai_from, snapshot)
  values (p_delivery, r.id, p_rai_from, r.payload);
  return v_left;
end;
$$;
revoke all on function public.merge_cut_request(uuid, uuid, text) from public, anon;
grant execute on function public.merge_cut_request(uuid, uuid, text) to authenticated;

-- 5) PM รวมรายการเก็บเกี่ยวที่บันทึกเองไว้ก่อน (ซ้ำกับใบส่งมอบ) แล้วลบรายการนั้น --------
create or replace function public.merge_manual_harvest(p_group uuid, p_legacy_id uuid, p_delivery uuid, p_rai_from text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_plant uuid;
  v_plots jsonb;
  v_ev jsonb;
  v_snap jsonb;
  v_n integer;
begin
  if not public.is_admin_or_owner() then
    raise exception 'เฉพาะ Project manager เท่านั้นที่รวมรายการได้';
  end if;
  if p_rai_from not in ('activity', 'delivery') then
    raise exception 'เลือกว่าจะใช้ไร่จากฝั่งไหน';
  end if;
  v_ids := array(
    select a.id from public.activities a
    where a.delivery_id is null and a.stage_index = 3
      and ((p_group is not null and a.group_id = p_group) or (p_legacy_id is not null and a.id = p_legacy_id))
  );
  if cardinality(v_ids) = 0 then
    raise exception 'ไม่พบรายการเก็บเกี่ยวที่บันทึกเอง อาจถูกลบไปแล้ว';
  end if;
  select a.plant_id into v_plant from public.activities a where a.id = v_ids[1];
  if not exists (select 1 from public.deliveries where id = p_delivery and plant_id = v_plant) then
    raise exception 'ใบส่งมอบไม่อยู่ใน Plant เดียวกับรายการนี้';
  end if;

  select jsonb_agg(jsonb_build_object('sub_plot_id', a.sub_plot_id, 'actual_rai', a.actual_rai, 'work_areas', a.work_areas)),
         jsonb_agg(to_jsonb(a))
    into v_plots, v_snap
    from public.activities a where a.id = any (v_ids);
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_ev from (
    select e from public.activities a, jsonb_array_elements(coalesce(a.evidence, '[]'::jsonb)) e where a.id = v_ids[1]
    union all
    select jsonb_build_object('stage', 'after', 'url', a.photo_url) from public.activities a
     where a.id = v_ids[1] and coalesce(a.photo_url, '') like 'https://%'
  ) s;

  v_n := public.apply_cut_merge(p_delivery, v_plots, v_ev, p_rai_from);
  if v_n = 0 then
    raise exception 'แปลงของรายการนี้ไม่อยู่ในใบส่งมอบที่เลือก';
  end if;

  -- ลบเฉพาะแปลงที่รวมเข้าใบส่งมอบแล้ว · แปลงอื่นของรายการเดิมยังอยู่
  delete from public.activities a
   where a.id = any (v_ids)
     and exists (select 1 from public.activities b where b.delivery_id = p_delivery and b.sub_plot_id = a.sub_plot_id);
  delete from public.activity_expense_links l
   where p_group is not null and l.activity_group_id = p_group
     and not exists (select 1 from public.activities a where a.group_id = p_group);

  insert into public.cut_merge_log (delivery_id, rai_from, snapshot) values (p_delivery, p_rai_from, v_snap);
  return v_n;
end;
$$;
revoke all on function public.merge_manual_harvest(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.merge_manual_harvest(uuid, uuid, uuid, text) to authenticated;

-- 6) PM อนุมัติแยก / ไม่อนุมัติ (ตัวกิจกรรมสร้างโดยแอปด้วยฟอร์มเดิม แล้วเรียกฟังก์ชันนี้ปิดคำขอ)
create or replace function public.close_cut_request(p_request uuid, p_status text, p_group uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin_or_owner() then
    raise exception 'เฉพาะ Project manager เท่านั้นที่อนุมัติการตัดได้';
  end if;
  if p_status not in ('approved', 'rejected') then
    raise exception 'สถานะไม่ถูกต้อง';
  end if;
  update public.cut_requests
     set status = p_status, reviewed_by = auth.uid(), reviewed_at = now(),
         result_group_id = p_group, review_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_request and status = 'pending';
  if not found then
    raise exception 'ไม่พบคำขอ หรือคำขอนี้ถูกอนุมัติ/ไม่อนุมัติไปแล้ว';
  end if;
end;
$$;
revoke all on function public.close_cut_request(uuid, text, uuid, text) from public, anon;
grant execute on function public.close_cut_request(uuid, text, uuid, text) to authenticated;

select 'พร้อมใช้งาน: บันทึกการตัดรออนุมัติ + รวมกับใบส่งมอบ (step 55)' as "ผลลัพธ์";
