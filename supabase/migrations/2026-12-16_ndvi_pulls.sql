-- ============================================================
-- Step 41: ประวัติการดึงภาพ NDVI (วันที่ดึง + ไฟล์ภาพทุกครั้ง)
-- รันใน Supabase → SQL Editor ได้เลย รันซ้ำได้
-- ============================================================
create table if not exists public.ndvi_pulls (
  id            uuid primary key default gen_random_uuid(),
  plant_id      uuid not null references public.plants (id) on delete cascade,
  scene_id      uuid references public.ndvi_scenes (id) on delete set null,
  scene_date    date not null,
  pulled_at     timestamptz not null default now(),
  pulled_by     uuid references auth.users (id) on delete set null,
  plots         integer not null default 0,
  valid_ratio   numeric,
  mean_ndvi     numeric,
  class_rai     jsonb,
  snapshot_path text,
  snapshot_url  text
);
create index if not exists ndvi_pulls_plant_idx on public.ndvi_pulls (plant_id, pulled_at desc);

alter table public.ndvi_pulls enable row level security;
-- Everyone signed in can read (same as ndvi_scenes); only the server (service key) writes.
drop policy if exists "ndvi_pulls: read" on public.ndvi_pulls;
create policy "ndvi_pulls: read" on public.ndvi_pulls for select to authenticated using (true);

-- Pulls made before this step: one row per stored scene, dated when it was saved (no image file)
insert into public.ndvi_pulls (plant_id, scene_id, scene_date, pulled_at, pulled_by, valid_ratio)
select s.plant_id, s.id, s.scene_date, s.created_at, s.created_by, s.valid_ratio
from public.ndvi_scenes s
where not exists (select 1 from public.ndvi_pulls p where p.scene_id = s.id);

notify pgrst, 'reload schema';
