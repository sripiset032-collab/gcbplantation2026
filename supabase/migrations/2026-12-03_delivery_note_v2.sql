-- =============================================================================
-- GCB Plantation — ขั้นที่ 9: ใบส่งสินค้า / ใบรับสินค้า แบบใหม่
-- รันใน Supabase → SQL Editor ได้เลย (รันซ้ำได้ ไม่กระทบข้อมูลเดิม)
-- =============================================================================

-- 1) ข้อมูลหัวเอกสารและบัญชีรับเงิน (ทุกคนที่เข้าระบบอ่านได้ ผู้บริหารแก้ได้)
create table if not exists public.document_settings (
  id                 smallint primary key default 1 check (id = 1),
  company_name_th    text not null default '',
  company_name_en    text not null default '',
  bank_name          text not null default '',
  bank_branch        text not null default '',
  bank_account_no    text not null default '',
  bank_account_name  text not null default '',
  payment_terms_days integer not null default 1 check (payment_terms_days between 0 and 365),
  updated_by         uuid references auth.users (id) on delete set null,
  updated_at         timestamptz not null default now()
);

insert into public.document_settings
  (id, company_name_th, company_name_en, bank_name, bank_branch, bank_account_no, bank_account_name, payment_terms_days)
values
  (1, 'บริษัท เอสซีจีซิเมนต์ จำกัด', 'SCG Cement Co., Ltd.', 'ธนาคารไทยพาณิชย์ จำกัด (มหาชน)', 'บางโพ', '027-3-03409-0', 'เอสซีจี ซิเมนต์ จำกัด', 1)
on conflict (id) do nothing;

drop trigger if exists document_settings_touch on public.document_settings;
create trigger document_settings_touch
  before update on public.document_settings
  for each row execute function public.app_settings_touch();

alter table public.document_settings enable row level security;
grant select, update on public.document_settings to authenticated;

drop policy if exists "document_settings: read" on public.document_settings;
create policy "document_settings: read" on public.document_settings
  for select to authenticated using (true);

drop policy if exists "document_settings: owner update" on public.document_settings;
create policy "document_settings: owner update" on public.document_settings
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- 2) ข้อมูลเพิ่มในการส่งมอบ: เลขที่ใบชั่ง รูปส่งสินค้า กำหนดชำระ และหลักฐานการชำระเงิน
alter table public.deliveries add column if not exists ticket_no          text;
alter table public.deliveries add column if not exists delivery_photo_url text;
alter table public.deliveries add column if not exists payment_due_date   date;
alter table public.deliveries add column if not exists payment_slip_url   text;
alter table public.deliveries add column if not exists payment_paid_at    timestamptz;
alter table public.deliveries add column if not exists payment_amount     numeric(16, 2) check (payment_amount is null or payment_amount >= 0);
alter table public.deliveries add column if not exists payment_ref        text;
alter table public.deliveries add column if not exists payment_memo       text;

-- 3) ทะเบียนลูกค้า: รหัส C001, C002, ... (ระบบออกให้อัตโนมัติ แก้ได้)
create table if not exists public.customers (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  name                text not null,
  phone               text,
  address             text,
  tax_id              text,
  payment_terms_days  integer check (payment_terms_days is null or payment_terms_days between 0 and 365),
  notes               text,
  created_by          uuid default auth.uid() references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index if not exists customers_name_key on public.customers (lower(btrim(name)));

create or replace function public.customers_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next integer;
begin
  new.name := btrim(new.name);
  new.code := upper(nullif(btrim(new.code), ''));
  if new.code is null then
    perform pg_advisory_xact_lock(hashtext('customers_code'));
    select coalesce(max(substring(code from '^C(\d+)$')::integer), 0) + 1 into v_next from public.customers;
    new.code := 'C' || lpad(v_next::text, 3, '0');
  end if;
  if new.code !~ '^[A-Z0-9-]{1,12}$' then
    raise exception 'รหัสลูกค้าใช้ได้เฉพาะ A-Z 0-9 และ - (ไม่เกิน 12 ตัว)';
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end;
$$;

drop trigger if exists customers_before_write on public.customers;
create trigger customers_before_write
  before insert or update on public.customers
  for each row execute function public.customers_before_write();

alter table public.customers enable row level security;
grant select, insert, update, delete on public.customers to authenticated;

drop policy if exists "customers: read" on public.customers;
create policy "customers: read" on public.customers for select to authenticated using (true);
drop policy if exists "customers: insert" on public.customers;
create policy "customers: insert" on public.customers for insert to authenticated with check (true);
drop policy if exists "customers: owner/admin update" on public.customers;
create policy "customers: owner/admin update" on public.customers for update to authenticated
  using (public.is_admin_or_owner()) with check (public.is_admin_or_owner());
drop policy if exists "customers: owner delete" on public.customers;
create policy "customers: owner delete" on public.customers for delete to authenticated using (public.is_owner());

alter table public.deliveries add column if not exists customer_id uuid references public.customers (id) on delete restrict;
create index if not exists deliveries_customer_idx on public.deliveries (customer_id);

-- ย้ายชื่อลูกค้าเดิมเข้าทะเบียน เรียงตามวันที่ส่งครั้งแรก (C001 = ลูกค้ารายแรก)
do $$
declare r record;
begin
  for r in
    select btrim(customer_name) as name, min(delivery_date) as first_date, min(created_at) as first_created
    from public.deliveries
    where customer_id is null and btrim(customer_name) <> ''
      and not exists (select 1 from public.customers c where lower(c.name) = lower(btrim(customer_name)))
    group by btrim(customer_name)
    order by first_date, first_created
  loop
    insert into public.customers (code, name) values (null, r.name);
  end loop;
end;
$$;

update public.deliveries d set customer_id = c.id
from public.customers c
where d.customer_id is null and lower(c.name) = lower(btrim(d.customer_name));

-- ใบเก่าที่ยังไม่มีกำหนดชำระ: ตั้งเป็นวันถัดจากวันส่ง
update public.deliveries set payment_due_date = delivery_date + 1 where payment_due_date is null;

select code as "รหัสลูกค้า", name as "ชื่อลูกค้า" from public.customers order by code;
