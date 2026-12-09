-- =============================================================================
-- GCB Plantation — Step 22: ชั้นการเจริญเติบโต
--   (ก) NDVI จากดาวเทียม Sentinel-2  (ข) วัดความสูงต้นภาคสนามด้วย GPS
-- ต้องรัน step21-plot-map.sql มาก่อน · รันไฟล์นี้ครั้งเดียวใน Supabase → SQL Editor (รันซ้ำได้)
-- =============================================================================

-- (ก) ภาพ NDVI หนึ่งแถวต่อ Plant ต่อวันที่ของภาพ ------------------------------
create table if not exists public.ndvi_scenes (
  id           uuid primary key default gen_random_uuid(),
  plant_id     uuid not null references public.plants (id) on delete cascade,
  scene_date   date not null,
  -- [{ bbox: [w,s,e,n], width, height, png: <base64 ของภาพสีที่ตัดตามขอบแปลง> }]
  tiles        jsonb not null default '[]'::jsonb,
  valid_ratio  numeric(5, 4),          -- สัดส่วนพื้นที่ที่ไม่มีเมฆ (0–1)
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) on delete set null,
  constraint ndvi_scenes_plant_date_key unique (plant_id, scene_date)
);

create table if not exists public.ndvi_plot_stats (
  scene_id     uuid not null references public.ndvi_scenes (id) on delete cascade,
  sub_plot_id  uuid not null references public.sub_plots (id) on delete cascade,
  mean_ndvi    numeric(5, 3),
  good_rai     numeric(12, 2) not null default 0,
  medium_rai   numeric(12, 2) not null default 0,
  low_rai      numeric(12, 2) not null default 0,
  bare_rai     numeric(12, 2) not null default 0,
  other_rai    numeric(12, 2) not null default 0,
  primary key (scene_id, sub_plot_id)
);

create index if not exists ndvi_scenes_plant_date_idx on public.ndvi_scenes (plant_id, scene_date desc);
create index if not exists ndvi_plot_stats_sub_plot_idx on public.ndvi_plot_stats (sub_plot_id);

alter table public.ndvi_scenes     enable row level security;
alter table public.ndvi_plot_stats enable row level security;

-- ทุกคนที่เข้าสู่ระบบดูได้ · การบันทึกทำผ่านเซิร์ฟเวอร์ด้วย service key เท่านั้น
drop policy if exists "ndvi_scenes: read" on public.ndvi_scenes;
create policy "ndvi_scenes: read" on public.ndvi_scenes for select to authenticated using (true);
drop policy if exists "ndvi_plot_stats: read" on public.ndvi_plot_stats;
create policy "ndvi_plot_stats: read" on public.ndvi_plot_stats for select to authenticated using (true);

-- (ข) รอบสำรวจความสูงต้น + จุดวัด ----------------------------------------------
create table if not exists public.height_surveys (
  id           uuid primary key default gen_random_uuid(),
  plant_id     uuid not null references public.plants (id) on delete cascade,
  sub_plot_id  uuid not null,
  survey_date  date not null default ((now() at time zone 'Asia/Bangkok')::date),
  note         text,
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint height_surveys_sub_plot_fkey foreign key (sub_plot_id, plant_id)
    references public.sub_plots (id, plant_id) on delete cascade
);

create table if not exists public.height_points (
  id          uuid primary key default gen_random_uuid(),
  survey_id   uuid not null references public.height_surveys (id) on delete cascade,
  lng         double precision not null check (lng between -180 and 180),
  lat         double precision not null check (lat between -90 and 90),
  height_m    numeric(4, 2) not null check (height_m >= 0 and height_m <= 8),
  accuracy_m  numeric(7, 1),           -- ความแม่นยำ GPS (เมตร) · null = ปักหมุดเอง
  source      text not null default 'gps' check (source in ('gps', 'pin')),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);

create index if not exists height_surveys_sub_plot_idx on public.height_surveys (sub_plot_id, survey_date desc);
create index if not exists height_points_survey_idx on public.height_points (survey_id);

alter table public.height_surveys enable row level security;
alter table public.height_points  enable row level security;

drop policy if exists "height_surveys: read" on public.height_surveys;
create policy "height_surveys: read" on public.height_surveys for select to authenticated using (true);

drop policy if exists "height_surveys: insert" on public.height_surveys;
create policy "height_surveys: insert" on public.height_surveys for insert to authenticated
  with check (public.can_write_plant(plant_id) and created_by = (select auth.uid()));

drop policy if exists "height_surveys: update" on public.height_surveys;
create policy "height_surveys: update" on public.height_surveys for update to authenticated
  using (public.is_admin_or_owner() or created_by = (select auth.uid()))
  with check (public.can_write_plant(plant_id));

drop policy if exists "height_surveys: delete" on public.height_surveys;
create policy "height_surveys: delete" on public.height_surveys for delete to authenticated
  using (public.is_admin_or_owner() or created_by = (select auth.uid()));

drop policy if exists "height_points: read" on public.height_points;
create policy "height_points: read" on public.height_points for select to authenticated using (true);

-- เพิ่ม/ลบจุดได้ถ้ามีสิทธิ์เขียน Plant ของรอบสำรวจนั้น
drop policy if exists "height_points: insert" on public.height_points;
create policy "height_points: insert" on public.height_points for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (select 1 from public.height_surveys s
                where s.id = survey_id and public.can_write_plant(s.plant_id))
  );

drop policy if exists "height_points: delete" on public.height_points;
create policy "height_points: delete" on public.height_points for delete to authenticated
  using (
    public.is_admin_or_owner() or created_by = (select auth.uid())
  );

notify pgrst, 'reload schema';
