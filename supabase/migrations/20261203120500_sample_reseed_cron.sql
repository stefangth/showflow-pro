-- Shared sample workspace, part 6: provisioning RPC and the nightly reseed cron.
--
-- provision_sample_org creates one sample org (kind, lang) with its synthetic artist
-- membership, entitlements and sample_state row. The sample-ops edge function creates the
-- synthetic auth user first (banned, never signs in) and passes its id here. The switch
-- showflow.sample_write is set around the writes and restored, as reseed_sample_org does.
-- It refuses when a sample for (kind, lang) already exists; skipping existing pairs is the
-- edge function's job.

create or replace function public.provision_sample_org(
  p_kind text,
  p_lang text,
  p_artist_user_id uuid,
  p_features text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev text := coalesce(current_setting('showflow.sample_write', true), 'off');
  v_org uuid;
  v_name text;
  v_artist text;
  f text;
begin
  if p_kind not in ('production', 'staffing') then
    raise exception 'provision_sample_org refused: unknown kind %', p_kind
      using errcode = 'raise_exception';
  end if;
  if p_lang not in ('en', 'de') then
    raise exception 'provision_sample_org refused: unknown lang %', p_lang
      using errcode = 'raise_exception';
  end if;
  if exists (select 1 from public.organizations where sample_kind = p_kind and sample_lang = p_lang) then
    raise exception 'provision_sample_org refused: a % % sample already exists', p_kind, p_lang
      using errcode = 'raise_exception';
  end if;

  v_name := case p_kind when 'production' then 'Theater am Ring' else 'Crew & Co Event Staffing' end;
  v_artist := case p_kind when 'production' then 'Lena Hoffmann' else 'Mila Schröder' end;

  perform set_config('showflow.sample_write', 'on', true);

  insert into public.organizations (name, slug, status, org_kind, sample_kind, sample_lang)
  values (v_name, 'sample-' || p_kind || '-' || p_lang, 'active', p_kind, p_kind, p_lang)
  returning id into v_org;

  foreach f in array coalesce(p_features, '{}') loop
    insert into public.org_entitlements (org_id, feature, enabled)
    values (v_org, f, true)
    on conflict (org_id, feature) do update set enabled = true;
  end loop;

  insert into public.org_memberships (org_id, user_id, role)
  values (v_org, p_artist_user_id, 'artist');

  insert into public.sample_state (org_id, artist_user_id, artist_name)
  values (v_org, p_artist_user_id, v_artist);

  perform set_config('showflow.sample_write', v_prev, true);
  return v_org;
end;
$$;

revoke all on function public.provision_sample_org(text, text, uuid, text[]) from public, anon, authenticated;
grant execute on function public.provision_sample_org(text, text, uuid, text[]) to service_role;

-- ── Nightly reseed (03:41 UTC), same dispatch pattern as health-rollup ─────
do $$ begin
  perform cron.unschedule(jobname) from cron.job where jobname = 'sample-reseed';
exception when others then null; end $$;

select cron.schedule('sample-reseed', '41 3 * * *', $$
  with r as (select net.http_post(url:=private.functions_base_url() || '/functions/v1/sample-ops',
    headers:=jsonb_build_object('Content-Type','application/json','X-Cron-Secret', private.cron_secret()),
    body:='{"action":"reseed"}'::jsonb, timeout_milliseconds:=90000) as request_id)
  insert into public.cron_health_dispatch (job_name, request_id) select 'sample-reseed', request_id from r;
$$);
