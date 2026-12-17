-- Run of show history: column visibility and moves in the edit summary
-- (20261217151000_run_of_show_history_column_summary.sql). run_of_show_snapshot_diff is
-- internal (no role may execute it), so this file calls it as postgres.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(7);

CREATE TEMP TABLE snaps (label text PRIMARY KEY, s jsonb);
INSERT INTO snaps VALUES
  ('base', '{"columns":[{"key":"a","label":"Audio","width":160,"visible":true},{"key":"b","label":"Light","width":160,"visible":false}],"builtin_columns":{},"column_order":[]}'),
  ('edited', '{"columns":[{"key":"a","label":"Audio","width":160,"visible":false},{"key":"b","label":"Light","width":160,"visible":true}],"builtin_columns":{"time":{"label":"Clock"},"title":{"label":"Cue"},"duration":{"visible":false}},"column_order":["title","time","duration","artists","b","a"]}');

CREATE TEMP TABLE diffs AS
  SELECT public.run_of_show_snapshot_diff((SELECT s FROM snaps WHERE label = 'base'), (SELECT s FROM snaps WHERE label = 'edited')) AS d;

SELECT is((SELECT (d->>'columns_hidden')::int FROM diffs), 2, 'a department column and a built-in were hidden');
SELECT is((SELECT (d->>'columns_shown')::int FROM diffs), 1, 'a department column was shown');
SELECT is((SELECT (d->>'columns_moved')::int FROM diffs), 2, 'Title and Light moved (the rest kept their order)');
SELECT is((SELECT (d->>'columns_renamed')::int FROM diffs), 2, 'two built-ins were renamed');
SELECT is((SELECT d->'renamed' FROM diffs), '["Clock", "Cue"]'::jsonb, 'their new labels, in column order');

SELECT is(public.run_of_show_snapshot_diff((SELECT s FROM snaps WHERE label = 'base'), (SELECT s FROM snaps WHERE label = 'base')),
  '{}'::jsonb, 'an unchanged state has an empty summary');
SELECT is((public.run_of_show_snapshot_diff('{"columns":[{"key":"a","label":"Audio","width":160,"visible":true}],"column_order":[]}',
  '{"columns":[{"key":"a","label":"Audio","width":160,"visible":true}],"column_order":["time","duration","title","artists","a"]}'))->'columns_moved',
  NULL, 'storing the default order explicitly is not a move');

SELECT * FROM finish();
ROLLBACK;
