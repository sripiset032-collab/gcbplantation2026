-- Step 49: สาเหตุที่งานล่าช้า / ไม่ได้ตามแผน ในรายงานผลงาน (รันซ้ำได้)
alter table public.crop_task_reports add column if not exists delay_cause text;
comment on column public.crop_task_reports.delay_cause is 'สาเหตุที่ล่าช้า/ไม่ได้ตามแผน (ฝนตก, เครื่องจักรเสีย, คนไม่พอ ...)';
select 'step49 OK' as status;
