export type ClientKey = "atlas-maison";

export type ClientModule = {
  href: string;
  label: string;
  shortLabel?: string;
  enabled: boolean;
  group?: "department" | "system";
};

export type ClientConfig = {
  key: ClientKey;
  platformName: string;
  businessName: string;
  brandShortName: string;
  defaultCurrency: "MYR";
  timezone: string;
  outlets: Array<{ key: string; name: string; type: "main" | "kiosk" }>;
  modules: ClientModule[];
  productCategories: string[];
  expenseCategories: string[];
  paymentMethods: string[];
  approvalRules: {
    largeExpenseThreshold: number;
    ownerApprovalRequiredFor: string[];
  };
  copy: {
    sidebarDescription: string;
    commandCenterDescription: string;
  };
};

export const clients: Record<ClientKey, ClientConfig> = {
  "atlas-maison": {
    key: "atlas-maison",
    platformName: "AGA OneSystem",
    businessName: "Atlas Maison",
    brandShortName: "Atlas",
    defaultCurrency: "MYR",
    timezone: "Asia/Kuala_Lumpur",
    outlets: [
      { key: "main-outlet", name: "Main Outlet", type: "main" },
      { key: "eco-botanic-kiosk", name: "Eco Botanic Kiosk", type: "kiosk" }
    ],
    modules: [
      { href: "/", label: "Command Center", shortLabel: "Command", enabled: true, group: "department" },
      { href: "/sales", label: "Sales", enabled: true, group: "department" },
      { href: "/operations", label: "Operation", enabled: true, group: "department" },
      { href: "/finance", label: "Finance", enabled: true, group: "department" },
      { href: "/marketing", label: "Marketing", enabled: true, group: "department" },
      { href: "/hr", label: "HR", enabled: true, group: "department" },
      { href: "/documents", label: "Documents", enabled: true, group: "system" },
      { href: "/wiki", label: "Wiki", enabled: true, group: "system" },
      { href: "/settings", label: "Settings", enabled: true, group: "system" }
    ],
    productCategories: ["Viennoiserie", "Bread", "Gift Box", "Catering", "Packaging"],
    expenseCategories: ["ingredients", "packaging", "utilities", "staff", "delivery", "misc"],
    paymentMethods: ["cash", "card", "tng", "duitnow", "other"],
    approvalRules: {
      largeExpenseThreshold: 500,
      ownerApprovalRequiredFor: ["payouts", "supplier_bills", "large_expenses", "month_close", "invoice_write_offs"]
    },
    copy: {
      sidebarDescription: "Reusable operating system, configured for Atlas Maison as the first client.",
      commandCenterDescription:
        "One cockpit for messy inputs, clean records, owner approvals, P&L, AR, outlet performance and operating alerts."
    }
  }
};

export const defaultClient = clients["atlas-maison"];

export function getClientConfig(clientKey: ClientKey = "atlas-maison") {
  return clients[clientKey];
}
