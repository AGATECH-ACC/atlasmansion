import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const require = createRequire(import.meta.url);
const module = { exports: {} };
const code = ts.transpileModule(readFileSync('components/ui/table.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
}).outputText;
vm.runInThisContext(`(function(module, exports, require) { ${code}\n})`)(module, module.exports,
  name => name === '@/lib/utils' ? { cn: (...values) => values.filter(Boolean).join(' ') } : require(name));
const { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } = module.exports;
const h = React.createElement;
function render(rows) {
  return renderToStaticMarkup(h(Table, null,
    h(TableHeader, null, h(TableRow, null, ...['Customer', 'Balance', 'Actions'].map(label => h(TableHead, { key: label }, label)))),
    h(TableBody, null, rows)));
}
test('responsive records retain data and actions once, with matching column labels', () => {
  const html = render(h(TableRow, null,
    h(TableCell, null, 'Example Customer'), h(TableCell, null, 'RM 240.00'),
    h(TableCell, null, h('button', { type: 'button' }, 'View invoice'))));
  assert.match(html, /data-mobile-label="Customer"[^>]*>.*?Example Customer/);
  assert.match(html, /data-mobile-label="Balance"[^>]*>.*?RM 240.00/);
  assert.match(html, /data-mobile-label="Actions"[^>]*>.*?<button type="button">View invoice<\/button>/);
  assert.equal(html.split('Example Customer').length - 1, 1);
  assert.equal(html.split('<button').length - 1, 1);
  assert.equal(html.split('scope="col"').length - 1, 3);
  assert.match(html, /data-mobile-label="Customer" data-mobile-kind="title"/);
  assert.match(html, /data-mobile-label="Actions" data-mobile-kind="actions"/);
});
test('empty and spanning records keep their own message without a misleading column label', () => {
  assert.match(render([]), /colSpan="3".*?No records to show\./);
  const html = render(h(TableRow, null, h(TableCell, { colSpan: 3 }, 'No matching customers')));
  assert.match(html, /data-mobile-label=""[^>]*colSpan="3"/);
  assert.doesNotMatch(html, /mobile-record-label/);
  assert.match(html, /No matching customers/);
});
test('mobile cards identify money and status while preserving their original values', () => {
  const html = renderToStaticMarkup(h(Table, null,
    h(TableHeader, null, h(TableRow, null, ...['Product', 'Price', 'Status'].map(label => h(TableHead, { key: label }, label)))),
    h(TableBody, null, h(TableRow, null,
      h(TableCell, null, 'Coffee'), h(TableCell, null, 'RM 11.00'), h(TableCell, null, 'Active')))));
  assert.match(html, /data-mobile-label="Price" data-mobile-kind="amount"/);
  assert.match(html, /data-mobile-label="Status" data-mobile-kind="status" data-mobile-tone="positive"/);
  assert.equal(html.split('RM 11.00').length - 1, 1);
});
