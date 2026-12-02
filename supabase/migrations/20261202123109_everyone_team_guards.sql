-- Everyone team hardening (PR review on #397).
--
-- 1. Two different first active artists inserted at once could each see the other as
--    uncommitted, both skip team creation, and leave the org with no Everyone team. A
--    per-org transaction lock serializes that path; the second insert then sees the
--    committed team and joins it.
-- 2. casts UPDATE/INSERT RLS is column-agnostic, so a casts manager could write
--    auto_kind/auto_sync directly and turn the sync back on after set_everyone_manual.
--    A trigger now rejects any client write to these flags. Security-definer functions
--    run as the owner, not as authenticated/anon, so the sync triggers,
--    set_everyone_manual and the kind-change trigger still pass.

create or replace function public.everyone_sync_artist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cast uuid;
  v_sync boolean;
begin
  if new.status is distinct from 'active' then
    return new;
  end if;
  if not exists (select 1 from public.organizations where id = new.org_id and org_kind = 'staffing') then
    return new;
  end if;

  select id, auto_sync into v_cast, v_sync
  from public.casts where org_id = new.org_id and auto_kind = 'everyone';

  if v_cast is null then
    -- Serialize the "first active artist" decision per org. After the lock, re-read: a
    -- concurrent first artist may have committed the team while this one waited.
    perform pg_advisory_xact_lock(hashtext('everyone_team:' || new.org_id::text));
    select id, auto_sync into v_cast, v_sync
    from public.casts where org_id = new.org_id and auto_kind = 'everyone';
  end if;

  if v_cast is null then
    if exists (select 1 from public.artists
               where org_id = new.org_id and status = 'active' and id <> new.id) then
      return new;
    end if;
    v_cast := public.ensure_everyone_team(new.org_id);
    if v_cast is null then
      return new;
    end if;
  elsif not v_sync then
    return new;
  end if;

  insert into public.cast_members (cast_id, artist_id)
  values (v_cast, new.id)
  on conflict do nothing;
  return new;
end;
$$;

create or replace function public.guard_cast_auto_flags()
returns trigger
language plpgsql
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.auto_kind is not null or new.auto_sync then
      raise exception 'auto_kind and auto_sync are managed by the system' using errcode = '42501';
    end if;
  elsif new.auto_kind is distinct from old.auto_kind or new.auto_sync is distinct from old.auto_sync then
    raise exception 'auto_kind and auto_sync are managed by the system' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger guard_cast_auto_flags
  before insert or update on public.casts
  for each row execute function public.guard_cast_auto_flags();

revoke all on function public.guard_cast_auto_flags() from public, anon, authenticated;
grant execute on function public.guard_cast_auto_flags() to service_role;
