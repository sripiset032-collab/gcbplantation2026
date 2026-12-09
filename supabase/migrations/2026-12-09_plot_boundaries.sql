-- =============================================================================
-- GCB Plantation — Step 21: แผนที่ดาวเทียม + ขอบเขตแปลงย่อย
-- รันไฟล์นี้ครั้งเดียวใน Supabase → SQL Editor (รันซ้ำได้ ไม่เสียข้อมูล)
-- =============================================================================

-- ขอบเขตแปลง เก็บเป็น GeoJSON geometry แบบ Polygon (พิกัด [ลองจิจูด, ละติจูด])
alter table public.sub_plots
  add column if not exists boundary             jsonb,
  add column if not exists boundary_area_rai    numeric(12, 2),
  add column if not exists boundary_updated_at  timestamptz,
  add column if not exists boundary_updated_by  uuid references auth.users (id) on delete set null;

-- ตรวจรูปแบบขั้นต่ำ: ต้องเป็น Polygon ที่มีจุดอย่างน้อย 4 จุด (3 มุม + จุดปิด)
alter table public.sub_plots drop constraint if exists sub_plots_boundary_polygon_chk;
alter table public.sub_plots
  add constraint sub_plots_boundary_polygon_chk check (
    boundary is null or (
      boundary->>'type' = 'Polygon'
      and jsonb_typeof(boundary->'coordinates') = 'array'
      and jsonb_array_length(boundary->'coordinates'->0) between 4 and 2001
    )
  );

alter table public.sub_plots drop constraint if exists sub_plots_boundary_area_chk;
alter table public.sub_plots
  add constraint sub_plots_boundary_area_chk check (boundary_area_rai is null or boundary_area_rai >= 0);

-- สิทธิ์: ใช้นโยบาย RLS เดิมของ sub_plots (ทุกคนดูได้ · ผู้บริหาร/แอดมินแก้ไขได้)
-- ไม่ต้องเพิ่ม policy ใหม่

notify pgrst, 'reload schema';
