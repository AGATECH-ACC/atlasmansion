# Atlas Maison Company Workflow

Last updated: 2026-06-14

## Purpose

Atlas Maison needs a finance-first operating workflow that turns daily sales, catering income, expenses, wastage, inventory movement, and approvals into a clear owner view of real profit and loss.

The core business question is:

> Are FeedMe sales, catering jobs, and expenses producing real profit after costs, wastage, and receivables?

AGA OneSystem is the operating system configured for Atlas Maison. The first client workflow is designed for a small owner-led team, with simple daily input, controlled approvals, and weekly financial review.

## Company Operating Model

```mermaid
flowchart TD
  A[Raw business input] --> B[Import or manual draft]
  B --> C[Validation and cleanup]
  C --> D[Manager or owner review]
  D --> E[Approval]
  E --> F[Source-of-truth table]
  F --> G[Owner dashboard]
  G --> H[Weekly review and month close]
  H --> I[Corrections if needed]
  I --> F
```

All department inputs follow the same control rule:

`raw input -> import batch or manual draft -> validation -> review -> approval -> final source-of-truth record`.

Final records should only contain reviewed or approved data. Approved finance records are corrected through adjustment or correction records, not silent edits.

## Main Business Users

| Role | Responsibility | Typical actions |
| --- | --- | --- |
| Owner | Final accountability for money, approvals, P&L, month close, exports, and business decisions. | Approve expenses, payouts, write-offs, discounts, corrections, and month close. |
| Manager | Reviews daily work, fixes operational details, prepares approvals, manages catering and operations. | Review imports, manage catering jobs, plan production, check inventory exceptions. |
| Staff | Captures source data and performs daily operational entry. | Enter sales, expenses, stock counts, production batches, transfers, wastage, and documents. |
| Accountant / Viewer | Reads reports and source documents without changing records. | View finance reports, download exports, inspect audit history. |

The first workflows should stay practical for the owner and the owner's wife as the main daily users. The system should not assume a large admin team.

## System Modules

| Module | Purpose | Primary workflow |
| --- | --- | --- |
| Command Center | Owner cockpit for KPIs, alerts, queues, exceptions, AR, cash, and profit. | Review alerts -> open records -> approve or request correction -> monitor impact. |
| Sales | Clients, catering pipeline, outlet sales, invoices, payment milestones, and AR. | Capture enquiry -> quote -> collect deposit -> production handoff -> invoice -> collect balance. |
| Catering CRM | Full catering job lifecycle from enquiry to completion. | Enquiry -> quotation -> deposit -> production -> delivery -> balance -> invoice -> complete. |
| Operations | Daily bake plan, batches, outlet supply, transfers, stock counts, and wastage. | Plan bake -> log batch -> transfer stock -> receive count -> record variance -> review. |
| Inventory | Raw materials, packaging, stock counts, movements, supplier purchases, and reorder control. | Count stock -> create movement -> flag low stock -> prepare supplier purchase -> approve money impact. |
| Finance | Revenue, expenses, supplier bills, payouts, approvals, cashflow, and monthly P&L. | Import sales -> enter expenses -> review exceptions -> owner approves -> close month. |
| Marketing | Campaigns, channels, promotions, content, segments, and attribution. | Plan campaign -> assign channel -> create promotion -> approve discount -> track activity. |
| HR | Staff profiles, roles, outlet access, shifts, attendance placeholders, and onboarding. | Invite staff -> assign role -> assign outlet -> create shift -> review access. |
| Documents | Receipts, quotations, invoices, supplier bills, delivery proof, and import files. | Upload file -> attach record -> review metadata -> lock with source record -> export when needed. |
| Wiki | Ontology, SOPs, table map, workflow rules, and business definitions. | Define term -> attach SOP -> review rule -> publish -> use for training. |
| Settings | Client config, outlets, modules, categories, thresholds, and defaults. | Configure client -> set outlets -> enable modules -> maintain categories -> review approval rules. |

## Key Outlets And Business Lines

| Area | Current workflow implication |
| --- | --- |
| Main Outlet | Primary retail outlet for FeedMe daily sales, production, expense attribution, and owner reporting. |
| Eco Botanic Kiosk | Keep as a configured outlet for historical reporting and transfer logic. The latest client update says it is no longer operating, so it should not drive active daily assumptions unless reactivated. |
| Catering | Managed as a job pipeline with source attribution, quotation, payment milestones, production needs, fulfillment, invoice, and AR. |
| Atlantis / shared-origin jobs | Confirm whether Atlantis should become a formal outlet, brand, or client entity. Shared-origin catering jobs may need revenue split fields. |

## Universal Input Discipline

Every workflow must preserve traceability:

1. Capture raw input from FeedMe, Lark, CSV, WhatsApp, Instagram DM, receipt photo, manual entry, or staff action.
2. Store it as an import batch or draft record.
3. Validate required fields and business rules.
4. Keep invalid rows in review instead of pushing them into reports.
5. Let staff or manager fix draft data while it is still unlocked.
6. Request owner approval when the record affects money, access, discounts, payouts, write-offs, or month close.
7. Lock approved records into the source-of-truth table.
8. Use corrections, voids, or adjustment records for approved data changes.
9. Write activity logs and attach source documents where available.

## Workflow 1: Daily FeedMe Close

Purpose: turn end-of-day POS sales into reliable owner reporting.

| Step | Owner | Output |
| --- | --- | --- |
| Check FeedMe at end of day. | Owner / wife / staff | Daily sales figures by outlet. |
| Enter or import outlet, date, total sales, transaction count, average spend, top-selling products, and payment breakdown. | Staff / manager | Draft or staged FeedMe Daily Sale. |
| Validate payment method totals against total sales. | System / manager | Accepted or rejected rows. |
| Review outlet totals and exceptions. | Manager / owner | Pending approval record. |
| Approve daily close. | Owner | Locked FeedMe Daily Sale. |
| Update dashboard and weekly review. | System | Revenue, outlet split, cash, and trend view. |

Required fields:

| Field group | Fields |
| --- | --- |
| Daily sale | Date, outlet, total sales, transaction count, average spend, top-selling products. |
| Payment methods | Cash, card, TNG, DuitNow, other. |
| Control | Source system, source row ID, entered by, reviewed by, approved by, approved at, notes. |

Primary tables:

`feedme_daily_sales`, `payment_breakdowns`, `feedme_import_batches`, `import_batches`, `import_rows`, `validation_errors`.

## Workflow 2: Expense Control

Purpose: stop missing expenses and make P&L reliable.

| Step | Owner | Output |
| --- | --- | --- |
| Capture expense as soon as possible. | Wife / owner / staff | Draft expense. |
| Attach receipt photo where available. | Staff / owner | Source document. |
| Assign supplier, amount, date, payment method, and category. | Staff / manager | Normalized expense draft. |
| Validate category and required fields. | System / manager | Ready-for-approval expense. |
| Owner approves or rejects money impact. | Owner | Approved or rejected expense. |
| Approved expense enters P&L. | System | Monthly and weekly expense reporting. |

Approved reporting categories:

1. Ingredients / Raw Materials
2. Packaging
3. Utilities
4. Staff Cost
5. Delivery
6. Misc

Approval rules:

| Trigger | Required control |
| --- | --- |
| Supplier bill | Owner approval. |
| Large expense above RM 500 | Owner approval. |
| Payout | Owner approval. |
| Approved expense edit | Finance correction, not silent edit. |

Primary tables:

`expenses`, `suppliers`, `supplier_bills`, `payouts`, `attachments`, `approvals`, `finance_corrections`.

## Workflow 3: Catering Job And AR

Purpose: manage catering from enquiry to invoice while showing deposits, balances, and outstanding AR.

| Step | Owner | Output |
| --- | --- | --- |
| Enquiry arrives through Xiaohongshu/RED, Instagram DM, WhatsApp, referral, event planner, existing customer, or corporate client. | Manager / staff | New enquiry. |
| Discuss requirements and customize package. | Manager / owner | Client requirements. |
| Prepare quotation and quotation items. | Manager | Draft quotation. |
| Send quotation and confirm job. | Manager / owner | Confirmed catering job. |
| Collect payment based on event timing. | Owner / manager | Deposit or full payment milestone. |
| Send production requirement to operations. | Manager | Production task or plan. |
| Deliver or set up event. | Operations / staff | Delivery proof and fulfillment status. |
| Collect balance before event if applicable. | Manager / owner | Paid balance milestone. |
| Issue invoice after payment is received. | Manager / owner | Invoice and document trail. |
| Mark completed. | Manager | Closed catering job. |

Payment rules:

| Event timing | Payment rule |
| --- | --- |
| Event within one month | Collect full payment on confirmation. |
| Event two months to one year out | Collect 50% deposit, then balance before event. |
| Invoice | Issue after payment is received. |

Required fields:

| Field group | Fields |
| --- | --- |
| Enquiry | Source, channel, customer name, company, contact method, enquiry date, event date, event type, requirements, assigned owner, status. |
| Quotation | Job ref, quotation ref, items, subtotal, discount, total, issued at, PDF URL. |
| Payment | Total quote, deposit required, deposit paid, balance due, due dates, paid dates, invoice status. |
| Operations | Production requirement, delivery task, delivery proof, fulfillment status. |
| Attribution | Lead source, campaign source, possible Atlas/Atlantis split if shared. |

Primary tables:

`clients`, `enquiries`, `catering_jobs`, `quotations`, `quotation_items`, `payment_milestones`, `invoices`, `delivery_tasks`, `attachments`.

## Workflow 4: Production And Wastage

Purpose: connect what is produced and wasted to true profit.

| Step | Owner | Output |
| --- | --- | --- |
| Owner sets expected production using day of week, demand, best sellers, and judgment. | Owner | Draft production plan. |
| Staff logs production batch. | Baker / staff | Production batch and batch items. |
| Finished goods are allocated to outlet or catering need. | Staff / manager | Transfer or fulfillment record. |
| Unsold, damaged, or written-off products are logged. | Staff / wife | Wastage log. |
| Manager reviews production variance and wastage reasons. | Manager | Reviewed operations day. |
| Weekly review shows financial impact. | Owner | Wastage cost signal and production learning. |

Current rule:

Production planning should remain owner-led until there is enough clean sales, wastage, and inventory history to suggest quantities automatically.

Wastage fields:

| Field group | Fields |
| --- | --- |
| Wastage log | Date, outlet, product, quantity, reason, recorded by. |
| Cost impact | Estimated unit cost, estimated loss, reporting category. |

Primary tables:

`production_plans`, `production_batches`, `batch_items`, `outlet_transfers`, `wastage_logs`, `products`.

## Workflow 5: Inventory And Supplier Purchasing

Purpose: prevent stock-outs and connect replenishment purchases to finance.

| Step | Owner | Output |
| --- | --- | --- |
| Count kitchen ingredients, baking supplies, bar supplies, and packaging. | Staff | Stock count. |
| System creates inventory movement from count. | System | Movement trail. |
| Compare on-hand quantity to reorder level. | System / manager | Low-stock alert. |
| Prepare supplier purchase or bill. | Manager / owner | Supplier bill draft. |
| Owner approves money impact. | Owner | Approved supplier bill or payout. |
| Purchase feeds expenses and inventory history. | System / manager | P&L and stock control update. |

Initial inventory groups:

1. Kitchen ingredients
2. Baking supplies
3. Bar coffee and beverage supplies
4. Packaging that affects cost or fulfillment

Primary tables:

`inventory_items`, `stock_counts`, `inventory_movements`, `suppliers`, `supplier_bills`, `expenses`, `approvals`.

## Workflow 6: Marketing Attribution

Purpose: understand which demand sources produce real revenue, especially catering.

| Step | Owner | Output |
| --- | --- | --- |
| Plan campaign or demand activity. | Manager / owner | Draft campaign. |
| Assign channels such as Instagram, WhatsApp, Xiaohongshu/RED, direct outreach, signage, referrals, event planners, or corporate. | Manager | Campaign channel records. |
| Create promotion if needed. | Manager | Draft or pending promotion. |
| Owner approves discounts or offers that affect margin. | Owner | Approved promotion. |
| Log campaign activity and link enquiries. | Staff / manager | Attribution record. |
| Review conversion and revenue quality. | Owner | Source performance. |

Primary tables:

`campaigns`, `campaign_channels`, `promotions`, `customer_segments`, `campaign_activities`, `enquiries`, `catering_jobs`.

## Workflow 7: HR, Access, And Shifts

Purpose: keep roles, permissions, outlet access, and shift accountability clear without making HR the first build priority.

| Step | Owner | Output |
| --- | --- | --- |
| Invite or create staff profile. | Owner / manager | Staff profile. |
| Assign role. | Owner | Role-based access. |
| Assign outlet access. | Manager / owner | Staff-outlet link. |
| Create shift if needed. | Manager | Shift record. |
| Review role and access changes. | Owner | Audited access state. |

Primary tables:

`profiles`, `staff_outlet_access`, `outlet_shifts`, `approvals`, `activity_logs`.

## Workflow 8: Documents And Evidence

Purpose: attach evidence to each operational and financial record.

| Document type | Attached to | Why it matters |
| --- | --- | --- |
| Receipt photo | Expense or supplier bill | Proves cost and supports approval. |
| Supplier invoice | Supplier bill / payout | Supports payment and P&L. |
| FeedMe CSV | Import batch / daily sales | Preserves raw sales source. |
| Quotation PDF | Catering job / quotation | Confirms quoted price and scope. |
| Invoice PDF | Catering job / invoice | Supports billing and customer record. |
| Delivery proof | Delivery task / catering job | Confirms fulfillment. |

Primary tables:

`attachments`, `imported_files`, `quotations`, `invoices`, `delivery_tasks`, `expenses`, `supplier_bills`.

## Workflow 9: Owner Dashboard And Weekly Review

Purpose: make the owner able to see the real business result quickly on mobile.

The dashboard should show:

| Metric | Meaning |
| --- | --- |
| FeedMe revenue | Approved outlet POS sales. |
| Catering collected | Deposits and balances already received. |
| Outstanding AR | Unpaid catering deposits and balances. |
| Expenses | Approved expense total by category. |
| Net profit | Revenue minus expenses. |
| Wastage loss | Estimated value of damaged, unsold, or written-off goods. |
| Inventory risk | Low-stock items and pending supplier purchases. |
| Approval queue | Money or control items waiting for owner decision. |
| Exceptions | Rejected imports, missing receipts, unpaid balances, high wastage, and low stock. |

Weekly review flow:

1. Review approved revenue by outlet and catering.
2. Review unpaid catering AR.
3. Review expenses by category.
4. Review wastage and inventory risk.
5. Compare actual performance against owner expectations.
6. Decide actions for production, purchasing, pricing, follow-up, or cost control.
7. Keep notes for monthly close.

## Workflow 10: Month Close

Purpose: create an immutable monthly financial snapshot.

| Step | Owner | Output |
| --- | --- | --- |
| Aggregate approved FeedMe sales. | System / manager | Revenue by outlet. |
| Aggregate catering collected and outstanding AR. | System / manager | Catering cash and receivables. |
| Lock approved expenses and supplier bills. | Manager / owner | Expense total by category. |
| Review exceptions and corrections. | Owner | Clean close package. |
| Approve monthly snapshot. | Owner | Locked month close. |
| Export reports for accountant or review. | Owner / viewer | Report package. |

Month close fields:

`month_start`, `feedme_main`, `feedme_kiosk`, `catering_collected`, `total_expenses`, `outstanding_ar`, `net_profit`, `status`, `closed_by`, `closed_at`.

Primary tables:

`monthly_closes`, `feedme_daily_sales`, `expenses`, `catering_jobs`, `supplier_bills`, `finance_corrections`.

## Approval And Locking Rules

| Record type | Draft owner | Approval owner | Locking rule |
| --- | --- | --- | --- |
| FeedMe Daily Sale | Staff / manager | Owner | Locks after daily close approval. |
| Expense | Staff / owner / wife | Owner | Locks after approval; corrections required after lock. |
| Supplier bill | Manager / owner | Owner | Locks after approval or payout. |
| Payout | Owner | Owner | Owner-only approval. |
| Catering quotation discount | Manager | Owner | Discounts and write-offs require owner approval. |
| Catering invoice | Manager / owner | Owner / manager depending policy | Locks after issued and paid. |
| Production day | Staff | Manager | Reviewed rows affect operations reporting. |
| Stock count | Staff | Manager | Count creates movement and locks after review. |
| Promotion | Manager | Owner if discount exists | Discount promotions require approval. |
| Month close | Manager | Owner | Approved snapshot is immutable. |
| Role or access change | Manager / owner | Owner for sensitive roles | Access changes are audited. |

## Source-Of-Truth Tables By Domain

| Domain | Tables |
| --- | --- |
| Identity and settings | `profiles`, `staff_outlet_access`, `outlets`, `client_settings`, `outlet_shifts`. |
| Input staging | `imported_files`, `import_batches`, `import_rows`, `field_mappings`, `validation_errors`, `feedme_import_batches`. |
| Controls | `approvals`, `activity_logs`, `attachments`. |
| Finance | `feedme_daily_sales`, `payment_breakdowns`, `expenses`, `suppliers`, `supplier_bills`, `payouts`, `monthly_closes`, `finance_corrections`. |
| Sales and catering | `clients`, `enquiries`, `catering_jobs`, `quotations`, `quotation_items`, `payment_milestones`, `invoices`, `delivery_tasks`. |
| Operations | `production_plans`, `production_batches`, `batch_items`, `outlet_transfers`, `inventory_items`, `stock_counts`, `inventory_movements`, `wastage_logs`. |
| Marketing | `campaigns`, `campaign_channels`, `promotions`, `customer_segments`, `campaign_activities`. |
| Products | `product_categories`, `products`. |

## First-Month Implementation Scope

The first month should focus on the workflows that directly answer the profit/loss problem:

1. Daily FeedMe close by outlet.
2. Expense capture with receipt photo, category, owner approval, and P&L posting.
3. Catering job tracker with enquiry source, quotation, deposit, balance, event date, invoice, and AR.
4. Wastage logging with estimated financial loss.
5. Basic inventory counts for kitchen ingredients, bar supplies, packaging, and replenishment alerts.
6. Owner mobile dashboard showing revenue, expenses, net profit, catering AR, wastage loss, inventory risk, and approvals.
7. Weekly owner review comparing actual performance against expectations.

Recommended build order:

1. Finance first, because profit/loss visibility is the critical pain.
2. Catering CRM next, because deposits, balances, source attribution, and invoices affect cash and AR.
3. Operations after that, because production, wastage, and inventory explain why profit differs from sales.
4. WhatsApp AI Agent later, after enquiry and catering data fields are stable.
5. Marketing website later, after source attribution and catering conversion are measurable.

## Open Decisions

1. Confirm whether Atlantis should be modeled as a formal outlet, brand, client, or revenue split dimension.
2. Confirm whether Eco Botanic Kiosk should remain visible in active dashboards or only historical reporting.
3. Confirm the exact FeedMe export format and whether top-selling products can be imported automatically.
4. Confirm who approves expense entries when the owner's wife records them.
5. Confirm the minimum inventory list for the first month.
6. Confirm whether catering quotation and invoice are enough, or whether corporate jobs need agreement templates.
7. Confirm whether wastage should store estimated unit cost directly or calculate it from product/inventory cost.
8. Confirm approval thresholds beyond the current RM 500 large-expense rule.

## Success Definition

The workflow succeeds when the owner can open the system and answer these questions without reconstructing the business from memory:

1. How much did we sell today and this month?
2. How much catering money has been collected?
3. What catering money is still unpaid?
4. What expenses are missing, pending, or approved?
5. What is the real net profit?
6. What products or ingredients are causing wastage or low-stock risk?
7. What approvals need my decision?
8. What should we change next week?

