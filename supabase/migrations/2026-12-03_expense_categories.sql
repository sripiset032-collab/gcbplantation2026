-- =============================================================================
-- GCB Plantation ขั้นที่ 12: หมวดค่าใช้จ่ายเพิ่ม/แก้ไขได้เองในระบบ
-- รันซ้ำได้ ไม่ลบข้อมูลค่าใช้จ่ายเดิม
-- =============================================================================

create table if not exists public.expense_categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(btrim(name)) between 1 and 60),
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 6 หมวดเดิม
insert into public.expense_categories (name, sort_order) values
  ('ค่าน้ำมัน', 1),
  ('ค่าแรงงาน', 2),
  ('ค่าซ่อมเครื่องจักร', 3),
  ('ค่าเช่าอุปกรณ์', 4),
  ('ค่าขนส่ง', 5),
  ('ค่าปุ๋ยและพันธุ์', 6)
on conflict (name) do nothing;

-- หมวดอื่นที่อาจมีอยู่ในรายการเดิม
insert into public.expense_categories (name, sort_order)
select distinct e.category, 100 from public.expenses e
on conflict (name) do nothing;

-- เลิกล็อกหมวดแบบตายตัว แล้วผูกกับตารางหมวดแทน
-- (เปลี่ยนชื่อหมวด → รายการค่าใช้จ่ายเดิมเปลี่ยนตามอัตโนมัติ, ลบหมวดที่มีรายการใช้อยู่ไม่ได้)
alter table public.expenses drop constraint if exists expenses_category_check;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'expenses_category_fkey') then
    alter table public.expenses
      add constraint expenses_category_fkey foreign key (category)
      references public.expense_categories (name) on update cascade on delete restrict;
  end if;
end $$;

-- สิทธิ์: ทุกคนที่ล็อกอินอ่านได้ / ผู้บริหารและฝ่ายบัญชีเพิ่ม แก้ ลบได้
alter table public.expense_categories enable row level security;
revoke all on public.expense_categories from anon;
grant select, insert, update, delete on public.expense_categories to authenticated;

drop policy if exists "expense_categories: read" on public.expense_categories;
create policy "expense_categories: read" on public.expense_categories
  for select to authenticated using (true);
drop policy if exists "expense_categories: owner/admin insert" on public.expense_categories;
create policy "expense_categories: owner/admin insert" on public.expense_categories
  for insert to authenticated with check (public.is_admin_or_owner());
drop policy if exists "expense_categories: owner/admin update" on public.expense_categories;
create policy "expense_categories: owner/admin update" on public.expense_categories
  for update to authenticated using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());
drop policy if exists "expense_categories: owner/admin delete" on public.expense_categories;
create policy "expense_categories: owner/admin delete" on public.expense_categories
  for delete to authenticated using (public.is_admin_or_owner());

-- ตรวจผล
select sort_order as "ลำดับ", name as "หมวดค่าใช้จ่าย", active as "ใช้งาน"
from public.expense_categories order by sort_order, name;
