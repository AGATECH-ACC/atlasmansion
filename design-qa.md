# Design QA: Expense controls and sidebar support footer

Date: 2026-08-10

## Evidence

- Source visual truth: five browser annotation captures supplied in the task: `browser:Attached image.jpg` (Receipt table cell), `browser:Expense amount` (decimal entry), `browser:image.jpg` (existing receipt in Edit Expense), `browser:RM 265` (table amount display), and `browser:Atlas workspace Reusable operating system...` (sidebar footer). These are embedded browser evidence rather than filesystem attachments.
- Table implementation screenshot: `/Users/chishiongtan/.codex/visualizations/2026/08/10/019feafc-078d-7851-a846-975cbaae4848/finance-expense-receipt-previews.png`.
- Edit-form implementation screenshot: `/Users/chishiongtan/.codex/visualizations/2026/08/10/019feafc-078d-7851-a846-975cbaae4848/finance-expense-edit-decimal-receipt-preview.png`.
- Decimal table implementation screenshot: `/Users/chishiongtan/.codex/visualizations/2026/08/10/019feafc-078d-7851-a846-975cbaae4848/finance-expense-table-decimal-amounts.png`.
- Sidebar source capture: `/Users/chishiongtan/.codex/visualizations/2026/08/10/019feafc-078d-7851-a846-975cbaae4848/finance-sidebar-support-source.png`.
- Sidebar implementation screenshot: `/Users/chishiongtan/.codex/visualizations/2026/08/10/019feafc-078d-7851-a846-975cbaae4848/finance-sidebar-aga-support-version.png`.
- Source pixels and viewport: 1203 × 964 desktop.
- Implementation CSS viewport: 1203 × 964 at device pixel ratio 1.
- Implementation capture pixels: 1203 × 964; no density scaling was required.
- Decimal-table source and implementation viewport: 1087 × 964 desktop at device pixel ratio 1; implementation capture pixels are 1087 × 964, so no density normalization was required.
- Sidebar source and implementation viewport: 1087 × 964 desktop at device pixel ratio 1; both captures are 1087 × 964, so no density normalization was required.
- States: signed in on `/finance/expenses`; table scrolled to the Receipt-column context; Edit Expense open with a decimal amount and an existing private image receipt; sidebar footer visible in the requested desktop state.

## Full-view comparison

- The Expenses list card, filters, sidebar, edit-dialog structure, form controls, status badges, payment controls, amounts, and actions preserve the source hierarchy and styling.
- The selected Receipt cells are intentionally changed from text-only status into compact 48 × 64 visual previews with filenames and open actions.
- The selected Edit Expense receipt field now shows the existing or newly selected upload and offers a clear `View upload` action without enlarging the dialog.
- The Amount field preserves the existing RM prefix, right alignment, tabular numerals, border treatment, and two-decimal blur formatting.
- The table amount column preserves its position, weight, alignment, and spacing while consistently showing two fractional digits.
- The `browser:RM 265` source annotation and the 1087 × 964 implementation capture were reviewed together in the same table state; the only intentional visible change in the target region is the added decimal precision.
- The sidebar footer keeps the same card, icon, description, border, color, and width while changing the heading to `AGA OneSystem support` and adding a compact version-control row.
- The sidebar source and implementation captures were compared together at 1087 × 964; the footer remains fully contained with no app-owned overlap or horizontal clipping.

## Focused-region comparison

- Table receipt: the source showed `Attached`, a filename, and `Open receipt`; the implementation shows the real receipt image while retaining filename and open access.
- Decimal amount: the source field discarded an entered trailing decimal; the implementation retains `265.` during entry, accepts `265.75`, and preserves `265.75` after blur.
- Edit-form receipt: the source showed only `image.jpg`; the implementation shows the actual private image, `image.jpg`, `Replace receipt`, and `View upload` within the same two-column form rhythm.
- Table amount display: the source showed `RM 265`; the implementation shows `RM 265.01` for the live edited record and `.00` for whole-number records such as `RM 1,008.00` and `RM 700.00`.
- Sidebar footer: the source showed `Atlas workspace` and the configured description; the implementation keeps the description, changes the heading to `AGA OneSystem support`, and adds `Version control` with `v0.1.0` from `package.json`.
- Separate crops were not required because each source annotation and implementation capture displays the selected control at readable scale in the same viewport.

## Required fidelity surfaces

- Fonts and typography: existing family, weights, sizes, line heights, amount numerals, labels, and badges are unchanged. Preview metadata uses the existing small-control hierarchy.
- Spacing and layout rhythm: 48 × 64 previews fit the established row and receipt-card height, preserve modal balance, and do not collide with adjacent fields or table columns. The new footer divider and metadata row use the card's existing padding and sidebar rhythm.
- Colors and visual tokens: preview frames reuse the existing border, muted background, foreground, and primary-link tokens; no new palette was introduced.
- Image quality and asset fidelity: previews use the actual private receipt assets with `object-contain`, preserving the full document instead of cropping it. Failed or unsupported media falls back to existing Remix document/image icons rather than broken-image UI.
- Copy and content: filenames remain visible; `Open receipt`, `Replace receipt`, and `View upload` describe the available actions directly. Redundant `Attached` copy was removed where the visible preview communicates attachment state. All expense rows now use standard two-decimal currency copy. The footer now clearly identifies AGA OneSystem support and the current application version.

## Findings and comparison history

- Initial P2: receipt rows were text-only, so users could not scan or distinguish receipts without opening every file.
- Fix: added image thumbnails, first-page PDF embeds, clickable preview surfaces, and unsupported-file fallbacks.
- First-pass P2: requesting one signed Supabase URL per private receipt delayed the table.
- Fix: changed private preview creation to one batched `createSignedUrls` request.
- Follow-up P2: ten-minute preview links could expire while the page stayed open, briefly exposing a broken image in the edit dialog.
- Fix: preview links now last fifteen minutes, refresh automatically every ten minutes, and fail visually to a stable icon.
- Annotation P1: the amount normalizer formatted a trailing decimal immediately, making it impossible to enter cents naturally.
- Fix: the draft normalizer now preserves the decimal point and up to two typed fractional digits; blur still formats to two decimals.
- Annotation P2: editing an expense showed only the existing receipt filename, while the upload preview was limited to newly selected files.
- Fix: the shared preview component now renders both existing and newly selected receipts in the dialog and exposes `View upload`.
- Annotation P2: the table formatted expense amounts with zero fractional digits, hiding entered cents and making whole-number rows inconsistent with the editor.
- Fix: desktop table rows and mobile expense cards now use a dedicated two-decimal MYR formatter, while dashboard totals retain their existing compact formatting.
- Annotation P2: the sidebar footer did not identify the support owner or expose a traceable application version.
- Fix: renamed the footer heading to `AGA OneSystem support` and added a divided `Version control` row sourced from the package version.
- Post-fix visual evidence shows the real receipt in both list and edit states, editable and displayed decimal amounts, and the support/version footer without surrounding layout regression. No actionable P0, P1, or P2 findings remain.

## Interaction QA

- Confirmed 25 live desktop receipt previews render from private signed URLs.
- Confirmed thumbnail and label open controls are enabled and open the signed original.
- Confirmed `265.` remains editable, typing `75` produces `265.75`, and blur retains `265.75`.
- Confirmed Edit Expense renders one existing receipt preview and a visible `View upload` action.
- Confirmed all 25 desktop table amounts render with two fractional digits, including `.00` for whole-number values.
- Confirmed the sidebar renders `AGA OneSystem support`, `Version control`, and `v0.1.0` at the annotated 1087 × 964 viewport.
- Confirmed the table remains horizontally scrollable and the dialog remains within the viewport.
- Confirmed no browser console warnings or errors after reload, preview loading, scrolling, decimal entry, and opening the edit dialog.

## Verification

- All 121 repository tests passed.
- Production build and TypeScript checks passed under Next.js 16.2.9.
- Residual P3 test gap: the live dataset contains image receipts only, so the PDF iframe path is covered by source assertions, TypeScript, and the production build but was not visually exercised against a live PDF row.

final result: passed
