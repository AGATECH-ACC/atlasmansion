export type ErpActionKind = "create" | "read" | "update" | "approve" | "void";

export type ErpRouteRecord = {
  id: string;
  title: string;
  subtitle: string;
  status: string;
  owner: string;
  nextAction: string;
  editableBy: string;
  lockState: string;
  amount?: string;
};

export type ErpRouteDefinition = {
  route: string;
  title: string;
  purpose: string;
  sourceTables: string[];
  workflow: string[];
  actions: Array<{
    kind: ErpActionKind;
    label: string;
    role: string;
    guardrail: string;
    href?: string;
  }>;
  records: ErpRouteRecord[];
  editRules: Array<{
    role: string;
    can: string;
    locked: string;
  }>;
};

const standardRules = {
  owner: {
    role: "Owner",
    can: "Approve money-impacting records, close periods, export reports and correct locked records.",
    locked: "Uses corrections instead of silent edits after approval."
  },
  manager: {
    role: "Manager",
    can: "Review drafts, fix operational details, assign work and prepare owner approvals.",
    locked: "Cannot approve payouts, month close, write-offs or large expenses."
  },
  staff: {
    role: "Staff",
    can: "Create drafts, upload files, enter counts, attach receipts and update assigned work.",
    locked: "Cannot edit reviewed or approved records."
  },
  viewer: {
    role: "Accountant / Viewer",
    can: "Read listings, download documents and inspect audit history.",
    locked: "No create, edit, approve or void permissions."
  }
};

export const erpRoutes: Record<string, ErpRouteDefinition> = {
  "/": {
    route: "/",
    title: "Command Center",
    purpose: "Owner cockpit for KPIs, alerts, queue, exceptions and quick actions.",
    sourceTables: ["feedme_daily_sales", "expenses", "catering_jobs", "approvals", "monthly_closes"],
    workflow: ["Review alerts", "Open department record", "Approve or request correction", "Monitor impact"],
    actions: [
      { kind: "read", label: "View owner dashboard", role: "Owner", guardrail: "Dashboard is read-first, not a place for raw edits." },
      { kind: "approve", label: "Open approval queue", role: "Owner", guardrail: "Approvals lock the source record.", href: "/finance" }
    ],
    records: [
      { id: "ALERT-001", title: "Expenses awaiting owner approval", subtitle: "Supplier bill and payroll items", status: "Pending", owner: "Owner", nextAction: "Approve or reject", editableBy: "Owner", lockState: "Locks after decision", amount: "RM 3,100" },
      { id: "ALERT-002", title: "Catering AR due this week", subtitle: "3 active jobs with unpaid deposits or balances", status: "Review", owner: "Manager", nextAction: "Follow up client", editableBy: "Manager", lockState: "Invoice locks after paid", amount: "RM 7,640" }
    ],
    editRules: [standardRules.owner, standardRules.manager, standardRules.viewer]
  },
  "/sales": {
    route: "/sales",
    title: "Daily Sales Input",
    purpose: "FeedMe kiosk and outlet daily sales reports imported from email/files, validated and promoted into Supabase.",
    sourceTables: ["feedme_daily_sales", "outlets", "imported_files", "import_batches", "import_rows", "validation_errors"],
    workflow: ["Receive FeedMe daily report", "Stage import", "Validate outlet/date/payment totals", "Promote accepted rows", "Roll up company dashboard"],
    actions: [
      { kind: "create", label: "Upload FeedMe report", role: "Manager / Finance", guardrail: "Daily sales are imported, not manually typed.", href: "/sales" },
      { kind: "update", label: "Review staged FeedMe report", role: "Manager / Finance", guardrail: "Rejected rows stay out until accepted.", href: "/sales" },
      { kind: "approve", label: "Promote accepted rows", role: "Manager / Finance", guardrail: "Upserts one FeedMe close per outlet/date.", href: "/sales" }
    ],
    records: [
      { id: "FEEDME-DAILY-SALES", title: "Daily Sales Input", subtitle: "FeedMe reports promoted into daily sales", status: "Synced", owner: "Finance", nextAction: "Import today's FeedMe email report", editableBy: "Import workflow", lockState: "No manual sales entry", amount: "RM 0" }
    ],
    editRules: [standardRules.manager, standardRules.staff, standardRules.owner, standardRules.viewer]
  },
  "/crm": {
    route: "/crm",
    title: "People CRM",
    purpose: "People and company listing used before creating catering jobs and quotations.",
    sourceTables: ["clients", "enquiries", "catering_jobs", "quotations"],
    workflow: ["Create CRM person", "Select person in catering", "Create quotation", "Create catering job"],
    actions: [
      { kind: "create", label: "Create person", role: "Manager / Staff", guardrail: "Catering jobs must reference an existing CRM client." },
      { kind: "update", label: "Edit person", role: "Manager / Staff", guardrail: "Existing catering jobs keep their client reference." },
      { kind: "void", label: "Delete person", role: "Manager", guardrail: "Delete can fail when catering jobs reference the client." }
    ],
    records: [
      { id: "PEOPLE-CRM", title: "People CRM", subtitle: "Client records available for catering jobs", status: "Active", owner: "Manager", nextAction: "Create catering job from CRM", editableBy: "Manager / Staff", lockState: "Jobs reference clients" }
    ],
    editRules: [standardRules.manager, standardRules.staff, standardRules.owner, standardRules.viewer]
  },
  "/product": {
    route: "/product",
    title: "Product Catalog",
    purpose: "POS product master for sales, catering quotation lines and production planning.",
    sourceTables: ["product_categories", "products", "quotation_items", "catering_jobs"],
    workflow: ["Import POS menu", "Maintain products", "Select in catering", "Create quotation line"],
    actions: [
      { kind: "create", label: "Add product", role: "Manager / Staff", guardrail: "Products sync to the shared catalog before quotation use." },
      { kind: "update", label: "Edit product", role: "Manager", guardrail: "Existing quotations keep their saved line amounts." },
      { kind: "approve", label: "Sync seed catalog", role: "Manager", guardrail: "Seeded POS data can be restored from the export-derived app seed." }
    ],
    records: [
      { id: "PRODUCT-CATALOG", title: "Product catalog", subtitle: "POS menu products available for catering quotations", status: "Active", owner: "Manager", nextAction: "Use products in catering quotations", editableBy: "Manager", lockState: "POS import seed" }
    ],
    editRules: [standardRules.manager, standardRules.staff, standardRules.owner, standardRules.viewer]
  },
  "/catering": {
    route: "/catering",
    title: "Catering CRM",
    purpose: "Full catering job lifecycle from enquiry to completion.",
    sourceTables: ["clients", "enquiries", "catering_jobs", "quotations", "quotation_items", "delivery_tasks"],
    workflow: ["Enquiry", "Quotation", "Deposit", "Production", "Delivery", "Balance", "Invoice", "Completed"],
    actions: [
      { kind: "create", label: "Create catering job", role: "Manager / Staff", guardrail: "Starts as enquiry or draft." },
      { kind: "update", label: "Update pipeline status", role: "Manager", guardrail: "Cannot skip required payment milestones." },
      { kind: "void", label: "Cancel job", role: "Manager", guardrail: "Cancelled jobs remain in audit history." }
    ],
    records: [
      { id: "CAT-2026-001", title: "Corporate breakfast box", subtitle: "Production requirement pending", status: "Confirmed", owner: "Manager", nextAction: "Create production task", editableBy: "Manager", lockState: "Deposit locked", amount: "RM 4,200" },
      { id: "CAT-2026-003", title: "Wedding favor boxes", subtitle: "Quotation sent", status: "Quoted", owner: "Owner", nextAction: "Wait for deposit", editableBy: "Manager", lockState: "Editable" }
    ],
    editRules: [standardRules.manager, standardRules.staff, standardRules.owner, standardRules.viewer]
  },
  "/operations": {
    route: "/operations",
    title: "Operation",
    purpose: "Daily bake plan, batches, outlet supply, kiosk transfer, stock counts and wastage.",
    sourceTables: ["production_plans", "production_batches", "batch_items", "outlet_transfers", "wastage_logs"],
    workflow: ["Plan bake", "Log batch", "Transfer to kiosk", "Receive count", "Record variance", "Review"],
    actions: [
      { kind: "create", label: "New production batch", role: "Staff", guardrail: "Draft until manager review." },
      { kind: "update", label: "Receive kiosk transfer", role: "Kiosk Staff", guardrail: "Variance creates a review item." },
      { kind: "approve", label: "Review production day", role: "Manager", guardrail: "Reviewed rows affect reporting." }
    ],
    records: [
      { id: "BATCH-0611", title: "Morning viennoiserie batch", subtitle: "Croissant, pain au chocolat, canele", status: "Produced", owner: "Baker", nextAction: "Transfer kiosk items", editableBy: "Staff", lockState: "Editable until review" },
      { id: "TRF-0611-ECO", title: "Eco Botanic transfer", subtitle: "86 pcs from main outlet", status: "Pending receive", owner: "Kiosk Staff", nextAction: "Receive count", editableBy: "Kiosk Staff", lockState: "Locks after received" }
    ],
    editRules: [standardRules.staff, standardRules.manager, standardRules.owner, standardRules.viewer]
  },
  "/inventory": {
    route: "/inventory",
    title: "Inventory",
    purpose: "Raw materials, packaging, counts, movements, supplier purchases and reorder control.",
    sourceTables: ["inventory_items", "stock_counts", "inventory_movements", "suppliers", "supplier_bills"],
    workflow: ["Count stock", "Create movement", "Flag low stock", "Prepare supplier purchase", "Approve money impact"],
    actions: [
      { kind: "create", label: "New stock count", role: "Staff", guardrail: "Count creates adjustment movement." },
      { kind: "update", label: "Update item reorder level", role: "Manager", guardrail: "Tracked by audit log." },
      { kind: "approve", label: "Approve supplier purchase", role: "Owner", guardrail: "Money-impacting purchases need approval." }
    ],
    records: [
      { id: "INV-BUTTER", title: "French butter", subtitle: "18 kg on hand, reorder at 24 kg", status: "Low stock", owner: "Manager", nextAction: "Create purchase request", editableBy: "Manager", lockState: "Open", amount: "18 kg" },
      { id: "INV-SLEEVE", title: "Gift box sleeves", subtitle: "80 pcs on hand, reorder at 120 pcs", status: "Low stock", owner: "Staff", nextAction: "Confirm count", editableBy: "Staff", lockState: "Count locks after review" }
    ],
    editRules: [standardRules.staff, standardRules.manager, standardRules.owner, standardRules.viewer]
  },
  "/finance": {
    route: "/finance",
    title: "Finance",
    purpose: "Revenue, expenses, supplier bills, payouts, cashflow, approvals and monthly P&L.",
    sourceTables: ["feedme_daily_sales", "expenses", "supplier_bills", "payouts", "monthly_closes", "finance_corrections"],
    workflow: ["Import daily sales", "Enter expenses", "Review exceptions", "Owner approves", "Close month"],
    actions: [
      { kind: "create", label: "New expense draft", role: "Staff", guardrail: "Draft excluded from P&L.", href: "/finance/expenses" },
      { kind: "approve", label: "Approve money record", role: "Owner", guardrail: "Approved records lock.", href: "/finance" },
      { kind: "create", label: "Create correction", role: "Owner", guardrail: "Use corrections after approval." }
    ],
    records: [
      { id: "EXP-0611-001", title: "Butter supplier bill", subtitle: "Premium Dairy invoice", status: "Pending approval", owner: "Owner", nextAction: "Approve or reject", editableBy: "Owner", lockState: "Locks after approval", amount: "RM 2,100" },
      { id: "PAYOUT-0615", title: "Scheduled supplier payout", subtitle: "Prepared for Jun 15", status: "Draft", owner: "Owner", nextAction: "Review payout", editableBy: "Owner", lockState: "Draft editable", amount: "RM 1,000" }
    ],
    editRules: [standardRules.staff, standardRules.manager, standardRules.owner, standardRules.viewer]
  },
  "/finance/expenses": {
    route: "/finance/expenses",
    title: "Expense Control",
    purpose: "Expense drafts, receipts, supplier links, categories and owner approvals.",
    sourceTables: ["expenses", "suppliers", "attachments", "approvals", "finance_corrections"],
    workflow: ["Capture expense", "Attach receipt", "Validate category", "Request approval", "Approve into P&L"],
    actions: [
      { kind: "create", label: "Create expense", role: "Staff", guardrail: "Starts as draft." },
      { kind: "update", label: "Attach receipt", role: "Staff", guardrail: "Required before approval." },
      { kind: "approve", label: "Approve expense", role: "Owner", guardrail: "Approved expense is locked." }
    ],
    records: [
      { id: "EXP-001", title: "Ingredient restock", subtitle: "French butter and flour", status: "Pending", owner: "Owner", nextAction: "Approve", editableBy: "Owner", lockState: "Locks after approval", amount: "RM 2,100" },
      { id: "EXP-002", title: "Delivery reimbursement", subtitle: "Catering logistics", status: "Draft", owner: "Staff", nextAction: "Attach receipt", editableBy: "Staff", lockState: "Draft editable", amount: "RM 180" }
    ],
    editRules: [standardRules.staff, standardRules.owner, standardRules.viewer]
  },
  "/supplier": {
    route: "/supplier",
    title: "Supplier Management",
    purpose: "Supplier master records used by expenses, supplier bills, inventory and purchase requests.",
    sourceTables: ["suppliers", "expenses", "supplier_bills", "inventory_items", "inventory_movements"],
    workflow: ["Create supplier", "Maintain contact details", "Use in expenses", "Use in supplier bills", "Use in inventory purchases"],
    actions: [
      { kind: "create", label: "Create supplier", role: "Manager / Finance", guardrail: "Supplier names stay unique." },
      { kind: "update", label: "Update supplier", role: "Manager / Finance", guardrail: "Existing expense links keep supplier history." },
      { kind: "void", label: "Deactivate supplier", role: "Manager", guardrail: "Delete can fail when supplier is referenced." }
    ],
    records: [
      { id: "SUPPLIER-MASTER", title: "Supplier master", subtitle: "Suppliers available for expense and inventory workflows", status: "Active", owner: "Finance", nextAction: "Use supplier in expenses", editableBy: "Manager / Finance", lockState: "Referenced by expenses" }
    ],
    editRules: [standardRules.manager, standardRules.staff, standardRules.owner, standardRules.viewer]
  },
  "/finance/month-close": {
    route: "/finance/month-close",
    title: "Month Close",
    purpose: "Immutable monthly snapshot for revenue, expenses, AR, supplier bills and profit.",
    sourceTables: ["monthly_closes", "feedme_daily_sales", "expenses", "catering_jobs", "supplier_bills"],
    workflow: ["Aggregate records", "Check exceptions", "Owner review", "Approve snapshot", "Export reports"],
    actions: [
      { kind: "read", label: "Prepare snapshot", role: "Manager", guardrail: "Draft until owner approval." },
      { kind: "approve", label: "Close month", role: "Owner", guardrail: "Snapshot becomes immutable." },
      { kind: "create", label: "Create correction", role: "Owner", guardrail: "Later fixes do not rewrite snapshot." }
    ],
    records: [
      { id: "CLOSE-2026-06", title: "June 2026 close", subtitle: "Revenue, expense, AR and supplier bill snapshot", status: "Open", owner: "Owner", nextAction: "Review exceptions", editableBy: "Owner", lockState: "Locks after close" }
    ],
    editRules: [standardRules.manager, standardRules.owner, standardRules.viewer]
  },
  "/marketing": {
    route: "/marketing",
    title: "Marketing",
    purpose: "Campaigns, promotions, channels, segments and content calendar.",
    sourceTables: ["campaigns", "campaign_channels", "promotions", "customer_segments", "campaign_activities"],
    workflow: ["Plan campaign", "Assign channel", "Create promotion", "Approve discount", "Track activity"],
    actions: [
      { kind: "create", label: "New campaign", role: "Manager", guardrail: "Draft campaign first." },
      { kind: "update", label: "Log activity", role: "Staff", guardrail: "Activities do not change finance directly." },
      { kind: "approve", label: "Approve promotion", role: "Owner", guardrail: "Discounts need owner approval." }
    ],
    records: [
      { id: "CAM-RAYA", title: "Raya Gift Box", subtitle: "Instagram and WhatsApp", status: "Planning", owner: "Manager", nextAction: "Approve offer", editableBy: "Manager", lockState: "Promotion locks after approval" },
      { id: "CAM-ECO", title: "Eco Botanic Awareness", subtitle: "Outlet signage", status: "Active", owner: "Staff", nextAction: "Log activity", editableBy: "Staff", lockState: "Activity append-only" }
    ],
    editRules: [standardRules.staff, standardRules.manager, standardRules.owner, standardRules.viewer]
  },
  "/hr": {
    route: "/hr",
    title: "HR",
    purpose: "Staff profiles, roles, outlet access, shifts, attendance placeholders and onboarding.",
    sourceTables: ["profiles", "staff_outlet_access", "outlet_shifts", "approvals", "activity_logs"],
    workflow: ["Invite staff", "Assign role", "Assign outlet", "Create shift", "Review access"],
    actions: [
      { kind: "create", label: "Invite staff", role: "Owner / Manager", guardrail: "Creates profile linked to auth user." },
      { kind: "update", label: "Assign outlet access", role: "Manager", guardrail: "Access changes are audited." },
      { kind: "approve", label: "Approve role change", role: "Owner", guardrail: "Owner role changes are owner-only." }
    ],
    records: [
      { id: "STAFF-RAISA", title: "Raisa", subtitle: "Manager - Main Outlet and catering", status: "Active", owner: "Owner", nextAction: "Review access", editableBy: "Owner", lockState: "Role audited" },
      { id: "SHIFT-ECO-AM", title: "Eco Botanic kiosk shift", subtitle: "Today morning coverage", status: "Needs backup", owner: "Manager", nextAction: "Assign backup", editableBy: "Manager", lockState: "Editable until shift close" }
    ],
    editRules: [standardRules.manager, standardRules.owner, standardRules.viewer]
  },
  "/documents": {
    route: "/documents",
    title: "Documents",
    purpose: "Receipts, quotations, invoices, supplier bills, delivery proof and import files.",
    sourceTables: ["attachments", "quotations", "invoices", "imported_files", "delivery_tasks"],
    workflow: ["Upload file", "Attach owner record", "Review metadata", "Lock with source record", "Export when needed"],
    actions: [
      { kind: "create", label: "Upload document", role: "Staff", guardrail: "Must attach to an owner record." },
      { kind: "update", label: "Fix metadata", role: "Manager", guardrail: "File replacement is audited." },
      { kind: "read", label: "Export register", role: "Viewer", guardrail: "Read-only for accountants." }
    ],
    records: [
      { id: "DOC-QUOTE-001", title: "CAT-2026-001 quotation.pdf", subtitle: "Quotation attached to catering job", status: "Sent", owner: "Sales", nextAction: "Wait for deposit", editableBy: "Manager", lockState: "Locked after invoice" },
      { id: "DOC-BILL-001", title: "June butter invoice.jpg", subtitle: "Supplier bill receipt", status: "Approval needed", owner: "Finance", nextAction: "Owner approve", editableBy: "Owner", lockState: "Locks with expense" }
    ],
    editRules: [standardRules.staff, standardRules.manager, standardRules.owner, standardRules.viewer]
  },
  "/wiki": {
    route: "/wiki",
    title: "Wiki",
    purpose: "Ontology, SOPs, table map, workflow rules and business definitions.",
    sourceTables: ["activity_logs", "client_settings", "field_mappings"],
    workflow: ["Define business term", "Attach SOP", "Review workflow rule", "Publish for staff", "Use for training"],
    actions: [
      { kind: "read", label: "Read SOP", role: "All roles", guardrail: "Read access is broad." },
      { kind: "update", label: "Edit definition", role: "Owner / Manager", guardrail: "Published changes should be reviewed." },
      { kind: "approve", label: "Approve process rule", role: "Owner", guardrail: "Rules that affect money or access need owner approval." }
    ],
    records: [
      { id: "SOP-DAILY-CLOSE", title: "Daily close SOP", subtitle: "Staff to manager to owner review", status: "Published", owner: "Manager", nextAction: "Review quarterly", editableBy: "Manager", lockState: "Versioned" },
      { id: "TERM-AR", title: "Catering AR definition", subtitle: "Unpaid deposit and balance milestones", status: "Active", owner: "Owner", nextAction: "Use in reports", editableBy: "Owner", lockState: "Approved definition" }
    ],
    editRules: [standardRules.staff, standardRules.manager, standardRules.owner, standardRules.viewer]
  },
  "/settings": {
    route: "/settings",
    title: "Settings",
    purpose: "Client configuration, outlets, modules, categories, approval thresholds and defaults.",
    sourceTables: ["client_settings", "outlets", "product_categories", "products", "field_mappings"],
    workflow: ["Configure client", "Set outlets", "Enable modules", "Maintain categories", "Review approval thresholds"],
    actions: [
      { kind: "update", label: "Edit client config", role: "Owner", guardrail: "Affects whole system behavior." },
      { kind: "create", label: "Add outlet/category", role: "Owner / Manager", guardrail: "Unknown imports go to review until mapped." },
      { kind: "approve", label: "Change threshold", role: "Owner", guardrail: "Owner-only money policy." }
    ],
    records: [
      { id: "CLIENT-ATLAS", title: "Atlas Maison", subtitle: "MYR, Asia/Kuala_Lumpur, AGA OneSystem", status: "Active", owner: "Owner", nextAction: "Maintain config", editableBy: "Owner", lockState: "Audited" },
      { id: "OUTLET-ECO", title: "Eco Botanic Kiosk", subtitle: "Kiosk outlet with transfer workflow", status: "Active", owner: "Manager", nextAction: "Map imports", editableBy: "Manager", lockState: "Active" }
    ],
    editRules: [standardRules.manager, standardRules.owner, standardRules.viewer]
  }
};

export function getErpRoute(route: string) {
  return erpRoutes[route] ?? erpRoutes["/"];
}
