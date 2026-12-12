-- =============================================================================
-- GCB Plantation ขั้นที่ 30: น้ำมัน ÷ ตันที่ตัด
--   - เพิ่ม "ประเภทรถ" ให้เครื่องจักรที่เติมน้ำมัน (แก้ได้ในหน้าตั้งค่า)
--   - "ใช้ทำอะไร" ของน้ำมันแต่ละคัน เก็บใน fuel_allocation เดิม (ไม่ต้องเพิ่มคอลัมน์)
--   - ตาราง fuel_plans: แผน บาท/ตัน และ ลิตร/ตัน ของงานตัด แยกตามประเภทรถ (ตั้งในหน้าน้ำมัน ÷ ตัน)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม
-- =============================================================================

alter table public.fuel_machines add column if not exists vehicle_type text;
-- กันกรณียังไม่เคยรัน SQL ขั้นที่ 20
alter table public.fuel_machines add column if not exists is_cutter boolean not null default false;

alter table public.fuel_machines drop constraint if exists fuel_machines_vehicle_type_check;
alter table public.fuel_machines add constraint fuel_machines_vehicle_type_check
  check (vehicle_type is null or vehicle_type in ('รถตัด', 'แทรคเตอร์', 'รถบรรทุก/ขนส่ง', 'ปั๊มน้ำ', 'เครื่องตัดหญ้า', 'อื่นๆ', 'แกลลอน/สต็อก'));

-- เดาประเภทรถจากชื่อ (เฉพาะคันที่ยังไม่ได้ตั้ง)
update public.fuel_machines set vehicle_type = case
    when name ~* '(แกลลอน|สต็อก|สต๊อก|gallon)' or btrim(name) = 'อื่นๆ' then 'แกลลอน/สต็อก'
    when is_cutter or name ilike '%รถตัด%'                          then 'รถตัด'
    when name ~* '(แทร[คก]|tractor|รถไถ)'                          then 'แทรคเตอร์'
    when name ~* '(ปั๊ม|ปั้ม|สูบน้ำ|pump)'                          then 'ปั๊มน้ำ'
    when name ~* '(เครื่องตัดหญ้า|ตัดหญ้าสะพาย)'                     then 'เครื่องตัดหญ้า'
    when name ~* '(บรรทุก|สิบล้อ|หกล้อ|กระบะ|ขนส่ง|truck)'           then 'รถบรรทุก/ขนส่ง'
    else 'อื่นๆ'
  end
where vehicle_type is null;

-- แผนน้ำมันต่อตัน (เทียบแผนกับจริง) ต่อ ประเภทรถ + งานที่ทำ เช่น รถตัด·ตัดหญ้า, แทรคเตอร์·ขนส่งไปหาลูกค้า
create table if not exists public.fuel_plans (
  vehicle_type    text not null,
  purpose         text not null,
  baht_per_ton    numeric(10, 2) check (baht_per_ton is null or baht_per_ton >= 0),
  liters_per_ton  numeric(10, 3) check (liters_per_ton is null or liters_per_ton >= 0),
  updated_by      uuid references auth.users (id) on delete set null,
  updated_at      timestamptz not null default now(),
  primary key (vehicle_type, purpose)
);
alter table public.fuel_plans enable row level security;
revoke all on public.fuel_plans from anon;
grant select, insert, update, delete on public.fuel_plans to authenticated;
drop policy if exists "fuel_plans: read" on public.fuel_plans;
create policy "fuel_plans: read" on public.fuel_plans for select to authenticated using (true);
drop policy if exists "fuel_plans: owner/admin insert" on public.fuel_plans;
create policy "fuel_plans: owner/admin insert" on public.fuel_plans for insert to authenticated with check (public.is_admin_or_owner());
drop policy if exists "fuel_plans: owner/admin update" on public.fuel_plans;
create policy "fuel_plans: owner/admin update" on public.fuel_plans for update to authenticated using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());
drop policy if exists "fuel_plans: owner/admin delete" on public.fuel_plans;
create policy "fuel_plans: owner/admin delete" on public.fuel_plans for delete to authenticated using (public.is_admin_or_owner());

notify pgrst, 'reload schema';

-- ตรวจผล
select sort_order as "ลำดับ", name as "เครื่องจักร", vehicle_type as "ประเภทรถ", is_cutter as "รถตัด", active as "ใช้งาน"
from public.fuel_machines order by sort_order, name;
