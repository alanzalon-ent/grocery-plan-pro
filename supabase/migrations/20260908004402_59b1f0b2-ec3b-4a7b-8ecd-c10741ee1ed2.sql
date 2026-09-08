CREATE OR REPLACE FUNCTION public.admin_change_order_status(p_order_id uuid, p_next order_status, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_current public.order_status;
  v_target public.order_status;
  v_allowed boolean := false;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select status into v_current from public.orders where id = p_order_id for update;
  if v_current is null then raise exception 'NOT_FOUND'; end if;

  if p_next = 'cancelled' then raise exception 'USE_CANCEL_FUNCTION'; end if;

  v_target := p_next;

  -- Compatibility: older cached clients still send the retired 'confirmed'
  -- step when accepting a pending order. Store it as 'preparing'.
  if v_current = 'pending' and p_next = 'confirmed' then
    v_target := 'preparing';
  end if;

  v_allowed := (v_current = 'pending'   and v_target = 'preparing')
            or (v_current = 'confirmed' and v_target = 'preparing')
            or (v_current = 'confirmed' and v_target = 'ready')
            or (v_current = 'preparing' and v_target = 'ready')
            or (v_current = 'ready'     and v_target = 'completed');

  if not v_allowed then raise exception 'INVALID_TRANSITION'; end if;

  update public.orders set status = v_target where id = p_order_id and status = v_current;
  if not found then raise exception 'INVALID_TRANSITION'; end if;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (p_order_id, v_target, nullif(trim(coalesce(p_note,'')), ''), auth.uid());

  return jsonb_build_object('status', v_target);
end; $function$;