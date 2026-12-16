-- =============================================================================
-- GCB Plantation · Step 43: สิทธิ์ 4 บทบาทใหม่
--   owner     = Project manager   ทำได้ทุกอย่าง กำหนดบทบาท ลบ/ยืนยันค่าใช้จ่าย อนุมัติคำขอลบการขาย
--   executive = ผู้บริหาร          เข้าได้ทุกหน้า ดูอย่างเดียว (ฐานข้อมูลไม่ยอมให้เขียนอะไรเลย)
--   staff     = Plantation staff  เห็นทุกหน้า วาดแปลง บันทึกงาน/ค่าใช้จ่าย/การขาย
--                                  ลบการขายไม่ได้ ต้องส่งคำขอให้ PM อนุมัติ
--   admin     = Admin             บันทึกกิจกรรม/งาน วาดพื้นที่ทำงาน แนบรูป เท่านั้น
--                                  มองไม่เห็นค่าใช้จ่าย การขาย ลูกค้า เป้าขาย
--   accounting = ฝ่ายบัญชี         เห็นเฉพาะหน้าส่งมอบ & PO / ใบส่งสินค้า (เช็คตั๋วชั่งน้ำหนัก)
--                                  อัปเดต PO ได้ นอกนั้นเขียนไม่ได้ และไม่เห็นค่าใช้จ่าย
--
-- วิธีใช้: Supabase → SQL Editor → New query → วางทั้งไฟล์ → Run
--   * รันซ้ำได้ ไม่เสียหาย (การย้ายบทบาทเดิมทำครั้งเดียวเท่านั้น)
--   * ข้ามตารางที่ยังไม่มีในฐานข้อมูลให้เอง
--   * ต้องรันไฟล์นี้ "ก่อน" อัปโหลดโค้ด step 43
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) บทบาทใหม่ + ย้ายบทบาทเดิม (ครั้งแรกครั้งเดียว)
--    ผู้บริหาร (owner) เดิม  → Project manager (ค่า owner เดิม ไม่ต้องเปลี่ยน)
--    ฝ่ายบัญชี (admin) เดิม  → ฝ่ายบัญชี (accounting) เห็นเฉพาะหน้าส่งมอบ & PO
--    หัวหน้าแปลง (staff) เดิม → Plantation staff
-- -----------------------------------------------------------------------------
do $$
declare
  c record;
  v_already boolean := false;
begin
  for c in
    select conname, pg_get_constraintdef(oid) as def
      from pg_constraint
     where conrelid = 'public.profiles'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%role%'
  loop
    if c.def ilike '%executive%' then
      v_already := true;
    end if;
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;

  if not v_already then
    -- ครั้งแรก: ค่า admin เดิมคือฝ่ายบัญชี → ย้ายไปบทบาทฝ่ายบัญชี (ค่า admin ใช้กับบทบาท Admin ใหม่)
    update public.profiles set role = 'accounting' where role = 'admin';
  end if;

  alter table public.profiles
    add constraint profiles_role_check check (role in ('owner', 'executive', 'staff', 'admin', 'accounting'));
end $$;

-- บัญชีของคุณ Sumittra = Project manager
update public.profiles p
   set role = 'owner', assigned_plant_id = null
  from auth.users u
 where u.id = p.id and lower(u.email) = 'sripiset032@gmail.com';

-- -----------------------------------------------------------------------------
-- 2) ฟังก์ชันตรวจสิทธิ์ (ทุก policy เดิมใช้ฟังก์ชันเหล่านี้ จึงเปลี่ยนตามทันที)
-- -----------------------------------------------------------------------------
create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'owner' from public.profiles p where p.id = auth.uid()), false);
$$;

-- เดิม = ผู้บริหาร + ฝ่ายบัญชี · ตอนนี้ = Project manager เท่านั้น
-- (ใช้กับ ตั้งค่า, หมวดค่าใช้จ่าย, เครื่องจักร, ยืนยันบิล, แก้การขาย, แก้แปลง ฯลฯ)
create or replace function public.is_admin_or_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'owner' from public.profiles p where p.id = auth.uid()), false);
$$;

-- เขียนข้อมูลของ Plant ได้ไหม (กิจกรรม งาน รูป ความสูง ฯลฯ)
--   PM = ทุก Plant · staff/admin = Plant ที่รับผิดชอบ (ว่าง = ทุก Plant) · ผู้บริหาร = ไม่ได้
create or replace function public.can_write_plant(p_plant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.role = 'owner' then true
      when p.role in ('staff', 'admin') then p.assigned_plant_id is null or p.assigned_plant_id = p_plant_id
      else false
    end
    from public.profiles p
    where p.id = auth.uid()
  ), false);
$$;

-- ใหม่: บันทึกเงิน (ค่าใช้จ่าย การขาย เบิกน้ำมัน) = PM + Plantation staff
create or replace function public.can_record_money()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role in ('owner', 'staff') from public.profiles p where p.id = auth.uid()), false);
$$;

-- ใหม่: ผู้ใช้นี้เห็นข้อมูลการเงินไหม (ค่าใช้จ่าย เป้าขาย น้ำมัน) = PM ผู้บริหาร Plantation staff
create or replace function public.can_see_money()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role in ('owner', 'executive', 'staff') from public.profiles p where p.id = auth.uid()), false);
$$;

-- ใหม่: เห็นรายการขาย/ส่งมอบ/ลูกค้าไหม = เหมือนข้างบน + ฝ่ายบัญชี
create or replace function public.can_see_sales()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role in ('owner', 'executive', 'staff', 'accounting') from public.profiles p where p.id = auth.uid()), false);
$$;

-- ใหม่: บทบาทที่ห้ามเขียนข้อมูลทั่วไป (ผู้บริหาร ดูอย่างเดียว · ฝ่ายบัญชี อัปเดต PO ได้อย่างเดียว)
create or replace function public.is_view_only()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role in ('executive', 'accounting') from public.profiles p where p.id = auth.uid()), false);
$$;

grant execute on function public.app_role(), public.is_owner(), public.is_admin_or_owner(),
  public.can_write_plant(uuid), public.can_record_money(), public.can_see_money(),
  public.can_see_sales(), public.is_view_only() to authenticated;

-- ข้อความเมื่อคนที่ไม่ใช่ PM พยายามเปลี่ยนบทบาท
create or replace function public.guard_profile_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_owner() then
    if new.role is distinct from old.role
       or new.assigned_plant_id is distinct from old.assigned_plant_id then
      raise exception 'เฉพาะ Project manager เท่านั้นที่เปลี่ยนบทบาทหรือ Plant ที่รับผิดชอบได้';
    end if;
  end if;
  return new;
end;
$$;

-- หน้าตั้งค่า: ผู้บริหารและ Plantation staff เปิดดูได้ (แก้ได้เฉพาะ PM ตาม policy เดิม)
do $$
begin
  if to_regclass('public.app_settings') is not null then
    drop policy if exists "app_settings: viewers read" on public.app_settings;
    create policy "app_settings: viewers read" on public.app_settings
      for select to authenticated using (public.can_see_money());
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3) ผู้บริหาร / ฝ่ายบัญชี = ดูอย่างเดียว: ทุกตารางที่เปิด RLS ห้าม insert/update/delete
--    (ยกเว้นฝ่ายบัญชีอัปเดต PO ในตาราง deliveries ได้ ดูข้อ 7)
--    policy แบบ RESTRICTIVE ใช้ "และ" กับ policy เดิม จึงไม่ไปเปิดสิทธิ์เพิ่ม
-- -----------------------------------------------------------------------------
do $$
declare
  t record;
  v_upd text;
begin
  for t in
    select c.relname
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    v_upd := case when t.relname = 'deliveries'
                  then $e$coalesce(public.app_role(), '') <> 'executive'$e$
                  else $e$not public.is_view_only()$e$ end;
    execute format('drop policy if exists "ro: executive no insert" on public.%I', t.relname);
    execute format('drop policy if exists "ro: executive no update" on public.%I', t.relname);
    execute format('drop policy if exists "ro: executive no delete" on public.%I', t.relname);
    execute format($p$create policy "ro: executive no insert" on public.%I as restrictive
                      for insert to authenticated with check (not public.is_view_only())$p$, t.relname);
    execute format($p$create policy "ro: executive no update" on public.%I as restrictive
                      for update to authenticated using (%s)$p$, t.relname, v_upd);
    execute format($p$create policy "ro: executive no delete" on public.%I as restrictive
                      for delete to authenticated using (not public.is_view_only())$p$, t.relname);
  end loop;
end $$;

-- อัปโหลดรูป/ไฟล์: ผู้บริหารห้าม · Admin เฉพาะรูปกิจกรรม · ฝ่ายบัญชีเฉพาะเอกสาร PO
drop policy if exists "evidences: role limits" on storage.objects;
create policy "evidences: role limits" on storage.objects as restrictive
  for insert to authenticated
  with check (
    bucket_id <> 'evidences'
    or case coalesce(public.app_role(), '')
         when 'executive' then false
         when 'admin' then (storage.foldername(name))[1] = 'activities'
         when 'accounting' then (storage.foldername(name))[1] = 'po-docs'
         else true
       end
  );

-- -----------------------------------------------------------------------------
-- 4) Admin มองไม่เห็นตารางการเงิน/การขาย · ฝ่ายบัญชีเห็นเฉพาะการขาย/ส่งมอบ/ลูกค้า
--    เขียนตารางเหล่านี้ได้เฉพาะ PM + Plantation staff (ฝ่ายบัญชีอัปเดต PO ได้)
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
  v_read text;
  v_upd text;
begin
  foreach t in array array['expenses', 'deliveries', 'delivery_plots', 'customers', 'sales_targets',
                           'fuel_draws', 'fuel_plans', 'activity_expense_links']
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    v_read := case when t in ('deliveries', 'delivery_plots', 'customers')
                   then 'public.can_see_sales()' else 'public.can_see_money()' end;
    v_upd := case when t = 'deliveries'
                  then $e$public.can_record_money() or public.app_role() = 'accounting'$e$
                  else 'public.can_record_money()' end;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "role: money read" on public.%I', t);
    execute format('drop policy if exists "role: money insert" on public.%I', t);
    execute format('drop policy if exists "role: money update" on public.%I', t);
    execute format('drop policy if exists "role: money delete" on public.%I', t);
    execute format($p$create policy "role: money read" on public.%I as restrictive
                      for select to authenticated using (%s)$p$, t, v_read);
    execute format($p$create policy "role: money insert" on public.%I as restrictive
                      for insert to authenticated with check (public.can_record_money())$p$, t);
    execute format($p$create policy "role: money update" on public.%I as restrictive
                      for update to authenticated using (%s)$p$, t, v_upd);
    execute format($p$create policy "role: money delete" on public.%I as restrictive
                      for delete to authenticated using (public.can_record_money())$p$, t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 5) ลบค่าใช้จ่าย / ลบการขาย = Project manager เท่านั้น
--    (ยืนยันบิลเป็นของ PM อยู่แล้วผ่าน is_admin_or_owner() ใน expenses_guard)
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.expenses') is not null then
    drop policy if exists "role: expenses delete pm" on public.expenses;
    create policy "role: expenses delete pm" on public.expenses as restrictive
      for delete to authenticated using (public.is_owner());
  end if;
  if to_regclass('public.deliveries') is not null then
    drop policy if exists "role: deliveries delete pm" on public.deliveries;
    create policy "role: deliveries delete pm" on public.deliveries as restrictive
      for delete to authenticated using (public.is_owner());
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 6) Plantation staff วาดขอบเขตแปลงได้ (แก้ได้เฉพาะช่องขอบเขต ช่องอื่นของแปลงยังเป็นของ PM)
-- -----------------------------------------------------------------------------
drop policy if exists "sub_plots: staff draw boundary" on public.sub_plots;
create policy "sub_plots: staff draw boundary" on public.sub_plots
  for update to authenticated
  using (public.app_role() = 'staff' and public.can_write_plant(plant_id))
  with check (public.app_role() = 'staff' and public.can_write_plant(plant_id));

-- ไม่ใช่ security definer โดยตั้งใจ: current_user = 'authenticated' เฉพาะตอนแก้จากแอปโดยตรง
-- (ฟังก์ชันระบบ เช่น บันทึกรอบตัด ยังอัปเดตวันตัดล่าสุดได้ตามเดิม)
create or replace function public.sub_plots_role_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_keep text[] := array['boundary', 'boundary_area_rai', 'boundary_updated_at', 'boundary_updated_by', 'updated_at'];
begin
  if current_user = 'authenticated' and not public.is_owner() then
    -- คอลัมน์ที่คำนวณอัตโนมัติ (generated) ยังว่างใน BEFORE trigger จึงไม่เอามาเทียบ
    v_keep := v_keep || coalesce((select array_agg(a.attname::text) from pg_catalog.pg_attribute a
                                   where a.attrelid = tg_relid and a.attgenerated <> ''), '{}');
  end if;
  if current_user = 'authenticated' and not public.is_owner()
     and (to_jsonb(new) - v_keep) is distinct from (to_jsonb(old) - v_keep) then
    raise exception 'Plantation staff แก้ได้เฉพาะขอบเขตแปลงบนแผนที่ ข้อมูลอื่นของแปลงให้ Project manager แก้';
  end if;
  return new;
end;
$$;

drop trigger if exists sub_plots_role_guard on public.sub_plots;
create trigger sub_plots_role_guard
  before update on public.sub_plots
  for each row execute function public.sub_plots_role_guard();

-- -----------------------------------------------------------------------------
-- 7) Plantation staff / ฝ่ายบัญชี อัปเดต PO และลงนามใบส่งสินค้าได้ แต่แก้ตัวเลขการขายไม่ได้
-- -----------------------------------------------------------------------------
drop policy if exists "deliveries: staff po/sign" on public.deliveries;
drop policy if exists "deliveries: accounting po" on public.deliveries;
create policy "deliveries: accounting po" on public.deliveries
  for update to authenticated
  using (public.app_role() = 'accounting')
  with check (public.app_role() = 'accounting');
create policy "deliveries: staff po/sign" on public.deliveries
  for update to authenticated
  using (public.app_role() = 'staff' and public.can_write_plant(plant_id))
  with check (public.app_role() = 'staff' and public.can_write_plant(plant_id));

create or replace function public.deliveries_role_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_keep text[] := array['po_number', 'po_document_url', 'po_status', 'dn_signer_id', 'dn_signed_at',
                         'dn_signed_by', 'admin_notified_at', 'line_notified_at', 'updated_at'];
begin
  if current_user = 'authenticated' and not public.is_owner() then
    v_keep := v_keep || coalesce((select array_agg(a.attname::text) from pg_catalog.pg_attribute a
                                   where a.attrelid = tg_relid and a.attgenerated <> ''), '{}');
  end if;
  if current_user = 'authenticated' and not public.is_owner()
     and (to_jsonb(new) - v_keep) is distinct from (to_jsonb(old) - v_keep) then
    raise exception 'แก้ไขรายการขายที่บันทึกแล้วได้เฉพาะ Project manager (คนอื่นอัปเดต PO / ลงนามได้อย่างเดียว)';
  end if;
  return new;
end;
$$;

drop trigger if exists deliveries_role_guard on public.deliveries;
create trigger deliveries_role_guard
  before update on public.deliveries
  for each row execute function public.deliveries_role_guard();

-- -----------------------------------------------------------------------------
-- 8) คำขอลบรายการขาย (Plantation staff ขอ → Project manager อนุมัติ/ไม่อนุมัติ)
--    เก็บประวัติไว้แม้รายการขายถูกลบแล้ว (snapshot)
-- -----------------------------------------------------------------------------
create table if not exists public.delivery_delete_requests (
  id            uuid primary key default gen_random_uuid(),
  delivery_id   uuid references public.deliveries (id) on delete set null,
  dn_number     text,
  snapshot      jsonb not null default '{}'::jsonb,
  reason        text not null check (char_length(btrim(reason)) between 3 and 500),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by  uuid default auth.uid() references auth.users (id) on delete set null,
  requested_at  timestamptz not null default now(),
  decided_by    uuid references auth.users (id) on delete set null,
  decided_at    timestamptz,
  decision_note text
);

create unique index if not exists delivery_delete_requests_one_pending
  on public.delivery_delete_requests (delivery_id) where status = 'pending';
create index if not exists delivery_delete_requests_status_idx
  on public.delivery_delete_requests (status, requested_at desc);

alter table public.delivery_delete_requests enable row level security;

drop policy if exists "ddr: read" on public.delivery_delete_requests;
create policy "ddr: read" on public.delivery_delete_requests
  for select to authenticated using (public.can_see_money());

drop policy if exists "ddr: request" on public.delivery_delete_requests;
create policy "ddr: request" on public.delivery_delete_requests
  for insert to authenticated
  with check (
    public.can_record_money()
    and requested_by = (select auth.uid())
    and status = 'pending'
    and decided_by is null
    and exists (select 1 from public.deliveries d where d.id = delivery_id)
  );

drop policy if exists "ddr: pm decide" on public.delivery_delete_requests;
create policy "ddr: pm decide" on public.delivery_delete_requests
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "ddr: requester cancel" on public.delivery_delete_requests;
create policy "ddr: requester cancel" on public.delivery_delete_requests
  for update to authenticated
  using (requested_by = (select auth.uid()) and status = 'pending')
  with check (requested_by = (select auth.uid()) and status = 'cancelled');

-- ผู้บริหาร/ฝ่ายบัญชีห้ามเขียนตารางนี้ด้วย (ตารางใหม่ ข้อ 3 ยังไม่ได้ครอบ)
drop policy if exists "ro: executive no insert" on public.delivery_delete_requests;
create policy "ro: executive no insert" on public.delivery_delete_requests as restrictive
  for insert to authenticated with check (not public.is_view_only());
drop policy if exists "ro: executive no update" on public.delivery_delete_requests;
create policy "ro: executive no update" on public.delivery_delete_requests as restrictive
  for update to authenticated using (not public.is_view_only());

notify pgrst, 'reload schema';

-- -----------------------------------------------------------------------------
-- ตรวจผล: รายชื่อผู้ใช้และบทบาทหลังรัน
-- -----------------------------------------------------------------------------
select u.email as "อีเมล",
       p.full_name as "ชื่อ",
       case p.role
         when 'owner' then 'Project manager'
         when 'executive' then 'ผู้บริหาร'
         when 'staff' then 'Plantation staff'
         when 'admin' then 'Admin'
         when 'accounting' then 'ฝ่ายบัญชี'
       end as "บทบาท"
  from public.profiles p
  left join auth.users u on u.id = p.id
 order by case p.role when 'owner' then 1 when 'executive' then 2 when 'staff' then 3 when 'accounting' then 4 else 5 end, u.email;
