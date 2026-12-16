-- Run of show A2, part 2: share link tokens are stored hashed
-- (plan docs/superpowers/plans/2026-12-16-run-of-show-link-columns.md, contracts
-- "Database" and "Migrations and their order").
--
-- run_of_show_share_links keeps only token_hash = lowercase hex SHA-256 of the UTF-8 raw
-- token. The raw token leaves the server once, in the link_create answer of
-- run-of-show-ops; run-of-show-view hashes the presented token (hashShareToken in
-- supabase/functions/_shared/shareLinks.ts) and looks the link up by token_hash.
--   * run_of_show_share_token_hash(p_token) = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
--     (PostgreSQL's built-in sha256, no pgcrypto). Immutable; service_role only.
--     Shared vector: repeat('0123456789abcdef', 4) hashes to
--     a8ae6e6ee929abea3afcfc5258c8ccd6f85273e0d4626d26c7279f3250f77c8e.
--   * token_hash text not null, check run_of_show_share_links_token_hash_shape
--     (^[0-9a-f]{64}$), unique index run_of_show_share_links_token_hash_key. Its default
--     hashes two random uuids nobody ever sees: a direct insert gets an unusable link, so
--     fixtures keep working.
--   * token is dropped with its unique constraint and default. No plaintext remains.
--   * Column privileges: authenticated (editors, under the unchanged RLS policy) may
--     select every column except token_hash. service_role keeps everything; anon stays
--     revoked.
-- Existing links keep working: their hash is computed from the stored token once, in a
-- single update that logs and returns nothing. It runs with showflow.sample_write on so
-- zz_sample_readonly_guard lets it reach a read-only sample org, and switches it back off.
--
-- Irreversible by design: the plaintext tokens are gone, so rolling this back means
-- revoking every link made before it (re-adding a token column cannot restore them).
-- 20261216220000_run_of_show_share_link_columns.sql can be rolled back alone without
-- touching this migration, and the reverse.

-- ── 1. Hash function ──────────────────────────────────────────────────────────
create or replace function public.run_of_show_share_token_hash(p_token text)
returns text
language sql
immutable
strict
set search_path = public
as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

revoke all on function public.run_of_show_share_token_hash(text) from public, anon, authenticated;
grant execute on function public.run_of_show_share_token_hash(text) to service_role;

-- ── 2. token_hash, filled from the stored tokens ─────────────────────────────
alter table public.run_of_show_share_links add column token_hash text;

do $$
begin
  perform set_config('showflow.sample_write', 'on', true);

  update public.run_of_show_share_links
     set token_hash = public.run_of_show_share_token_hash(token);

  perform set_config('showflow.sample_write', '', true);
end;
$$;

alter table public.run_of_show_share_links
  alter column token_hash set not null,
  alter column token_hash set default
    encode(sha256(convert_to(replace(gen_random_uuid()::text, '-', '')
                             || replace(gen_random_uuid()::text, '-', ''), 'UTF8')), 'hex'),
  add constraint run_of_show_share_links_token_hash_shape
    check (token_hash ~ '^[0-9a-f]{64}$');

create unique index run_of_show_share_links_token_hash_key
  on public.run_of_show_share_links(token_hash);

-- ── 3. Drop the plaintext token (its unique constraint and default go with it) ─
alter table public.run_of_show_share_links drop column token;

-- ── 4. Column privileges ─────────────────────────────────────────────────────
revoke select on public.run_of_show_share_links from authenticated;
grant select (id, org_id, sheet_id, name, columns, kind, share_files, expires_at, revoked_at,
              created_by, created_at)
  on public.run_of_show_share_links to authenticated;
revoke all on public.run_of_show_share_links from anon;
