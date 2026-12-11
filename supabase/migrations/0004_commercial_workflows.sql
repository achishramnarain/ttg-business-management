create sequence quotation_seq start 1000;

create table quotations (
  id uuid primary key default gen_random_uuid(),
  quotation_no text not null unique default ('QTE-' || nextval('quotation_seq')),
  customer_id uuid not null references customers(id),
  sales_rep_id uuid not null references profiles(id),
  status text not null default 'draft'
    check (status in ('draft','sent','accepted','rejected','converted','expired')),
  contract_term_months int not null default 36 check (contract_term_months >= 0),
  valid_until date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quotations_sales_rep_created on quotations(sales_rep_id, created_at desc);
create index quotations_customer on quotations(customer_id);

create table quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references quotations(id) on delete cascade,
  description text not null,
  source_sheet text not null,
  source_row int not null check (source_row > 0),
  source_values jsonb not null,
  source_formulas jsonb not null default '{}'::jsonb,
  source_price_cell text,
  source_price_label text,
  source_price_value jsonb,
  monthly_amount numeric(12,2) check (monthly_amount is null or monthly_amount >= 0),
  once_off_amount numeric(12,2) check (once_off_amount is null or once_off_amount >= 0),
  quantity int not null default 1 check (quantity > 0),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check (monthly_amount is not null or once_off_amount is not null)
);
create index quotation_items_quote on quotation_items(quotation_id, sort_order);

alter table applications
  add column quotation_id uuid unique references quotations(id) on delete set null;
alter table applications drop constraint if exists applications_contract_term_months_check;
alter table applications add constraint applications_contract_term_months_check check (contract_term_months >= 0);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  assigned_to uuid not null references profiles(id),
  created_by uuid not null references profiles(id),
  customer_id uuid references customers(id) on delete cascade,
  application_id uuid references applications(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 200),
  description text not null default '',
  due_at timestamptz,
  status text not null default 'open' check (status in ('open','in_progress','completed','cancelled')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (customer_id is not null or application_id is not null or length(trim(title)) >= 2)
);
create index tasks_assignee_status_due on tasks(assigned_to, status, due_at);

create or replace function create_customer_with_contact(
  p_company_name text,
  p_registration_number text,
  p_vat_number text,
  p_industry text,
  p_physical_address text,
  p_contact_name text,
  p_contact_email text,
  p_contact_telephone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_customer uuid;
begin
  if app_role_of() <> 'sales_rep' then raise exception 'Only sales representatives can add customers'; end if;
  insert into customers(company_name, registration_number, vat_number, industry, physical_address, created_by)
    values (trim(p_company_name), trim(p_registration_number), nullif(trim(p_vat_number), ''),
      trim(p_industry), trim(p_physical_address), auth.uid())
    returning id into new_customer;
  insert into customer_contacts(customer_id, full_name, email, telephone, is_primary)
    values (new_customer, trim(p_contact_name), lower(trim(p_contact_email)), trim(p_contact_telephone), true);
  insert into activity_logs(actor_id, action, detail)
    values (auth.uid(), 'customer_created', jsonb_build_object('customer_id', new_customer));
  return new_customer;
end $$;
grant execute on function create_customer_with_contact(text,text,text,text,text,text,text,text) to authenticated;

alter table quotations enable row level security;
alter table quotation_items enable row level security;
alter table tasks enable row level security;

create policy quotations_read on quotations for select to authenticated
  using (sales_rep_id = auth.uid() or app_role_of() = 'administrator' or exists (
    select 1 from applications a where a.quotation_id = quotations.id and can_see_application(a.id)
  ));
create policy quotations_create on quotations for insert to authenticated
  with check (sales_rep_id = auth.uid() and app_role_of() in ('sales_rep','administrator')
    and exists (select 1 from customers c where c.id = customer_id));
create policy quotations_update on quotations for update to authenticated
  using ((sales_rep_id = auth.uid() or app_role_of() = 'administrator') and status = 'draft')
  with check (sales_rep_id = auth.uid() or app_role_of() = 'administrator');
create policy quotations_delete on quotations for delete to authenticated
  using ((sales_rep_id = auth.uid() or app_role_of() = 'administrator') and status = 'draft');

create policy quotation_items_read on quotation_items for select to authenticated
  using (exists (select 1 from quotations q where q.id = quotation_id
    and (q.sales_rep_id = auth.uid() or app_role_of() = 'administrator' or exists (
      select 1 from applications a where a.quotation_id = q.id and can_see_application(a.id)
    ))));
create policy quotation_items_create on quotation_items for insert to authenticated
  with check (exists (select 1 from quotations q where q.id = quotation_id
    and q.status = 'draft' and (q.sales_rep_id = auth.uid() or app_role_of() = 'administrator')));
create policy quotation_items_update on quotation_items for update to authenticated
  using (exists (select 1 from quotations q where q.id = quotation_id
    and q.status = 'draft' and (q.sales_rep_id = auth.uid() or app_role_of() = 'administrator')))
  with check (exists (select 1 from quotations q where q.id = quotation_id
    and q.status = 'draft' and (q.sales_rep_id = auth.uid() or app_role_of() = 'administrator')));
create policy quotation_items_delete on quotation_items for delete to authenticated
  using (exists (select 1 from quotations q where q.id = quotation_id
    and q.status = 'draft' and (q.sales_rep_id = auth.uid() or app_role_of() = 'administrator')));

create policy tasks_read on tasks for select to authenticated
  using (assigned_to = auth.uid() or created_by = auth.uid() or app_role_of() = 'administrator');
create policy tasks_create on tasks for insert to authenticated
  with check (created_by = auth.uid() and assigned_to = auth.uid()
    and app_role_of() in ('sales_rep','administrator')
    and (customer_id is null or exists (select 1 from customers c where c.id = customer_id))
    and (application_id is null or exists (
      select 1 from applications a where a.id = application_id and a.sales_rep_id = auth.uid()
    )));
create policy tasks_update on tasks for update to authenticated
  using (assigned_to = auth.uid() or app_role_of() = 'administrator')
  with check (assigned_to = auth.uid() or app_role_of() = 'administrator');
create policy tasks_delete on tasks for delete to authenticated
  using (created_by = auth.uid() or app_role_of() = 'administrator');

create or replace function touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger trg_quotations_updated before update on quotations
  for each row execute function touch_updated_at();
create trigger trg_tasks_updated before update on tasks
  for each row execute function touch_updated_at();

create or replace function sync_quotation_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare next_status text;
begin
  if new.quotation_id is null or new.status is not distinct from old.status then
    return new;
  end if;
  next_status := case
    when new.status = 'awaiting_signature' then 'sent'
    when new.status in ('pending_credit','under_review','approved','scheduled','in_progress','installed','billing_active') then 'accepted'
    when new.status = 'rejected' then 'rejected'
    when new.status in ('draft','info_required') then 'sent'
    else null
  end;
  if next_status is not null then
    update quotations set status = next_status
      where id = new.quotation_id and status is distinct from next_status;
  end if;
  return new;
end $$;
create trigger trg_sync_quotation_status after update of status on applications
  for each row execute function sync_quotation_status();

alter table installation_checklist_items alter column product_id drop not null;

create or replace function guard_duplicate_signature() returns trigger
language plpgsql as $$
begin
  perform 1 from agreements where id = new.agreement_id for update;
  if exists (
    select 1 from signatures s
    where s.agreement_id = new.agreement_id
      and s.signer_capacity = new.signer_capacity
      and s.agreement_hash = new.agreement_hash
  ) then
    raise exception 'This signer has already signed this agreement version';
  end if;
  return new;
end $$;
create trigger trg_guard_duplicate_signature before insert on signatures
  for each row execute function guard_duplicate_signature();

create or replace function mark_awaiting_signature(p_app uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a applications;
begin
  select * into a from applications where id = p_app for update;
  if a.id is null or not can_edit_agreement(p_app) then raise exception 'Not allowed'; end if;
  if a.status not in ('draft','info_required') then raise exception 'Application is not in an editable state'; end if;
  if not exists (select 1 from application_products where application_id = p_app)
     and (a.quotation_id is null or not exists (
       select 1 from quotation_items where quotation_id = a.quotation_id
     )) then
    raise exception 'Select at least one product or quotation item first';
  end if;
  if (select count(*) from customer_documents where application_id = p_app) < 4 then
    raise exception 'All four documents must be uploaded';
  end if;
  if not exists (select 1 from agreements where application_id = p_app and status in ('generated','sent_for_signature')) then
    raise exception 'Generate the agreement first';
  end if;
  perform wf_begin();
  update applications set status = 'awaiting_signature' where id = p_app;
  update agreements set status = 'sent_for_signature'
    where application_id = p_app and status = 'generated';
  perform log_activity(p_app, 'awaiting_signature');
end $$;

create or replace function start_installation(p_app uuid) returns void
language plpgsql security definer set search_path = public as $$
declare j installation_jobs;
begin
  select * into j from installation_jobs where application_id = p_app for update;
  if j.id is null or j.technician_id is distinct from auth.uid() then raise exception 'This job is not assigned to you'; end if;
  if j.status <> 'scheduled' then raise exception 'Job is not scheduled'; end if;
  insert into installation_checklist_items(job_id, product_id, label, requires_value)
    select j.id, t.product_id, t.label, t.requires_value
    from checklist_templates t join application_products ap on ap.product_id = t.product_id
    where ap.application_id = p_app order by t.sort_order;
  insert into installation_checklist_items(job_id, product_id, label, requires_value)
    select j.id, null, qi.description || ' installed and tested', false
    from applications a join quotation_items qi on qi.quotation_id = a.quotation_id
    where a.id = p_app and not exists (
      select 1 from application_products where application_id = p_app
    );
  update installation_jobs set status = 'in_progress' where id = j.id;
  perform wf_begin();
  update applications set status = 'in_progress' where id = p_app;
  perform log_activity(p_app, 'installation_started');
end $$;

create or replace function activate_billing(p_app uuid, p_start date, p_method billing_method, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare a applications; total numeric;
begin
  if app_role_of() <> 'accounts_officer' then raise exception 'Only accounts officers can activate billing'; end if;
  select * into a from applications where id = p_app for update;
  if a.status <> 'installed' then raise exception 'Installation must be completed first'; end if;
  if (select decision from credit_reviews where application_id = p_app order by decided_at desc limit 1) is distinct from 'approved' then
    raise exception 'Credit approval is required before billing';
  end if;
  if not exists (select 1 from installation_jobs where application_id = p_app and status = 'completed') then raise exception 'Installation is not completed'; end if;
  if p_method = 'smartedge_api' then raise exception 'SmartEdge API integration is not configured. Use manual or export.'; end if;
  if a.quotation_id is not null then
    select coalesce(sum(coalesce(monthly_amount, 0) * quantity), 0)
      into total from quotation_items where quotation_id = a.quotation_id;
  else
    select coalesce(sum(monthly_price * quantity),0)
      into total from application_products where application_id = p_app;
  end if;
  insert into billing_records(application_id, monthly_amount, contract_term_months, billing_start_date, method, external_reference, activated_by)
    values (p_app, total, a.contract_term_months, p_start, p_method, p_ref, auth.uid());
  perform wf_begin();
  update applications set status = 'billing_active' where id = p_app;
  perform log_activity(p_app, 'billing_activated', jsonb_build_object('method', p_method, 'start', p_start));
end $$;

create or replace function log_commercial_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare row_data record; linked_app uuid; event_action text; event_detail jsonb;
begin
  if tg_op = 'DELETE' then row_data := old; else row_data := new; end if;
  if tg_table_name = 'quotations' then
    select id into linked_app from applications where quotation_id = row_data.id limit 1;
    event_detail := jsonb_build_object(
      'quotation_no', row_data.quotation_no,
      'customer_id', row_data.customer_id,
      'status', row_data.status
    );
    event_action := lower(tg_op) || '_quotation';
  else
    linked_app := row_data.application_id;
    event_detail := jsonb_build_object(
      'task_id', row_data.id,
      'title', row_data.title,
      'status', row_data.status,
      'customer_id', row_data.customer_id
    );
    event_action := lower(tg_op) || '_task';
  end if;
  perform log_activity(linked_app, event_action, event_detail);
  return coalesce(new, old);
end $$;
create trigger trg_log_quotations after insert or update or delete on quotations
  for each row execute function log_commercial_change();
create trigger trg_log_tasks after insert or update or delete on tasks
  for each row execute function log_commercial_change();

-- Retire the placeholder price list. The workbook-backed catalogue is authoritative.
update products set active = false;

drop policy customers_select on customers;
create policy customers_select on customers for select to authenticated using (
  app_role_of() = 'administrator' or created_by = auth.uid()
  or exists (select 1 from applications a where a.customer_id = customers.id and can_see_application(a.id))
);

drop policy apps_insert on applications;
create policy apps_insert on applications for insert to authenticated with check (
  app_role_of() = 'sales_rep' and sales_rep_id = auth.uid() and status = 'draft'
  and exists (select 1 from customers c where c.id = customer_id)
  and (quotation_id is null or exists (
    select 1 from quotations q where q.id = quotation_id and q.customer_id = customer_id
      and q.sales_rep_id = auth.uid()
  ))
);
