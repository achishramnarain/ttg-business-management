

create or replace function app_role_of() returns app_role
language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and active $$;

create or replace function is_assigned_tech(app uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from installation_jobs j where j.application_id = app and j.technician_id = auth.uid()) $$;

create or replace function can_see_application(app uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from applications a where a.id = app and
    case app_role_of()
      when 'administrator' then true
      when 'sales_rep' then a.sales_rep_id = auth.uid()
      when 'credit_officer' then a.status not in ('draft','awaiting_signature')
      when 'operations_manager' then a.status in ('approved','scheduled','in_progress','installed','billing_active')
      when 'accounts_officer' then a.status in ('installed','billing_active')
      when 'technician' then is_assigned_tech(a.id)
      else false end)
$$;

create or replace function can_see_documents(app uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select app_role_of() in ('administrator','sales_rep','credit_officer') and can_see_application(app)
$$;

create or replace function can_edit_inputs(app uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from applications a where a.id = app and a.status in ('draft','info_required')
    and (app_role_of() = 'administrator' or (app_role_of() = 'sales_rep' and a.sales_rep_id = auth.uid())))
$$;

create or replace function can_edit_agreement(app uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from applications a where a.id = app and a.status in ('draft','awaiting_signature','info_required')
    and (app_role_of() = 'administrator' or (app_role_of() = 'sales_rep' and a.sales_rep_id = auth.uid())))
$$;

create or replace function log_activity(p_app uuid, p_action text, p_detail jsonb default null) returns void
language sql security definer set search_path = public as
$$ insert into activity_logs(actor_id, application_id, action, detail) values (auth.uid(), p_app, p_action, p_detail) $$;

create or replace function notify_role(p_role app_role, p_app uuid, p_msg text) returns void
language sql security definer set search_path = public as
$$ insert into notifications(recipient_role, application_id, message) values (p_role, p_app, p_msg) $$;

create or replace function notify_user(p_user uuid, p_app uuid, p_msg text) returns void
language sql security definer set search_path = public as
$$ insert into notifications(recipient_id, application_id, message) values (p_user, p_app, p_msg) $$;

create or replace function guard_status() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status and coalesce(current_setting('app.rpc', true), '') <> 'on' then
    raise exception 'Application status can only be changed through the workflow functions';
  end if;
  return new;
end $$;
create trigger trg_guard_status before update on applications for each row execute function guard_status();

create or replace function guard_agreement() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('signed') then raise exception 'Signed agreements cannot be deleted'; end if;
    return old;
  end if;
  if old.status = 'signed' and (new.body is distinct from old.body or new.document_hash is distinct from old.document_hash
     or new.version is distinct from old.version or new.status <> 'signed') then
    raise exception 'Signed agreements cannot be modified';
  end if;
  return new;
end $$;
create trigger trg_guard_agreement before update or delete on agreements for each row execute function guard_agreement();

create or replace function guard_signature() returns trigger language plpgsql as $$
begin raise exception 'Signatures are immutable'; end $$;
create trigger trg_guard_signature before update or delete on signatures for each row execute function guard_signature();

create or replace function after_signature() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(distinct signer_capacity) into n from signatures where agreement_id = new.agreement_id and agreement_hash = new.agreement_hash;
  if n >= 2 then update agreements set status = 'signed' where id = new.agreement_id; end if;
  perform log_activity((select application_id from agreements where id = new.agreement_id), 'signature_captured',
    jsonb_build_object('capacity', new.signer_capacity, 'signer', new.signer_name));
  return new;
end $$;
create trigger trg_after_signature after insert on signatures for each row execute function after_signature();

create or replace function log_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'customer_documents' then
    perform log_activity(coalesce(new.application_id, old.application_id), tg_op || '_document', jsonb_build_object('doc_type', coalesce(new.doc_type, old.doc_type)));
  elsif tg_table_name = 'agreements' then
    perform log_activity(new.application_id, 'agreement_generated', jsonb_build_object('version', new.version, 'hash', new.document_hash));
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_log_docs after insert or delete on customer_documents for each row execute function log_row();
create trigger trg_log_agreements after insert on agreements for each row execute function log_row();

create or replace function wf_begin() returns void language sql as $$ select set_config('app.rpc','on', true) $$;

create or replace function mark_awaiting_signature(p_app uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a applications;
begin
  select * into a from applications where id = p_app for update;
  if a.id is null or not can_edit_agreement(p_app) then raise exception 'Not allowed'; end if;
  if a.status not in ('draft','info_required') then raise exception 'Application is not in an editable state'; end if;
  if not exists (select 1 from application_products where application_id = p_app) then raise exception 'Select at least one product first'; end if;
  if (select count(*) from customer_documents where application_id = p_app) < 4 then raise exception 'All four documents must be uploaded'; end if;
  if not exists (select 1 from agreements where application_id = p_app and status in ('generated','sent_for_signature')) then raise exception 'Generate the agreement first'; end if;
  perform wf_begin();
  update applications set status = 'awaiting_signature' where id = p_app;
  update agreements set status = 'sent_for_signature' where application_id = p_app and status = 'generated';
  perform log_activity(p_app, 'awaiting_signature');
end $$;

create or replace function submit_to_credit(p_app uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a applications;
begin
  select * into a from applications where id = p_app for update;
  if a.id is null or not can_edit_agreement(p_app) then raise exception 'Not allowed'; end if;
  if a.status <> 'awaiting_signature' then raise exception 'Application must be awaiting signature'; end if;
  if not exists (select 1 from agreements where application_id = p_app and status = 'signed') then
    raise exception 'The agreement must be signed by the customer and the authorised signatory';
  end if;
  perform wf_begin();
  update applications set status = 'pending_credit', submitted_at = now() where id = p_app;
  perform log_activity(p_app, 'submitted_to_credit');
  perform notify_role('credit_officer', p_app, 'New application ' || a.application_no || ' is ready for credit review');
end $$;

create or replace function start_credit_review(p_app uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if app_role_of() <> 'credit_officer' then raise exception 'Only credit officers can review applications'; end if;
  perform wf_begin();
  update applications set status = 'under_review' where id = p_app and status = 'pending_credit';
  if not found then raise exception 'Application is not pending credit review'; end if;
  perform log_activity(p_app, 'credit_review_started');
end $$;

create or replace function credit_decide(p_app uuid, p_decision credit_decision, p_comments text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare a applications;
begin
  if app_role_of() <> 'credit_officer' then raise exception 'Only credit officers can make credit decisions'; end if;
  select * into a from applications where id = p_app for update;
  if a.id is null then raise exception 'Application not found'; end if;
  if a.sales_rep_id = auth.uid() then raise exception 'You cannot decide on an application you created'; end if;
  if a.status not in ('pending_credit','under_review') then raise exception 'Application is not awaiting a credit decision'; end if;
  if p_decision <> 'approved' and coalesce(trim(p_reason),'') = '' then raise exception 'A reason is required'; end if;
  insert into credit_reviews(application_id, officer_id, decision, comments, reason) values (p_app, auth.uid(), p_decision, p_comments, p_reason);
  perform wf_begin();
  if p_decision = 'approved' then
    update applications set status = 'approved' where id = p_app;
    insert into installation_jobs(application_id) values (p_app) on conflict do nothing;
    perform notify_role('operations_manager', p_app, a.application_no || ' approved - ready for installation scheduling');
  elsif p_decision = 'rejected' then
    update applications set status = 'rejected' where id = p_app;
    perform notify_user(a.sales_rep_id, p_app, a.application_no || ' was rejected: ' || p_reason);
  else
    update applications set status = 'info_required' where id = p_app;
    perform notify_user(a.sales_rep_id, p_app, a.application_no || ' needs more information: ' || p_reason);
  end if;
  perform log_activity(p_app, 'credit_' || p_decision::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function schedule_installation(p_app uuid, p_when timestamptz, p_tech uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a applications;
begin
  if app_role_of() not in ('operations_manager','administrator') then raise exception 'Not allowed'; end if;
  select * into a from applications where id = p_app for update;
  if a.status not in ('approved','scheduled') then raise exception 'Application is not approved for installation'; end if;
  if not exists (select 1 from profiles where id = p_tech and role = 'technician' and active) then raise exception 'Selected user is not an active technician'; end if;
  if p_when < now() - interval '1 day' then raise exception 'Installation date cannot be in the past'; end if;
  update installation_jobs set scheduled_for = p_when, technician_id = p_tech, status = 'scheduled' where application_id = p_app;
  perform wf_begin();
  update applications set status = 'scheduled' where id = p_app;
  perform notify_user(p_tech, p_app, 'Installation ' || a.application_no || ' assigned to you');
  perform log_activity(p_app, 'installation_scheduled', jsonb_build_object('when', p_when, 'technician', p_tech));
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
  update installation_jobs set status = 'in_progress' where id = j.id;
  perform wf_begin();
  update applications set status = 'in_progress' where id = p_app;
  perform log_activity(p_app, 'installation_started');
end $$;

create or replace function complete_installation(p_app uuid, p_signoff_name text, p_signoff_path text, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
declare j installation_jobs; a applications;
begin
  select * into j from installation_jobs where application_id = p_app for update;
  if j.id is null or j.technician_id is distinct from auth.uid() then raise exception 'This job is not assigned to you'; end if;
  if j.status <> 'in_progress' then raise exception 'Job is not in progress'; end if;
  if exists (select 1 from installation_checklist_items where job_id = j.id and (not done or (requires_value and coalesce(trim(value),'') = ''))) then
    raise exception 'Complete every checklist item (and record required values) before submitting';
  end if;
  if coalesce(trim(p_signoff_name),'') = '' or coalesce(p_signoff_path,'') = '' then raise exception 'Customer sign-off is required'; end if;
  update installation_jobs set status = 'completed', completed_at = now(), signoff_name = p_signoff_name,
    signoff_image_path = p_signoff_path, notes = p_notes where id = j.id;
  perform wf_begin();
  update applications set status = 'installed' where id = p_app returning * into a;
  perform notify_role('accounts_officer', p_app, a.application_no || ' installation completed - ready for billing');
  perform log_activity(p_app, 'installation_completed');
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
  select coalesce(sum(monthly_price * quantity),0) into total from application_products where application_id = p_app;
  insert into billing_records(application_id, monthly_amount, contract_term_months, billing_start_date, method, external_reference, activated_by)
    values (p_app, total, a.contract_term_months, p_start, p_method, p_ref, auth.uid());
  perform wf_begin();
  update applications set status = 'billing_active' where id = p_app;
  perform log_activity(p_app, 'billing_activated', jsonb_build_object('method', p_method, 'start', p_start));
end $$;

grant execute on function mark_awaiting_signature(uuid), submit_to_credit(uuid), start_credit_review(uuid),
  credit_decide(uuid, credit_decision, text, text), schedule_installation(uuid, timestamptz, uuid),
  start_installation(uuid), complete_installation(uuid, text, text, text), activate_billing(uuid, date, billing_method, text)
  to authenticated;

do $$ declare t text; begin
  foreach t in array array['profiles','customers','customer_contacts','products','applications','application_products','customer_documents',
    'agreements','signatures','credit_reviews','installation_jobs','checklist_templates','installation_checklist_items','installation_photos',
    'billing_records','appointments','activity_logs','notifications'] loop
    execute format('alter table %I enable row level security', t);
  end loop; end $$;

create policy profiles_self on profiles for select to authenticated using (id = auth.uid());
create policy profiles_admin on profiles for all to authenticated using (app_role_of() = 'administrator') with check (app_role_of() = 'administrator');
create policy profiles_ops_techs on profiles for select to authenticated using (app_role_of() = 'operations_manager' and role = 'technician');

create policy customers_select on customers for select to authenticated using (
  created_by = auth.uid() or exists (select 1 from applications a where a.customer_id = customers.id and can_see_application(a.id)));
create policy customers_insert on customers for insert to authenticated with check (app_role_of() in ('sales_rep','administrator') and created_by = auth.uid());
create policy customers_update on customers for update to authenticated using (
  app_role_of() = 'administrator' or (created_by = auth.uid() and not exists (select 1 from applications a where a.customer_id = customers.id and a.status not in ('draft','info_required'))));
create policy contacts_select on customer_contacts for select to authenticated using (exists (select 1 from customers c where c.id = customer_id));
create policy contacts_insert on customer_contacts for insert to authenticated with check (exists (select 1 from customers c where c.id = customer_id and c.created_by = auth.uid()));
create policy contacts_update on customer_contacts for update to authenticated using (exists (select 1 from customers c where c.id = customer_id and c.created_by = auth.uid()));

create policy products_read on products for select to authenticated using (true);
create policy products_admin on products for all to authenticated using (app_role_of() = 'administrator') with check (app_role_of() = 'administrator');
create policy checklist_tpl_read on checklist_templates for select to authenticated using (true);
create policy checklist_tpl_admin on checklist_templates for all to authenticated using (app_role_of() = 'administrator') with check (app_role_of() = 'administrator');

create policy apps_select on applications for select to authenticated using (can_see_application(id));
create policy apps_insert on applications for insert to authenticated with check (app_role_of() = 'sales_rep' and sales_rep_id = auth.uid() and status = 'draft');
create policy apps_update on applications for update to authenticated using (can_edit_inputs(id)) with check (can_edit_inputs(id));

create policy appprod_select on application_products for select to authenticated using (can_see_application(application_id));
create policy appprod_write on application_products for all to authenticated using (can_edit_inputs(application_id)) with check (can_edit_inputs(application_id));

create policy docs_select on customer_documents for select to authenticated using (can_see_documents(application_id));
create policy docs_insert on customer_documents for insert to authenticated with check (can_edit_inputs(application_id) and uploaded_by = auth.uid());
create policy docs_delete on customer_documents for delete to authenticated using (can_edit_inputs(application_id));

create policy agr_select on agreements for select to authenticated using (can_see_application(application_id));
create policy agr_insert on agreements for insert to authenticated with check (can_edit_agreement(application_id) and created_by = auth.uid());
create policy agr_update on agreements for update to authenticated using (can_edit_agreement(application_id));
create policy sig_select on signatures for select to authenticated using (exists (select 1 from agreements g where g.id = agreement_id and can_see_application(g.application_id)));
create policy sig_insert on signatures for insert to authenticated with check (exists (select 1 from agreements g where g.id = agreement_id and g.status = 'sent_for_signature' and can_edit_agreement(g.application_id)));

create policy credit_select on credit_reviews for select to authenticated using (can_see_application(application_id));

create policy jobs_select on installation_jobs for select to authenticated using (can_see_application(application_id));
create policy jobs_notes on installation_jobs for update to authenticated using (technician_id = auth.uid() and status = 'in_progress') with check (technician_id = auth.uid());
create policy items_select on installation_checklist_items for select to authenticated using (exists (select 1 from installation_jobs j where j.id = job_id and can_see_application(j.application_id)));
create policy items_update on installation_checklist_items for update to authenticated using (exists (select 1 from installation_jobs j where j.id = job_id and j.technician_id = auth.uid() and j.status = 'in_progress'));
create policy photos_select on installation_photos for select to authenticated using (exists (select 1 from installation_jobs j where j.id = job_id and can_see_application(j.application_id)));
create policy photos_insert on installation_photos for insert to authenticated with check (uploaded_by = auth.uid() and exists (select 1 from installation_jobs j where j.id = job_id and j.technician_id = auth.uid() and j.status = 'in_progress'));

create policy billing_select on billing_records for select to authenticated using (app_role_of() in ('administrator','accounts_officer'));
create policy appts_own on appointments for all to authenticated using (sales_rep_id = auth.uid()) with check (sales_rep_id = auth.uid());
create policy logs_admin on activity_logs for select to authenticated using (app_role_of() = 'administrator');
create policy notif_select on notifications for select to authenticated using (recipient_id = auth.uid() or recipient_role = app_role_of());
create policy notif_update on notifications for update to authenticated using (recipient_id = auth.uid() or recipient_role = app_role_of());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ttg-files', 'ttg-files', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public = false;

create or replace function storage_allowed(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = public, storage as $$
declare app uuid; kind text;
begin
  begin app := ((storage.foldername(p_name))[1])::uuid; exception when others then return false; end;
  kind := (storage.foldername(p_name))[2];
  if app_role_of() is null then return false; end if;
  if kind = 'documents' then return case when p_write then can_edit_inputs(app) else can_see_documents(app) end;
  elsif kind in ('signatures','agreements') then return case when p_write then (can_edit_agreement(app) or is_assigned_tech(app)) else can_see_application(app) end;
  elsif kind = 'photos' then return case when p_write then is_assigned_tech(app) else can_see_application(app) end;
  end if;
  return false;
end $$;

create policy ttg_files_read on storage.objects for select to authenticated using (bucket_id = 'ttg-files' and storage_allowed(name, false));
create policy ttg_files_write on storage.objects for insert to authenticated with check (bucket_id = 'ttg-files' and storage_allowed(name, true));
create policy ttg_files_delete on storage.objects for delete to authenticated using (bucket_id = 'ttg-files' and storage_allowed(name, true));
