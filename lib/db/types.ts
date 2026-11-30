import type { FinanceLine, FinanceReview } from "@/lib/onesystem/finance-report";
export type AppRole = "owner" | "manager" | "staff" | "accountant" | "viewer";
export type ApprovalStatus = "draft" | "pending" | "approved" | "rejected" | "voided";
export type ImportStatus = "uploaded" | "mapped" | "reviewed" | "accepted" | "rejected";
export type CateringStatus =
  | "enquiry"
  | "quoted"
  | "confirmed"
  | "production"
  | "delivered"
  | "balance_due"
  | "invoiced"
  | "completed"
  | "cancelled";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Profile = {
  id: string;
  full_name: string;
  role: AppRole;
  phone: string | null;
  active: boolean;
  created_at: string;
};

export type Outlet = {
  id: string;
  company_id: string | null;
  name: string;
  outlet_type: string;
  active: boolean;
  created_at: string;
};

export type StaffOutletAccess = {
  profile_id: string;
  outlet_id: string;
};

export type StaffMember = {
  id: string;
  full_name: string;
  role: AppRole;
  phone: string | null;
  outlets: string[];
  shift_name: string;
  shift_date: string | null;
  shift_status: string;
  employment_status: string;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type OutletShift = {
  id: string;
  outlet_id: string;
  shift_date: string;
  shift_name: string;
  opened_by: string | null;
  closed_by: string | null;
  status: string;
  created_at: string;
};

export type ClientSettings = {
  client_key: string;
  business_name: string;
  default_currency: string;
  timezone: string;
  enabled_modules: string[];
  approval_rules: Json;
  created_at: string;
};

export type Company = {
  id: string;
  company_key: "bakery" | "cafe";
  name: string;
  active: boolean;
  created_at: string;
};

export type ProductCategory = {
  id: string;
  name: string;
  reporting_group: string;
  created_at: string;
};

export type Product = {
  id: string;
  category_id: string | null;
  name: string;
  sku: string | null;
  default_price: number | null;
  image_url: string | null;
  active: boolean;
  created_at: string;
};

export type ImportedFile = {
  id: string;
  client_key: string;
  source_system: string;
  file_name: string;
  storage_path: string | null;
  status: ImportStatus;
  uploaded_by: string | null;
  uploaded_at: string;
};

export type ImportBatch = {
  id: string;
  client_key: string;
  imported_file_id: string | null;
  import_type: string;
  source_system: string;
  status: ImportStatus;
  total_rows: number;
  accepted_rows: number;
  rejected_rows: number;
  reviewed_by: string | null;
  reviewed_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
};

export type ImportRow = {
  id: string;
  import_batch_id: string;
  source_row_id: string | null;
  row_number: number;
  raw_data: Json;
  normalized_data: Json | null;
  status: ImportStatus;
  target_table: string | null;
  target_id: string | null;
  created_at: string;
};

export type FieldMapping = {
  id: string;
  client_key: string;
  source_system: string;
  import_type: string;
  source_field: string;
  target_field: string;
  transform_rule: string | null;
  required: boolean;
  created_at: string;
};

export type ValidationError = {
  id: string;
  import_row_id: string;
  field_name: string | null;
  error_code: string;
  message: string;
  severity: string;
  created_at: string;
};

export type Approval = {
  id: string;
  owner_table: string;
  owner_id: string;
  status: ApprovalStatus;
  requested_by: string | null;
  decided_by: string | null;
  decided_at: string | null;
  notes: string | null;
  created_at: string;
};

export type FeedMeDailySale = {
  id: string;
  outlet_id: string;
  generic_import_batch_id: string | null;
  source_system: string | null;
  source_row_id: string | null;
  date: string;
  total_sales: number;
  cash: number;
  card: number;
  tng: number;
  duitnow: number;
  other: number;
  status: ApprovalStatus;
  entered_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  notes: string | null;
};

export type FeedMeSalesReport = {
  id: string;
  feedme_daily_sale_id: string;
  report_kind: "daily" | "product";
  import_batch_id: string;
  file_name: string;
  file_sha256: string | null;
  merchant: string;
  business_date: string;
  total_sales: number;
  report_data: Json;
  uploaded_by: string | null;
  created_at: string;
};

export type FeedMeProductSalesLine = {
  id: string;
  import_batch_id: string | null;
  feedme_daily_sale_id: string | null;
  product_id: string | null;
  source_row_number: number;
  business_date: string;
  merchant: string | null;
  category: string | null;
  product_name: string;
  variant: string | null;
  product_code: string | null;
  quantity: number;
  gross: number;
  discount: number;
  nett: number;
  matched_product_name: string | null;
  status: ImportStatus;
  created_at: string;
};

export type Expense = {
  id: string;
  date: string;
  category: string;
  amount: number;
  supplier_id: string | null;
  description: string | null;
  receipt_url: string | null;
  source_system: string | null;
  source_row_id: string | null;
  import_batch_id: string | null;
  status: ApprovalStatus;
  entered_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  paid_at: string | null;
  created_at: string;
};

export type CompanyAllocation = {
  id: string;
  owner_table: "catering_jobs" | "expenses";
  owner_id: string;
  company_id: string;
  allocation_percent: number;
  created_at: string;
  updated_at: string;
};

export type SupplierBill = {
  id: string;
  supplier_id: string | null;
  bill_date: string;
  due_date: string | null;
  amount: number;
  status: ApprovalStatus;
  document_url: string | null;
  notes: string | null;
  created_at: string;
};

export type FinanceCorrection = {
  id: string;
  owner_table: string;
  owner_id: string;
  correction_type: string;
  amount_delta: number | null;
  reason: string;
  status: ApprovalStatus;
  requested_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
};

export type Payout = {
  id: string;
  payout_ref: string;
  payee_type: string;
  payee_name: string;
  amount: number;
  scheduled_for: string | null;
  status: ApprovalStatus;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
};

export type MonthlyClose = {
  report?: Json | null;
  review_note?: string | null;
  id: string;
  month_start: string;
  feedme_main: number;
  feedme_kiosk: number;
  catering_collected: number;
  total_expenses: number;
  outstanding_ar: number;
  net_profit: number;
  status: ApprovalStatus;
  closed_by: string | null;
  closed_at: string | null;
  created_at: string;
};

export type CompanyFinanceLine = {
  company_id: string | null;
  company_key: "bakery" | "cafe" | "combined";
  company_name: string;
  line_month: string;
  line_date: string;
  source_table: "feedme_daily_sales" | "catering_jobs" | "expenses";
  source_id: string;
  line_type: "feedme_revenue" | "catering_collected" | "catering_ar" | "expense";
  amount: number;
};

export type CompanyPnlMonthly = {
  company_id: string | null;
  company_key: "bakery" | "cafe" | "combined";
  company_name: string;
  month_start: string;
  feedme_revenue: number;
  catering_collected: number;
  total_revenue: number;
  total_expenses: number;
  outstanding_ar: number;
  net_profit: number;
};

export type ActivityLog = {
  id: string;
  actor_id: string | null;
  action: string;
  owner_table: string | null;
  owner_id: string | null;
  metadata: Json;
  created_at: string;
};

export type ErpRouteRecordRow = {
  id: string;
  route: string;
  record_key: string;
  title: string;
  subtitle: string;
  status: string;
  owner: string;
  next_action: string;
  editable_by: string;
  lock_state: string;
  amount: string;
  source: string;
  source_tables: string[];
  metadata: Json;
  created_at: string;
  updated_at: string;
};

export type Attachment = {
  id: string;
  owner_table: string;
  owner_id: string | null;
  owner_record_key: string;
  file_name: string;
  storage_path: string;
  public_url: string | null;
  file_type: string | null;
  status: string;
  uploaded_by: string | null;
  created_at: string;
};

export type Supplier = {
  id: string;
  name: string;
  category: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  active: boolean;
  created_at: string;
};

export type SupplierCategory = {
  id: string;
  name: string;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type InventoryItem = {
  id: string;
  name: string;
  category: string;
  unit: string;
  reorder_level: number;
  supplier_id: string | null;
  active: boolean;
  created_at: string;
};

export type StockCount = {
  id: string;
  inventory_item_id: string;
  outlet_id: string | null;
  counted_at: string;
  quantity: number;
  counted_by: string | null;
  notes: string | null;
};

export type InventoryMovement = {
  id: string;
  inventory_item_id: string;
  outlet_id: string | null;
  movement_type: string;
  quantity: number;
  reference_type: string | null;
  reference_id: string | null;
  created_by: string | null;
  created_at: string;
};

export type ProductionPlan = {
  id: string;
  plan_date: string;
  outlet_id: string | null;
  status: ApprovalStatus;
  prepared_by: string | null;
  approved_by: string | null;
  created_at: string;
};

export type ProductionBatch = {
  id: string;
  production_plan_id: string | null;
  batch_ref: string;
  produced_at: string;
  produced_by: string | null;
  notes: string | null;
};

export type BatchItem = {
  id: string;
  production_batch_id: string;
  product_id: string | null;
  planned_quantity: number;
  produced_quantity: number;
  transfer_quantity: number;
};

export type OutletTransfer = {
  id: string;
  transfer_ref: string;
  from_outlet_id: string;
  to_outlet_id: string;
  status: string;
  sent_at: string | null;
  received_at: string | null;
  created_at: string;
};

export type WastageLog = {
  id: string;
  outlet_id: string | null;
  product_id: string | null;
  log_date: string;
  quantity: number;
  reason: string;
  logged_by: string | null;
  created_at: string;
};

export type Client = {
  billing_address?: string | null;
  external_source?: string | null;
  external_id?: string | null;
  import_metadata?: Json | null;
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  source: string | null;
  created_at: string;
};

export type Enquiry = {
  id: string;
  client_id: string | null;
  channel: string;
  received_at: string;
  message: string | null;
  status: string;
  assigned_to: string | null;
};

export type CateringJob = {
  id: string;
  job_ref: string;
  enquiry_id: string | null;
  client_id: string | null;
  client_name: string;
  event_date: string | null;
  event_type: string;
  total_amount: number;
  deposit_amount: number;
  deposit_paid_at: string | null;
  balance_amount: number;
  balance_paid_at: string | null;
  source_system: string | null;
  source_row_id: string | null;
  import_batch_id: string | null;
  status: CateringStatus;
  notes: string | null;
  created_at: string;
};

export type Quotation = {
  id: string;
  catering_job_id: string;
  quotation_ref: string;
  status: ApprovalStatus;
  subtotal: number;
  discount: number;
  total: number;
  pdf_url: string | null;
  issued_at: string | null;
  created_at: string;
};

export type QuotationItem = {
  id: string;
  quotation_id: string;
  product_id: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
};

export type PaymentMilestone = {
  id: string;
  catering_job_id: string;
  milestone_type: string;
  due_date: string | null;
  amount: number;
  paid_at: string | null;
  status: ApprovalStatus;
  created_at: string;
};

export type InvoicePayment = {
  id: string; invoice_id: string; amount: number; payment_date: string;
  method: string; reference: string; notes: string;
  balance_before: number; balance_after: number;
  slip_path: string | null; slip_name: string | null;
  created_by: string; recorded_by_name: string; created_at: string;
};

export type Invoice = {
  company_key?: "bakery" | "cafe" | null;
  balance_due?: number | null;
  external_source?: string | null;
  external_id?: string | null;
  source_status?: string | null;
  import_metadata?: Json | null;
  id: string;
  catering_job_id: string | null;
  invoice_ref: string;
  amount: number;
  status: ApprovalStatus;
  pdf_url: string | null;
  issued_at: string | null;
  paid_at: string | null;
  created_at: string;
  client_id: string | null;
  invoice_date: string;
  due_date: string | null;
  document: Json | null;
  created_by: string | null;
  updated_at: string;
};

export type DeliveryTask = {
  id: string;
  catering_job_id: string | null;
  provider: string;
  scheduled_for: string | null;
  status: string;
  proof_url: string | null;
  notes: string | null;
  created_at: string;
};

export type CustomerSegment = {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  created_at: string;
};

export type Campaign = {
  id: string;
  campaign_ref: string | null;
  name: string;
  objective: string | null;
  status: ApprovalStatus;
  starts_on: string | null;
  ends_on: string | null;
  owner_id: string | null;
  customer_segment_id: string | null;
  source_system: string | null;
  source_row_id: string | null;
  import_batch_id: string | null;
  created_at: string;
};

export type CampaignChannel = {
  id: string;
  campaign_id: string;
  channel: string;
  handle_or_location: string | null;
  status: string;
  created_at: string;
};

export type Promotion = {
  id: string;
  campaign_id: string | null;
  name: string;
  discount_type: string | null;
  discount_value: number | null;
  starts_on: string | null;
  ends_on: string | null;
  status: ApprovalStatus;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
};

export type CampaignActivity = {
  id: string;
  campaign_id: string | null;
  activity_date: string;
  activity_type: string;
  channel: string | null;
  notes: string | null;
  metric_name: string | null;
  metric_value: number | null;
  created_by: string | null;
  created_at: string;
};

type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type View<Row> = {
  Row: Row;
  Relationships: [];
};

type AnyTable = Table<Record<string, unknown>, Record<string, unknown>, Record<string, unknown>>;

type AtlasSchema = {
  Tables: {
    profiles: Table<Profile>;
    client_settings: Table<ClientSettings>;
    companies: Table<Company>;
    outlets: Table<Outlet>;
    staff_outlet_access: Table<StaffOutletAccess>;
    staff_members: Table<StaffMember>;
    outlet_shifts: Table<OutletShift>;
    imported_files: Table<ImportedFile>;
    import_batches: Table<ImportBatch>;
    import_rows: Table<ImportRow>;
    field_mappings: Table<FieldMapping>;
    validation_errors: Table<ValidationError>;
    approvals: Table<Approval>;
    activity_logs: Table<ActivityLog>;
    attachments: Table<Attachment>;
    erp_route_records: Table<ErpRouteRecordRow>;
    feedme_daily_sales: Table<FeedMeDailySale>;
    feedme_sales_reports: Table<FeedMeSalesReport>;
    feedme_product_sales_lines: Table<FeedMeProductSalesLine>;
    payment_breakdowns: AnyTable;
    expenses: Table<Expense>;
    company_allocations: Table<CompanyAllocation>;
    supplier_categories: Table<SupplierCategory>;
    suppliers: Table<Supplier>;
    supplier_bills: Table<SupplierBill>;
    payouts: Table<Payout>;
    monthly_closes: Table<MonthlyClose>;
    finance_corrections: Table<FinanceCorrection>;
    product_categories: Table<ProductCategory>;
    event_sales: Table<{ id: string; legacy_id: string | null; date: string; type: string; amount: number; customer_source: string; created_by: string | null; created_at: string }>;
    finance_source_rules: Table<{ source_table: string; source_id: string; treatment: string; matched_table: string | null; matched_id: string | null; company_key: string | null; account_group: string | null; category: string | null; reason: string; reviewed_by: string | null; updated_at: string }>;
    finance_adjustments: Table<{ id: string; date: string; company_key: string; account_group: string; category: string; amount: number; reason: string; created_by: string | null; created_at: string }>;
    finance_close_history: Table<{id:string;close_id:string;snapshot:Json;reason:string;actor_id:string|null;created_at:string}>;
    products: Table<Product>;
    clients: Table<Client>;
    enquiries: Table<Enquiry>;
    catering_jobs: Table<CateringJob>;
    quotations: Table<Quotation>;
    quotation_items: Table<QuotationItem>;
    payment_milestones: Table<PaymentMilestone>;
    invoices: Table<Invoice>;
    invoice_payments: Table<InvoicePayment>;
    delivery_tasks: Table<DeliveryTask>;
    inventory_items: Table<InventoryItem>;
    stock_counts: Table<StockCount>;
    inventory_movements: Table<InventoryMovement>;
    production_plans: Table<ProductionPlan>;
    production_batches: Table<ProductionBatch>;
    batch_items: Table<BatchItem>;
    outlet_transfers: Table<OutletTransfer>;
    wastage_logs: Table<WastageLog>;
    customer_segments: Table<CustomerSegment>;
    campaigns: Table<Campaign>;
    campaign_channels: Table<CampaignChannel>;
    promotions: Table<Promotion>;
    campaign_activities: Table<CampaignActivity>;
  };
  Views: {
    finance_report_lines: View<FinanceLine>;
    finance_review: View<FinanceReview>;
    company_finance_lines: View<CompanyFinanceLine>;
    company_pnl_monthly: View<CompanyPnlMonthly>;
  };
  Functions: { record_invoice_payment: { Args: { p_id: string; p_invoice_id: string; p_amount: number; p_payment_date: string; p_method: string; p_reference?: string; p_notes?: string; p_slip_path?: string; p_slip_name?: string }; Returns: Json }; import_feedme_daily_pair: { Args: { p_product: Json; p_daily: Json }; Returns: Json }; finance_report: { Args: { p_start: string; p_end: string }; Returns: Json } };
  Enums: {
    app_role: AppRole;
    approval_status: ApprovalStatus;
    import_status: ImportStatus;
    catering_status: CateringStatus;
  };
  CompositeTypes: Record<string, never>;
};

export type Database = {
  atlas: AtlasSchema;
  public: {
    Tables: Record<string, never>;
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
