-- =============================================================================
-- GCB Plantation ขั้นที่ 17b: งานวนหลังตัด (รอบตัด / ratoon)
-- ต้องรัน step17-crop-tasks.sql มาก่อน · รันซ้ำได้
-- =============================================================================

-- งานไหนวนกลับมาหลังตัด (ตั้งต้น: รดน้ำครั้งที่ 3–5 · ผู้บริหารแก้ได้ในหน้าปฏิทินงาน)
alter table public.crop_task_templates add column if not exists repeat_after_cut boolean not null default false;
do $$
begin
  -- ตั้งค่าเริ่มต้นครั้งแรกเท่านั้น (ถ้ายังไม่มีงานไหนถูกติ๊กไว้)
  if not exists (select 1 from public.crop_task_templates where repeat_after_cut) then
    update public.crop_task_templates set repeat_after_cut = true where code in ('W3', 'W4', 'W5');
  end if;
end $$;

-- วันที่ตัดล่าสุดของแปลงย่อย: ถ้าหลังวันเพาะปลูก ปฏิทินจะนับรอบใหม่จากวันนี้
alter table public.sub_plots add column if not exists last_cut_date date;

-- บันทึกการตัด: พนักงานทำได้เฉพาะ Plant ที่ได้รับมอบหมาย (ไม่ต้องให้สิทธิ์แก้แปลงย่อยทั้งแถว)
create or replace function public.record_sub_plot_cut(p_ids uuid[], p_date date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_date is not null and p_date > (now() at time zone 'Asia/Bangkok')::date then
    raise exception 'วันที่ตัดต้องไม่เกินวันนี้';
  end if;
  if exists (
    select 1 from public.sub_plots s
    where s.id = any (p_ids) and not public.can_write_plant(s.plant_id)
  ) then
    raise exception 'คุณบันทึกได้เฉพาะแปลงใน Plant ที่ได้รับมอบหมายเท่านั้น';
  end if;
  if p_date is not null and exists (
    select 1 from public.sub_plots s
    where s.id = any (p_ids) and (s.planting_date is null or p_date <= s.planting_date)
  ) then
    raise exception 'วันที่ตัดต้องหลังวันเพาะปลูก และแปลงต้องมีวันเพาะปลูกก่อน';
  end if;

  update public.sub_plots set last_cut_date = p_date where id = any (p_ids);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.record_sub_plot_cut(uuid[], date) from public, anon;
grant execute on function public.record_sub_plot_cut(uuid[], date) to authenticated;

select 'พร้อมใช้งานรอบตัดแล้ว · งานที่วนหลังตัด: ' || coalesce(string_agg(name, ', ' order by sort_order), '-') as "ผลลัพธ์"
from public.crop_task_templates where repeat_after_cut and active;
