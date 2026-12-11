# TTG Group Business Management

Responsive TTG business application built with Next.js/TypeScript/Tailwind and Supabase Auth/Postgres/private Storage, with a Capacitor Android wrapper. It supports distinct sales, credit, operations, technician, accounts, and administrator workflows and a structured, source-backed catalogue imported from the pricing workbook.

Unconfigured or incomplete Supabase projects are routed to a single `/setup` readiness screen. Run `npm run db:check` after applying the SQL migrations. The workbook import includes a 403-row audit in [docs/PRICING-IMPORT-REPORT.md](docs/PRICING-IMPORT-REPORT.md), and unresolved source values are available in the pricing review queue.

See [docs/INSTALLATION.md](docs/INSTALLATION.md) for Supabase migrations, exact workbook interpretation rules, demo user setup, web launch, APK build/install commands, and external integration limits.
