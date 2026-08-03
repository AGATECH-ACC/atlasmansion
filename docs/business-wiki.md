# Atlas Maison Business Wiki

This wiki summarizes the latest client operating update and connects it back to the existing Atlas Maison OS wiki, ERP map, and implementation files.

## Related Project Wiki And Sources

| Area | Project file | Why it matters |
| --- | --- | --- |
| Project overview | [README.md](../README.md) | Defines Atlas Maison OS as a finance-first operating system and states the build order. |
| Shared language | [docs/ontology/README.md](ontology/README.md) | Defines the official system terms for Finance, Catering CRM, Operations, Marketing, and AI workflows. |
| ERP and database map | [docs/erp-functions-database.md](erp-functions-database.md) | Maps each operating workflow to Supabase tables and service modules. |
| Wiki app page | [app/(dashboard)/wiki/page.tsx](<../app/(dashboard)/wiki/page.tsx>) | Displays the in-app ontology wiki and workflow rules. |
| OneSystem data model | [data/onesystem.ts](../data/onesystem.ts) | Holds current workflow, import, inventory, production, and table definitions used by the dashboard. |
| Atlas demo data | [data/atlas.ts](../data/atlas.ts) | Holds current sample FeedMe sales, catering jobs, expenses, and ontology relationships. |
| Database schema | [supabase/schema.sql](../supabase/schema.sql) | Defines the planned `atlas` schema tables for finance, catering, inventory, operations, approvals, and logs. |

## Client Update Summary

The owner's clearest business pain is not sales visibility alone. FeedMe already gives daily sales, transaction counts, average spend, and top-selling products. The real gap is profitability visibility: expenses, wastage, inventory costs, and catering margins are not consistently recorded, so the owner cannot see true profit and loss at any time.

The first system target should therefore remain finance-led: turn daily sales, catering payments, expenses, wastage, and inventory usage into a weekly owner review view with real P&L, outstanding receivables, and operational loss signals.

## Current Business Reality

| Topic | Current process | System implication |
| --- | --- | --- |
| Daily FeedMe sales | Atlantis sales are manually checked by the owner, copied into Apple Notes, and shared in WhatsApp. Atlas had no formal daily close. | Build a daily FeedMe close flow by outlet with owner review and locked daily records. |
| Outlet sales tracking | Atlantis is tracked separately. Atlas sales were viewed in FeedMe only when needed. Eco Botanic kiosk is no longer operating. | Preserve outlet-level structure, but mark inactive outlets clearly so historical data stays useful. |
| Daily sales fields | Total sales, transaction count, average spend per transaction, and top-selling products. | Extend FeedMe Daily Sale beyond payment totals to include operating KPIs and top products. |
| Catering confirmations | Enquiries come through Instagram DM or WhatsApp. Requirements are discussed, customized, quoted, confirmed, paid, then invoiced. | Catering CRM should track enquiry source, quotation, payment terms, production, fulfillment, balance, and invoice. |
| Catering payment rules | Events within one month collect full payment on confirmation. Events two months to one year out collect 50% deposit, then balance before the event. Invoice is issued after payment. | Payment milestones need due dates, paid status, and AR reporting. |
| Catering volume | Atlas historically handled 1-2 jobs in slower months and 4-5 in busier months. Atlantis currently has one shared-origin catering job split 50/50 with Atlas. | Track attribution and revenue split where jobs originate from one brand/outlet but are fulfilled or credited across another. |
| Catering lead sources | Xiaohongshu/RED, Instagram DM, WhatsApp, existing customers, referrals, event planners, and corporate clients. No formal source analysis. | Add structured enquiry source and campaign/source attribution fields. |
| Expenses | Mostly managed by the owner's wife. Recording has no fixed schedule; some expenses are missed. No receipt photo process. | Expense capture must be simple, mobile-friendly, receipt-backed, and approval-based before entering P&L. |
| Accounting software | No SQL Accounting, QuickBooks, Wave, or dedicated accounting software. Notes and Lark hold separate operational information. | Atlas Maison OS becomes the operating ledger first; future export/accounting integration can come later. |
| Production planning | Owner decides manually based on day of week, expected demand, and best-selling products. Weekends need higher production; Sundays are lower. | Keep owner-led planning first, then add suggested production targets only after enough clean sales and wastage history exists. |
| Wastage | Owner's wife records unsold/damaged items in Lark, but the process does not yet calculate financial loss clearly. | Wastage logs need product, quantity, reason, outlet, date, and estimated cost impact. |
| Inventory | Kitchen and bar inventory are monitored manually by observation and experience. Replenishment happens when stock looks low. | Start with stock counts, low-stock alerts, inventory movements, and supplier bills for ingredients, packaging, coffee, and beverage supplies. |
| Eco Botanic kiosk | Kiosk was supplied daily from the main kitchen, had no separate production or inventory, and is no longer operating. | Keep kiosk as an outlet with historical transfer logic, but remove it from active daily operational assumptions unless reactivated. |
| Staff scheduling | Arranged verbally with no formal scheduling tool. | HR scheduling is not first priority; keep as later module unless staffing becomes a control issue. |
| Daily system users | Owner Lim Chuan Hao and his wife. Owner is the main daily user for monitoring and decision-making. | Design the first workflows for owner plus wife, not a large admin team. |
| Mobile dashboard | Owner currently checks FeedMe on mobile. | Owner dashboard must work well on mobile and summarize sales, expenses, AR, wastage, inventory, and profit quickly. |

## First Business Priority

The number one problem to solve is:

> I can't see my real profit/loss clearly.

Success means the owner can see the overall business result at any time, review performance weekly, spot problems early, and make decisions from accurate data instead of memory or assumptions. The client wants the core system implemented within one month.

## Recommended First-Month Scope

1. Daily FeedMe close by outlet.
2. Expense capture with receipt photo, category, owner approval, and P&L posting.
3. Catering job tracker with enquiry source, quotation, deposit, balance, event date, invoice, and AR.
4. Wastage logging with estimated financial loss.
5. Basic inventory counts for kitchen ingredients, bar supplies, packaging, and replenishment alerts.
6. Owner mobile dashboard showing revenue, expenses, net profit, catering AR, wastage loss, and inventory risk.
7. Weekly review view that compares actual performance against the owner's expectations.

## Workflow Definitions

### Daily FeedMe Close

1. Owner or wife checks FeedMe at end of day.
2. Record outlet, date, total sales, transaction count, average spend, and top-selling products.
3. Record payment method breakdown when available.
4. Review and approve the daily close.
5. Lock the record into the Finance dashboard and weekly review.

This maps to `FeedMe Daily Sale` in the ontology and to `atlas.feedme_daily_sales` plus `atlas.payment_breakdowns` in the database map.

### Catering Job

1. Enquiry arrives from Xiaohongshu/RED, Instagram DM, WhatsApp, referral, event planner, existing customer, or corporate client.
2. Requirements are discussed and customized.
3. Quotation is prepared.
4. Customer confirms through WhatsApp and payment arrangement.
5. Collect full payment for events within one month, or collect 50% deposit for events two months to one year out.
6. Plan production and preparation.
7. Deliver or set up the event.
8. Collect balance before the event when applicable.
9. Issue invoice after payment is received.

This maps to `Catering Job`, `Quotation`, `Payment Milestone`, `Invoice`, and `Outstanding AR`.

### Expense Control

1. Wife or owner records expense.
2. Attach receipt photo where available.
3. Assign supplier, amount, date, and expense category.
4. Owner reviews and approves.
5. Approved expense enters P&L.

This maps to `Expense`, `Supplier Bill`, `Attachment`, `Approval`, and `Monthly P&L`.

### Production And Wastage

1. Owner sets production quantities manually using day-of-week expectations and product demand.
2. Core best sellers are produced daily.
3. Other product quantities are adjusted by experience.
4. Unsold or damaged products are logged by product, quantity, reason, and date.
5. System estimates wastage cost and shows the financial impact in weekly review.

This maps to `Production Plan`, `Production Batch`, `Batch Item`, and `Wastage Log`.

### Inventory

1. Track kitchen ingredients and baking supplies.
2. Track bar coffee and beverage supplies.
3. Track packaging where it affects cost or fulfillment.
4. Count stock regularly enough to catch low supply before production is affected.
5. Connect replenishment purchases to expenses and supplier bills.

This maps to `Inventory Item`, `Stock Count`, `Inventory Movement`, `Supplier`, and `Supplier Bill`.

## Data Fields To Add Or Confirm

| Workflow | Fields |
| --- | --- |
| FeedMe Daily Sale | Date, outlet, total sales, transaction count, average spend, top-selling products, cash, card, TNG, DuitNow, other payment, reviewed by, approved by. |
| Catering Enquiry | Source, channel, customer name, company, contact method, enquiry date, event date, event type, requirements, owner, status. |
| Catering Payment | Total quote, deposit required, deposit paid, balance due, payment due date, invoice status, attribution split if shared between Atlas and Atlantis. |
| Expense | Date, supplier, category, amount, payment method, receipt photo, recorded by, approved by, notes. |
| Wastage | Date, outlet, product, quantity, reason, estimated unit cost, estimated loss, recorded by. |
| Inventory | Item, category, unit, current count, reorder level, supplier, last counted date, movement type. |

## Decisions And Open Questions

1. Confirm whether `Atlantis` should be added as a formal outlet, brand, or client entity separate from Atlas Maison.
2. Confirm whether inactive Eco Botanic kiosk should stay visible in owner dashboard or only appear in historical reports.
3. Confirm the exact FeedMe export format and whether top-selling products can be imported automatically.
4. Confirm who approves expense entries when the wife records them.
5. Confirm the minimum inventory list for the first month so the system does not become too heavy to maintain.
6. Confirm whether catering quotation plus invoice is enough, or whether larger corporate jobs need an agreement template later.

## Build Alignment

The client update supports the existing build order in [README.md](../README.md):

1. Finance first, because profit/loss visibility is the critical pain.
2. Catering CRM next, because deposits, balances, source attribution, and invoices affect cash and AR.
3. Operations after that, because production, wastage, and inventory explain why profit differs from sales.
4. WhatsApp AI Agent later, after enquiry and catering data fields are stable.
5. Marketing Website later, after source attribution and catering conversion are measurable.

The system should stay owner-led in the first month: simple daily input, clean approvals, and a dashboard that makes the true business result obvious.
