# AGA OneSystem Functions And Database Map

## Operating Rule

All department inputs enter staging first:

`raw/manual/import input -> import batch -> row validation -> review -> approval -> final source-of-truth table`.

Final tables should only receive reviewed or approved data. Approved finance records are corrected through adjustment/correction records, not silent edits.

## Supabase Foundations

All ERP tables live in the `atlas` Postgres schema. `public` is intentionally left clean; Supabase Auth still lives in `auth.users`, and `atlas.profiles.id` links back to it.

- Identity: `atlas.profiles`, `atlas.staff_outlet_access`, `atlas.outlets`, `atlas.client_settings`
- Input staging: `atlas.imported_files`, `atlas.import_batches`, `atlas.import_rows`, `atlas.field_mappings`, `atlas.validation_errors`
- Controls: `atlas.approvals`, `atlas.activity_logs`, `atlas.attachments`
- Finance: `atlas.feedme_daily_sales`, `atlas.payment_breakdowns`, `atlas.expenses`, `atlas.suppliers`, `atlas.supplier_bills`, `atlas.payouts`, `atlas.monthly_closes`, `atlas.finance_corrections`
- Sales: `atlas.clients`, `atlas.enquiries`, `atlas.catering_jobs`, `atlas.quotations`, `atlas.quotation_items`, `atlas.payment_milestones`, `atlas.invoices`, `atlas.delivery_tasks`
- Operation: `atlas.production_plans`, `atlas.production_batches`, `atlas.batch_items`, `atlas.outlet_transfers`, `atlas.inventory_items`, `atlas.stock_counts`, `atlas.inventory_movements`, `atlas.wastage_logs`
- Marketing: `atlas.campaigns`, `atlas.campaign_channels`, `atlas.promotions`, `atlas.customer_segments`, `atlas.campaign_activities`

## Function Modules

- `lib/onesystem/shared.ts`: current profile, role checks, approvals, activity logs, attachments
- `lib/onesystem/imports.ts`: import batches, row parsing, validation, accepted-row approval, promotion to final tables
- `lib/onesystem/finance.ts`: FeedMe validation, expense drafts, approvals, payouts, month close, corrections
- `lib/onesystem/sales.ts`: clients, enquiries, catering jobs, quotations, deposits, balances, invoices
- `lib/onesystem/operations.ts`: production, transfers, stock counts, inventory movements, wastage
- `lib/onesystem/hr.ts`: staff profiles, role assignment, outlet access, shifts
- `lib/onesystem/marketing.ts`: campaigns, promotions, segments, campaign activity

## Environment

The app uses Supabase when these variables exist:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

The Supabase client is configured with `db.schema = "atlas"`, so service functions can call `.from("expenses")` while still targeting `atlas.expenses`.

Without those variables, service functions return static/demo data where the current UI already has demo equivalents. This keeps local design work running while the database is being provisioned.
