# The Atlas Maison Ontology Wiki

This wiki defines the shared language for Atlas Maison OS. It turns the business recovery brief into a stable operating model so finance, catering, operations, and future AI workflows use the same terms. For the latest client operating update, see [Atlas Maison Business Wiki](../business-wiki.md).

## System Domains

| Domain | Primary Question | First Build Scope |
| --- | --- | --- |
| Finance | Are FeedMe, catering, and expenses producing profit? | Yes |
| Catering CRM | Which enquiries, quotes, deposits, balances, and invoices need action? | Next |
| Operations | What was produced, transferred, sold, wasted, and replenished? | Later |
| Marketing Attribution | Which campaigns generate revenue? | Later |
| AI Assistant | Which WhatsApp enquiries can be answered or structured automatically? | Later |

## Core Entities

| Entity | Definition | Owner |
| --- | --- | --- |
| Outlet | A physical sales location. Current values: Main Outlet and Eco Botanic Kiosk. | Finance |
| FeedMe Daily Sale | End-of-day POS summary by outlet and payment method. | Finance |
| Catering Job | A B2B/event order tracked from enquiry through invoice completion. | Catering |
| Payment Milestone | Deposit or balance due against a catering job. | Catering + Finance |
| Expense | Business cost normalized into one approved reporting category. | Finance |
| Monthly P&L | Aggregated revenue, expense, and profit statement by calendar month. | Finance |
| Inventory Item | Ingredient or packaging stock that can be counted and replenished. | Operations |
| Production Batch | Bakery output produced for one day or shift. | Operations |
| Transfer | Movement of finished goods from main outlet to kiosk. | Operations |
| Damaged Goods | Unsold, wasted, damaged, or written-off product. | Operations |

## Finance Ontology

Revenue has exactly two source families in the first build:

1. FeedMe POS sales, entered daily by outlet.
2. Catering income, tracked by job with deposit and balance states.

Expenses use the approved reporting categories:

1. Ingredients / Raw Materials
2. Packaging
3. Utilities
4. Staff Cost
5. Delivery
6. Misc

The monthly P&L must always calculate:

1. FeedMe revenue by Main Outlet.
2. FeedMe revenue by Eco Botanic Kiosk.
3. Catering cash collected.
4. Expenses by normalized category.
5. Net profit.
6. Outstanding catering AR.

## Relationship Map

```mermaid
erDiagram
  OUTLET ||--o{ FEEDME_DAILY_SALE : records
  CATERING_JOB ||--o{ PAYMENT_MILESTONE : has
  EXPENSE_CATEGORY ||--o{ EXPENSE : classifies
  MONTHLY_PL ||--o{ FEEDME_DAILY_SALE : aggregates
  MONTHLY_PL ||--o{ CATERING_JOB : aggregates
  MONTHLY_PL ||--o{ EXPENSE : aggregates
  PRODUCTION_BATCH ||--o{ TRANSFER : supplies
  INVENTORY_ITEM ||--o{ PRODUCTION_BATCH : consumed_by
  PRODUCTION_BATCH ||--o{ DAMAGED_GOODS : may_create
```

## Naming Rules

Use `FeedMe Daily Sale`, not `sales record`, when referring to POS end-of-day revenue.
Use `Catering Job`, not `event`, when the item has commercial value and payment tracking.
Use `Payment Milestone` for deposits and balances.
Use `Outstanding AR` for unpaid catering deposits or balances.
Use `Expense Category` only for the six approved categories.

## First System Slice

The current app implements the Finance Command Center:

1. Month-to-date revenue.
2. FeedMe Main vs Kiosk split.
3. Catering cash collected.
4. Normalized expenses.
5. Net profit.
6. Outstanding catering AR.
7. Daily FeedMe entry form.
8. Embedded ontology wiki rail.
