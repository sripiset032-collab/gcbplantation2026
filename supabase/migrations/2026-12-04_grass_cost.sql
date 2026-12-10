-- =============================================================================
-- GCB Plantation ขั้นที่ 16: ลงค่าหญ้าเป็นค่าใช้จ่ายอัตโนมัติทุกการขาย
--   ค่าหญ้า = น้ำหนักสุทธิ (ตัน) × อัตราค่าหญ้าของ Plant (บาท/ตัน)
--   ห้วยแร่ 230 บาท/ตัน · สร่างโศก 380 บาท/ตัน (แก้ได้ในหน้า จัดการ Plant)
-- ใช้ภายในเท่านั้น: ไม่อยู่ในใบส่งสินค้า อีเมล หรือ LINE
-- ต้องรัน SQL ขั้นที่ 12 (หมวดค่าใช้จ่าย) มาก่อน · รันซ้ำได้
-- =============================================================================

-- 1) อัตราค่าหญ้าต่อ Plant
alter table public.plants add column if not exists grass_cost_per_ton numeric(12, 2) not null default 0
  check (grass_cost_per_ton >= 0);
update public.plants set grass_cost_per_ton = 230 where source = 'ห้วยแร่'   and grass_cost_per_ton = 0;
update public.plants set grass_cost_per_ton = 380 where source = 'สร่างโศก' and grass_cost_per_ton = 0;

-- 2) หมวด "ค่าหญ้า"
insert into public.expense_categories (name, sort_order)
values ('ค่าหญ้า', 0)
on conflict (name) do nothing;

-- 3) ผูกค่าใช้จ่ายกับรายการขาย (1 รายการขาย = ค่าหญ้า 1 รายการ)
alter table public.expenses add column if not exists delivery_id uuid
  references public.deliveries (id) on delete cascade;
create unique index if not exists expenses_delivery_id_key on public.expenses (delivery_id) where delivery_id is not null;

-- 4) ให้รายการอัตโนมัติผ่านกฎยืนยันบิล และห้ามแก้/ลบเองจากหน้าค่าใช้จ่าย
create or replace function public.expenses_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_privileged boolean := auth.uid() is null or public.is_admin_or_owner();
  v_sync boolean := coalesce(current_setting('app.grass_sync', true), '') = '1';
begin
  if v_sync then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    if old.delivery_id is not null then
      raise exception 'ค่าหญ้าอัตโนมัติลบเองไม่ได้ ให้แก้หรือลบที่รายการขายแทน';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.delivery_id is not null then
    raise exception 'ค่าหญ้าอัตโนมัติแก้เองไม่ได้ ให้แก้ที่รายการขาย หรืออัตราค่าหญ้าในหน้าจัดการ Plant';
  end if;
  if tg_op = 'INSERT' and new.delivery_id is not null then
    raise exception 'ไม่มีสิทธิ์สร้างค่าหญ้าอัตโนมัติเอง';
  end if;

  if tg_op = 'INSERT' then
    if not v_privileged then
      new.verified := false;
      new.locked := false;
      new.verified_by := null;
      new.verified_at := null;
    end if;
  else
    if not v_privileged then
      if new.verified is distinct from old.verified
         or new.locked is distinct from old.locked
         or new.created_by is distinct from old.created_by then
        raise exception 'ไม่มีสิทธิ์เปลี่ยนสถานะยืนยันบิลหรือการล็อกรายการ';
      end if;
    end if;
  end if;

  if new.verified and (tg_op = 'INSERT' or not old.verified) then
    new.verified_by := coalesce(new.verified_by, auth.uid());
    new.verified_at := coalesce(new.verified_at, now());
    new.locked := true; -- verified receipts are frozen for staff
  elsif not new.verified then
    new.verified_by := null;
    new.verified_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists expenses_guard on public.expenses;
create trigger expenses_guard
  before insert or update or delete on public.expenses
  for each row execute function public.expenses_guard();

-- 5) สร้าง/อัปเดต/ลบค่าหญ้าของ 1 รายการขาย ให้ตรงกับน้ำหนักและอัตราปัจจุบัน
create or replace function public.sync_grass_cost(p_delivery uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_rate numeric;
  v_amount numeric;
begin
  perform set_config('app.grass_sync', '1', true);

  select dl.id, dl.dn_number, dl.delivery_date, dl.plant_id, dl.sub_plot_id, dl.net_weight_tons
    into d from public.deliveries dl where dl.id = p_delivery;

  if not found then
    delete from public.expenses where delivery_id = p_delivery;
  else
    select grass_cost_per_ton into v_rate from public.plants where id = d.plant_id;
    v_amount := round(d.net_weight_tons * coalesce(v_rate, 0), 2);

    if v_amount <= 0 then
      delete from public.expenses where delivery_id = d.id;
    else
      insert into public.expenses
        (delivery_id, expense_date, plant_id, sub_plot_id, stage_name, category, description, amount,
         verified, locked, verified_at, created_by)
      values
        (d.id, d.delivery_date, d.plant_id, d.sub_plot_id, 'ขนส่งส่งมอบ', 'ค่าหญ้า',
         format('ค่าหญ้า %s · %s ตัน × ฿%s/ตัน (อัตโนมัติ)', d.dn_number, trim(to_char(d.net_weight_tons, 'FM999G990D000')), trim(to_char(v_rate, 'FM999G990D00'))),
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

create or replace function public.deliveries_grass_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform set_config('app.grass_sync', '1', true);
    delete from public.expenses where delivery_id = old.id;
    perform set_config('app.grass_sync', '', true);
    return old;
  end if;
  perform public.sync_grass_cost(new.id);
  return new;
end;
$$;

drop trigger if exists deliveries_grass_cost on public.deliveries;
create trigger deliveries_grass_cost
  after insert or update of net_weight_tons, plant_id, sub_plot_id, delivery_date, dn_number on public.deliveries
  for each row execute function public.deliveries_grass_cost();

drop trigger if exists deliveries_grass_cost_delete on public.deliveries;
create trigger deliveries_grass_cost_delete
  before delete on public.deliveries
  for each row execute function public.deliveries_grass_cost();

select code as "Plant", source as "Source", grass_cost_per_ton as "ค่าหญ้า (บาท/ตัน)"
from public.plants order by code;
