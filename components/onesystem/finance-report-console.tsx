"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/onesystem/form-dialog";
import { InvoicePdfPreview } from "@/components/onesystem/invoice-pdf-preview";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import {
  buildFinanceReport,
  financeMoney as money,
  loadFinanceDataset,
  monthRange,
  reportBasis,
  type FinanceCompany,
  type FinanceDataset,
  type FinanceReview,
  type FinanceReport,
} from "@/lib/onesystem/finance-report";
import {
  loadLocalEventSales,
  loadRemoteEventSales,
} from "@/lib/onesystem/event-sales";
import { malaysiaToday } from "@/lib/onesystem/invoices";
import type { MonthlyClose } from "@/lib/db/types";

const selectClass =
  "min-h-11 w-full min-w-0 rounded-xl border bg-background px-3 text-sm";
const messageOf = (e: unknown) =>
  e instanceof Error ? e.message : "Unable to complete this action. Try again.";
const sourceHref = (table: string) =>
  table === "invoices"
    ? "/finance/invoices"
    : table === "expenses"
      ? "/finance/expenses"
      : table === "feedme_daily_sales"
        ? "/sales"
        : table === "supplier_bills"
          ? "/finance"
          : table === "finance_adjustments"
            ? "/finance/pnl"
            : "/catering";
const emptyRule = {
  treatment: "include",
  matched: "",
  company: "",
  group: "revenue",
  category: "",
  reason: "",
};

export function FinanceReportConsole({
  monthClose = false,
}: {
  monthClose?: boolean;
}) {
  const [data, setData] = useState<FinanceDataset | null>(null),
    [closes, setCloses] = useState<MonthlyClose[]>([]);
  const [history, setHistory] = useState<
    Array<{
      id: string;
      snapshot: MonthlyClose;
      reason: string;
      created_at: string;
    }>
  >([]);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [role, setRole] = useState(""),
    [company, setCompany] = useState<FinanceCompany>("combined");
  const [period, setPeriod] = useState(
    monthClose ? malaysiaToday().slice(0, 7) : "all",
  );
  const [customStart, setCustomStart] = useState(
      `${malaysiaToday().slice(0, 4)}-01-01`,
    ),
    [customEnd, setCustomEnd] = useState(malaysiaToday());
  const [useClosed, setUseClosed] = useState(true),
    [reviewAll, setReviewAll] = useState(false),
    [search, setSearch] = useState("");
  const [target, setTarget] = useState<FinanceReview | null>(null),
    [rule, setRule] = useState(emptyRule);
  const [closeAction, setCloseAction] = useState<"close" | "reopen" | null>(
      null,
    ),
    [closeNote, setCloseNote] = useState("");
  const [adjustOpen, setAdjustOpen] = useState(false),
    [adjust, setAdjust] = useState({
      date: malaysiaToday(),
      company_key: "bakery",
      account_group: "cogs",
      category: "Inventory adjustment",
      amount: "",
      reason: "",
    });
  const [preview, setPreview] = useState<{
    blob: Blob;
    url: string;
    filename: string;
  } | null>(null);
  const [download, setDownload] = useState<{
    url: string;
    filename: string;
  } | null>(null);
  const [reviewLimit, setReviewLimit] = useState(10);
  useEffect(() => {
    setReviewLimit(10);
  }, [search, reviewAll, company, period]);
  const loadId = useRef(0);
  const canWrite = role === "owner" || role === "manager";
  const load = useCallback(async () => {
    const id = ++loadId.current;
    setLoading(true);
    setError("");
    try {
      const client = createBrowserSupabaseClient();
      if (!client) throw new Error("Finance is not configured.");
      const {
        data: { session },
      } = await client.auth.getSession();
      if (!session) throw new Error("Sign in to load finance records.");
      if (loadLocalEventSales().some((row) => !row.remote))
        await loadRemoteEventSales();
      const [dataset, result, profile, historyResult] = await Promise.all([
        loadFinanceDataset(client),
        client
          .from("monthly_closes")
          .select("*")
          .order("month_start", { ascending: false }),
        client
          .from("profiles")
          .select("role,active")
          .eq("id", session.user.id)
          .single(),
        client
          .from("finance_close_history")
          .select("*")
          .order("created_at", { ascending: false }),
      ]);
      if (id !== loadId.current) return;
      if (historyResult.error) throw new Error(historyResult.error.message);
      setHistory(
        (historyResult.data ?? []).map((row) => ({
          ...row,
          snapshot: row.snapshot as unknown as MonthlyClose,
        })),
      );
      if (result.error) throw new Error(result.error.message);
      if (profile.error) throw new Error(profile.error.message);
      if (id !== loadId.current) return;
      setData(dataset);
      setCloses(result.data ?? []);
      setRole(profile.data?.active ? profile.data.role : "");
    } catch (e) {
      if (id === loadId.current) {
        setError(messageOf(e));
        setData(null);
      }
    } finally {
      if (id === loadId.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    return () => {
      loadId.current++;
    };
  }, [load]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  useEffect(
    () => () => {
      if (download) URL.revokeObjectURL(download.url);
    },
    [download],
  );
  const months = useMemo(
    () =>
      [
        ...new Set([
          malaysiaToday().slice(0, 7),
          ...(data?.review ?? []).map((r) => r.line_date.slice(0, 7)),
          ...closes.map((c) => c.month_start.slice(0, 7)),
        ]),
      ]
        .sort()
        .reverse(),
    [data, closes],
  );
  const range = useMemo(
    () =>
      period === "custom"
        ? { start: customStart, end: customEnd }
        : period === "all"
          ? {
              start:
                data?.review.map((r) => r.line_date).sort()[0] ??
                malaysiaToday(),
              end:
                data?.review
                  .map((r) => r.line_date)
                  .sort()
                  .at(-1) ?? malaysiaToday(),
            }
          : monthRange(period),
    [period, customStart, customEnd, data],
  );
  const saved = closes.find((c) => c.month_start === `${period}-01`);
  const closed = saved?.status === "approved" && !!saved.report && useClosed;
  useEffect(() => {
    setNotice("");
    setDownload(null);
  }, [company, period, customStart, customEnd]);
  useEffect(() => {
    setDownload(null);
  }, [data, closed]);
  const report = useMemo(() => {
    if (!data || !range.start || !range.end || range.start > range.end)
      return null;
    return buildFinanceReport(
      closed ? (saved!.report as unknown as FinanceDataset) : data,
      company,
      range.start,
      range.end,
      closed,
    );
  }, [data, range, company, closed, saved]);
  const reviewRows = (report?.review ?? []).filter(
    (r) =>
      (reviewAll || r.issue) &&
      `${r.reference} ${r.source_table}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const candidates = (data?.review ?? []).filter(
    (r) =>
      r.eligible &&
      !r.issue &&
      r.treatment !== "duplicate" &&
      r.treatment !== "balance_sheet" &&
      (r.account_group === "revenue") ===
        (target?.account_group === "revenue") &&
      !(
        r.source_table === target?.source_table &&
        r.source_id === target?.source_id
      ),
  );
  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }
  function clientOrThrow() {
    const client = createBrowserSupabaseClient();
    if (!client) throw new Error("Finance is not configured.");
    return client;
  }
  async function saveRule() {
    await action(async () => {
      if (!target) return;
      if (rule.reason.trim().length < 5)
        throw new Error("Enter a clear reconciliation reason.");
      const [matched_table, matched_id] = rule.matched.split(":");
      if (rule.treatment === "duplicate" && !matched_id)
        throw new Error("Select the record that already includes this amount.");
      const { error } = await clientOrThrow()
        .from("finance_source_rules")
        .upsert({
          source_table: target.source_table,
          source_id: target.source_id,
          treatment: rule.treatment,
          matched_table: rule.treatment === "duplicate" ? matched_table : null,
          matched_id: rule.treatment === "duplicate" ? matched_id : null,
          company_key: rule.company || null,
          account_group: rule.group,
          category: rule.category.trim() || null,
          reason: rule.reason.trim(),
        });
      if (error) throw new Error(error.message);
      setTarget(null);
      await load();
      setNotice("Reconciliation saved. All report totals have been refreshed.");
    });
  }
  async function saveClose(status: "draft" | "approved", reopen = false) {
    await action(async () => {
      if (!/^\d{4}-\d{2}$/.test(period))
        throw new Error("Select one month to save or close.");
      if ((status === "approved" || reopen) && closeNote.trim().length < 5)
        throw new Error("Enter a completeness / reopening note.");
      const { error } = await clientOrThrow()
        .from("monthly_closes")
        .upsert(
          {
            month_start: `${period}-01`,
            status,
            review_note:
              closeNote.trim() || "Draft prepared from the live ledger",
          },
          { onConflict: "month_start" },
        );
      if (error) throw new Error(error.message);
      setCloseAction(null);
      setCloseNote("");
      setUseClosed(true);
      await load();
      setNotice(
        reopen
          ? "Month reopened. The previous report is retained in close history."
          : status === "approved"
            ? "Month closed. The report is now locked."
            : "Draft saved from the server calculation.",
      );
    });
  }
  async function addAdjustment() {
    await action(async () => {
      const amount = Number(adjust.amount);
      if (
        !Number.isFinite(amount) ||
        !amount ||
        Math.abs(amount) > 9999999999.99 ||
        Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001
      )
        throw new Error("Enter a non-zero amount with up to 2 decimal places.");
      if (
        !adjust.date ||
        !adjust.category.trim() ||
        adjust.reason.trim().length < 5
      )
        throw new Error("Enter the date, category and a clear reason.");
      const { error } = await clientOrThrow()
        .from("finance_adjustments")
        .insert({ ...adjust, amount });
      if (error) throw new Error(error.message);
      setAdjustOpen(false);
      setAdjust((a) => ({ ...a, amount: "", reason: "" }));
      await load();
      setNotice(
        "Adjustment recorded. It is included in the selected company and date.",
      );
    });
  }
  async function exportReport(kind: "pdf" | "excel", override?: FinanceReport) {
    const selected = override ?? report;
    if (!selected) return;
    await action(async () => {
      const { createFinancePdf, createFinanceWorkbook, reportFilename } =
        await import("@/lib/onesystem/finance-report-export");
      const blob = await (kind === "pdf"
        ? createFinancePdf(selected)
        : createFinanceWorkbook(selected));
      const filename = `${reportFilename(selected)}.${kind === "pdf" ? "pdf" : "xlsx"}`,
        url = URL.createObjectURL(blob);
      if (kind === "pdf") setPreview({ blob, url, filename });
      else {
        setDownload({ url, filename });
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        setNotice(
          "Excel is ready. Use the download link below if your browser did not save it.",
        );
      }
    });
  }
  return (
    <section
      className="grid min-w-0 gap-5 rounded-3xl border bg-card p-4 sm:p-6"
      data-testid="finance-report"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold">
            {monthClose ? "Month Close Control" : "Profit & Loss"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Review revenue, cost of sales and operating expenses. Export the
            same figures you see here.
          </p>
        </div>
        <Button
          className="min-h-11"
          variant="outline"
          disabled={loading || busy}
          onClick={() => void load()}
        >
          Refresh report
        </Button>
      </div>
      {error && (
        <p
          role="alert"
          className="break-words rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border bg-muted/40 p-3 text-sm">
          {notice}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm">
          Company
          <select
            aria-label="P&L company"
            className={selectClass}
            value={company}
            onChange={(e) => setCompany(e.target.value as FinanceCompany)}
          >
            <option value="combined">Combined</option>
            <option value="bakery">Atlas</option>
            <option value="cafe">Atlantis</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Period
          <select
            aria-label="P&L period"
            className={selectClass}
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value);
              setUseClosed(true);
            }}
          >
            <option value="all">All records</option>
            {months.map((m) => (
              <option key={m}>{m}</option>
            ))}
            <option value="custom">Custom dates</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <label className="grid gap-1 text-sm">
              From
              <Input
                className="min-h-11"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              To
              <Input
                className="min-h-11"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      {saved?.status === "approved" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <p>
            Closed on {saved.closed_at?.slice(0, 10)}. {saved.review_note}
          </p>
          <label className="mt-2 flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={useClosed}
              onChange={(e) => setUseClosed(e.target.checked)}
            />
            Use the saved, closed report
          </label>
        </div>
      )}
      {loading ? (
        <p role="status">Loading finance records…</p>
      ) : !report ? (
        <p>Choose a valid period to view the report.</p>
      ) : (
        <>
          <div
            className={`rounded-xl border p-3 text-sm ${report.issues.length ? "border-amber-200 bg-amber-50 text-amber-950" : "bg-muted/30"}`}
          >
            <strong>{report.status}</strong>
            <p className="mt-1">
              {report.start} to {report.end} · {report.companyName} · MYR
            </p>
            {report.issues.length > 0 && (
              <p className="mt-1">
                {report.issues.length} source records need attention. Their
                amounts are excluded until resolved.
              </p>
            )}
            {!report.lines.length && (
              <p className="mt-1">No reportable transactions in this period.</p>
            )}
          </div>
          <div className="mobile-metrics grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Revenue", report.revenue],
              ["Cost of sales", report.cogs],
              ["Gross profit", report.grossProfit],
              ["Net profit / (loss)", report.netProfit],
            ].map(([label, value]) => (
              <div
                className="min-w-0 rounded-2xl bg-muted/40 p-3 sm:p-4"
                key={label}
              >
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-2 text-lg font-semibold tabular-nums [overflow-wrap:normal] sm:text-xl">
                  {money(Number(value)).replace(/\u00a0/g, " ")}
                </p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border p-4" aria-label="P&L preview">
            {(["revenue", "cogs", "opex"] as const).map((group) => (
              <div key={group} className="mb-5 last:mb-0">
                {group === "opex" && (
                  <div className="mb-5 flex justify-between gap-3 border-y py-3 font-semibold">
                    <span>Gross profit</span>
                    <span className="text-right tabular-nums">
                      {money(report.grossProfit)}
                    </span>
                  </div>
                )}
                <h3 className="mb-2 font-semibold">
                  {group === "revenue"
                    ? "Revenue"
                    : group === "cogs"
                      ? "Cost of sales"
                      : "Operating expenses"}
                </h3>
                {report.categories
                  .filter((c) => c.group === group)
                  .map((c) => (
                    <div
                      className="flex justify-between gap-4 py-2 text-sm"
                      key={c.category}
                    >
                      <span className="min-w-0 break-words">{c.category}</span>
                      <span className="shrink-0 tabular-nums">
                        {money(c.amount)}
                      </span>
                    </div>
                  ))}
                <div className="flex justify-between gap-3 border-t pt-3 text-sm font-medium">
                  <span>
                    Total{" "}
                    {group === "revenue"
                      ? "revenue"
                      : group === "cogs"
                        ? "cost of sales"
                        : "operating expenses"}
                  </span>
                  <span className="text-right tabular-nums">
                    {money(report[group])}
                  </span>
                </div>
              </div>
            ))}
            <div className="mt-5 flex justify-between gap-3 border-t pt-4 text-lg font-semibold">
              <span>Net profit / (loss)</span>
              <span className="text-right tabular-nums">
                {money(report.netProfit)}
              </span>
            </div>
          </div>
          <div className="grid gap-2 sm:flex sm:flex-wrap">
            <Button
              className="min-h-11"
              disabled={busy}
              onClick={() => void exportReport("pdf")}
            >
              Preview / download PDF
            </Button>
            <Button
              className="min-h-11"
              variant="outline"
              disabled={busy}
              onClick={() => void exportReport("excel")}
            >
              Export Excel
            </Button>
            {canWrite && (
              <Button
                className="min-h-11"
                variant="outline"
                disabled={busy || closed}
                onClick={() => setAdjustOpen(true)}
              >
                Add adjustment
              </Button>
            )}
          </div>
          {download && (
            <a
              className="min-h-11 break-all text-sm underline"
              href={download.url}
              download={download.filename}
            >
              Download {download.filename}
            </a>
          )}
          <details className="rounded-xl border p-4">
            <summary className="min-h-11 cursor-pointer font-medium">
              Monthly comparison & source transactions ({report.lines.length})
            </summary>
            <div className="grid gap-3">
              {report.monthly.map((m) => (
                <div
                  className="rounded-xl bg-muted/30 p-3 text-sm"
                  key={m.month}
                >
                  <strong>{m.month}</strong>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <span>Revenue {money(m.revenue)}</span>
                    <span>Net {money(m.netProfit)}</span>
                  </div>
                </div>
              ))}
              {report.lines.map((l) => (
                <div
                  className="grid gap-1 border-t pt-3 text-sm"
                  key={`${l.source_table}-${l.source_id}-${l.company_key}`}
                >
                  <span className="break-words font-medium">{l.reference}</span>
                  <span>
                    {l.line_date} ·{" "}
                    {l.company_key === "bakery" ? "Atlas" : "Atlantis"} ·{" "}
                    {l.category}
                  </span>
                  <span className="tabular-nums">
                    {money(Number(l.amount))}
                  </span>
                  <Link
                    className="min-h-11 py-2 underline"
                    href={sourceHref(l.source_table)}
                  >
                    Open source
                  </Link>
                </div>
              ))}
            </div>
          </details>
          <details
            className="rounded-xl border p-4"
            open={report.issues.length > 0}
          >
            <summary className="min-h-11 cursor-pointer font-medium">
              Reconciliation & approvals ({report.issues.length} to review)
            </summary>
            <div className="grid gap-3">
              <p className="text-sm text-muted-foreground">
                Match repeated invoices / bills to their original transaction,
                or confirm they are separate. Approve pending records in their
                source module.
              </p>
              <Input
                aria-label="Search reconciliation"
                className="min-h-11"
                placeholder="Search reference or source"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={reviewAll}
                  onChange={(e) => setReviewAll(e.target.checked)}
                />
                Show all source records, including resolved and drafts
              </label>
              {reviewRows.slice(0, reviewLimit).map((r) => (
                <div
                  key={`${r.source_table}:${r.source_id}`}
                  className="grid gap-2 rounded-xl border p-3 text-sm"
                >
                  <strong className="break-words">{r.reference}</strong>
                  <p>
                    {r.line_date} · {r.source_table.replaceAll("_", " ")} ·{" "}
                    {money(Number(r.amount))}
                  </p>
                  <p className={r.issue ? "text-amber-800" : ""}>
                    {r.issue ??
                      (r.treatment === "duplicate"
                        ? "Already counted in linked source"
                        : r.treatment === "balance_sheet"
                          ? "Balance-sheet item, excluded"
                          : r.eligible
                            ? "Included"
                            : "Not recognized / not yet approved")}
                  </p>
                  {r.reason && (
                    <p className="break-words text-muted-foreground">
                      {r.reason}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button asChild className="min-h-11" variant="outline">
                      <Link href={sourceHref(r.source_table)}>Open source</Link>
                    </Button>
                    {canWrite &&
                      !closed &&
                      r.eligible &&
                      r.source_table !== "feedme_daily_sales" &&
                      r.source_table !== "finance_adjustments" && (
                        <Button
                          className="min-h-11"
                          variant="outline"
                          onClick={() => {
                            setTarget(r);
                            setRule({
                              treatment: r.treatment ?? "include",
                              matched: r.matched_id
                                ? `${r.matched_table}:${r.matched_id}`
                                : "",
                              company: r.reporting_company ?? "",
                              group: r.reporting_group,
                              category: r.reporting_category,
                              reason: r.reason ?? "",
                            });
                          }}
                        >
                          Reconcile / classify
                        </Button>
                      )}
                  </div>
                </div>
              ))}
              {reviewRows.length > reviewLimit && (
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setReviewLimit((n) => n + 10)}
                >
                  Show more ({reviewLimit} of {reviewRows.length})
                </Button>
              )}
              {!reviewRows.length && (
                <p className="text-sm">No matching review records.</p>
              )}
            </div>
          </details>
          <div className="rounded-xl border p-4">
            <h3 className="font-semibold">Month close</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Select one month. Closing freezes all companies together. An owner
              confirms that expenses, inventory adjustments and other entries
              are complete.
            </p>
            {!/^\d{4}-\d{2}$/.test(period) ? (
              <p className="mt-3 text-sm">
                Select a month above to save or close it.
              </p>
            ) : (
              <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">
                {saved?.status === "approved" ? (
                  role === "owner" && (
                    <Button
                      className="min-h-11"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setCloseNote("");
                        setCloseAction("reopen");
                      }}
                    >
                      Reopen with reason
                    </Button>
                  )
                ) : (
                  <>
                    {canWrite && (
                      <Button
                        className="min-h-11"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void saveClose("draft")}
                      >
                        Save draft
                      </Button>
                    )}
                    {role === "owner" && (
                      <Button
                        className="min-h-11"
                        disabled={
                          busy || !!report.issues.length || !report.lines.length
                        }
                        onClick={() => {
                          setCloseNote("");
                          setCloseAction("close");
                        }}
                      >
                        Close month
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          {history.some((h) => h.snapshot.month_start?.startsWith(period)) && (
            <details className="rounded-xl border p-4">
              <summary className="min-h-11 cursor-pointer font-medium">
                Previous closed reports
              </summary>
              <div className="grid gap-3">
                {history
                  .filter((h) => h.snapshot.month_start?.startsWith(period))
                  .map((h) => (
                    <div key={h.id} className="rounded-xl border p-3 text-sm">
                      <p>
                        Closed {h.snapshot.closed_at?.slice(0, 10)} · Reopened{" "}
                        {h.created_at.slice(0, 10)}
                      </p>
                      <p className="my-2 break-words">{h.reason}</p>
                      <div className="flex flex-wrap gap-2">
                        {(["pdf", "excel"] as const).map((kind) => (
                          <Button
                            key={kind}
                            variant="outline"
                            className="min-h-11"
                            disabled={busy || !h.snapshot.report}
                            onClick={() => {
                              const old = h.snapshot
                                .report as unknown as FinanceDataset;
                              const r = buildFinanceReport(
                                old,
                                company,
                                old.start,
                                old.end,
                                true,
                              );
                              void exportReport(kind, {
                                ...r,
                                status: "Superseded closed revision",
                              });
                            }}
                          >
                            Previous {kind === "pdf" ? "PDF" : "Excel"}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </details>
          )}
          <details className="rounded-xl border p-4">
            <summary className="min-h-11 cursor-pointer font-medium">
              Reporting basis & completeness
            </summary>
            <div className="grid gap-3 text-sm text-muted-foreground">
              {reportBasis.map((n) => (
                <p key={n}>{n}</p>
              ))}
              <p>
                Stock changes, payroll, depreciation, tax and other unrecorded
                costs require review before final approval. Zero recorded
                expenses do not confirm zero actual expenses.
              </p>
            </div>
          </details>
        </>
      )}
      <FormDialog
        closeLabel="Close reconciliation"
        open={!!target}
        onClose={() => !busy && setTarget(null)}
        title="Reconcile source"
        description={target?.reference ?? ""}
      >
        <div className="grid gap-4">
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <label className="grid gap-1 text-sm">
            Treatment
            <select
              className={selectClass}
              value={rule.treatment}
              onChange={(e) => setRule({ ...rule, treatment: e.target.value })}
            >
              <option value="include">
                Separate transaction - include once
              </option>
              <option value="duplicate">
                Already included in another record
              </option>
              <option value="balance_sheet">
                Balance-sheet item - exclude from P&L
              </option>
            </select>
          </label>
          {rule.treatment === "duplicate" ? (
            <label className="grid gap-1 text-sm">
              Original transaction
              <select
                className={selectClass}
                value={rule.matched}
                onChange={(e) => setRule({ ...rule, matched: e.target.value })}
              >
                <option value="">Select the original transaction</option>
                {candidates.map((r) => (
                  <option
                    value={`${r.source_table}:${r.source_id}`}
                    key={`${r.source_table}:${r.source_id}`}
                  >
                    {r.line_date} · {r.reference} · {money(Number(r.amount))}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            rule.treatment === "include" && (
              <>
                <label className="grid gap-1 text-sm">
                  Company
                  <select
                    className={selectClass}
                    value={rule.company}
                    onChange={(e) =>
                      setRule({ ...rule, company: e.target.value })
                    }
                  >
                    <option value="">Use existing company allocation</option>
                    <option value="bakery">Atlas 100%</option>
                    <option value="cafe">Atlantis 100%</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  P&L section
                  <select
                    className={selectClass}
                    value={rule.group}
                    onChange={(e) =>
                      setRule({ ...rule, group: e.target.value })
                    }
                  >
                    {target?.account_group === "revenue" ? (
                      <option value="revenue">Revenue</option>
                    ) : (
                      <>
                        <option value="cogs">Cost of sales</option>
                        <option value="opex">Operating expenses</option>
                      </>
                    )}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  Category
                  <Input
                    className="min-h-11"
                    value={rule.category}
                    onChange={(e) =>
                      setRule({ ...rule, category: e.target.value })
                    }
                  />
                </label>
              </>
            )
          )}
          <label className="grid gap-1 text-sm">
            Reason / evidence
            <Textarea
              value={rule.reason}
              onChange={(e) => setRule({ ...rule, reason: e.target.value })}
              placeholder="Explain why this is separate, already recorded, or outside P&L."
            />
          </label>
          <Button
            className="min-h-11"
            disabled={busy}
            onClick={() => void saveRule()}
          >
            Save reconciliation
          </Button>
        </div>
      </FormDialog>
      <FormDialog
        closeLabel="Close month confirmation"
        open={!!closeAction}
        onClose={() => !busy && setCloseAction(null)}
        title={
          closeAction === "reopen" ? "Reopen month" : "Confirm month close"
        }
        description={`${period} · All companies`}
      >
        <div className="grid gap-4">
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <p className="text-sm">
            {closeAction === "reopen"
              ? "The existing closed report will be retained in history. Changes can then be made and the month closed again."
              : "Confirm that all sales, costs, stock adjustments, payroll, accruals and applicable tax entries are complete. The server will recheck the entire month before locking it."}
          </p>
          <Textarea
            aria-label="Close review note"
            placeholder="Completeness confirmation or reopening reason"
            value={closeNote}
            onChange={(e) => setCloseNote(e.target.value)}
          />
          <Button
            className="min-h-11"
            disabled={busy}
            onClick={() =>
              void saveClose(
                closeAction === "reopen" ? "draft" : "approved",
                closeAction === "reopen",
              )
            }
          >
            {closeAction === "reopen" ? "Reopen month" : "Confirm and close"}
          </Button>
        </div>
      </FormDialog>
      <FormDialog
        closeLabel="Close adjustment"
        open={adjustOpen}
        onClose={() => !busy && setAdjustOpen(false)}
        title="Record adjustment"
        description="Use signed amounts: positive adds revenue / cost; negative reverses it. Include the supporting calculation in the reason."
      >
        <div className="grid gap-3">
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <label className="grid gap-1 text-sm">
            Date
            <Input
              className="min-h-11"
              type="date"
              value={adjust.date}
              onChange={(e) => setAdjust({ ...adjust, date: e.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Company
            <select
              className={selectClass}
              value={adjust.company_key}
              onChange={(e) =>
                setAdjust({ ...adjust, company_key: e.target.value })
              }
            >
              <option value="bakery">Atlas</option>
              <option value="cafe">Atlantis</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Section
            <select
              className={selectClass}
              value={adjust.account_group}
              onChange={(e) =>
                setAdjust({ ...adjust, account_group: e.target.value })
              }
            >
              <option value="revenue">Revenue</option>
              <option value="cogs">Cost of sales</option>
              <option value="opex">Operating expenses</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Category
            <Input
              className="min-h-11"
              value={adjust.category}
              onChange={(e) =>
                setAdjust({ ...adjust, category: e.target.value })
              }
            />
          </label>
          <label className="grid gap-1 text-sm">
            Amount (MYR)
            <Input
              className="min-h-11"
              inputMode="decimal"
              value={adjust.amount}
              onChange={(e) => setAdjust({ ...adjust, amount: e.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Reason / calculation
            <Textarea
              value={adjust.reason}
              onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })}
            />
          </label>
          <Button
            className="min-h-11"
            disabled={busy}
            onClick={() => void addAdjustment()}
          >
            Record adjustment
          </Button>
        </div>
      </FormDialog>
      <FormDialog
        closeLabel="Close P&L PDF"
        open={!!preview}
        onClose={() => setPreview(null)}
        title="P&L PDF preview"
        description={preview?.filename ?? ""}
        widthClassName="max-w-5xl"
      >
        {preview && (
          <div className="grid gap-4">
            <Button asChild className="min-h-11">
              <a href={preview.url} download={preview.filename}>
                Download PDF
              </a>
            </Button>
            <InvoicePdfPreview
              documentLabel="P&L"
              blob={preview.blob}
              reference={preview.filename}
            />
          </div>
        )}
      </FormDialog>
    </section>
  );
}
