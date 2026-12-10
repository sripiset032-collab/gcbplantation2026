-- =============================================================================
-- GCB Plantation ขั้นที่ 17: ปฏิทินงานตามอายุพืช (นับจากวันเพาะปลูกของแปลงย่อย)
-- รันซ้ำได้
-- =============================================================================

-- 1) แม่แบบงาน: วันที่ควรทำ = วันเพาะปลูก + day_offset
--    ทำได้ตั้งแต่ day_offset - days_before ถึง day_offset + days_after (หยวนก่อน/หลัง)
create table if not exists public.crop_task_templates (
  code         text primary key,
  sort_order   integer not null default 0,
  name         text not null,
  kind         text not null check (kind in ('water', 'germination', 'replant', 'weed', 'fertilizer', 'harvest_check')),
  day_offset   integer not null check (day_offset >= 0),
  days_before  integer not null default 0 check (days_before >= 0),
  days_after   integer not null default 0 check (days_after >= 0),
  -- งานนี้จะขึ้นเมื่องาน depends_on ถูกบันทึกว่า "ไม่ผ่าน/ไม่" เท่านั้น (เช่น ปลูกซ่อม เมื่อการงอกไม่ผ่าน)
  depends_on   text references public.crop_task_templates (code) on update cascade on delete set null,
  active       boolean not null default true
);

insert into public.crop_task_templates (code, sort_order, name, kind, day_offset, days_before, days_after, depends_on) values
  ('W0',  10,  'รดน้ำเตรียมแปลงก่อนปลูก',        'water',          0,  0,  0, null),
  ('W1',  20,  'รดน้ำครั้งที่ 1',                 'water',          1,  0,  0, null),
  ('W2',  30,  'รดน้ำครั้งที่ 2',                 'water',          3,  2,  2, null),
  ('W3',  40,  'รดน้ำครั้งที่ 3',                 'water',          5,  2,  2, null),
  ('W4',  50,  'รดน้ำครั้งที่ 4',                 'water',         10,  2,  2, null),
  ('W5',  60,  'รดน้ำครั้งที่ 5',                 'water',         17,  2,  2, null),
  ('W6',  70,  'รดน้ำครั้งที่ 6',                 'water',         24,  2,  2, null),
  ('G1',  80,  'ตรวจอัตราการงอก',                'germination',   30, 15, 15, null),
  ('R1',  90,  'ปลูกซ่อม',                        'replant',       37,  2,  2, 'G1'),
  ('W7',  100, 'รดน้ำครั้งที่ 7',                 'water',         40,  2,  2, null),
  ('W8',  110, 'รดน้ำครั้งที่ 8',                 'water',         45,  2,  2, null),
  ('WD1', 120, 'ตรวจสอบวัชพืช',                  'weed',          45,  2,  2, null),
  ('W9',  130, 'รดน้ำครั้งที่ 9',                 'water',         52,  2,  2, null),
  ('W10', 140, 'รดน้ำครั้งที่ 10',                'water',         60,  2,  2, null),
  ('F1',  150, 'ใส่ปุ๋ย',                         'fertilizer',    60,  2,  2, null),
  ('W11', 160, 'รดน้ำครั้งที่ 11',                'water',         75,  2,  2, null),
  ('W12', 170, 'รดน้ำครั้งที่ 12',                'water',         90,  2,  2, null),
  ('H1',  180, 'ตรวจความพร้อมก่อนเก็บเกี่ยว',     'harvest_check', 120, 30, 30, null)
on conflict (code) do nothing;

alter table public.crop_task_templates enable row level security;

drop policy if exists "crop_task_templates: read" on public.crop_task_templates;
create policy "crop_task_templates: read" on public.crop_task_templates
  for select to authenticated using (true);

drop policy if exists "crop_task_templates: owner write" on public.crop_task_templates;
create policy "crop_task_templates: owner write" on public.crop_task_templates
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- 2) ผลการทำงานแต่ละครั้ง (1 งาน ต่อ 1 แปลงย่อย ต่อ 1 รอบปลูก)
--    cycle_start = วันเพาะปลูกตอนที่บันทึก ถ้าเปลี่ยนวันเพาะปลูก = เริ่มรอบใหม่ (ประวัติเดิมยังอยู่)
create table if not exists public.crop_task_logs (
  id               uuid primary key default gen_random_uuid(),
  plant_id         uuid not null references public.plants (id) on delete cascade,
  sub_plot_id      uuid not null,
  template_code    text not null references public.crop_task_templates (code) on update cascade on delete restrict,
  cycle_start      date not null,
  done_date        date not null default current_date,
  hours            numeric(6, 2) check (hours is null or hours >= 0),       -- รดน้ำ: จำนวนชั่วโมง
  answer           boolean,       -- งอกผ่าน / ปลูกซ่อมแล้ว / มีวัชพืช / ใส่ปุ๋ย
  amount_kg        numeric(12, 2) check (amount_kg is null or amount_kg >= 0), -- ปริมาณปุ๋ย (กก.)
  stem_diameter_cm numeric(8, 2) check (stem_diameter_cm is null or stem_diameter_cm >= 0),
  stem_height_cm   numeric(8, 2) check (stem_height_cm is null or stem_height_cm >= 0),
  stems_per_clump  numeric(8, 2) check (stems_per_clump is null or stems_per_clump >= 0),
  note             text not null default '',
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint crop_task_logs_sub_plot_fkey foreign key (sub_plot_id, plant_id)
    references public.sub_plots (id, plant_id) on delete cascade,
  constraint crop_task_logs_once unique (sub_plot_id, template_code, cycle_start)
);

-- ข้าม = ไม่ต้องทำ/ไม่ได้บันทึกไว้ (เช่น ตั้งวันปลูกย้อนหลังให้แปลงที่ปลูกไปนานแล้ว)
alter table public.crop_task_logs add column if not exists skipped boolean not null default false;

create index if not exists crop_task_logs_plant_idx on public.crop_task_logs (plant_id, cycle_start);

drop trigger if exists crop_task_logs_updated_at on public.crop_task_logs;
create trigger crop_task_logs_updated_at before update on public.crop_task_logs
  for each row execute function public.set_updated_at();

alter table public.crop_task_logs enable row level security;

drop policy if exists "crop_task_logs: read" on public.crop_task_logs;
create policy "crop_task_logs: read" on public.crop_task_logs
  for select to authenticated using (true);

drop policy if exists "crop_task_logs: insert" on public.crop_task_logs;
create policy "crop_task_logs: insert" on public.crop_task_logs
  for insert to authenticated
  with check (public.can_write_plant(plant_id) and created_by = (select auth.uid()));

drop policy if exists "crop_task_logs: update" on public.crop_task_logs;
create policy "crop_task_logs: update" on public.crop_task_logs
  for update to authenticated
  using (public.is_admin_or_owner() or (created_by = (select auth.uid()) and public.can_write_plant(plant_id)))
  with check (public.can_write_plant(plant_id));

drop policy if exists "crop_task_logs: delete" on public.crop_task_logs;
create policy "crop_task_logs: delete" on public.crop_task_logs
  for delete to authenticated
  using (public.is_admin_or_owner() or (created_by = (select auth.uid()) and public.can_write_plant(plant_id)));

-- 3) เปิด/ปิดสรุปงานประจำวันเข้ากลุ่ม LINE (ต้องรัน SQL ขั้นที่ 13 มาก่อน)
do $$
begin
  if to_regclass('public.line_settings') is not null then
    alter table public.line_settings add column if not exists task_reminders boolean not null default false;
    alter table public.line_settings add column if not exists task_reminded_on date;
  end if;
end $$;

select 'พร้อมใช้งานปฏิทินงานแปลงแล้ว (' || count(*) || ' งานต่อรอบปลูก)' as "ผลลัพธ์"
from public.crop_task_templates where active;
