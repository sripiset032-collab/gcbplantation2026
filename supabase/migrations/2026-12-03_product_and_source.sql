-- =============================================================================
-- GCB Plantation — ขั้นที่ 8: ชนิดสินค้า + Source ของ Plant
-- รันใน Supabase → SQL Editor ได้เลย (รันซ้ำได้ ไม่กระทบข้อมูลเดิม)
-- =============================================================================

-- 1) ชนิดสินค้าในแต่ละการส่งมอบ
alter table public.deliveries
  add column if not exists product text not null default 'หญ้าสดสับ';

alter table public.deliveries drop constraint if exists deliveries_product_check;
alter table public.deliveries
  add constraint deliveries_product_check check (product in ('หญ้าสดสับ', 'หญ้าแห้ง', 'หญ้าหมัก'));

create index if not exists deliveries_product_idx on public.deliveries (product);

-- 2) ชื่อ Plant ที่ลูกค้าเห็นในใบส่งของ (เช่น "Plant 1") และแหล่งที่มา (Source)
alter table public.plants add column if not exists dn_label text;
alter table public.plants add column if not exists source   text;

-- 3) เติมค่าให้ Plant ที่มีอยู่ (เติมเฉพาะช่องที่ยังว่าง)
--    จับคู่จากชื่อ / ที่ตั้ง / ชื่อแปลงย่อย ที่มีคำว่า ห้วยแร่ หรือ สร่างโศก หรือรหัส P1 / P2
update public.plants p
set dn_label = coalesce(p.dn_label, 'Plant 1'),
    source   = coalesce(p.source, 'ห้วยแร่')
where p.name ilike '%ห้วยแร่%'
   or p.location ilike '%ห้วยแร่%'
   or upper(p.code) = 'P1'
   or exists (select 1 from public.sub_plots s where s.plant_id = p.id and s.name ilike '%ห้วยแร่%');

update public.plants p
set dn_label = coalesce(p.dn_label, 'Plant 2'),
    source   = coalesce(p.source, 'สร่างโศก')
where (p.name ilike '%สร่างโศก%'
   or p.location ilike '%สร่างโศก%'
   or upper(p.code) = 'P2'
   or exists (select 1 from public.sub_plots s where s.plant_id = p.id and s.name ilike '%สร่างโศก%'))
  and p.dn_label is distinct from 'Plant 1';

-- 4) ตรวจผล: ดูว่า Plant ไหนได้ค่าอะไร (ช่องว่าง = ไปเติมเองที่เมนู จัดการ Plant)
select code, name, dn_label as "ชื่อในใบส่งของ", source as "Source"
from public.plants
order by code;
