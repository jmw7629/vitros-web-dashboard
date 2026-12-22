-- Read-only reporting link from Microsoft SQL Server (or Power BI / Excel) into the
-- VITROS PostgreSQL database. Run once as the database owner (postgres) on the
-- company VM, e.g.  psql "$POSTGRES_ADMIN_URL" -f sql-server-reporting.sql
--
-- What it does
--   * schema `reporting` with one read-only view per reporting table that exists;
--   * login role `vitros_reporting` that can read only those views.
-- Views run with the owner's rights, so they work under the app's row-level
-- security without granting the reporting login any access to the base tables,
-- functions, auth data or secrets. Nothing here can write to the database.
--
-- The password is never in this file. After running it, set one interactively:
--   psql "$POSTGRES_ADMIN_URL" -c '\password vitros_reporting'
-- Re-running the script is safe; it refreshes the views.

begin;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'vitros_reporting') then
    create role vitros_reporting login nosuperuser nocreatedb nocreaterole noinherit noreplication;
  end if;
end
$$;

alter role vitros_reporting set default_transaction_read_only = on;
alter role vitros_reporting set statement_timeout = '60s';
alter role vitros_reporting connection limit 10;

create schema if not exists reporting;
revoke all on schema reporting from public;
revoke all on schema public from vitros_reporting;
grant usage on schema reporting to vitros_reporting;

do $$
declare
  t text;
  reporting_tables text[] := array[
    'stock',                     -- stock master / on-hand projection
    'audit_log',                 -- actor, time, before/after for every material write
    'part_master_events',
    'rem_analyzers',             -- REM Kanban units and stage progress
    'rem_progress_events',
    'rem_tracker_weekly',
    'rem_build_plan',
    'rem_targets',
    'rem_staff',
    'rem_weekly_notes',
    'rem_lvcc',
    'rem_operational_records',
    'cycle_count_sessions',
    'cycle_results',
    'kits',
    'kit_components'
  ];
begin
  foreach t in array reporting_tables loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('create or replace view reporting.%I as select * from public.%I', t, t);
      execute format('revoke all on reporting.%I from public', t);
      execute format('grant select on reporting.%I to vitros_reporting', t);
      raise notice 'reporting.% exposed', t;
    else
      raise notice 'public.% not present; skipped', t;
    end if;
  end loop;
end
$$;

commit;
