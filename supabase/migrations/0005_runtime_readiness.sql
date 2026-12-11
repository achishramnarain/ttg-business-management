create or replace function ttg_runtime_status() returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with expected_tables(name) as (
    values
      ('profiles'),
      ('customers'),
      ('customer_contacts'),
      ('quotations'),
      ('quotation_items'),
      ('tasks'),
      ('appointments'),
      ('applications'),
      ('customer_documents'),
      ('agreements'),
      ('signatures'),
      ('installation_jobs'),
      ('billing_records'),
      ('activity_logs')
  ),
  table_state as (
    select
      count(*) = 14
      and bool_and(
        c.oid is not null
        and c.relrowsecurity
        and has_table_privilege('authenticated', c.oid, 'select')
      ) as ready
    from expected_tables e
    left join pg_class c
      on c.oid = to_regclass(format('public.%I', e.name))
  ),
  required_links as (
    select
      exists (
        select 1 from pg_constraint
        where conrelid = to_regclass('public.applications')
          and confrelid = to_regclass('public.quotations')
          and contype = 'f'
      )
      and exists (
        select 1 from pg_constraint
        where conrelid = to_regclass('public.quotation_items')
          and confrelid = to_regclass('public.quotations')
          and contype = 'f'
      )
      and exists (
        select 1 from pg_constraint
        where conrelid = to_regclass('public.tasks')
          and confrelid = to_regclass('public.customers')
          and contype = 'f'
      ) as ready
  )
  select case when table_state.ready and required_links.ready then 'ready'
    else 'schema_update_required' end
  from table_state, required_links;
$$;

grant select, insert, update, delete on
  profiles,
  customers,
  customer_contacts,
  products,
  applications,
  application_products,
  customer_documents,
  agreements,
  signatures,
  credit_reviews,
  installation_jobs,
  checklist_templates,
  installation_checklist_items,
  installation_photos,
  billing_records,
  appointments,
  activity_logs,
  notifications,
  quotations,
  quotation_items,
  tasks
to authenticated;
grant usage, select on sequence customer_seq, application_seq, quotation_seq to authenticated;

revoke all on function ttg_runtime_status() from public;
grant execute on function ttg_runtime_status() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
