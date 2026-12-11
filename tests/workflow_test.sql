
\set ON_ERROR_STOP off
grant all on all tables in schema public to authenticated; grant all on all sequences in schema public to authenticated;
grant all on storage.objects to authenticated; grant select on storage.buckets to authenticated;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000004'),('00000000-0000-0000-0000-000000000005'),('00000000-0000-0000-0000-000000000006');
insert into profiles values
('00000000-0000-0000-0000-000000000001','Admin','administrator'),('00000000-0000-0000-0000-000000000002','Sam Sales','sales_rep'),
('00000000-0000-0000-0000-000000000003','Cora Credit','credit_officer'),('00000000-0000-0000-0000-000000000004','Olga Ops','operations_manager'),
('00000000-0000-0000-0000-000000000005','Tom Tech','technician'),('00000000-0000-0000-0000-000000000006','Ava Accounts','accounts_officer');
set role authenticated;
\echo '--- sales creates customer + application'
set request.uid = '00000000-0000-0000-0000-000000000002';
insert into customers(company_name,registration_number,industry,physical_address,created_by) values ('ABC Technologies (Pty) Ltd','2020/123456/07','IT','1 Test St, Durban','00000000-0000-0000-0000-000000000002');
insert into quotations(customer_id,sales_rep_id)
 select id,'00000000-0000-0000-0000-000000000002' from customers;
insert into quotation_items(quotation_id,description,source_sheet,source_row,source_values,monthly_amount,once_off_amount)
 select id,'Business fibre','CLEAR ACCESS',27,'{"A":"50/50","B":1169}',1169,1500 from quotations;
insert into applications(customer_id,sales_rep_id,quotation_id)
 select c.id,'00000000-0000-0000-0000-000000000002',q.id from customers c join quotations q on q.customer_id=c.id;
insert into customer_documents(application_id,doc_type,storage_path,file_name,mime_type,size_bytes,uploaded_by)
 select a.id,d,a.id||'/documents/'||d,'x.pdf','application/pdf',100,'00000000-0000-0000-0000-000000000002' from applications a, unnest(enum_range(null::doc_type)) d;
\echo '--- EXPECT FAIL: sales sets status directly'
update applications set status='approved';
\echo '--- EXPECT FAIL: submit without agreement'
select mark_awaiting_signature(id) from applications;
insert into agreements(application_id,body,document_hash,created_by) select id,'{}','h1','00000000-0000-0000-0000-000000000002' from applications;
select mark_awaiting_signature(id) from applications;
\echo '--- EXPECT FAIL: submit to credit unsigned'
select submit_to_credit(id) from applications;
insert into signatures(agreement_id,signer_capacity,signer_name,signature_image_path,agreement_hash) select id,'customer','Jo','p','h1' from agreements;
insert into signatures(agreement_id,signer_capacity,signer_name,signature_image_path,agreement_hash) select id,'authorised_signatory','Jo','p','h1' from agreements;
select status from agreements;
\echo '--- EXPECT FAIL: edit signature'
update signatures set signer_name='X';
select submit_to_credit(id) from applications;
\echo '--- EXPECT FAIL: sales cannot approve'
select credit_decide(id,'approved','',null) from applications;
set request.uid = '00000000-0000-0000-0000-000000000004';
\echo '--- EXPECT 0 rows: ops cannot see pending application'
select count(*) from applications;
set request.uid = '00000000-0000-0000-0000-000000000003';
\echo '--- EXPECT FAIL: reject without reason'
select credit_decide(id,'rejected','',null) from applications;
select credit_decide(id,'approved','ok',null) from applications;
set request.uid = '00000000-0000-0000-0000-000000000006';
\echo '--- EXPECT 0 rows: accounts cannot see approved app yet; FAIL billing'
select count(*) from applications;
select activate_billing(a.id,current_date,'manual',null) from (select id from applications) a;
set request.uid = '00000000-0000-0000-0000-000000000004';
select count(*) as ops_sees from applications;
select schedule_installation(id, now()+interval '2 days','00000000-0000-0000-0000-000000000005') from applications;
set request.uid = '00000000-0000-0000-0000-000000000005';
\echo '--- EXPECT FAIL: tech sees no documents'
select count(*) as tech_docs from customer_documents;
select start_installation(id) from applications;
\echo '--- EXPECT FAIL: complete with unchecked items'
select complete_installation(id,'Jo','p','n') from applications;
update installation_checklist_items set done=true, value='SN123' where requires_value; update installation_checklist_items set done=true;
select complete_installation(id,'Jo','p','n') from applications;
set request.uid = '00000000-0000-0000-0000-000000000006';
\echo '--- EXPECT FAIL: sales/tech cannot bill; accounts can'
select activate_billing(id,current_date,'smartedge_api',null) from applications;
select activate_billing(id,current_date,'manual','ref') from applications;
select a.status, b.monthly_amount from applications a join billing_records b on b.application_id=a.id;
reset role;
select action from activity_logs order by id;
