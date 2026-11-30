import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
const module = { exports: {} };
const compiled = ts.transpileModule(readFileSync('lib/onesystem/sales-trend.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;
vm.runInThisContext(`(function(module, exports) { ${compiled}\n})`)(module, module.exports);
const { buildSalesTrend } = module.exports;
const row = (date, totalSales) => ({ date, totalSales });

test('weekly totals respect Monday boundaries and exclude neighbouring months', () => {
  const rows = [row('2026-08-31', 999), row('2026-09-01', 10.1), row('2026-09-06', 20.2), row('2026-09-07', 30), row('2026-09-30', 40), row('2026-10-01', 888)];
  const weeks = buildSalesTrend(rows, '2026-09', 'week');
  assert.deepEqual(weeks.map(p => [p.label, p.start, p.end, p.sales, p.reportingDays]), [
    ['W1', '2026-09-01', '2026-09-06', 30.3, 2],
    ['W2', '2026-09-07', '2026-09-13', 30, 1],
    ['W5', '2026-09-28', '2026-09-30', 40, 1],
  ]);
  assert.match(weeks[0].dateLabel, /1–6 Sept? 2026/);
  assert.equal(weeks.reduce((n,p) => n + Math.round(p.sales * 100), 0), buildSalesTrend(rows, '2026-09').reduce((n,p) => n + Math.round(p.sales * 100), 0));
});
test('daily records and cents are preserved when combining dates and refunds', () => {
  const rows = [row('2026-06-02', 0.2), row('2026-06-01', 0.1), row('2026-06-01', 10.15), row('2026-06-02', -1.05)];
  const days = buildSalesTrend(rows, '2026-06');
  assert.deepEqual(days.map(p => [p.label, p.sales, p.reportingDays]), [['01', 10.25, 1], ['02', -0.85, 1]]);
  const week = buildSalesTrend(rows, '2026-06', 'week')[0];
  assert.equal(week.sales, 9.4);
  assert.equal(week.reportingDays, 2);
  assert.equal(week.end, '2026-06-07');
});
test('leap days and year boundaries stay within the selected month', () => {
  const leap = buildSalesTrend([row('2024-02-29', 50), row('2024-03-01', 99)], '2024-02', 'week')[0];
  assert.deepEqual([leap.start, leap.end, leap.sales], ['2024-02-26', '2024-02-29', 50]);
  const end = buildSalesTrend([row('2026-12-31', 50), row('2027-01-01', 99)], '2026-12', 'week')[0];
  assert.deepEqual([end.start, end.end, end.sales], ['2026-12-28', '2026-12-31', 50]);
});
test('empty months do not invent zero-sales weeks and invalid dates are ignored', () => {
  assert.deepEqual(buildSalesTrend([], '2026-09', 'week'), []);
  assert.deepEqual(buildSalesTrend([row('2026-02-30', 100), row('2026-02-01', NaN)], '2026-02', 'week'), []);
  assert.deepEqual(buildSalesTrend([row('2026-01-01', 100)], '2026-13'), []);
});
