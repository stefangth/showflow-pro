-- Regional date and time formats.
--
-- Two choices decide how dates and clock times are written: the date order
-- (day, month or year first) and the clock (24 or 12 hour).
--   * Workspace format: app_settings key `org_date_format`, value
--     {"date_order": "dmy"|"mdy"|"ymd", "clock": "h23"|"h12"}. No row means
--     day first, 24 hour (the format every workspace had before this change).
--   * Personal format: the two nullable profile columns below. Null means
--     "same as the workspace", so a person who never picks follows it.
-- Screens and emails to one person use the personal format, else the workspace
-- one; contracts and share links use the workspace format.

alter table public.profiles add column date_order text;
alter table public.profiles add column clock text;

alter table public.profiles add constraint profiles_date_order_check
  check (date_order is null or date_order in ('dmy', 'mdy', 'ymd'));
alter table public.profiles add constraint profiles_clock_check
  check (clock is null or clock in ('h23', 'h12'));

comment on column public.profiles.date_order is 'Chosen date order: dmy, mdy or ymd. Null: the workspace format (app_settings org_date_format).';
comment on column public.profiles.clock is 'Chosen clock: h23 (24 hour) or h12 (12 hour). Null: the workspace format (app_settings org_date_format).';
