
create extension if not exists pgcrypto;

create type app_role as enum ('administrator','sales_rep','credit_officer','operations_manager','technician','accounts_officer');
create type app_status as enum ('draft','awaiting_signature','pending_credit','under_review','info_required','approved','rejected','scheduled','in_progress','installed','billing_active');
create type doc_type as enum ('id_document','cipc_registration','proof_of_address','bank_confirmation');
create type credit_decision as enum ('approved','rejected','info_required');
create type job_status as enum ('approved','scheduled','in_progress','completed');
create type billing_method as enum ('manual','smartedge_manual_export','smartedge_api');

create sequence customer_seq start 1000;
create sequence application_seq start 1000;

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role app_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  customer_no text not null unique default ('CUST-' || nextval('customer_seq')),
  company_name text not null,
  registration_number text not null,
  vat_number text,
  industry text not null,
  physical_address text not null,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now()
);

create table customer_contacts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  full_name text not null,
  email text not null,
  telephone text not null,
  is_primary boolean not null default true
);

create table products (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null default '',
  monthly_price numeric(12,2) not null default 0,
  active boolean not null default true
);

create table applications (
  id uuid primary key default gen_random_uuid(),
  application_no text not null unique default ('APP-' || nextval('application_seq')),
  customer_id uuid not null references customers(id),
  sales_rep_id uuid not null references profiles(id),
  status app_status not null default 'draft',
  contract_term_months int not null default 24 check (contract_term_months > 0),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on applications(status);
create index on applications(sales_rep_id);

create table application_products (
  application_id uuid not null references applications(id) on delete cascade,
  product_id uuid not null references products(id),
  monthly_price numeric(12,2) not null,
  quantity int not null default 1 check (quantity > 0),
  primary key (application_id, product_id)
);

create table customer_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  doc_type doc_type not null,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes int not null,
  uploaded_by uuid not null references profiles(id),
  uploaded_at timestamptz not null default now(),
  unique (application_id, doc_type)
);

create table agreements (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  version int not null default 1,
  template_version text not null default 'PLACEHOLDER-0',
  body jsonb not null,
  document_hash text not null,
  pdf_path text,
  status text not null default 'generated' check (status in ('generated','sent_for_signature','signed','superseded')),
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  unique (application_id, version)
);

create table signatures (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references agreements(id) on delete cascade,
  signer_capacity text not null check (signer_capacity in ('customer','authorised_signatory')),
  signer_name text not null,
  signature_image_path text not null,
  agreement_hash text not null,
  signed_at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  signature_type text not null default 'drawn_on_device'
);

create table credit_reviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  officer_id uuid not null references profiles(id),
  decision credit_decision not null,
  comments text,
  reason text,
  decided_at timestamptz not null default now(),
  check (decision = 'approved' or coalesce(reason,'') <> '')
);

create table installation_jobs (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references applications(id) on delete cascade,
  status job_status not null default 'approved',
  scheduled_for timestamptz,
  technician_id uuid references profiles(id),
  notes text,
  completed_at timestamptz,
  signoff_name text,
  signoff_image_path text,
  created_at timestamptz not null default now()
);

create table checklist_templates (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  label text not null,
  sort_order int not null default 0,
  requires_value boolean not null default false
);

create table installation_checklist_items (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references installation_jobs(id) on delete cascade,
  product_id uuid not null references products(id),
  label text not null,
  requires_value boolean not null default false,
  done boolean not null default false,
  value text
);

create table installation_photos (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references installation_jobs(id) on delete cascade,
  storage_path text not null unique,
  caption text,
  uploaded_by uuid not null references profiles(id),
  uploaded_at timestamptz not null default now()
);

create table billing_records (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references applications(id),
  monthly_amount numeric(12,2) not null,
  contract_term_months int not null,
  billing_start_date date not null,
  method billing_method not null,
  external_reference text,
  activated_by uuid not null references profiles(id),
  activated_at timestamptz not null default now()
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  sales_rep_id uuid not null references profiles(id),
  customer_id uuid references customers(id),
  title text not null,
  starts_at timestamptz not null
);

create table activity_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references profiles(id),
  application_id uuid references applications(id) on delete set null,
  action text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_role app_role,
  recipient_id uuid references profiles(id),
  application_id uuid references applications(id) on delete cascade,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (recipient_role is not null or recipient_id is not null)
);
