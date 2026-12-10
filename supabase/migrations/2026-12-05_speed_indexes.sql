-- GCB Plantation · step 18 · ดัชนี (index) ช่วยให้รายการเรียงตามวันที่โหลดเร็วขึ้น
-- รันซ้ำได้ ไม่ลบหรือแก้ข้อมูลใด ๆ

-- รายการค่าใช้จ่าย / ส่งมอบ (ทุก Plant) เรียงวันที่ล่าสุดก่อน
create index if not exists expenses_date_created_idx
  on public.expenses (expense_date desc, created_at desc);
create index if not exists deliveries_date_created_idx
  on public.deliveries (delivery_date desc, created_at desc);

-- กิจกรรมล่าสุด (หน้า "กิจกรรม" เรียงตามเวลาบันทึก)
create index if not exists activities_created_idx
  on public.activities (created_at desc);

-- ปฏิทินงานแปลง: ค้นบันทึกงานตามรอบปลูก และตามแปลงย่อย
create index if not exists crop_task_logs_cycle_idx
  on public.crop_task_logs (cycle_start);
create index if not exists crop_task_logs_sub_plot_idx
  on public.crop_task_logs (sub_plot_id);

-- ให้ฐานข้อมูลอัปเดตสถิติ เพื่อเลือกใช้ดัชนีได้ถูก
analyze public.expenses;
analyze public.deliveries;
analyze public.activities;
analyze public.crop_task_logs;
analyze public.sub_plots;
