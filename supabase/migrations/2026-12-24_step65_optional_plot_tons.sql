-- =============================================================================
-- GCB Plantation ขั้นที่ 65: ใบขายหลายแปลง ไม่บังคับใส่ตันของแต่ละแปลง
--   - ใส่เฉพาะน้ำหนักรวม แล้วเว้นตันรายแปลงได้ (บางแปลงหรือทุกแปลง)
--   - แปลงที่เว้นไว้: ระบบแบ่งน้ำหนักที่เหลือให้ และทำเครื่องหมายว่าเป็น "ค่าประมาณ" (tons_estimated)
--       แบ่งตามไร่ที่ตัด (ถ้าใส่ไร่ครบทุกแปลงที่เว้น) → ไม่ครบใช้พื้นที่แปลง → ไม่มีพื้นที่ใช้หารเท่ากัน
--   - แก้ไร่ที่ตัดภายหลัง (วาดพื้นที่ตัด / รวมคำขอตัด) ระบบแบ่งใหม่ให้เฉพาะแปลงที่เป็นค่าประมาณ
--   - ยอดรวมของใบขายไม่เปลี่ยน · ตันที่ใส่เองไม่ถูกแตะ
-- ต้องรัน SQL ขั้นที่ 24b มาก่อน (รันไปแล้ว) · รันซ้ำได้ ไม่ลบข้อมูลเดิม
-- =============================================================================

alter table public.delivery_plots
  add column if not exists tons_estimated boolean not null default false;

-- 1) แบ่งน้ำหนักที่เหลือให้แปลงที่ไม่ได้ใส่ตัน -----------------------------------------
create or replace function public.estimate_delivery_plots(p_delivery uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_net numeric;
  v_known numeric;
  v_n integer;
  v_all_rai boolean;
  v_all_area boolean;
  v_rest numeric;
begin
  select net_weight_tons into v_net from public.deliveries where id = p_delivery;
  select coalesce(sum(x.tons) filter (where not x.tons_estimated), 0),
         count(*) filter (where x.tons_estimated),
         bool_and(coalesce(x.rai, 0) > 0) filter (where x.tons_estimated),
         bool_and(coalesce(s.area_rai, 0) > 0) filter (where x.tons_estimated)
    into v_known, v_n, v_all_rai, v_all_area
    from public.delivery_plots x
    join public.sub_plots s on s.id = x.sub_plot_id
   where x.delivery_id = p_delivery;
  if coalesce(v_n, 0) = 0 then
    return;
  end if;

  v_rest := v_net - v_known;
  if v_rest < v_n * 0.001 then
    raise exception 'ตันของแปลงที่ใส่ไว้รวมกันได้ % ตัน ไม่เหลือน้ำหนักให้แปลงที่เว้นไว้ (น้ำหนักสุทธิ % ตัน)', v_known, v_net;
  end if;

  with w as (
    select x.sub_plot_id,
           case when v_all_rai then x.rai when v_all_area then s.area_rai else 1 end as weight
      from public.delivery_plots x
      join public.sub_plots s on s.id = x.sub_plot_id
     where x.delivery_id = p_delivery and x.tons_estimated
  ), part as (
    select w.sub_plot_id,
           greatest(round(v_rest * w.weight / sum(w.weight) over (), 3), 0.001) as t,
           row_number() over (order by w.weight desc, w.sub_plot_id) as rn
      from w
  ), fixed as (
    -- เศษจากการปัดทศนิยมลงที่แปลงใหญ่สุด เพื่อให้ผลรวมเท่าน้ำหนักสุทธิพอดี
    select part.sub_plot_id,
           part.t + case when part.rn = 1 then v_rest - sum(part.t) over () else 0 end as t
      from part
  )
  update public.delivery_plots x
     set tons = fixed.t
    from fixed
   where x.delivery_id = p_delivery and x.sub_plot_id = fixed.sub_plot_id;
end;
$$;
revoke all on function public.estimate_delivery_plots(uuid) from public, anon, authenticated;

-- 2) ค่าหญ้าอัตโนมัติของแปลงที่เป็นค่าประมาณ: เขียนกำกับไว้ในรายละเอียด (ยอดรวมเท่าเดิม) --------
create or replace function public.label_estimated_grass(p_delivery uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.grass_sync', '1', true);
  update public.expenses e
     set description = replace(e.description, ' · แบ่งหลายแปลง', ' · แบ่งหลายแปลง (ตันประมาณ)')
    from public.delivery_plots x
   where e.delivery_id = p_delivery and x.delivery_id = p_delivery
     and x.sub_plot_id = e.sub_plot_id and x.tons_estimated
     and e.description not like '%(ตันประมาณ)%';
  perform set_config('app.grass_sync', '', true);
end;
$$;
revoke all on function public.label_estimated_grass(uuid) from public, anon, authenticated;

-- 3) บันทึกแปลงของใบขาย: tons ว่าง (null) = ให้ระบบประมาณ -------------------------------
create or replace function public.set_delivery_plots(p_delivery uuid, p_plots jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_total numeric;
  v_main uuid;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  select * into d from public.deliveries where id = p_delivery;
  if not found then
    raise exception 'ไม่พบรายการขาย';
  end if;
  if not public.can_write_plant(d.plant_id)
     or (not public.is_admin_or_owner() and d.created_by is distinct from auth.uid()) then
    raise exception 'ไม่มีสิทธิ์แก้แปลงของรายการขายนี้';
  end if;
  if p_plots is null or jsonb_typeof(p_plots) <> 'array' then
    p_plots := '[]'::jsonb;
  end if;

  delete from public.delivery_plots where delivery_id = d.id;

  if jsonb_array_length(p_plots) > 1 then
    insert into public.delivery_plots (delivery_id, sub_plot_id, plant_id, tons, rai, tons_estimated)
    select d.id, (x ->> 'sub_plot_id')::uuid, d.plant_id,
           coalesce(round(nullif(x ->> 'tons', '')::numeric, 3), 0.001),
           round(nullif(x ->> 'rai', '')::numeric, 2),
           nullif(x ->> 'tons', '') is null
    from jsonb_array_elements(p_plots) x;

    perform public.estimate_delivery_plots(d.id);

    select sum(tons) into v_total from public.delivery_plots where delivery_id = d.id;
    if abs(v_total - d.net_weight_tons) > 0.001 then
      raise exception 'ตันของแต่ละแปลงรวมกันได้ % ตัน ไม่เท่าน้ำหนักสุทธิ % ตัน', v_total, d.net_weight_tons;
    end if;

    select sub_plot_id into v_main from public.delivery_plots
      where delivery_id = d.id order by tons desc, sub_plot_id limit 1;
    if v_main is distinct from d.sub_plot_id then
      update public.deliveries set sub_plot_id = v_main where id = d.id;
    end if;
  end if;

  perform public.sync_grass_cost(d.id);
  perform public.label_estimated_grass(d.id);
  perform public.sync_delivery_harvest(d.id);
end;
$$;
revoke all on function public.set_delivery_plots(uuid, jsonb) from public, anon;
grant execute on function public.set_delivery_plots(uuid, jsonb) to authenticated;

-- 4) ไร่ที่ตัดเปลี่ยนภายหลัง (ขั้นที่ 55 / 63) → แบ่งตันประมาณใหม่ + ค่าหญ้ารายแปลงตาม -----------
create or replace function public.delivery_plots_reestimate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.delivery_plots x where x.delivery_id = new.delivery_id and x.tons_estimated) then
    perform public.estimate_delivery_plots(new.delivery_id);
    perform public.sync_grass_cost(new.delivery_id);
    perform public.label_estimated_grass(new.delivery_id);
  end if;
  return null;
end;
$$;
revoke all on function public.delivery_plots_reestimate() from public, anon, authenticated;

drop trigger if exists delivery_plots_reestimate on public.delivery_plots;
create trigger delivery_plots_reestimate
  after update of rai on public.delivery_plots
  for each row when (old.rai is distinct from new.rai)
  execute function public.delivery_plots_reestimate();

notify pgrst, 'reload schema';
select 'step65 OK' as result;
