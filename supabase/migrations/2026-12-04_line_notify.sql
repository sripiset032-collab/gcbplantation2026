-- =============================================================================
-- GCB Plantation ขั้นที่ 13: แจ้งเตือนการขายเข้ากลุ่ม LINE (LINE Messaging API)
-- รันซ้ำได้
-- =============================================================================

-- กลุ่ม LINE ที่เชื่อมไว้ (มีได้กลุ่มเดียว)
-- อ่าน/เขียนผ่านเซิร์ฟเวอร์ของแอปเท่านั้น (service key) จึงเปิด RLS โดยไม่มี policy
create table if not exists public.line_settings (
  id                    smallint primary key default 1 check (id = 1),
  group_id              text,
  group_name            text,
  linked_at             timestamptz,
  link_code             text,
  link_code_expires_at  timestamptz,
  updated_at            timestamptz not null default now()
);
insert into public.line_settings (id) values (1) on conflict (id) do nothing;

alter table public.line_settings enable row level security;
revoke all on public.line_settings from anon, authenticated;

-- กันส่ง LINE ซ้ำต่อ 1 รายการส่งมอบ
alter table public.deliveries add column if not exists line_notified_at timestamptz;

select 'พร้อมใช้งาน LINE แล้ว' as "ผลลัพธ์";
