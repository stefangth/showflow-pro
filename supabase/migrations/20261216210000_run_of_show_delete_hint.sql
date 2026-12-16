-- Run of show: the date delete guard's hint now names an action that exists.
-- The editor gained Clear all rows (More menu), so the hint says to clear the rows in the
-- run of show instead of "clear its running order". Body unchanged otherwise; redefined
-- from 20261215132624_run_of_show_schema.sql with the same signature and grants.
create or replace function public.guard_show_date_run_of_show_delete()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sheet uuid;
begin
  if coalesce(current_setting('showflow.bulk_delete', true), '') = 'on' then
    return old;
  end if;
  select id into v_sheet from public.run_of_show_sheets where show_date_id = old.id for update;
  if v_sheet is not null
     and exists (select 1 from public.run_of_show_rows where sheet_id = v_sheet) then
    raise exception 'run_of_show_not_empty'
      using errcode = 'P0001',
            hint = 'This date has a run of show. Cancel the date instead, or clear its rows in the run of show first.';
  end if;
  return old;
end;
$$;

revoke all on function public.guard_show_date_run_of_show_delete() from public, anon, authenticated;
