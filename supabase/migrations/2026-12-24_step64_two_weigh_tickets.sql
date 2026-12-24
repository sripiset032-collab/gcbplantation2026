-- Step 64: แนบใบตั๋วชั่งได้ 2 ใบต่อ 1 ใบส่งมอบ
-- เพิ่มคอลัมน์เดียว ไม่แตะข้อมูลเดิม · ใบชั่งเดิมยังอยู่เป็นใบที่ 1 · สิทธิ์เดิมทุกอย่าง · รันซ้ำได้
alter table public.deliveries
  add column if not exists weighbridge_ticket_url_2 text;

notify pgrst, 'reload schema';

select 'step64 OK' as result;
