# Finance reporting

Open Finance → Profit & Loss (`/finance/pnl`). Choose Combined, Atlas or Atlantis, then All records, a month or custom dates. The preview, PDF and Excel use the same dataset. Draft exports show unresolved records; they are not final accounts.

## What enters the report

- Approved POS daily sales, on business date. Pending/draft POS rows are review issues, not revenue.
- Approved standalone invoices, on invoice date. Imported invoices require explicit reconciliation before inclusion. Draft, rejected and voided invoices are excluded.
- Delivered/balance-due/invoiced/completed catering jobs, on event date and with their company allocation. Catering invoices linked through `catering_job_id` are represented by the job. Deposits are not counted a second time as revenue.
- Event Sales saved in Supabase. Atlantis-source sales go to Atlantis; Atlas-source sales split 50/50. Old browser-only Event Sales are migrated using a unique legacy identity when opening Catering or Finance on that browser.
- Approved expenses, using their date and company allocation. Ingredients and packaging default to cost of sales; other categories default to operating expenses. Reconcile/classify can override the section or exclude a documented balance-sheet item.
- Approved supplier bills after reconciliation: either classify a separate cost or link an expense that already represents the bill.
- Signed adjustments for inventory, accruals, depreciation, tax or reversals, with company, date, section, category and supporting reason. Positive adds revenue/cost; negative reverses it.

Payouts and payment settlements do not create another cost or another sale. Wastage quantity records have no reliable monetary valuation and are not automatically added on top of ingredient purchases. Enter documented valuation adjustments when applicable. The result is a recorded-cost management P&L, not a full general ledger or statutory accounts.

## Reconcile before closing

1. Expand Reconciliation & approvals. Open pending records in their source module and approve/reject them after checking the evidence.
2. For each imported invoice or supplier bill, choose Separate transaction or Already included in another record. A duplicate requires an actual matching source and a reason; amounts are never guessed from customer names.
3. Confirm company allocation and classify costs. Balance-sheet exclusions require a reason.
4. Review stock changes, payroll, accruals, tax and any missing expenses. Add supported adjustments. Zero recorded costs do not establish zero actual costs.
5. Select a completed month. Save draft, then the owner chooses Close month and enters a completeness note. The database recalculates every company and rejects unresolved sources, empty periods and months that have not ended.

Approved months are locked in the database, not just in the UI. An owner can Reopen with reason. The previous approved snapshot is retained in `finance_close_history` and its PDF/Excel can be downloaded from Previous closed reports. Historical exports are labelled Superseded. Invoice payment settlement can continue without changing the frozen report.

## Export

- Preview / download PDF opens the actual PDF with page navigation, including on phones. Download PDF saves it.
- Export Excel creates an `.xlsx` workbook with P&L, Monthly, Transactions, Reconciliation, and Basis & notes sheets. Values are numeric; customer text is literal text, not executable formulas.
- All-record/custom-date reports remain draft. Select a closed month to export its frozen snapshot.
- Receivables are current balances of included sales in the period. They are not historical aged receivables. A closed report freezes the balance as of close.

## Verification and maintenance

`node --test tests/*.test.mjs` covers calculations and export artifacts. `scripts/test-finance-db.sh` builds a disposable PostgreSQL fixture and tests approval, duplicate handling, cent allocation, server totals, locking, payment settlement and reopen history. No business records are modified by these tests.

For UI testing, `node scripts/finance-ui-fixture.mjs` generates a development-only `/finance-check` screen with synthetic records. Use `node scripts/finance-ui-fixture.mjs --clean` before building. It must never be deployed. The actual application still requires Supabase sign-in.

Migration: `supabase/migrations/20261130062352_finance_reporting.sql`. Reporting views use invoker security, new tables have RLS, and report functions use trusted active profile roles. Finance read roles: owner, manager, accountant, viewer. Write roles: owner, manager. Closing/reopening: owner only.
