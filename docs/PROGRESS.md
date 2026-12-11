# TTG application status

## Implemented

- Next.js 14 App Router, TypeScript, Tailwind, Supabase Auth/Postgres/Storage, responsive role-aware layouts.
- Sales routes: dashboard, customer capture, customer profiles, pricing catalogue, quotation creation/history, tasks, appointments, and application tracking.
- Distinct credit review, operations scheduling, technician installation/sign-off, accounts billing, and administrator audit views.
- New customers no longer create an application automatically. A quotation is a separate record with its own line items and workbook provenance; saving it starts a linked application.
- Application flow: four private supporting documents, versioned agreement PDF preview, customer/authorised-signatory signature image records, credit review, technician assignment, checklist, installation sign-off, and billing activation/readiness.
- `supabase/migrations/0004_commercial_workflows.sql` adds quotations, quote items, tasks, linkage, RLS, audit events, and workflow updates. Migrations 0001–0003 remain the base schema/workflow.
- `scripts/import-pricing.py` uses Python’s standard library to read all workbook sheets and preserve source row/cell values and formulas in typed JSON. The supplied workbook imported 4 sheets and 403 populated rows; 77 non-numeric or ambiguous price values are called out instead of being inferred. The quotation builder stores source-cell/formula snapshots and requires an approved customer sell price.
- Setup, migration, import, user-provisioning, and integration instructions: `docs/INSTALLATION.md`.

## Verification

- `npm run typecheck` passed.
- `npm run build` passed and included the distinct role and sales routes.
- The workbook importer completed against the supplied workbook.
- Database migrations and role policies have not been applied to a live Supabase project in this session. The SQL integration test needs a disposable Supabase/PostgreSQL environment.

## Requires TTG / external setup

- Review and approve customer sell prices/margins, legal agreement language, tax treatment, and signature process before production use.
- Generated PDF and uploaded signature images are an internal workflow preview/evidence flow, not a certified e-signature service.
- SmartEdge API, CRM, payment, email, and SMS integrations need vendor credentials/contracts and are not implemented. Manual/SmartEdge export references are recorded.
- Provision real users through Supabase Auth plus trusted `profiles` role assignment; fictional `@ttg.test` users are only for local demonstrations.
- No storyboard file was available among the workspace files; routes follow the written process and existing workflow functions.
