-- Let the bulk deleters remove issued hire order dates.
--
-- enforce_hire_order_date_immutability (20260724130000) refuses any write to the dates
-- of an issued or countersigned hire order. wipe_demo_org deletes hire_order_dates
-- before hire_orders, so a demo reset failed with "issued hire order dates are
-- immutable" as soon as the demo org held an issued order with date rows (the demo-ops
-- edge function answered 500).
--
-- The bulk deleters (wipe_demo_org, delete_org) already set the transaction-local
-- switch showflow.bulk_delete, and the run of show guards honour it. This guard now does
-- the same, for DELETE only: inserts and updates on issued dates stay refused, and a
-- plain delete outside a bulk deleter is still refused.
create or replace function public.enforce_hire_order_date_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_ids uuid[];
begin
  if tg_op = 'DELETE'
     and coalesce(current_setting('showflow.bulk_delete', true), '') = 'on' then
    return old;
  end if;

  if tg_op = 'INSERT' then
    v_parent_ids := array[new.hire_order_id];
  elsif tg_op = 'DELETE' then
    v_parent_ids := array[old.hire_order_id];
  else
    v_parent_ids := array[old.hire_order_id, new.hire_order_id];
  end if;

  if exists (
    select 1
    from public.hire_orders ho
    where ho.id = any(v_parent_ids)
      and ho.status in ('issued', 'countersigned')
  ) then
    raise exception 'issued hire order dates are immutable';
  end if;

  return coalesce(new, old);
end;
$$;
