-- ============================================================
-- Step 59: ความชื้นดินจากดาวเทียมเรดาร์ Sentinel-1 (หนึ่งแถวต่อแปลงย่อย)
-- รันใน Supabase → SQL Editor ได้เลย รันซ้ำได้
-- ============================================================
create table if not exists public.soil_moisture_plots (
  sub_plot_id     uuid primary key references public.sub_plots (id) on delete cascade,
  plant_id        uuid not null references public.plants (id) on delete cascade,
  -- [{ d: วันที่ไทย, o: 'A'|'D', vv: dB, vh: dB, a: มุมตกกระทบ, n: จำนวนพิกเซล }] เรียงเก่า → ใหม่
  series          jsonb not null default '[]'::jsonb,
  -- วันที่ (UTC) ของภาพล่าสุดที่ดึงมาแล้ว
  fetched_through date,
  -- ขอบเขตแปลงที่ใช้คำนวณ ถ้าวาดแปลงใหม่ระบบจะดึงใหม่ทั้งปี
  shape_at        timestamptz,
  updated_at      timestamptz not null default now()
);
create index if not exists soil_moisture_plots_plant_idx on public.soil_moisture_plots (plant_id);

alter table public.soil_moisture_plots enable row level security;
-- ทุกคนที่เข้าสู่ระบบดูได้ (เหมือน NDVI) · บันทึกผ่านเซิร์ฟเวอร์ด้วย service key เท่านั้น
drop policy if exists "soil_moisture_plots: read" on public.soil_moisture_plots;
create policy "soil_moisture_plots: read" on public.soil_moisture_plots for select to authenticated using (true);

notify pgrst, 'reload schema';
