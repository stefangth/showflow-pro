-- Run of show history: the edit summary counts column visibility and column moves.
--
-- The walkthrough of 2026-12-17 found that an edit session in which built-in columns
-- were renamed, hidden and moved was summarized only as "renamed Clock".
-- run_of_show_snapshot_diff now also returns:
--   columns_hidden, columns_shown  columns (department and built-in) whose visibility
--                                  flipped between the two states
--   columns_moved                  columns outside one longest run that kept its order,
--                                  over both effective orders (run_of_show_effective_order)
-- Verbatim from 20261216230000_run_of_show_history.sql (the newest definition) plus those
-- three. Summaries already stored keep what they had. The 20261216231500 hardening revoked
-- execute from every role; create or replace keeps that, so no grant is repeated here.

create or replace function public.run_of_show_snapshot_diff(a jsonb, b jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_added int;
  v_removed int;
  v_titles int;
  v_lengths int;
  v_kinds int;
  v_timed int;
  v_artists int;
  v_cells jsonb;
  v_cols_added int;
  v_cols_removed int;
  v_cols_renamed int;
  v_renamed jsonb;
  v_ids text[];
  v_titles_b text[];
  v_seq int[];
  v_len int[];
  v_prev int[];
  v_n int;
  v_best int := 0;
  v_end int := 0;
  v_keep boolean[];
  v_moved_count int := 0;
  v_moved jsonb := '[]'::jsonb;
  i int;
  j int;
  v_cols_hidden int;
  v_cols_shown int;
  v_order_a text[];
  v_order_b text[];
  v_cseq int[];
  v_clen int[];
  v_cbest int := 0;
  v_cols_moved int := 0;
begin
  -- Rows
  with ra as (
    select r->>'id' as id, r from jsonb_array_elements(coalesce(a->'rows', '[]'::jsonb)) r
  ), rb as (
    select r->>'id' as id, r from jsonb_array_elements(coalesce(b->'rows', '[]'::jsonb)) r
  ), both_rows as (
    select ra.r as ar, rb.r as br from ra join rb using (id)
  )
  select
    (select count(*) from rb where not exists (select 1 from ra where ra.id = rb.id)),
    (select count(*) from ra where not exists (select 1 from rb where rb.id = ra.id)),
    (select count(*) from both_rows where ar->'title' is distinct from br->'title'),
    (select count(*) from both_rows where ar->'duration_seconds' is distinct from br->'duration_seconds'),
    (select count(*) from both_rows where ar->'kind' is distinct from br->'kind'),
    (select count(*) from both_rows where ar->'timed' is distinct from br->'timed'),
    (select count(*) from both_rows
      where coalesce(ar->'artist_ids', '[]'::jsonb) is distinct from coalesce(br->'artist_ids', '[]'::jsonb)),
    (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
       select k, count(*) as n
         from both_rows,
              lateral (select jsonb_object_keys(coalesce(ar->'cells', '{}'::jsonb))
                        union
                       select jsonb_object_keys(coalesce(br->'cells', '{}'::jsonb))) keys(k)
        where coalesce(ar->'cells'->>k, '') <> coalesce(br->'cells'->>k, '')
        group by k) c)
  into v_added, v_removed, v_titles, v_lengths, v_kinds, v_timed, v_artists, v_cells;

  -- Moved: rows in both, in a's order, mapped to their rank in b. The rows outside one
  -- longest increasing run moved. n is at most 300, so the quadratic search is cheap.
  with ra as (
    select r->>'id' as id,
           row_number() over (order by (r->>'position')::int, ord) as pos
      from jsonb_array_elements(coalesce(a->'rows', '[]'::jsonb)) with ordinality t(r, ord)
  ), rb as (
    select r->>'id' as id, r->>'title' as title,
           row_number() over (order by (r->>'position')::int, ord) as pos
      from jsonb_array_elements(coalesce(b->'rows', '[]'::jsonb)) with ordinality t(r, ord)
  )
  select array_agg(rb.id order by ra.pos),
         array_agg(rb.title order by ra.pos),
         array_agg(rb.pos::int order by ra.pos)
    into v_ids, v_titles_b, v_seq
    from ra join rb using (id);

  v_n := coalesce(array_length(v_seq, 1), 0);
  if v_n > 1 then
    v_len := array_fill(1, array[v_n]);
    v_prev := array_fill(0, array[v_n]);
    for i in 1..v_n loop
      for j in 1..i - 1 loop
        if v_seq[j] < v_seq[i] and v_len[j] + 1 > v_len[i] then
          v_len[i] := v_len[j] + 1;
          v_prev[i] := j;
        end if;
      end loop;
      if v_len[i] > v_best then
        v_best := v_len[i];
        v_end := i;
      end if;
    end loop;
    v_keep := array_fill(false, array[v_n]);
    i := v_end;
    while i > 0 loop
      v_keep[i] := true;
      i := v_prev[i];
    end loop;
    v_moved_count := v_n - v_best;
    select coalesce(jsonb_agg(t.title order by t.pos), '[]'::jsonb)
      into v_moved
      from (select v_titles_b[k] as title, v_seq[k] as pos
              from generate_series(1, v_n) k
             where not v_keep[k]
             order by v_seq[k]
             limit 3) t;
  end if;

  -- Columns (department columns by key, then the four built-ins by typed label)
  with ca as (
    select c->>'key' as key, c->>'label' as label
      from jsonb_array_elements(coalesce(a->'columns', '[]'::jsonb)) c
  ), cb as (
    select c->>'key' as key, c->>'label' as label, ord
      from jsonb_array_elements(coalesce(b->'columns', '[]'::jsonb)) with ordinality t(c, ord)
  ), renames as (
    select cb.label, cb.ord as sort
      from ca join cb using (key)
     where ca.label is distinct from cb.label
    union all
    select b->'builtin_columns'->k.key->>'label', 1000 + k.ord
      from unnest(array['time', 'duration', 'title', 'artists']) with ordinality k(key, ord)
     where (a->'builtin_columns'->k.key->>'label') is distinct from (b->'builtin_columns'->k.key->>'label')
  )
  select
    (select count(*) from cb where not exists (select 1 from ca where ca.key = cb.key)),
    (select count(*) from ca where not exists (select 1 from cb where cb.key = ca.key)),
    (select count(*) from renames),
    (select coalesce(jsonb_agg(label order by sort), '[]'::jsonb)
       from (select label, sort from renames where label is not null order by sort limit 3) r)
  into v_cols_added, v_cols_removed, v_cols_renamed, v_renamed;

  -- Visibility: department columns by their visible flag, built-ins by
  -- builtin_columns.<key>.visible (missing means visible). Only columns in both states.
  with va as (
    select c->>'key' as key, coalesce((c->>'visible')::boolean, true) as visible
      from jsonb_array_elements(coalesce(a->'columns', '[]'::jsonb)) c
    union all
    select k, coalesce((a->'builtin_columns'->k->>'visible')::boolean, true)
      from unnest(array['time', 'duration', 'title', 'artists']) k
  ), vb as (
    select c->>'key' as key, coalesce((c->>'visible')::boolean, true) as visible
      from jsonb_array_elements(coalesce(b->'columns', '[]'::jsonb)) c
    union all
    select k, coalesce((b->'builtin_columns'->k->>'visible')::boolean, true)
      from unnest(array['time', 'duration', 'title', 'artists']) k
  )
  select count(*) filter (where va.visible and not vb.visible),
         count(*) filter (where not va.visible and vb.visible)
    into v_cols_hidden, v_cols_shown
    from va join vb using (key);

  -- Column moves: both effective orders, limited to the keys in both, and the keys
  -- outside one longest increasing run moved (the same method as rows; at most 16 keys).
  v_order_a := public.run_of_show_effective_order(a->'column_order',
    array(select c->>'key' from jsonb_array_elements(coalesce(a->'columns', '[]'::jsonb)) c));
  v_order_b := public.run_of_show_effective_order(b->'column_order',
    array(select c->>'key' from jsonb_array_elements(coalesce(b->'columns', '[]'::jsonb)) c));
  select array_agg(array_position(v_order_b, k) order by o)
    into v_cseq
    from unnest(v_order_a) with ordinality t(k, o)
   where k = any(v_order_b);
  v_n := coalesce(array_length(v_cseq, 1), 0);
  if v_n > 1 then
    v_clen := array_fill(1, array[v_n]);
    for i in 1..v_n loop
      for j in 1..i - 1 loop
        if v_cseq[j] < v_cseq[i] and v_clen[j] + 1 > v_clen[i] then
          v_clen[i] := v_clen[j] + 1;
        end if;
      end loop;
      v_cbest := greatest(v_cbest, v_clen[i]);
    end loop;
    v_cols_moved := v_n - v_cbest;
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'rows_added', nullif(v_added, 0),
    'rows_removed', nullif(v_removed, 0),
    'rows_moved', nullif(v_moved_count, 0),
    'titles', nullif(v_titles, 0),
    'lengths', nullif(v_lengths, 0),
    'kinds', nullif(v_kinds, 0),
    'timed', nullif(v_timed, 0),
    'artists', nullif(v_artists, 0),
    'cells', nullif(v_cells, '{}'::jsonb),
    'columns_added', nullif(v_cols_added, 0),
    'columns_removed', nullif(v_cols_removed, 0),
    'columns_renamed', nullif(v_cols_renamed, 0),
    'columns_hidden', nullif(v_cols_hidden, 0),
    'columns_shown', nullif(v_cols_shown, 0),
    'columns_moved', nullif(v_cols_moved, 0),
    'renamed', nullif(v_renamed, '[]'::jsonb),
    'moved', nullif(v_moved, '[]'::jsonb)));
end;
$$;
